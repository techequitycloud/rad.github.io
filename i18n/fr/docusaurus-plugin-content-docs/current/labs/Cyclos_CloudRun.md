---
title: "Cyclos on Cloud Run — Lab Guide"
description: "Hands-on lab: deploy Cyclos on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

<!-- translated-from: docs/labs/Cyclos_CloudRun.md @ ce7fdd13 sha256:d3984ce0dcbf -->

# Cyclos on Cloud Run — Lab Guide {#cyclos-on-cloud-run--lab-guide}

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Cyclos_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (tâches 1 à 2) environ 35 à 50 minutes, la plus grande partie étant consacrée à l'attente du premier déploiement ; chaque lab de fonctionnalité 15 à 45 minutes ; l'ensemble des labs de bout en bout environ 6 heures.

Cyclos est une plateforme Java (Tomcat) pour les systèmes de banque en ligne et mobile et de paiement, utilisée pour les monnaies communautaires, la microfinance et les schémas de paiement locaux. Elle conserve son état dans PostgreSQL — elle crée son propre schéma au premier démarrage — et peut stocker les fichiers importés (images de profil, documents) en dehors de la base de données. Le module **Cyclos on Cloud Run** exécute l'image officielle `cyclos/cyclos` (version `4.16.17` par défaut) avec un ajout réalisé par Cloud Build — un mot de passe devant la page de configuration — sur le port 8080 en tant que service Cloud Run. Il se connecte à Cloud SQL pour PostgreSQL 15 via TCP sur l'IP privée de l'instance (pas de volume de socket), et maintient une instance chaude (`min_instance_count = 1`, `max_instance_count = 1`). Les éléments spécifiques à Cyclos proviennent de la configuration de l'application Cyclos partagée : un job `db-init` qui crée le rôle et la base de données et installe les six extensions PostgreSQL dont Cyclos a besoin (`pg_trgm`, `uuid-ossp`, `cube`, `earthdistance`, `postgis`, `unaccent`) en tant que superutilisateur, car l'utilisateur Cyclos ne le peut pas ; un bucket `gcs-<service>-storage` ; et des variables d'environnement qui demandent à Cyclos de conserver les fichiers importés dans ce bucket. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun.

Cyclos est un logiciel sous licence. Ce module n'a **aucun paramètre de licence** : rien dans son code ne transporte de clé de licence. La configuration de Cyclos après le déploiement nécessite un compte sur le serveur de licence Cyclos, selon les propres conditions de Cyclos. Cette étape n'a pas été exercée pour ce guide.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non la configuration bancaire de Cyclos. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1–2).** Déployer une base de référence avec les valeurs par défaut et la vérifier. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Les groupes n'ayant pas leurs propres paramètres sur ce module n'ont pas de lab. Après la base de référence, les labs sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers configurer → apply → vérifier → explorer → revenir en arrière.
- **Partie 3 — Exploiter, observer, dépannner, supprimer (Tâches 3–6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Group | Objective (what you will be able to do) | Time | Adds cost? | External setup |
|---|---|---|---|---|---|
| Task 1 | 1 | Déployer Cyclos avec les valeurs par défaut, confirmer qu'il a créé son schéma et trouver chaque ressource créée | 35–50 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Cyclos sous son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Barrière uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'application, incrémenter `application_version` et retracer la nouvelle image et révision produites | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur et la mémoire de Cyclos, choisir entre une instance chaude et le passage à zéro (scale-to-zero), et comprendre pourquoi Cyclos doit rester sur une seule instance | 25–35 min | Oui (instance toujours chaude plus grande) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer une authentification Google devant Cyclos | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et Secret Manager, voir une variable nommée d'après un identifiant être déplacée automatiquement dans Secret Manager, et libeller/annoter le service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir comment fonctionne une restauration | 20–30 min | Faible | Aucun |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application | 20–30 min | Non | Importer deux fichiers `.sql` (illustrés) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant Cyclos, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un bucket et un point de montage GCS Fuse, prouver qu'un fichier survit à une nouvelle révision et vérifier où Cyclos conserve les imports | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de l'application et exécuter une rotation automatique des mots de passe de bout en bout | 30–40 min | Faible | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation enchaîné après le `db-init` de Cyclos, ainsi qu'un job planifié | 25 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes de Cyclos sans perturber les mises à jour, créer un test de disponibilité et une politique d'alerte personnalisée | 20 min | Petit | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Cyclos depuis la plateforme RAD, confirmer qu'il a créé son schéma de base de données et localiser chaque ressource qu'il provisionne.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer ceci vous-même au préalable — la plateforme détecte automatiquement si le projet cible existe déjà et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous venez avec votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris tout ce qui se trouve dans les labs de fonctionnalités — est modifié par la suite avec **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL`, `DB_SECRET`, `MASTER_SECRET` et `SQL_INSTANCE`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Update with advanced mode.** Sur la page **Deployments** (Déploiements), ouvrez votre déploiement, cliquez sur **Update** (Mettre à jour), cochez **Enable advanced mode** (Activer le mode avancé) pour afficher tous les groupes, modifiez les saisies selon le nom des labs et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des logs en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms des champs correspondent aux noms des variables.
- **Update-safe vs not.** Les champs signalés comme compatibles avec la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement est susceptible de détruire ou de remplacer des ressources (par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge). Lisez le paragraphe *Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** (Appliquer la sécurité des mises à jour) du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Plan-time rejection is expected and instructive.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade de la *planification (plan)* avec un message d'erreur mentionnant la variable et aucune modification n'est effectuée — c'est le mécanisme de protection qui fonctionne.
- **One lab at a time.** Appliquez, vérifiez, puis effectuez un **Revert** (Restauration) avant de commencer le lab suivant, sauf si un lab indique qu'un lab ultérieur s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres saisies précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés au module sont conservés, sauf si vous donnez à une entrée le même nom.
- **Verify by reading the deployed object back.** Un apply réussi en vert prouve seulement que Terraform est arrivé au bout. Chaque étape de *vérification (Verify)* lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste l'endpoint. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans aucun effet ; la relecture est le seul signal fiable.
- **Group 0 variables are never shown on the form** — elles sont définies par la plateforme ou par un module wrapper. Consultez l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Cyclos (Cloud Run)** dans la liste **Platform Modules** (Modules de la plateforme) et choisissez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Comment souhaitez-vous configurer ce déploiement ?) (le formulaire s'ouvre sur l'**assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module** (Déployer le module). Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation du déploiement) et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute une étape de confirmation, comme la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm** (Confirmer)). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme build une image par-dessus `cyclos/cyclos:4.16.17` avec Cloud Build, crée les secrets du mot de passe de la base de données et du mot de passe d'installation, exécute le job `db-init` (rôle, base de données et les six extensions) et démarre le service. Au premier démarrage, Cyclos crée son propre schéma avant de traiter les requêtes. Les premiers déploiements prennent environ **20 à 35 minutes**, la majeure partie étant consacrée à Cloud SQL lorsque `Services_GCP` est créé au cours de la même exécution.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~cyclos" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   MASTER_SECRET="$DB_SECRET"
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"; echo "SQL: $SQL_INSTANCE"
   ```

Le baseline avec les valeurs par défaut : 1 vCPU / 2 Go, une instance maintenue au chaud et au maximum une (`min_instance_count = max_instance_count = 1`), facturation du processeur basée sur les requêtes (valeur par défaut du socle ; ce module ne propose pas `cpu_always_allocated` sur son formulaire), une sonde de démarrage **TCP** sur le port 8080 et une sonde de vivacité **HTTP** sur `/api`, aucun socket Cloud SQL (`enable_cloudsql_volume =
false`, de sorte que `DB_HOST` est l'IP privée de l'instance), aucun partage NFS et trois buckets : `gcs-$SERVICE-data` (l'entrée `storage_buckets` par défaut), `gcs-$SERVICE-storage` (provenant de la configuration Cyclos, pour les fichiers importés) et le bucket `gcs-$SERVICE-backups` du socle.

Pourquoi une seule instance : la description de la sonde de démarrage indique que Cyclos pose un verrou exclusif sur sa base de données pendant son démarrage, de sorte qu'une deuxième instance ne peut pas terminer son démarrage tant que la première détient ce verrou. La sonde de démarrage TCP permet à une nouvelle révision de prendre le relais lors d'une mise à jour : Tomcat écoute en quelques secondes, le trafic bascule, l'ancienne instance s'arrête et libère le verrou, et la sonde de vivacité HTTP redémarre alors le nouveau conteneur si son premier démarrage n'a pas pu s'achever.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par tous les modules déployés sur le même tenant dans ce projet : réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms séparé. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par ex. prod, dev, t1) — la limite est imposée par la limite de 30 caractères des ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex. 'us-central1'). Utilisée en secours lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Cyclos est opérationnel :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api"   # expect 200 (the liveness path)
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"      # expect 401 until Cyclos is set up
   ```

   `/api` est la racine de l'API REST de Cyclos. Elle ne répond qu'une fois que le contexte applicatif de Cyclos a démarré, ce qui nécessite la base de données ; un code 200 à cet endroit constitue donc un signal plus fort que la sonde de démarrage TCP.

2. Lisez les éléments transmis par la plateforme au conteneur et l'utilisation qu'en a faite Cyclos :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_NAME|DB_USER|DB_PASSWORD|cyclos\."
   gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"database\"" \
     --project="$PROJECT" --limit=10 --format="value(timestamp,textPayload)"
   ```

   Attendu : `DB_HOST` est l'IP privée de l'instance Cloud SQL, `DB_NAME` et `DB_USER` sont les noms préfixés par le tenant créés par le socle (le nom du service avec des underscores, et non `cyclos`), et `DB_PASSWORD` est une référence de secret. La configuration de Cyclos définit également `DB_HOST = /var/run/postgresql`, mais la valeur du socle la remplace. Les deux variables `cyclos.storedFileContentManager…` nomment `gcs` et le bucket `gcs-$SERVICE-storage`.
   Dans les logs, recherchez `Connecting to database <name>@<ip>:5432` et, lors du premier démarrage, `Cyclos database schema was not found. Creating it.`.

3. Lisez le mot de passe d'installation (le nom du secret correspond également à la sortie de déploiement `setup_password_secret`) :

   ```bash
   SETUP_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cyclos AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$SETUP_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur. Lorsque le navigateur le demande, entrez le nom d'utilisateur `setup` ainsi que ce mot de passe. Suivez ensuite la configuration affichée par Cyclos et créez l'administrateur. La configuration nécessite un compte sur le serveur de licences Cyclos. Ensuite, le navigateur ne demandera plus le mot de passe d'installation et vous vous connecterez avec l'administrateur que vous avez créé. Aucune des exécutions enregistrées n'a effectué cette étape.

4. Découvrez ce que le baseline a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"     # the DB and setup passwords
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

   Attendez-vous à trouver `$SERVICE-db-init` parmi les jobs ainsi que les trois buckets de la tâche 1.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts, et exécuter Cyclos sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · faire basculer l'identité d'exécution vers un compte de service dédié · découvrir le fonctionnement de la barrière IAM-deny facultative et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire (Owner) de projet ne peut pas l'activer seul.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant que destinataires pour les alertes de surveillance et les notifications. (ex. : ['admin@example.com', 'ops@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. À utiliser pour appliquer les politiques de marquage organisationnelles telles que le centre de coûts, l'environnement ou l'équipe propriétaire. (ex. : &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé du tenant cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application. Il ne peut donc pas lire les secrets des autres applications et celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application qui exécute des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut casser une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une politique de refus IAM (IAM deny) permet uniquement à son propre compte de service et aux fence_administrators d'y accéder, de sorte que le compte partagé du tenant perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes qui peuvent toujours accéder aux ressources cloisonnées de cette application lorsque fence_enabled est activé : celui ou celle qui la déploie, et les administrateurs d'urgence (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "payments" } # lowercase keys/values
dedicated_service_account_id = "cyclos-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: cyclos-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~cyclos-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Cyclos still works under the new identity (secret + database + storage bucket reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api"   # expect 200
```

*Vérifié sur `Odoo_CloudRun`, Groupe 2 ; non re-exécuté sur Cyclos.*

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application du tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$MASTER_SECRET" --project="$PROJECT"`.
- **Barrière (procédure en lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan sonde d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message indiquant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principals à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne chaque job et le service ; faites-le lors d'une période creuse. Le fait de vider ce champ ramène Cyclos sur le compte partagé. La nouvelle révision redémarre Cyclos, ce qui passe par la même transition de verrouillage de base de données que n'importe quelle mise à jour (Lab 14).
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est limité à l'application) ; le compte partagé du tenant ne l'est pas.
- `support_users` sont de véritables attributions IAM sur le projet, et pas seulement des destinataires d'e-mails.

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

> **Objectif :** modifier le nom et la version de l'application, et suivre le parcours d'une augmentation de version jusqu'à une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `application_name` | `"cyclos"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit être en minuscules et ne contenir aucun espace. (ex. : 'cyclos', 'cyclos-prod') |
| `display_name` | `"Cyclos Community Edition"` | Oui | Nom explicite de l'application. Affiché dans l'interface de la plateforme, la console Cloud Run et les tableaux de bord de surveillance. (ex. : 'Cyclos Community Edition', 'Cyclos Production') |
| `description` | `"Cyclos Banking System on Cloud Run"` | Oui | Brève description de l'objectif de l'application. Remplit le champ de description du service Cloud Run et la documentation de la plateforme. (ex. : 'Cyclos Banking System on Cloud Run') |
| `application_version` | `"4.16.17"` | Oui | Tag de version appliqué à l'image conteneur et utilisé pour le suivi du déploiement. Incrémentez cette valeur pour déclencher le build d'une nouvelle image et une nouvelle révision. (ex. : '4.16.17', 'latest') |

#### Étape 1 — Configurer {#step-1--configure-1}

Sur ce module, les deux champs de nom sont `display_name` et `description` (et non `application_display_name` / `application_description`). Tous deux sont transmis via la configuration de Cyclos au socle : `description` devient la description du service Cloud Run, et `display_name` est le nom explicite affiché sur la plateforme et sur le tableau de bord de surveillance.

```hcl
display_name        = "Cyclos (lab)"                     # free text, safe to change any time
description         = "Cyclos lab walkthrough"
application_version = "<a newer cyclos/cyclos tag>"      # was 4.16.17 — forces a new build + revision
```

Choisissez un tag qui existe sur Docker Hub pour `cyclos/cyclos` ; un tag qui n'existe pas fera échouer le build. Effectuez d'abord une sauvegarde (Lab 7) : une version plus récente de Cyclos met à niveau le schéma de base de données au démarrage, et un retour arrière (rollback) de la révision n'annule pas cela.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. Le changement de version compile la nouvelle image dans Artifact Registry et crée une nouvelle révision ; les champs de nom mettent à jour le service en place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# The image follows application_version (built into Artifact Registry)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # …/cyclos:<your tag> (or its @sha256 digest)

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

```

Cyclos répond toujours `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api"` avec 200 une fois que la nouvelle révision a pris le contrôle du verrou de la base de données — la base de données survit à une nouvelle révision.

*Vérifié sur `App_CloudRun`, Groupe 3 ; non re-exécuté sur Cyclos.*

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_version = "latest"` et réappliquez : le tag `latest` est réutilisé, il est donc impossible de deviner ce qui s'exécute d'après le tag. Lisez plutôt le **condensé (digest)** de l'image à partir de la révision (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé.
- `container_image_source = "custom"` (Groupe 4) copie également le fichier `cyclos.properties` et `hazelcast.xml` propre à la configuration de Cyclos dans l'image. Ce fichier définit, entre autres, `cyclos.storedFileContentManager = db` (fichiers dans la base de données) et une source de données construite à partir de `DB_IP`. La ligne de base n'utilise pas ces fichiers, et ils n'ont pas été testés.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Les deux sont intégrés dans le nom de chaque ressource ; une modification crée un tout nouveau service, une nouvelle base de données, de nouveaux buckets et secrets, et laisse les anciens orphelins ou les détruit.
- `application_name` plus `tenant_id` doivent respecter la limite de 63 caractères pour les noms — une vérification au moment du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

Restaurez `display_name = "Cyclos Community Edition"` et `description = "Cyclos Banking System on Cloud Run"`. Laissez `application_version` à la valeur incrémentée : revenir à `4.16.17` exécuterait une version plus ancienne de Cyclos sur une base de données qu'une version plus récente a déjà mise à niveau. Restaurez d'abord la sauvegarde du Lab 7 si vous devez impérativement revenir en arrière.

---


---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner Cyclos correctement, choisir entre une instance chaude (warm) et un passage à zéro (scale-to-zero), et
> comprendre pourquoi Cyclos reste exactement à une seule instance.

**Vous allez :** augmenter le CPU/la mémoire · définir un délai d'attente des requêtes et des libellés de service · voir la vérification du dimensionnement au moment du plan · découvrir pourquoi une deuxième instance ou une répartition du trafic ne fonctionne pas pour Cyclos.
**Durée :** 25-35 min · **Coût :** oui — la référence (baseline) maintient déjà une instance chaude, et une instance plus grande coûte plus cher tant qu'elle est active · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Permet de contrôler si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer le conteneur de l'application Cyclos. Utile pour les déploiements par étapes ou les workflows axés d'abord sur l'infrastructure. |
| `container_image_source` | `"official"` | Oui | `official` compile l'image Cyclos officielle avec Cloud Build et ajoute le mot de passe devant la page de configuration. `custom` utilise également les fichiers de paramètres de ce module. `prebuilt` déploie `container_image` tel quel, sans ce mot de passe. |
| `container_image` | `"cyclos/cyclos"` | Oui | URI complète de l'image de conteneur à déployer sur Cloud Run. Laissez vide pour utiliser l'image Cyclos par défaut ('cyclos/cyclos'). À remplacer lors du déploiement d'une image personnalisée ou mise en miroir. (ex. : 'us-docker.pkg.dev/my-project/my-repo/cyclos:4.16.17') |
| `container_build_config` | voir `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build (`official` et `custom`). |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. Spécifiée en millicores (ex. : '1000m' = 1 vCPU) ou en nombres entiers (ex. : '2'). Cyclos nécessite un minimum de 2 vCPU pour un fonctionnement fiable. (ex. : '2000m') |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Spécifiée en Mi ou Gi (ex. : '512Mi', '4Gi'). Cyclos nécessite un minimum de 2Gi pour un fonctionnement fiable ; 4Gi est recommandé pour la production. (ex. : '4Gi') |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en activité à tout moment. Définissez sur 0 pour activer le passage à zéro (les instances s'arrêtent lorsqu'elles sont inactives, ce qui réduit les coûts). Définissez sur 1 ou plus pour éliminer les démarrages à froid (cold starts). Cyclos utilise 1 par défaut pour éviter la latence liée aux démarrages à froid. (ex. : 0, 1) |
| `cpu_always_allocated` | `false` | Oui | Conserver le CPU entre les requêtes (facturation basée sur les instances). Nécessaire pour les tâches que l'application effectue sans requête : planificateurs, workers de files d'attente, tâches minutées. Par défaut `false` : CPU uniquement lorsqu'une requête est servie, ce qui coûte moins cher. |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Sert de plafond de coût et empêche une mise à l'échelle incontrôlée. Doit être supérieur ou égal à min_instance_count. (ex. : 1, 10) |
| `container_port` | `8080` | Oui | Port TCP sur lequel l'application Cyclos écoute à l'intérieur du conteneur. Cloud Run achemine le trafic HTTP entrant vers ce port. Doit correspondre au port sur lequel Cyclos se lie. Par défaut : 8080. (ex. : 8080) |
| `execution_environment` | `"gen2"` | Oui | `gen2` est requis pour NFS et GCS Fuse ; `gen1` avec l'un ou l'autre est rejeté lors du plan. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes que Cloud Run autorise pour qu'une requête unique se termine avant de renvoyer un délai d'attente 504. À augmenter pour les opérations Cyclos de longue durée telles que la génération de rapports ou le traitement par lots. Plage valide : 0-3600. (ex. : 300) |
| `enable_cloudsql_volume` | `false` | Oui | Monte le socket Cloud SQL. Doit être `false` lorsque `database_type = "NONE"`. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le protocole HTTP/1.1 standard (par défaut pour la plupart des applications) ou 'h2c' pour HTTP/2 en clair lorsque l'application le prend en charge. (ex. : 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté. La configuration de la base de données de l'application doit référencer ce chemin lors de l'utilisation de connexions basées sur des sockets. Utilisé uniquement lorsque enable_cloudsql_volume est à true. (ex. : '/cloudsql') |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des tirages (pulls) dans les environnements de production. À désactiver uniquement si l'image est déjà disponible dans un registre privé. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les révisions Cloud Run pour les déploiements canary ou bleu-vert. Chaque entrée attribue un pourcentage de trafic à une révision spécifique ou à la dernière révision. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. Exemple : [&#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 90 }, &#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "cyclos-00002", percent = 10 }]. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées de style Kubernetes appliquées à la ressource de service Cloud Run. À utiliser pour une configuration Cloud Run avancée non exposée en tant d'attribut Terraform de premier niveau. (ex. : &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource de service Cloud Run. Ceux-ci s'ajoutent à resource_labels et peuvent être utilisés pour l'attribution des coûts au niveau du service ou le regroupement opérationnel. (ex. : &#123; category = "production", tier = "frontend" }) |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"   # 2 vCPU: faster JVM start and heavy reports
memory_limit         = "4Gi"     # the module's own recommendation for production
min_instance_count   = 1         # the default: no cold starts (keep it)
max_instance_count   = 1         # the default: Cyclos cannot run two instances (see below)
timeout_seconds      = 600       # long imports and reports
service_labels       = { tier = "payments" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise sur place (in-place update) du service et **d'une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '1'`,
`timeoutSeconds: 600`, ainsi que votre libellé et votre annotation. `cpu-throttling` reste `'true'` : ce
module ne propose pas `cpu_always_allocated`, le CPU n'est donc alloué que pendant qu'une requête est servie. Confirmez ensuite que l'instance reste chaude : attendez 20 minutes sans trafic et chronométrez une requête — elle doit répondre rapidement au lieu de subir un démarrage à froid de la JVM.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api"
```

*Vérifié sur `Odoo_CloudRun`, Groupe 4 ; non réexécuté sur Cyclos.*

#### Pour aller plus loin {#explore-further-2}

- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour voir la validation au moment du plan.
- **Passage à zéro (Scale-to-zero).** `min_instance_count = 0` permet d'économiser le coût de l'instance chaude, mais chaque première
  requête après une période d'inactivité subit un démarrage de la JVM (environ 43 secondes mesurées le 2026-09-10, que le schéma soit déjà présent ou non), et le test de disponibilité (uptime check) du lab 14 est supprimé.
- **Pourquoi pas une répartition canary ou une deuxième instance ?** Cyclos pose un verrou de base de données exclusif au moment de
  son démarrage. Deux instances — ou deux révisions recevant toutes deux du trafic via `traffic_split` —
  laisseraient l'une d'elles dans l'incapacité de terminer son démarrage tant que l'autre fonctionne. Le
  mécanisme de répartition du trafic du socle (Foundation) a fait ses preuves sur App_CloudRun ; ne l'utilisez pas sur Cyclos.
  `traffic_split` et `max_instance_count > 1` n'ont pas été testés sur Cyclos.

#### Points de vigilance {#watch-out-for-2}

- `memory_limit` en dessous de 2 Gio est inférieur à ce que la description du module qualifie de minimum pour Cyclos. La
  description de `cpu_limit` indique également que Cyclos a besoin d'au moins 2 vCPU, pourtant la valeur par défaut est `1000m` et
  l'exécution du 2026-09-10 a démarré proprement avec 1 vCPU / 2 Gio ; considérez 2 vCPU comme une marge de sécurité, pas comme un plancher.
- `container_port` doit rester 8080 — Tomcat dans l'image Cyclos écoute sur ce port.
- **Travail de fond sous CPU basé sur les requêtes.** Cyclos exécute ses tâches planifiées et récurrentes
  au sein du processus du serveur. Le CPU n'étant alloué que pendant les requêtes, celles-ci peuvent s'exécuter lentement lorsque
  personne n'utilise le site. Ce module n'expose pas `cpu_always_allocated`, et l'impact sur le retard éventuel des tâches de fond de
  Cyclos n'a pas été mesuré.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité (uptime check) du lab 14 ; revenir à 0
  supprime ce test.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "1000m"
memory_limit         = "2Gi"
min_instance_count   = 1
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Le retour arrière (revert) crée une révision supplémentaire avec la taille de référence.

---


---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de Cyclos et exiger une connexion Google avant quiconque n'accède à la page de connexion de Cyclos.

**Vous allez :** restreindre le trafic entrant (ingress) et observer la distincte erreur 404 · choisir un mode de trafic sortant (egress) · lire (ou appliquer) IAP et voir les garde-fous au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | `all`, `internal`, `internal-and-cloud-load-balancing`. Forcé au dernier choix lorsque Cloud Armor/CDN est activé (lab 10). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | `PRIVATE_RANGES_ONLY` ou `ALL_TRAFFIC` via le VPC (et son Cloud NAT). |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à l'application Cyclos. Utilise l'intégration IAP native de Cloud Run — aucun équilibreur de charge requis. Une fois activé, configurez iap_authorized_users et iap_authorized_groups pour accorder l'accès. Recommandé pour les déploiements internes ou destinés aux administrateurs. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs individuels ou comptes de service auxquels l'accès à l'application est accordé via IAP. S'applique uniquement lorsque enable_iap est défini sur true. Utilisez le format 'user:email@example.com' ou 'serviceAccount:sa@project.iam.gserviceaccount.com'. Les utilisateurs doivent posséder un compte Google. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Groupes Google auxquels l'accès à l'application est accordé via IAP. S'applique uniquement lorsque enable_iap est défini sur true. Utilisez le format 'group:name@example.com'. Préféré aux utilisateurs individuels pour la gestion des accès à l'échelle d'une équipe. Au moins l'un des paramètres iap_authorized_users ou iap_authorized_groups doit être spécifié lorsque IAP est activé. (par ex., ['group:engineering@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par le trafic entrant (aucun paramétrage externe requis) :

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
curl -s "$SERVICE_URL/api" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/api` renvoie 200.

*Vérifié sur `Odoo_CloudRun`, groupe 5 ; non réexécuté sur Cyclos.*

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : un appel non authentifié vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de Cyclos.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoqueur et aucun `allUsers`.
- **Garde-fous, sans marque :** configurez `enable_iap = true` sans aucun utilisateur, ou dans un projet sans écran de consentement. Le plan échoue avant toute modification. C'est voulu : activer IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Cyclos inaccessible à tous.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Cyclos (SMTP, passerelles SMS) via Cloud NAT. Vérifiez que le service renvoie toujours 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic entrant interne ; la page `Error 404 (Not Found)!!1` de Google = autorisation d'invocation manquante ; la page 404 propre à Cyclos = chemin incorrect.
- IAP et Cloud CDN sont mutuellement exclusifs — ne combinez pas IAP avec le paramètre `enable_cdn` du lab 10.
- IAP ajoute une connexion en amont de Cyclos ; Cyclos exige toujours sa propre authentification en aval.
- IAP s'applique à tout appelant de l'URL, y compris l'application mobile de Cyclos et tout système appelant son API REST ; ceux-ci ne peuvent pas finaliser une connexion Google (déduit du fonctionnement d'IAP ; non testé sur Cyclos).

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation d'IAP rétablit la liaison d'invocation publique.

---


---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en texte clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en clair nommée comme un identifiant en un secret · ajouter une annotation de service personnalisée et des libellés de service.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | voir `variables.tf` | Yes | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour la configuration de Cyclos non sensible, telle que les paramètres SMTP, les indicateurs de fonctionnalités ou les points de terminaison d'API. Pour les valeurs sensibles, utilisez secret_environment_variables à la place. (par ex., &#123; SMTP_HOST = "smtp.example.com", LOG_LEVEL = "info" }) |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement dans la révision Cloud Run. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. La valeur du secret est résolue au moment de l'exécution ; le texte en clair n'est jamais stocké dans l'état Terraform. (par ex., &#123; API_KEY = "my-api-key-secret", DB_PASSWORD = "cyclos-db-password" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, etc.) vers Secret Manager et l'injecte sous forme de secret portant le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Yes | Temps d'attente en secondes après la création ou la mise à jour d'un secret avant de procéder aux opérations dépendantes. Permet à la réplication globale de Secret Manager de se terminer avant que l'application n'essaie de lire la valeur du secret. À augmenter si les échecs de déploiement sont liés à des erreurs de secret introuvable. Plage valide : 0 à 300. (par ex., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets gérés par Secret Manager. Configure une notification Pub/Sub pour alerter lorsqu'une rotation est due. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours, '7776000s' pour 90 jours) |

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

La valeur de `LAB_PASSWORD` n'apparait plus nulle part dans la description du service — seule une référence de secret y figure — et pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`.

*Vérifié sur `App_CloudRun`, groupe 6 ; non réexécuté sur Cyclos.*

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'erreur — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` pour le passer à `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le suffixe `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (lab 12), rien n'est soumis à rotation.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, puis faites un apply. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier les sauvegardes de la base de données, en effectuer une à la demande et savoir en restaurer une.

**Vous allez :** modifier le planning et la durée de rétention des sauvegardes · exécuter une sauvegarde à la demande et trouver le fichier · découvrir le fonctionnement d'une restauration.
**Temps :** 20 à 30 min · **Coût :** faible (stockage dans un bucket) · **Prérequis / configuration externe :** aucun. Une restauration (étape 4) nécessite un second déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression cron définissant le moment où s'exécute le job automatisé de sauvegarde de la base de données et de NFS. Utilise le format cron Unix standard en UTC. Laissez vide pour désactiver les sauvegardes planifiées. (ex. '0 2 * * *' pour tous les jours à 02:00 UTC, '0 */6 * * *' toutes les 6 heures) |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-$SERVICE-backups` : une fois qu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes et conserve les trois plus récentes. Ne correspond pas à une règle de cycle de vie du bucket. |
| `enable_backup_import` | `false` | **No** | Exécute le job `$SERVICE-backup-import` pendant l'apply, en restaurant `backup_file` dans une base de données **vide**. Cette opération refuse une base de données contenant déjà des tables. |
| `backup_source` | `"gcs"` | **No** | Système source depuis lequel le fichier de sauvegarde est récupéré pour l'import. Utilisez 'gcs' pour importer depuis un chemin Cloud Storage, ou 'gdrive' pour importer depuis un ID de fichier Google Drive. GCS est recommandé en production pour de meilleures sécurité et performances. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_uri` | `""` | **No** | Non utilisé. L'import lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'ID de fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"gz"` | Yes | Format du fichier de sauvegarde à importer. Utilisez 'auto' pour le déduire du nom de fichier. Pour les sources GCS, tous les formats listés sont pris en charge. Pour les sources Google Drive, utilisez 'sql', 'tar' ou 'zip'. Utilisé uniquement lorsque enable_backup_import est à true. (ex. 'sql', 'gz', 'tar') |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"
```

Attendez-vous au nouveau planning, à une unique règle de cycle de vie qui supprime uniquement `unfinished-backups/` après 2 jours
(les 21 jours sont appliqués par le job de sauvegarde : dès sa prochaine exécution, il supprime les archives dans `backups/`
plus anciennes que cette limite et conserve les trois plus récentes), ainsi qu'à un nouveau `backup-<time>.tar.gz`.
Pour interroger directement la base de données, ouvrez **Cloud SQL → votre instance → Cloud SQL Studio** et connectez-vous
à la base de données `$SERVICE` (les tirets deviennent des underscores) en tant qu'utilisateur `$SERVICE` avec le mot de passe issu de
`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`.

*Planning, rétention et export vérifiés sur `App_CloudRun`, Groupe 13 ; non réexécutés sur Cyclos.*

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde effectuée par ce module contient la base de données. Si vos fichiers importés se trouvent dans le bucket `gcs-$SERVICE-storage` (lab 11), le job de sauvegarde les copie également dans le dossier `files/` du bucket de sauvegardes. Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site contenant déjà des données, l'import s'arrête et ne modifie rien. Par conséquent, effectuez la restauration dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un second déploiement avec **un autre `application_name`**, le `application_version` de l'ancien
   site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais
   ne démarre pas Cyclos.
3. Copiez le fichier d'un bucket à l'autre. `<NEW_SERVICE>` est le nom de service du nouveau
   déploiement :

   ```bash
   gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"
   gcloud storage rsync -r "gs://gcs-$SERVICE-backups/files" "gs://gcs-<NEW_SERVICE>-backups/files"   # the files from the buckets; leave this out if there is no folder files/
   ```

4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-backup-import` restaure la sauvegarde avant le démarrage de Cyclos :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l'**ancien** site et vérifiez les comptes ainsi qu'une image de profil. Les mots de passe de l'ancien site s'appliquent, de même que celui de l'administrateur ; le mot de passe présent dans le secret du nouveau site ne s'applique pas.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

*Ces étapes sont lues à partir du code ; la restauration n'a pas été exécutée sur Cyclos.*

#### Pour aller plus loin {#explore-further-5}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et listez son contenu (`tar tzf <file>`) : `database.sql`.
- Déclenchez le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.

#### Points de vigilance {#watch-out-for-5}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et relancez la mise à jour.
- `backup_file` est un nom de fichier, et non un URI. Un nom erroné fait échouer le job d'import, ainsi que l'apply.
- Un import qui échoue avec `password authentication failed` signifie généralement que le mot de passe de la base de données et le secret ont divergé (voir le lab 12, `database_password_length`) ; réexécutez `$SERVICE-db-create`.
- `backup_uri` n'a aucun effet sur ce module : l'import lit uniquement `backup_file`.

#### Rétablir {#revert-5}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---


---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, comprendre ses actions (et ses limites), et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses services associés · observer une vérification au moment du plan sur les options Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build lors d'un push · *(externe)* promouvoir une version de dev vers staging puis prod.
**Temps :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Crée une connexion GitHub Cloud Build v2 et un déclencheur de push. Nécessite `github_repository_url` (vérification au moment du plan) ainsi qu'un token ou un token stocké existant. |
| `github_repository_url` | `""` | Yes | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | Jeton d'accès personnel (PAT) GitHub utilisé pour authentifier Cloud Build auprès du dépôt GitHub. Requis lorsque enable_cicd_trigger est à true. Pour le générer : GitHub Settings → Developer settings → Personal access tokens → Generate new token (classic). Portées requises : repo, admin:repo_hook, workflow, read:user, user:email, read:org. Exclusif avec github_app_installation_id. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application Cloud Build GitHub, utilisé comme alternative à un jeton d'accès personnel pour s'authentifier auprès de GitHub. Pour le trouver : GitHub Settings → Applications → Configure Google Cloud Build → copiez l'ID depuis l'URL (ex. .../installations/12345678). Exclusif avec github_token. Recommandé pour les dépôts au niveau d'une organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `description`, `substitutions`. |
| `enable_cloud_deploy` | `false` | **No** | Fait basculer le pipeline CI/CD de déploiements Cloud Build directs vers un pipeline Google Cloud Deploy géré avec des étapes de promotion définies. Permet une livraison progressive contrôlée avec des approbations facultatives entre les étapes. Lorsqu'il est activé, Cloud Build crée automatiquement une version Cloud Deploy déployée sur dev ; promouvez vers staging et prod via la console Cloud ou la commande 'gcloud deploy releases promote'. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Chaque étape crée une cible Cloud Deploy et un service Cloud Run associé. Les noms d'étapes deviennent des noms de profil Skaffold et doivent être uniques. Définissez require_approval = true pour imposer une validation manuelle avant la promotion. Utilisé uniquement lorsque enable_cloud_deploy est à true. Pipeline par défaut : dev → staging → prod (prod requiert une approbation). Exemple : [&#123; name = "dev", require_approval = false, auto_promote = true }, &#123; name = "prod", require_approval = true }]. La suppression d'une étape de la liste supprime la base de données et les buckets correspondants à cette étape. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien par défaut : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et se configure dans Services_GCP (binauthz_evaluation_mode). |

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

**Mise à jour**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence à la politique Binary Authorization et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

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

Attendez-vous à un déclencheur dont le nom contient votre tenant et le nom de votre application, ainsi qu'à un nouveau build (et une nouvelle révision) pour chaque push sur la branche.

*Vérifié sur `App_CloudRun`, Groupe 8 ; non réexécuté sur Cyclos.*

#### Pour aller plus loin {#explore-further-6}

- **Règles de protection (Guard rails).** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` ainsi que les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien par défaut.** Avec la politique par défaut, `ALWAYS_ALLOW`, toutes les images s'exécutent. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; ceci se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, y compris pour les retours arrière (rollbacks).
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image de la même manière que le chemin direct.
- Le jeton GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont retirés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont été exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql` — ce lab utilise le bucket `gcs-$SERVICE-data` par défaut du module, qui existe toujours et que Cyclos n'utilise pas.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute le job `$SERVICE-custom-sql`, exécutant chaque `.sql` sous le chemin dans l'ordre lexicographique. Nécessite un bucket, un chemin et une base de données (vérifications au moment du plan). |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL à exécuter sur la base de données (sans le préfixe gs://). Le compte de service Cloud Run doit disposer d'un accès en lecture à ce bucket. Requis lorsque enable_custom_sql_scripts a la valeur true. (ex. : 'my-sql-scripts-bucket') |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Tous les fichiers .sql trouvés sous ce préfixe sont exécutés dans l'ordre lexicographique. Nommez les scripts avec des préfixes numériques pour contrôler l'ordre d'exécution (ex. : '001_schema.sql', '002_data.sql'). Requis lorsque enable_custom_sql_scripts a la valeur true. (ex. : 'scripts/init/', 'migrations/v2/') |
| `custom_sql_scripts_use_root` | `false` | Oui | `true` s'exécute en tant qu'utilisateur racine (root) de l'instance au lieu de l'utilisateur de l'application. |

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre échoue clairement :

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

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Attendez-vous à `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`.

*Vérifié sur `App_CloudRun`, Groupe 9 ; non réexécuté sur Cyclos.*

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-grant.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et relancez avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur racine. (Sur Cyclos, `pg_trgm` existe déjà — `db-init` l'a créé en tant que superutilisateur.)
- N'écrivez jamais directement dans les tables de Cyclos de cette façon ; Cyclos gère son propre schéma et le met à jour lui-même.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait rien silencieusement).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec des privilèges globaux à l'échelle de l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites un apply. Supprimez les fichiers préparés : `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. La table `lab_order` reste dans la base de données ; Cyclos l'ignore.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Cyclos derrière un équilibreur de charge HTTPS mondial doté d'un pare-feu d'application Web,
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder à
Cyclos sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · activer le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert
mondiale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration
externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une règle de sécurité de pare-feu d'application Web (WAF) Cloud Armor placée devant un équilibreur de charge HTTPS mondial. Offre une protection contre les menaces du Top 10 de l'OWASP, une atténuation des attaques DDoS et des contrôles de listes d'autorisation/de blocage d'adresses IP. Lorsqu'elle est activée, configurez application_domains avec vos noms de domaine personnalisés. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées à contourner certaines restrictions réseau pour l'accès administratif. À utiliser pour autoriser des plages IP de bureaux ou de VPN pour un accès direct au service Cloud Run ou à Cloud SQL. (ex. : ['203.0.113.0/24', '198.51.100.0/24']) |
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Le module provisionne des certificats SSL gérés par Google pour chaque domaine. Le DNS doit être configuré pour pointer vers l'adresse IP de l'équilibreur de charge avant que les certificats ne puissent être provisionnés. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. (ex. : ['app.example.com', 'www.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial pour mettre en cache les ressources statiques et les réponses d'API sur les nœuds de périphérie de Google. Réduit la latence pour les utilisateurs finaux et déleste le trafic du service Cloud Run. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry pour ce déploiement. Agit comme un filet de sécurité — les images au-delà de ce nombre peuvent être supprimées par d'autres règles de nettoyage, mais ne sont pas supprimées indépendamment. S'applique uniquement au dépôt créé en mode intégré (inline) et cible les images de ce déploiement par nom de paquet. Définissez la valeur sur 0 pour désactiver la protection de rétention. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Si cette valeur est true, supprime automatiquement les images de conteneur sans balise (couches orphelines et artéfacts de build intermédiaires) du dépôt Artifact Registry créé en mode intégré (inline). N'affecte que les images associées au nom d'application de ce déploiement — les autres images du même dépôt ne sont pas touchées. (ex. : true) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement de socle (Foundation), Services_GCP fournit un dépôt Artifact Registry PARTAGÉ et gère sa propre règle de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la règle du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées du dépôt Artifact Registry créé en mode intégré (inline). Les images comprises dans la limite max_images_to_retain sont toujours conservées quel que soit leur âge. N'affecte que les images associées au nom d'application de ce déploiement — les autres images du même dépôt ne sont pas touchées. Définissez la valeur sur 0 pour désactiver la suppression basée sur l'âge. (ex. : 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement de socle (Foundation), Services_GCP fournit un dépôt Artifact Registry PARTAGÉ et gère sa propre règle de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la règle du dépôt à la valeur de 30 jours de Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, table de routage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant (ingress) sur le service. L'apply prend 5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes supplémentaires.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Cyclos through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` a la valeur `True`, les règles
comprennent votre plage administrative, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un blocage basé sur le débit, et les deux URLs de sonde renvoient **403**.

*Vérifié sur `Odoo_CloudRun`, Groupe 10 ; non réexécuté sur Cyclos.*

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `cyclos.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["cyclos.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/api" | grep -i location`.
- Vérifiez le comportement du CDN sur une ressource statique servie par Cyclos (trouvez-la dans les outils de développement du navigateur) avec
  `curl -sI "https://$LB_HOST/<asset-path>" | grep -i -E "age|cache"` lors de requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles du WAF mettent environ 5 à 10 minutes à se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Une fois Cloud Armor activé, connectez-vous via le nom d'hôte de l'équilibreur de charge, et non via l'URL fermée `run.app`.
- Vérifiez que les liens générés par Cyclos (par exemple dans les e-mails) utilisent le nouveau nom d'hôte ; la
  configuration propre de Cyclos peut contenir une URL racine que vous devez modifier au sein même de Cyclos (non testé).
- L'application mobile de Cyclos et les clients API qui appellent l'URL `run.app` cessent de fonctionner lorsque le trafic entrant (ingress) est fermé ; pointez-les vers le nom d'hôte de l'équilibreur de charge.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- Ne combinez pas CDN et IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière supprime l'équilibreur de charge, la règle, le certificat et l'adresse IP, et rétablit le trafic entrant (ingress) à votre
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter un bucket et un point de montage GCS Fuse, prouver qu'un fichier écrit dans le point de montage survit à une nouvelle révision et vérifier où Cyclos stocke ses fichiers importés.

**Vous allez :** ajouter un bucket et un point de montage GCS Fuse · effectuer une opération d'écriture, redémarrage et lecture dessus · importer un fichier dans Cyclos et le rechercher dans le bucket de stockage.
**Temps :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test de référence.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Commutateur principal pour `storage_buckets`. |
| `storage_buckets` | voir `variables.tf` | **Non** | Liste des buckets GCS à provisionner pour l'application. Chaque entrée définit un bucket avec un suffixe de nom (ajouté au nom du projet et de l'application), une classe de stockage, le versionnage, des règles de cycle de vie et des contrôles d'accès. Utilisé uniquement lorsque create_cloud_storage est défini sur true. Exemple : [&#123; name_suffix = "data", location = "US", storage_class = "STANDARD", force_destroy = true, versioning_enabled = false, public_access_prevention = "enforced" }]. |
| `enable_nfs` | `false` | **Non** | Détermine si l'infrastructure NFS est provisionnée. Remarque : l'application Cyclos elle-même a toujours NFS désactivé — enable_nfs est codé en dur à false dans la configuration de l'application, quelle que soit cette valeur, de sorte que le conteneur Cyclos ne montera jamais NFS. Définissez cette valeur sur true uniquement si vous avez besoin d'un serveur NFS provisionné pour d'autres jobs partageant le même espace de noms (par ex., false). |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Cyclos utilise GCS par défaut ; ce chemin n'est utilisé que lorsque enable_nfs est défini sur true. Le répertoire monté fournit un stockage persistant partagé accessible entre les instances de conteneur (par ex., '/mnt/nfs'). |
| `nfs_instance_name` | `""` | **Non** | Cible une machine virtuelle NFS spécifique au lieu d'utiliser la découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une machine virtuelle NFS intégrée (inline) (mode autonome uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **Non** | Montages GCS Fuse : `name`, `bucket_name`, `mount_path`, `readonly`, `mount_options`. Un champ `bucket_name` vide se résout vers l'entrée `storage_buckets` dont le champ `name_suffix` correspond au volume `name`. Nécessite `gen2`. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée le trousseau de clés CMEK/`storage-key` du projet s'il est absent et accorde au compte de service les droits de chiffrement/déchiffrement sur celui-ci. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé KMS pour Artifact Registry et l'accorde à l'identité de service du registre. **[Externe]** dans le sens où cela modifie l'état KMS du projet. |

**Où Cyclos stocke ses données.** Les comptes, les utilisateurs et les transactions se trouvent dans PostgreSQL. Pour les fichiers importés, la configuration de Cyclos définit `cyclos.storedFileContentManager = gcs` et nomme le bucket `gcs-$SERVICE-storage`, que ce module crée ; le fait que l'image standard lise ces deux variables n'a pas été vérifié lors de la référence (l'étape d'exploration ci-dessous le vérifie). `gcs-$SERVICE-data` est l'entrée `storage_buckets` par défaut et Cyclos ne l'utilise pas.

**`enable_nfs`.** Sa description indique que NFS est *"codé en dur à false … quelle que soit cette valeur"*. Ce n'est pas ce que fait le code : la configuration de Cyclos le désactive bien, mais le socle fait primer cette variable lorsqu'elle est définie, de sorte que `enable_nfs = true` monte le partage sur le conteneur Cyclos à `nfs_mount_path`. Cyclos n'en a pas besoin. `nfs_instance_name` et `nfs_instance_base_name` choisissent ce serveur NFS (une machine virtuelle existante par son nom, ou le nom de base d'une machine à créer lorsqu'aucune n'est trouvée) ; ne modifiez ni l'un ni l'autre sur un socle `Services_GCP`.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

Le bucket `storage` propre au module provient de la configuration de Cyclos et non de cette liste, il conserve donc la valeur que vous transmettez ici.

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# expect gcs-$SERVICE-data, gcs-$SERVICE-media, gcs-$SERVICE-storage and gcs-$SERVICE-backups
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /mnt/gcs-media (and no /cloudsql: this module uses TCP)
```

**Écriture, redémarrage et lecture.** Écrivez un objet dans le bucket, forcez une nouvelle révision et confirmez que l'objet est toujours présent :

```bash
echo "lab file $(date -u)" | gcloud storage cp - "gs://gcs-$SERVICE-media/lab.txt"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-media/lab.txt"     # the same text
```

Le point de montage est le bucket, de sorte que le contenu survit à chaque révision. (La **Mise à jour** suivante supprime à nouveau la variable `LAB_RESTART` ; c'est sans conséquence.)

*Vérifié sur `Odoo_CloudRun`, Groupe 11 ; non réexécuté sur Cyclos.*

#### Pour aller plus loin {#explore-further-9}

- **Où vont les fichiers importés dans Cyclos ?** Connectez-vous à Cyclos, importez une image de profil, puis exécutez `gcloud storage ls -r "gs://gcs-$SERVICE-storage/"`. La présence d'objets signifie que Cyclos a pris en compte le paramètre `gcs`. Un bucket vide signifie que le fichier a été envoyé dans la base de données à la place (comportement par défaut de Cyclos), ce qui est également durable — mais le bucket reste alors inutilisé.
- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- La suppression d'une entrée de `storage_buckets` (y compris l'élément par défaut `data`) supprime ce bucket et son contenu (`force_destroy` a pour valeur par défaut true). La transmission de la liste **remplace** la valeur par défaut ; veillez donc à redéfinir `data` si vous l'utilisez.
- La suppression du déploiement supprime `gcs-$SERVICE-storage` ainsi que tous les fichiers Cyclos qu'il contient.

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data", location = "" }]
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` et le point de montage supplémentaire.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver l'identité de la base de données de l'application et faire pivoter son mot de passe automatiquement sans perturber l'application.

**Vous allez :** confirmer quelles variables nomment réellement la base de données · activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Temps :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `db_name` | `"cyclos"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. Injecté dans l'application Cyclos en tant que variable d'environnement DB_NAME. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (par ex., 'cyclos', 'cyclos_prod') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"cyclos"` | Oui | Nom d'utilisateur de la base de données créé pour l'application Cyclos. Injecté dans l'application en tant que variable d'environnement DB_USER. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (par ex., 'cyclos', 'cyclos_svc') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré (16–64). La modifier sur un déploiement en cours d'exécution interrompt la connexion à la base de données — voir la section *Points d'attention*. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation de mot de passe de base de données à l'aide de Cloud Run et d'Eventarc. Lorsqu'il est activé, le mot de passe de la base de données est renouvelé selon la planification définie par secret_rotation_period, et la nouvelle valeur est propagée à l'application via Secret Manager. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation de mot de passe de base de données avant de redémarrer le service Cloud Run pour qu'il prenne en compte la nouvelle valeur du secret. Permet à la réplication de Secret Manager de se terminer avant que l'application ne se reconnecte (par ex., 90). |

#### Étape 1 — Configurer {#step-1--configure-10}

**`db_name` et `db_user` ne nomment pas la base de données.** Leurs descriptions indiquent qu'elles sont injectées sous les noms `DB_NAME` et `DB_USER`, mais le socle nomme toujours la base de données et l'utilisateur d'après le service (`$SERVICE`, tirets convertis en underscores), comme l'a montré la Tâche 2. Ce module ne propose pas non plus les paramètres d'alias `*_env_var_name` : l'image Cyclos standard lit déjà les noms standard `DB_HOST`, `DB_NAME`, `DB_USER` et `DB_PASSWORD`.

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Ajoute le job de rotation, le service de répartition, le déclencheur Eventarc et un compte de service de rotation dédié (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
# Cyclos's connection: the private IP over TCP (no socket on this module)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_NAME|DB_USER"
```

Faites maintenant pivoter le mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api"     # 200
```

Attendez-vous à `=== Rotation complete. New=… Old=… ===` et à une nouvelle version `ENABLED`, l'ancienne étant `DISABLED` (conservée pour le retour arrière). Cyclos lit `DB_PASSWORD` au démarrage, de sorte que l'instance en cours d'exécution conserve ses connexions ouvertes ; pour prouver qu'une *nouvelle* instance utilise le nouveau mot de passe, forcez-en une : appliquez une **Mise à jour** avec une modification inoffensive (par ex., `environment_variables = { ROTATION_CHECK = "1" }`), puis vérifiez à nouveau `/api` et recherchez `Connecting to database` sans erreur d'authentification dans les logs.

La rotation s'exécute également selon sa propre planification : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

*Vérifié sur `App_CloudRun`, Groupe 12 ; non réexécuté sur Cyclos.*

#### Pour aller plus loin {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`) et `DB_NAME` reste inchangé. Le fait qu'une description indique qu'une variable est injectée ne prouve pas qu'elle est consommée.
- Le **socket Cloud SQL** est désactivé à dessein ici (`enable_cloudsql_volume = false`, Groupe 4) : le pilote JDBC de Cyclos se connecte via TCP. Laissez-le désactivé.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager et détruit l'ancienne version alors que la base de données conserve l'ancien mot de passe. Pour récupérer, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- `database_type` ne figure pas sur le formulaire de ce module (Groupe 0) et n'est pas transmis au socle : Cyclos utilise toujours PostgreSQL 15, défini par la configuration de Cyclos. Les options listées (`MYSQL`, `NONE`) n'ont aucun effet.
- La rotation modifie simultanément le mot de passe dans la base de données et le secret ; réexécuter `db-init` (`gcloud run jobs execute "$SERVICE-db-init" …`) réinitialise également le mot de passe du rôle à partir du secret actuel, ce qui constitue la procédure de récupération en cas de divergence.
- Lors du diagnostic d'un échec de connexion, une ligne `pg_hba.conf … no encryption` sous `password authentication failed` correspond à la nouvelle tentative sans SSL de psql, et non à un défaut TLS — corrigez les identifiants.

#### Rétablir {#revert-10}

Définissez `enable_auto_password_rotation = false` (ainsi que `db_name = "cyclos"` si vous l'avez modifié), puis appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte de service de rotation sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajoutez vos propres jobs ponctuels et périodiques autour de Cyclos aux côtés du
> job intégré `db-init` du module.

**Vous allez :** enchaîner votre propre job après le job intégré `db-init` · ajouter un job nocturne · exécuter le
job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois pendant ou après le déploiement pour initialiser l'application. Les cas d'usage courants incluent les migrations de schéma de base de données, le chargement de données initiales et la compilation d'actifs. Chaque job s'exécute séquentiellement dans l'ordre indiqué, sauf si depends_on_jobs est spécifié. Définissez execute_on_apply = true pour exécuter le job à chaque apply Terraform. Exemple : [&#123; name = "db-migrate", image = "cyclos/cyclos:4.16.17", command = ["/init.sh"], execute_on_apply = true }]. |
| `cron_jobs` | `[]` | Oui | Liste de tâches planifiées périodiques déployées sous forme de jobs Cloud Run déclenchés par Cloud Scheduler. Chaque entrée définit le conteneur du job, le calendrier au format cron, les limites de ressources et les montages de volumes NFS ou GCS optionnels. Définissez paused = true pour désactiver un job sans le supprimer. Exemple : [&#123; name = "nightly-report", schedule = "0 1 * * *", image = "cyclos/cyclos:4.16.17", command = ["/report.sh"] }]. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # optional, replaces the built-in job of this name: Cyclos's role, database and extensions
    name = "db-init", description = "Create Cyclos database user and grant permissions"
    image = "postgres:15-alpine", script_path = "../Cyclos_Common/scripts/db-init.sh"
    execute_on_apply = true
    secret_env_vars = { DB_PASSWORD = "DB_PASSWORD", ROOT_PASSWORD = "ROOT_PASSWORD" }
    cpu_limit = "1000m", memory_limit = "512Mi", timeout_seconds = 300, max_retries = 2
  },
  { # your job, chained after db-init
    name = "lab-marker", description = "Prove ordering"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["echo 'lab init job ran after db-init' && date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "lab-heartbeat", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["echo heartbeat && date -u"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

`script_path` est relatif au répertoire du socle, d'où `../Cyclos_Common/…`.

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-lab-heartbeat` ainsi que le déclencheur du planificateur, et exécute la
chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran after db-init"

gcloud scheduler jobs describe "$SERVICE-lab-heartbeat-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-lab-heartbeat-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-heartbeat\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # heartbeat + a timestamp
```

Attendu : chaque job d'initialisation a réussi dans l'ordre de la chaîne (`lab-marker` se termine après `db-init`), le
planificateur est `ENABLED` avec votre expression cron, et l'exécution manuelle enregistre le battement de cœur (heartbeat).

*Vérifié le `Odoo_CloudRun`, Groupe 13 ; non réexécuté sur Cyclos.*

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et réappliquez : le job du planificateur devient `PAUSED`.
- Lisez le log `db-init` : `Creating PostgreSQL extensions...` et `User and database setup
  complete`. Il est sans danger de le relancer — il utilise `IF NOT EXISTS` et réinitialise le mot de passe du rôle à partir
  du secret.

#### Points de vigilance {#watch-out-for-11}

- Les jobs que vous transmettez dans `initialization_jobs` s'exécutent en parallèle de `db-init` ; un job nommé `db-init` **remplace**
  celui intégré, il doit donc créer le même rôle, la même base de données et les mêmes extensions.
- Les jobs d'initialisation n'exécutent pas le point d'entrée de l'image Cyclos ; ce sont de simples conteneurs avec votre commande.
- Les Cloud Run Jobs nécessitent au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.
- Cyclos exécute son propre travail planifié (par exemple ses nettoyages périodiques et ses tâches récurrentes)
  à l'intérieur du processus du serveur. Vous n'avez pas besoin d'un job cron pour cela.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Le paramètre par défaut du module `db-init` revient ; vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajustez les sondes de Cyclos sans casser sa trajectoire de mise à jour, obtenez un test de disponibilité qui
> vous alerte par bip, et ajoutez votre propre alerte sur métrique.

**Vous allez :** inspecter et ajuster les sondes en direct · créer un test de disponibilité sur `/api` · ajouter une
alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité) · **Prérequis :** `min_instance_count >= 1`
(par défaut) pour le test de disponibilité, et `support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup) Cloud Run, qui détermine quand le conteneur Cyclos est prêt à recevoir du trafic après son démarrage. Doit utiliser le type TCP (et non HTTP) : Cyclos verrouille exclusivement la base de données au démarrage, de sorte que lors d'une mise à jour continue (rolling update), la nouvelle instance ne peut pas initialiser son contexte Spring tant que l'ancienne instance détient toujours le verrou. Une sonde HTTP sur /api ne passerait jamais, créant un interblocage (deadlock). TCP réussit dès que Tomcat écoute (~32 s), permettant au trafic de basculer vers la nouvelle révision, ce qui déclenche SIGTERM sur l'ancienne instance et libère le verrou. La sonde de vivacité détecte alors le contexte Spring non initialisé et redémarre le conteneur pour un démarrage propre. Exemple : &#123; enabled = true, type = "TCP", path = "/api", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 20, failure_threshold = 15 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run, qui vérifie périodiquement si le conteneur Cyclos en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. Le chemin '/api' est utilisé car il reflète la disponibilité (readiness) de l'application Cyclos. Lorsque la sonde de démarrage utilise TCP (voir ci-dessus), un contexte Spring défaillant sera détecté ici et déclenchera un redémarrage du conteneur. Exemple : &#123; enabled = true, type = "HTTP", path = "/api", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring qui envoie périodiquement des requêtes HTTP à l'application Cyclos depuis plusieurs emplacements mondiaux. Déclenche une alerte si le point de terminaison devient injoignable. Les valeurs check_interval et timeout doivent être spécifiées en secondes avec un suffixe 's'. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Politiques d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Sur ce module `startup_probe` et `liveness_probe` sont actifs.** Le socle lit les deux
sondes à partir de la configuration de Cyclos, et ce wrapper construit cette configuration à partir de ces deux
variables.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
uptime_check_config = { enabled = true, path = "/api", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "cyclos-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api"
  initial_delay_seconds = 120, timeout_seconds = 10, period_seconds = 60, failure_threshold = 3
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre politique d'alerte,
et déploie une nouvelle révision pour la modification de la sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : une sonde de démarrage `tcpSocket`, une sonde de vivacité `httpGet` sur `/api` avec
`periodSeconds: 60` ; un test de disponibilité `$SERVICE-uptime-check` sur `/api` ciblant l'hôte du service
(ou le nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une politique `$SERVICE-cyclos-request-volume`.

*Vérifié le `Odoo_CloudRun`, Groupe 14 ; non réexécuté sur Cyclos.*

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` (Lab 4) et réappliquez : le test de disponibilité est supprimé. C'est
  délibéré — un test ciblant un service à mise à l'échelle à zéro (scale-to-zero) signale soit qu'il est hors service pendant qu'il dort, soit le maintient chaud et le facture silencieusement comme toujours actif (always-on).

#### Points de vigilance {#watch-out-for-12}

- **Conservez la sonde de démarrage sur TCP.** Sa description l'explique : lors d'une mise à jour, la nouvelle
  instance ne peut pas terminer son démarrage tant que l'ancienne détient le verrou de base de données de Cyclos, de sorte qu'une sonde de démarrage HTTP sur `/api` ne passerait jamais et le déploiement se bloquerait. L'exécution du 10-09-2026 a mesuré un démarrage à froid d'environ 43 secondes par rapport au budget TCP par défaut de 360 secondes.
- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
- qu'un test externe échouerait indéfiniment alors que le service est sain.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api"
  initial_delay_seconds = 120, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3
}
```

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit détaillés et demander un périmètre VPC-SC tout en vérifiant honnêtement s'il a été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Temps :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. Les journaux d'audit ne nécessitent rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. Lorsqu'il est défini sur vrai (true), l'accès aux API GCP est restreint aux requêtes provenant de l'intérieur du périmètre VPC-SC configuré, ce qui empêche l'exfiltration de données. Nécessite un périmètre VPC-SC existant dans le projet. |
| `vpc_cidr_ranges` | `[]` | Oui | CIDR pour le niveau d'accès réseau ; vide = découverte des sous-réseaux du VPC. |
| `vpc_sc_dry_run` | `true` | Oui | Enregistre les violations sans bloquer. Conservez `true` jusqu'à ce que les journaux soient propres. |
| `organization_id` | `""` | Oui | ID d'organisation numérique ; requis pour les projets imbriqués dans un dossier. |
| `enable_audit_logging` | `false` | **Non** | Active les Cloud Audit Logs détaillés pour tous les services GCP pris en charge dans le projet. Capture les événements DATA_READ, DATA_WRITE et ADMIN_READ en plus de l'événement ADMIN_WRITE par défaut. Recommandé pour les environnements sensibles en matière de conformité. Augmente le volume des journaux et les coûts de stockage Cloud Logging associés. |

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

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **bien que vous ayez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement passé, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

S'il existe un périmètre en mode simulation (dry-run), lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

*Vérifié le `App_CloudRun`, Groupe 22 ; non re-exécuté sur Cyclos.*

#### Pour aller plus loin {#explore-further-13}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et recherchez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe qu'avec les journaux d'audit activés.

#### Points de vigilance {#watch-out-for-13}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer les administrateurs hors de la console.

#### Rétablir {#revert-13}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la révision saine la plus récente) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les entrées d'instances min/max et en cliquant sur **Update** sur la page de détails du déploiement —
   le module gère la spécification du service, la mise à l'échelle constitue donc une modification de configuration et non une
   modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le lab 4.

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page de détails du déploiement ; une nouvelle image est construite et une nouvelle révision est déployée. Voir le lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancer un job de base de données** lorsque les identifiants et la base de données divergent (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` sont également relancés à chaque **Update**.

6. **Effectuer une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (lab 7).

7. **Ouvrir une session de base de données** pour inspection ou maintenance. L'instance partagée n'utilise généralement que des adresses IP privées, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE` avec des traits d'union remplacés par des underscores, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une adresse IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Surveiller les quotas régionaux.** Un service always-on (toujours actif) consomme du quota de CPU Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui fixe définitivement le service à zéro instance tout en continuant à signaler `Ready`.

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

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre
   de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) ainsi que l'utilisation du processeur
   et de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (lab 14) ; confirmez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

3. **Piste d'audit** — avec `enable_audit_logging = true` (lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de
diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision malsaine / le service ne répond pas :** inspectez la dernière révision et ses
  journaux pour y détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. Un mauvais `container_port` ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreur 404 sans journaux de conteneur :** lisez le titre de la page (lab 5) — erreur 404 de l'application, erreur 404 de Google (`run.invoker` manquant ou chemin géré par le frontal comme `/healthz`) ou erreur 404 de l'entrée (ingress) (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Erreur 200 mais l'application est cassée :** `/` peut renvoyer le squelette de page de Cyclos alors que le côté serveur est en échec — vérifiez `/api`, qui nécessite que l'application ait démarré.
- **Erreur 401 sur chaque page sauf `/api` :** Cyclos n'est pas encore configuré ; saisissez le nom d'utilisateur `setup` et le mot de passe de configuration (tâche 2). Un test de disponibilité sur `/` échouera jusque-là.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation est terminé. `password authentication failed` après un apply ayant modifié `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. La ligne `pg_hba.conf … no encryption` qui suit est une nouvelle tentative sans SSL de psql, et non un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Un job nommé `db-init` dans `initialization_jobs` remplace la configuration intégrée de la base de données.
- **Échec du test de disponibilité sur un service sain :** il sonde `/healthz` via le frontal ; utilisez `/api` (lab 14). Aucun test de disponibilité du tout : le service passe à zéro instance.
- **Données manquantes après un redémarrage :** prouvez où l'application écrit grâce à une opération écriture-redémarrage-lecture (lab 11) — un point de montage sur le mauvais chemin a l'air correct mais reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (lab 10).
- **Échec du plan sur IAP, le périmètre ou une combinaison de fonctionnalités :** lisez le message — ces gardes-fous se déclenchent avant que quoi que ce soit ne soit modifié (labs 5, 2, 10).
- **Échec de la construction ou de la mise en miroir d'image :** consultez l'historique de Cloud Build pour voir le journal
  du build en échec sous Cloud Build → History.
- **Erreurs 403 / de permission :** vérifiez les rôles IAM du compte de service d'exécution et
  assurez-vous que tous les secrets référencés existent dans Secret Manager. Si un périmètre est actif, toute identité extérieure à `fence_administrators` se verra refuser l'accès par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid :** le quota de processeur Cloud Run régional est épuisé par les services always-on ; réduisez la voilure des autres services avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges
spécifiques à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete** [Supprimer]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** [Supprimer]) : cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser des éléments que le module ne possède pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies dans le bucket partent avec le bucket) | supprimer localement |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans conséquence |
| Lab 10 | Enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 2 | Un rôle supplémentaire accordé au compte `cloudrun-sa-…` **partagé** | `gcloud projects remove-iam-policy-binding` |
| Lab 8 | Attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagé ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP serverless du service — attendez 20 à 30 minutes et relancez **Delete** [Supprimer].

---

### Notes propres à Cyclos pour les tâches 3 à 6 {#cyclos-specific-notes-for-tasks-36}

- **Conserver une seule instance.** N'augmentez pas `max_instance_count` et ne répartissez pas le trafic entre les révisions (Lab 4) : le verrouillage de la base de données au démarrage de Cyclos ne permet qu'à une seule instance de terminer son démarrage.
- **Mise à niveau de Cyclos.** Définissez `application_version` sur un tag `cyclos/cyclos` plus récent (Lab 3). Cyclos met à niveau sa base de données lors du premier démarrage de la nouvelle version. Effectuez d'abord une sauvegarde (Lab 7) ; faire un retour arrière sur la révision n'annule pas la mise à niveau.
- **La révision ne devient jamais saine après une mise à jour.** Lisez les logs de la révision. Une nouvelle révision dont le conteneur est redémarré par la sonde de vivacité `/api` peu après le démarrage correspond généralement au transfert du verrou de base de données (Lab 14) et se stabilise une fois que l'ancienne instance s'est arrêtée. Une ligne `password authentication failed` signifie que le secret et la base de données ont divergé : réexécutez `$SERVICE-db-init`. Une erreur concernant une extension manquante signifie que `db-init` ne s'est pas exécuté — vérifiez ses exécutions.
- **Licence.** La configuration de Cyclos nécessite un compte sur le serveur de licences Cyclos ; le module ne dispose d'aucun paramètre pour cela.
- **Suppression.** La suppression du déploiement supprime la base de données Cyclos — tous les utilisateurs, comptes et transactions — ainsi que `gcs-$SERVICE-storage`. Effectuez d'abord un export (Lab 7) et copiez le bucket si vous pensez avoir besoin des données.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

**Non transmises au socle par ce module, et donc inertes ici** quel que soit le tableau ci-dessous :
`database_type`, `postgres_extensions`, `enable_redis` (le wrapper force Redis à l'arrêt), `redis_host`,
`redis_port`, `redis_auth`, `additional_services`, `additional_containers`,
`application_database_name` et `application_database_user`.

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface. Ne pas modifier, sauf en cas de personnalisation du module. (par ex., "Cyclos: Deploy Cyclos Banking System on Google Cloud Run with managed PostgreSQL, secure networking, automated initialization, and serverless scaling.") |
| `module_documentation` | voir `variables.tf` | **Non** | URL pointant vers la documentation externe de ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. (par ex., 'https://docs.radmodules.dev/docs/modules/Cyclos_CloudRun') |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. (par ex., ['Services_GCP']) |
| `requires_services` | voir `variables.tf` | **Non** | Map explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette map (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés correspondent 1:1 aux noms de variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que reçoit chaque déploiement automatisé ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée devrait demander d'elle-même. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. (par ex., ["Cloud Run", "Cloud SQL (PostgreSQL 15)", "Artifact Registry"]) |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. (par ex., 100) |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si vrai, les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez à vrai pour qu'il soit listé publiquement dans le catalogue ; faux le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est vraie, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Entrez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Entrez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. Remplacez cette valeur par un compte de service propre au projet pour les déploiements en production. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service à emprunter (impersonation) lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir d'images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécutable Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécutable. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Les révisions plus anciennes dépassant cette limite sont automatiquement supprimées. Les révisions desservant activement du trafic ne sont jamais supprimées. Définissez à 0 pour désactiver le nettoyage. (par ex., 7) Non référencé — la configuration de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour un verrouillage complet. Utilisé uniquement lorsque enable_binary_authorization est vrai et que Services_GCP n'a pas préconfiguré la politique. Non référencé — la configuration de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod) ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service Cloud Run ne peut pas transporter, par ex. un MongoDB auquel l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (ingress) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à l'emplacement nfs_mount_path, par ex. pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Oui | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous le nom `<NAME>_URL` (ou `output_env_var_name`). L'entrée (ingress) par défaut est strictement interne. |
| `application_database_name` | `"crappdb"` | Oui | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les traits d'union sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Oui | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Oui | Nom lisible par l'homme pour l'interface de la plateforme et les tableaux de bord. |
| `backup_file` | `"backup.sql"` | **Non** | Un simple **nom de fichier** — le module construit `gs://gcs-$SERVICE-backups/<file>` lui-même. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire (`cpu_request`, `mem_request` facultatifs). |
| `database_type` | `"POSTGRES"` | **Non** | `POSTGRES`, `MYSQL` (et variantes épinglées) ou `NONE`. Avec `Services_GCP`, seuls une base de données et un utilisateur sont créés à l'intérieur de l'instance partagée de ce moteur. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Idem ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `enable_redis` | `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans authentification) `REDIS_URL`. En l'absence de `redis_host`, l'hôte est la VM NFS (qui exécute Redis). |
| `health_check_config` | voir `variables.tf` | Oui | Sonde de vivacité ; redémarre le conteneur après `failure_threshold` (3) échecs toutes les `period_seconds` (30) secondes. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données termine son exécution avant d'annuler. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se figer jusqu'à l'expiration du délai global du build. Définissez cette valeur au moins sur le produit du délai d'expiration de la tâche du job par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID de secret Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks post-installation écrivent des valeurs dans SM. Laissez vide en cas de déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité du plugin pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lorsqu'il est appelé depuis un module wrapper, et non directement de cette variable. La configuration de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet. |
| `network_name` | `""` | Oui | VPC auquel se rattacher ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lorsqu'il est appelé depuis un module wrapper, et non directement de cette variable. La configuration de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau primaire du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `redis_auth` | `""` | Yes | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec l'authentification activée (AUTH enabled), définissez ceci sur la chaîne d'authentification de l'instance. Masqué dans les plans et les logs, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à cet état. La définition d'une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc la construire lui-même en y intégrant le mot de passe. |
| `redis_host` | `""` | Oui | Hôte Redis explicite (par ex. une IP Memorystore). Memorystore n'est jamais découvert automatiquement. |
| `redis_port` | `"6379"` | Oui | Injecté sous le nom `REDIS_PORT`. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |
| `startup_probe_config` | voir `variables.tf` | Oui | Porte d'entrée (gate) avant qu'une instance ne reçoive du trafic. Champs : `type` (HTTP/TCP), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (10). |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Cyclos sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et suivre la nouvelle image et la révision qu'elle produit |
| Lab 4 — Runtime et mise à l'échelle | Dimensionner le processeur et la mémoire de Cyclos, choisir entre une instance chaude et la mise à l'échelle à zéro, et comprendre pourquoi Cyclos doit rester à une seule instance |
| Lab 5 — Ingrédients, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app` et placer une authentification Google devant Cyclos |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et depuis Secret Manager, observer le déplacement automatique d'une variable nommée d'après un secret vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en lancer une à la demande et découvrir comment fonctionne une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer Cyclos derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Ajouter un bucket et un point de montage GCS Fuse, prouver qu'un fichier survit à une nouvelle révision et vérifier où Cyclos conserve les imports |
| Lab 12 — Backend de base de données | Trouver la base de données et les identifiants de l'application, et exécuter de bout en bout une rotation automatique de mot de passe |
| Lab 13 — Jobs et tâches planifiées | Ajouter votre propre job d'initialisation chaîné après le `db-init` de Cyclos, ainsi qu'un job planifié |
| Lab 14 — Observabilité et santé | Ajuster les sondes de Cyclos sans perturber les mises à jour, créer un test de disponibilité et une politique d'alerte personnalisée |
| Lab 22 — VPC Service Controls et journalisation d'audit | Activer la journalisation d'audit détaillée et tenter d'établir un périmètre VPC-SC, en vérifiant s'il a réellement été créé |
