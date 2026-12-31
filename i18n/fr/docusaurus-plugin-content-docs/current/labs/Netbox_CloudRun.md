---
title: "NetBox sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez NetBox sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Netbox_CloudRun.md @ ce7fdd13 sha256:9720befe8980 -->

# NetBox sur Cloud Run — Guide de lab {#netbox-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Netbox_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 40 à 50 minutes, dont une grande partie d'attente pour le premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 7 à 8 heures.

NetBox est la source de vérité open-source pour le réseau et l'infrastructure : gestion des adresses IP (IPAM), disposition des centres de données et des baies, équipements, câbles, circuits et virtualisation, avec une API REST et GraphQL. Le module **NetBox sur Cloud Run** le déploie en tant que service Cloud Run v2 (gen2), adossé à Cloud SQL pour PostgreSQL 15 via le socket Cloud SQL. Il s'agit d'une fine surcouche. Les éléments spécifiques à NetBox proviennent de la configuration partagée de l'application NetBox : une image personnalisée construite `FROM netboxcommunity/netbox` avec un script de démarrage qui sélectionne le mode SSL PostgreSQL pour la connexion qui lui a été attribuée, exécute le point d'entrée de l'image (migrations de base de données et superutilisateur), démarre le worker d'arrière-plan de NetBox (`rqworker --with-scheduler`) dans le même conteneur, puis lance le serveur web sur le port 8080 ; le job `db-init` qui crée le rôle et la base de données ; et deux secrets générés, le `SECRET_KEY` Django et le mot de passe du superutilisateur initial. Les images et pièces jointes importées vont dans un bucket Cloud Storage, `media`, monté avec GCS Fuse sur `/etc/netbox/media`, le répertoire média de NetBox. Redis (file d'attente de tâches dans la base de données 0, cache dans la base de données 1) est celui situé sur le serveur NFS partagé. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du module socle App_CloudRun.

La configuration de base passe à zéro lorsqu'elle est inactive et ne facture le processeur que pendant le traitement d'une requête. Le worker d'arrière-plan s'exécute dans la même instance, de sorte que le travail en arrière-plan (webhooks, scripts, rapports, jobs planifiés) attend qu'une requête réveille une instance ; le lab 4 présente ce compromis.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de modélisation de NetBox. C'est plusieurs labs en un : tout le monde déploie et vérifie une base, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 à 2).** Déployez une base avec les valeurs par défaut et vérifiez-la, y compris la première connexion en tant que superutilisateur généré. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalité.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun énonce son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observation, dépannage, suppression (tâches 3 à 6).**

### Ce qui a été testé, et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer NetBox avec les valeurs par défaut, se connecter en tant que superutilisateur généré et trouver chaque ressource créée | 30–40 min | Base | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter NetBox sous son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Cloison uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Modifier le nom d'affichage et la description, et voir ce que `application_version` modifie ou non dans ce module | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU/la mémoire, maintenir le worker d'arrière-plan de NetBox en cours d'exécution, éliminer les démarrages à froid et répartir le trafic entre les révisions | 30–40 min | Oui (instance toujours active) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google en amont de NetBox | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et dans Secret Manager, observer le déplacement automatique d'une variable nommée avec un identifiant vers Secret Manager, et ajouter des libellés/annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en lancer une à la demande et voir quel fichier une restauration lit | 20–30 min | Faible | Un dump de votre choix à restaurer (optionnel) |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application | 20–30 min | Non | Importer deux fichiers `.sql` (illustrés) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF et un CDN en amont de NetBox, et faire fonctionner la connexion sur le nouveau nom d'hôte | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS sous votre contrôle |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Trouver le point de montage média de NetBox, ajouter un bucket et un second montage GCS Fuse sans le perdre, et prouver qu'un import survit à une nouvelle révision | 25 min | Minime | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de NetBox, voir quels paramètres les nomment réellement, et exécuter une rotation automatique de mot de passe de bout en bout | 30–40 min | Faible | Aucune |
| [Lab 13](#lab-13--initialization-jobs--health-checks-group-13) | 13 | Étendre la chaîne de jobs d'initialisation sans perdre le job `db-init` de NetBox, et voir ce que `additional_services` ajouterait | 20–25 min | Minime | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes de NetBox, créer un test de disponibilité et une politique d'alerte personnalisée | 20 min | Minime (le test de disponibilité nécessite une instance toujours active) | Aucune |
| [Lab 15](#lab-15--module-settings-group-15) | 15 | Définir le fuseau horaire et le superutilisateur initial de NetBox, et apprendre lesquels d'entre eux n'agissent qu'une seule fois | 15 min | Non | Aucune |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir quelles variables Redis atteignent NetBox et comment le paramètre `redis_auth` les modifie | 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer NetBox depuis la plateforme RAD, vous connecter en tant que superutilisateur généré et localiser chaque ressource provisionnée.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en consultant le service, le job, le bucket, le secret ou la politique déployés.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas.
- Exploiter, observer, dépannage et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le module existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris l'ensemble des labs de fonctionnalités — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Configurez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La Tâche 1 ajoute `SERVICE`, `SERVICE_URL` et `DB_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour en mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les paramètres indiqués par le lab, puis soumettez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs marqués comme sûrs pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non marqué** déclenche un avertissement indiquant que le changement risque de détruire ou de remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non marqués sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Les refus au moment du plan sont attendus et formateurs.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec un message d'erreur nommant la variable et rien n'est modifié — c'est la barrière de sécurité qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis effectuez un **Revert** avant de démarrer le lab suivant — sauf si un lab indique qu'un lab ultérieur s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que les valeurs par défaut du formulaire. Les jobs et volumes intégrés du module sont conservés, sauf si vous attribuez le même nom à une nouvelle entrée.
- **Vérifiez en relisant l'objet déployé.** Un apply réussi au vert prouve seulement que Terraform est arrivé au bout. Chaque étape de *vérification* lit le service, le job, le bucket, le secret ou la politique en direct, ou teste l'point de terminaison (endpoint). Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du Groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module wrapper. Voir l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **NetBox (Cloud Run)** dans la liste des **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme compile l'image NetBox dans Cloud Build, crée le mot de passe de la base de données et les deux secrets NetBox, crée le bucket `media`, exécute le job `db-init` (il crée le rôle et la base de données, accorde le rôle sur le schéma `public`) et démarre le service. Lors de son premier démarrage, NetBox exécute ses migrations de base de données et crée le superutilisateur avant de répondre ; la sonde de démarrage (startup probe) alloue jusqu'à environ 11 minutes à cet effet. Les premiers déploiements prennent généralement **20 à 35 minutes**.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres indépendants des noms. `SERVICE_URL` est lu à partir de `CSRF_TRUSTED_ORIGINS`, car c'est la seule adresse sur laquelle NetBox accepte les connexions :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~netbox" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format=json | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print(next(x['value'] for x in e if x['name']=='CSRF_TRUSTED_ORIGINS'))")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

La ligne de base avec les valeurs par défaut : 2 vCPU / 2 Go, passage à l'échelle à zéro (`min_instance_count = 0`, `max_instance_count = 3`) avec un processeur facturé uniquement pendant les requêtes, une sonde HTTP de démarrage et de vivacité sur `/login/`, le socket Cloud SQL à `/cloudsql`, le bucket `media` monté sur `/etc/netbox/media`, le partage NFS monté sur `/mnt/nfs` (NetBox n'y stocke rien ; il est monté car le serveur NFS exécute également Redis), et les variables Redis pointant vers le serveur NFS.

Paramètres du Groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(requis)* | **No** | L'ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant de tenant utilisé pour nommer les ressources. Partagé par tous les modules déployés sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms (namespace) distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par ex., prod, dev, t1) — la limite maximale est fixée par la limite de 30 caractères de l'ID de compte de service de GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources. Utilisée comme solution de repli lorsque la découverte réseau ne peut pas déterminer la région. (par ex., 'us-central1') |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que NetBox est actif. `/login/` est l'adresse appelée par les deux sondes :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/login/"    # expect 200
   ```

   La première requête après une période d'inactivité attend un démarrage à froid (cold start).

2. Lisez les configurations de démarrage transmises à NetBox :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DB_HOST','DB_NAME','DB_USER','DB_PASSWORD','REDIS_HOST','NFS_SERVER_IP','CSRF_TRUSTED_ORIGINS','SUPERUSER_NAME','SUPERUSER_PASSWORD','SECRET_KEY','TIME_ZONE')})"
   ```

   Attendu : `DB_HOST` est le répertoire de sockets Cloud SQL `/cloudsql/<project>:<region>:<instance>` (le script de démarrage utilise ensuite `sslmode=disable`, ce qui est correct pour le socket), `DB_NAME` et `DB_USER` sont les noms préfixés par le tenant créés par le socle, `REDIS_HOST` est égal à `NFS_SERVER_IP`, `SUPERUSER_NAME = admin`, `TIME_ZONE = UTC` et `DB_PASSWORD`, `SUPERUSER_PASSWORD` et `SECRET_KEY` sont des références de secrets.

3. Connectez-vous. Récupérez le mot de passe généré et ouvrez `$SERVICE_URL/login/` :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~netbox-admin-password" --format="value(name)" --limit=1)"
   ```

   Connectez-vous en tant que `admin` avec ce mot de passe. Téléchargez ensuite une image sur n'importe quel objet (par exemple, créez un site et ajoutez une pièce jointe sous forme d'image) — le Lab 11 utilise cette image pour prouver que le bucket de médias persiste.

**Connectez-vous uniquement via l'adresse à laquelle NetBox fait confiance.** NetBox vérifie la connexion et tout autre formulaire par rapport à `CSRF_TRUSTED_ORIGINS`, que le module définit sur une seule URL, celle affichée ici sous le nom de `$SERVICE_URL`. Un formulaire envoyé depuis une autre adresse — un autre alias `run.app` du même service, l'équilibreur de charge (Lab 10) ou un domaine personnalisé — échoue avec l'erreur **403 CSRF verification failed**, même si les pages se chargent.

4. Découvrez ce que la ligne de base a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~netbox" --format="value(name)"
   # the DB password plus …-netbox-key, …-netbox-admin-password and …-netbox-token-pepper
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   # gcs-$SERVICE-media and gcs-$SERVICE-backups
   ```

   **Ne faites pas pivoter le secret `…-netbox-key`** à la légère : il s'agit de la clé `SECRET_KEY` de NetBox ; une nouvelle clé déconnecte tous les utilisateurs.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter NetBox sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir le fonctionnement de la protection optionnelle par IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la protection nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire (Owner) de projet ne peut pas l'activer seul.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels l'accès IAM au projet est accordé et ajoutés en tant destinataires des alertes de surveillance. (par ex., ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. (par ex., &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, afin qu'il ne puisse pas lire les secrets des autres applications et vice versa. Utilisez-le pour toute application qui exécute des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer de compte sur un déploiement en cours peut perturber une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM (IAM deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes qui peuvent toujours accéder aux ressources protégées de cette application lorsque fence_enabled est activé : celui qui la déploie, et les administrateurs d'urgence (break-glass). (par ex., ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "network" } # lowercase keys/values
dedicated_service_account_id = "netbox-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles attributions IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: netbox-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~netbox-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# NetBox still starts under the new identity (secrets, DB, media bucket and Redis all reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/login/"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet aux secrets de chaque application du tenant ; le compte dédié est limité aux secrets de cette application, de sorte qu'il ne peut pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$MASTER_SECRET" --project="$PROJECT"`.
- **Protection (visite guidée en lecture seule si vous n'avez pas les rôles au niveau de l'organisation).** Avec `fence_enabled = true`, le plan sonde d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est absent, il **échoue au moment du plan** avec un message indiquant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principals à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne chaque job et le service ; effectuez cette opération lors d'une période calme. Le vider remet NetBox sur le compte partagé.
- Le compte dédié et ses rôles au projet **sont supprimés lors de la destruction** (il est scopé à l'application) ; le compte partagé ne l'est pas.
- `support_users` sont de véritables attributions IAM sur le projet, et non de simples destinataires d'e-mails.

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

> **Objectif :** modifier le nom de NetBox sur la plateforme, et voir ce qu'un changement de version fait et ne fait pas dans ce module.

**Vous allez :** modifier le nom d'affichage et la description et les relire · modifier `application_version` et constater que cela réétiquette l'image sans choisir la version de NetBox · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"netbox"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le référentiel Artifact Registry et les secrets. Doit être en minuscules et ne contenir aucun espace. (par ex., 'netbox') |
| `display_name` | `"NetBox - Network Documentation & IPAM"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme et les tableaux de bord de surveillance. (par ex., 'NetBox IPAM/DCIM') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. |
| `application_version` | `"latest"` | Oui | Balise de version appliquée à l'image conteneur. (par ex., '2.13.5', 'latest') |

**Ce que chaque paramètre fait réellement dans ce module.**

- `display_name` devient le nom du tableau de bord Cloud Monitoring du déploiement, et `description` la description du service Cloud Run.
- `application_version` devient la **balise** (tag) d'image et la variable `APP_VERSION`, et une modification déclenche un build et une nouvelle révision. Il **ne** choisit **pas** la version de NetBox : le Dockerfile de la configuration NetBox lit un argument de build nommé `APPLICATION_VERSION` pour sa ligne `FROM`, et le socle transmet la version uniquement sous le nom `APP_VERSION`. Chaque build démarre donc à partir de `netboxcommunity/netbox:latest`, peu importe ce que vous saisissez ici, et une reconstruction peut vous faire passer à une version plus récente de NetBox sans avertissement.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name = "NetBox (lab)"                      # free text, safe to change any time
description  = "NetBox lab walkthrough"
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** avec le mode avancé. La description du service et le nom du tableau de bord se mettent à jour sur place ; rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Le tableau de bord se trouve dans **Monitoring → Dashboards** avec votre nom d'affichage.

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_version = "v4.2.0"` (n'importe quelle valeur) et appliquez. Un build s'exécute et une nouvelle révision est déployée avec cette balise, mais le pied de page de NetBox et `$SERVICE_URL/api/status/` indiquent la version de NetBox qui était celle de `netboxcommunity/netbox:latest` au moment du build. L'étape `FROM` du journal de build affiche `netboxcommunity/netbox:latest`.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Les deux sont intégrés dans le nom de chaque ressource, y compris le bucket de médias ; une modification crée un nouveau service, une nouvelle base de données, un nouveau bucket et de nouveaux secrets, et rend les anciens orphelins.
- Chaque reconstruction peut récupérer une version plus récente de NetBox, dont les migrations s'exécutent ensuite sur votre base de données au démarrage. Effectuez une sauvegarde (Lab 7) avant toute modification qui reconstruit l'image.

#### Rétablir {#revert-1}

```hcl
display_name = "NetBox - Network Documentation & IPAM"
description  = "NetBox - open-source network and infrastructure documentation / IPAM tool"
```

Laissez `application_version` à `latest`, la valeur par défaut.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement NetBox, maintenir son worker d'arrière-plan actif, éliminer les démarrages à froid (cold start) et déployer en toute sécurité grâce au découpage du trafic.

**Vous allez :** augmenter la mémoire · maintenir une instance active avec le processeur toujours alloué · taguer le trafic et le répartir entre les révisions · observer l'impact du passage à zéro par défaut sur le travail en arrière-plan.
**Durée :** 30 à 40 min · **Coût :** oui — `min_instance_count = 1` avec un processeur toujours alloué facture une instance à 2 vCPU 24h/24 · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support. |
| `cpu_limit` | `"2000m"` | Oui | Limite de processeur allouée à chaque instance de conteneur. Partagée entre le serveur web et le processus worker RQ colocalisé ; 2 vCPU recommandés pour la production. (par ex. '2000m') |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. NetBox nécessite un minimum de 1Go ; 2Go recommandés. (par ex. '2Gi') |
| `cpu_always_allocated` | `false` | Oui | Lorsque défini sur true, le processeur est alloué en permanence (cpu_idle=false, facturation basée sur l'instance). Défini par défaut sur FALSE pour privilégier les coûts lors d'un démarrage à froid COLD-START (facturation basée sur les requêtes, associée à min_instance_count=0) : le processeur n'est facturé que pendant le traitement d'une requête et le service revient à zéro en cas d'inactivité. COMPROMIS : le worker RQ colocalisé (webhooks, rapports, scripts, jobs planifiés/système) ne s'exécute que lorsqu'une requête maintient l'instance active — les tâches en arrière-plan sont mises en file d'attente et exécutées lors de la requête suivante au lieu de s'exécuter immédiatement. Définissez cette valeur sur true ET min_instance_count>=1 pour rétablir le traitement continu des tâches en arrière-plan. |
| `min_instance_count` | `0` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en exécuton. Définissez sur 1 ou plus (avec cpu_always_allocated=true) pour permettre au worker RQ de traiter en continu les tâches en arrière-plan au lieu de le faire uniquement lorsqu'une requête est en cours. (par ex. 1) |
| `max_instance_count` | `3` | Oui | Nombre maximal d'instances de conteneur Cloud Run. Sert de plafond de dépenses. Doit être >= min_instance_count. (par ex. 3) |
| `container_port` | `8080` | Oui | Port TCP sur lequel le serveur NetBox Granian (WSGI) écoute à l'intérieur du conteneur. Par défaut : 8080. |
| `execution_environment` | `"gen2"` | Oui | Environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour la prise en charge du montage GCS Fuse requis pour le stockage des médias de NetBox. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour une requête unique. Plage valide : 0–3600. (par ex. 300) |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un conteneur sidecar Cloud SQL Auth Proxy, permettant des connexions sécurisées par socket Unix à Cloud SQL. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués spécifiquement à la ressource de service Cloud Run. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub / GHCR. |
| `traffic_split` | `[]` | Oui | Répartition du trafic entre les révisions Cloud Run pour des déploiements canary ou bleu-vert. La somme de toutes les entrées doit être égale à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. (par ex. 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté. |

**Remarques spécifiques au module.** `cpu_limit`, `memory_limit`, `min_instance_count` et `max_instance_count` atteignent le service via la configuration NetBox. Le serveur web de NetBox écoute sur le port 8080, donc `container_port` doit rester `8080`. Le worker d'arrière-plan s'exécute dans le même conteneur que le serveur web, de sorte que tout ce qui pénalise le serveur web entre les requêtes pénalise également le worker.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_always_allocated = true      # the background worker keeps running between requests
min_instance_count   = 1         # no cold starts; background work runs while nobody is browsing
max_instance_count   = 3
memory_limit         = "4Gi"     # large imports and reports
traffic_split        = []
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et **d'une nouvelle révision**. Environ 3 à 5 minutes, plus le temps de démarrage de NetBox.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling"
```

Attendu : `memory: 4Gi`, `minScale: '1'`, `maxScale: '3'` et `cpu-throttling: 'false'`. La première requête après une longue période d'inactivité ne subit plus de démarrage à froid :

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/login/"
```

**Observer l'exécution du worker.** Les lignes de journal du worker apparaissent dans les journaux du service aux côtés de ceux du serveur web :

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
  | grep -i -E "rq worker|Starting NetBox RQ worker|Listening on"
```

#### Pour aller plus loin {#explore-further-2}

- **Découpage du trafic / canary.** Listez les révisions, puis envoyez 10 % du trafic vers la plus récente et conservez 90 % sur la précédente :

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"`.
  La connexion via une URL de tag échoue avec une erreur 403 : seule `$SERVICE_URL` est approuvée pour les formulaires.
- **Le compromis du passage à zéro (scale-to-zero).** Avec les valeurs par défaut, un webhook ou un job planifié mis en file d'attente par NetBox n'est traité que lorsqu'une instance est active et traite une requête. `cpu_always_allocated = true` seul ne résout pas ce problème, car il s'applique uniquement lorsqu'une instance existe ; il nécessite également `min_instance_count >= 1`.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `cpu_always_allocated = true` avec `min_instance_count = 1` facture une instance complète 24h/24 et 7j/7.
- `memory_limit` doit rester supérieur ou égal à 512Mi (la limite minimale de Cloud Run de 2e génération) ; NetBox fonctionne confortablement avec la valeur par défaut de 2Gi.
- Plusieurs instances conviennent parfaitement à NetBox : les sessions et les données résident dans PostgreSQL et Redis est partagé. Chaque instance exécute également son propre worker, et tous partagent une file d'attente unique.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité du Lab 14.

#### Rétablir {#revert-2}

```hcl
cpu_always_allocated = false
min_instance_count   = 0
max_instance_count   = 3
memory_limit         = "2Gi"
traffic_split        = []
```

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` de NetBox et exiger une authentification Google avant qu'un utilisateur n'aperçoive la page de connexion de NetBox.

**Vous allez :** restreindre le trafic entrant (ingress) et observer l'erreur 404 spécifique · choisir un mode de trafic sortant (egress) · lire (ou appliquer) IAP et constater les garde-fous au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé depuis la console Cloud (APIs & Services → Écran de consentement OAuth) — gcloud ne peut plus en créer un sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic peuvent accéder au service Cloud Run. Utilisez 'all' pour un accès public. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est acheminé via le VPC. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy pour exiger une authentification d'identité Google avant d'accéder à NetBox. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels autorisés à accéder via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex. ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Google Groups autorisés à accéder via IAP. S'applique uniquement lorsque enable_iap est défini sur true. |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par le trafic entrant (aucun paramétrage externe requis) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Aucune modification de base de données ou de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/login/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/login/` renvoie le code 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/login/"` renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de NetBox.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` affiche l'agent de service IAP comme invoker et aucun `allUsers`.
- **Garde-fous, sans marque OAuth :** configurez `enable_iap = true` sans aucun utilisateur, ou dans un projet dépourvu d'écran de consentement. Le plan échoue avant toute modification. C'est intentionnel : activer IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait NetBox inaccessible à tout le monde.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de NetBox (webhooks vers d'autres systèmes, téléchargements de plugins) via Cloud NAT. Vérifiez que le service renvoie toujours des codes 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic entrant interne ; la page `Error 404 (Not Found)!!1` de Google = autorisation d'invocation (invoker) manquante ; la page 404 propre à NetBox = mauvais chemin.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec `enable_cdn` du Lab 10.
- IAP ajoute une étape d'authentification en amont de NetBox ; NetBox exige toujours sa propre connexion par la suite, et les clients API utilisant un token NetBox doivent désormais également passer par IAP.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation d'IAP rétablit la liaison d'invocation publique.

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en texte clair · référencer un secret Secret Manager existant · voir une variable en texte clair portant un nom d'identifiant convertie en secret · ajouter une annotation de service personnalisée et des labels de service.
**Durée :** 20 à 30 min · **Coût :** nul · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées à l'exécution. À utiliser pour la configuration NetBox non sensible (par exemple, &#123; BANNER_TOP = "Staging" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'env et le nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, etc.) dans Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. Plage valide : 0 à 300 (par exemple, 30). |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager (par exemple, '2592000s' pour 30 jours). |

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — pourtant, le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`.

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec : les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` provoque l'échec de l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est soumis à rotation.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30` et faites un apply. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes de base de données, en effectuer une à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier le planning et la rétention des sauvegardes · exécuter une sauvegarde à la demande et trouver le fichier · voir quel fichier une restauration lit réellement.
**Durée :** 20 à 30 min · **Coût :** faible (stockage bucket) · **Prérequis / configuration externe :** aucun ; une restauration nécessite un dump personnel dans le bucket de sauvegardes.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron définissant le moment où le job de sauvegarde automatisée de la base de données s'exécute. Laissez vide pour désactiver (par exemple, '0 2 * * *'). |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde dans le bucket GCS de sauvegarde (par exemple, 7). |
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'import de base de données lors du déploiement. |
| `backup_source` | `"gcs"` | **Non** | Système source pour l'import du fichier de sauvegarde : 'gcs' ou 'gdrive'. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde à importer. |
| `backup_file` | `"backup.sql"` | **Non** | Nom de fichier de la sauvegarde à restaurer, situé dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit lui-même l'URI. Téléchargez le fichier dans ce bucket avant d'activer l'import. Utilisé uniquement lorsque enable_backup_import est à true (par exemple, 'backup.sql', '2024-01-15-dump.sql.gz'). |

**Il n'y a pas d'exemple de dump pour NetBox.** `backup_file` nomme un fichier à l'intérieur de `gs://gcs-$SERVICE-backups/`, et rien n'en prépare un, donc activer `enable_backup_import` sans avoir préalablement téléchargé un dump produit un job d'import sans fichier à lire. La restauration elle-même n'a pas été exécutée sur ce module.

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
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Attendez-vous au nouveau planning, à une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : dès sa prochaine exécution, il supprime dans `backups/` les archives plus anciennes et conserve les trois plus récentes), ainsi qu'à un nouveau fichier de dump dans le bucket de sauvegardes après l'export.

#### Pour aller plus loin {#explore-further-5}

- Déclenchez le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restauration (lue dans le code, non exécutée sur ce module).** Une sauvegarde va uniquement dans une base de données **vide** ; sur un site contenant déjà des données, l'import s'arrête et ne modifie rien. Effectuez donc un second déploiement avec un autre `application_name` et `deploy_application = false`, puis copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom de fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`.

#### Points de vigilance {#watch-out-for-5}

- Le dump de la base de données n'inclut pas les images et pièces jointes importées : il s'agit d'objets présents dans `gs://gcs-$SERVICE-media`. Copiez également ce bucket pour une sauvegarde complète.
- Un dump provenant d'une version de NetBox plus récente que celle en cours d'exécution peut ne pas se charger ; les migrations NetBox ne vont que dans le sens des versions ultérieures.
- `backup_file` est un nom de fichier, pas une URI.

#### Rétablir {#revert-5}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ses effets, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et récupérer ce paramètre depuis le service et ses dépendances · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur les pushs · *(externe)* promouvoir une version de dev vers staging puis prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build pour le déploiement automatisé lors d'un push de code. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub à connecter à Cloud Build (ex. 'https://github.com/my-org/my-repo'). |
| `github_token` | `""` | Oui | Personal Access Token GitHub pour l'authentification Cloud Build. Requis lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Exclusif avec github_token. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée du déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule CI/CD vers un pipeline Google Cloud Deploy géré. Requiert enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Retirer une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter chaque image. Les images ne sont refusées que lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (sans configuration externe) :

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

**Update**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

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

Attendez-vous à un déclencheur dont le nom contient votre tenant et le nom de votre application, ainsi qu'à un nouveau build (et révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-6}

- **Gardiens.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : tous deux échouent au plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière compris.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement pré-construit Cloud Deploy met en miroir son image comme le chemin direct.
- Le token GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont retirés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont été exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** nul · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql`. Ce lab utilise le bucket de sauvegardes, `gcs-$SERVICE-backups`, qui existe toujours.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL (sans le préfixe gs://). |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS à partir duquel les scripts SQL sont exécutés. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre provoque un échec explicite :

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-backups/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-backups"  # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sqlscripts"
custom_sql_scripts_use_root = false                    # prove the app user has enough privilege
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Crée et exécute le job (~2 à 3 min).

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Attendez-vous à `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et pas de `relation does not exist`.

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-grant.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et relancez avec `use_root = false`, puis `true`, pour observer quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide exécuterait silencieusement rien du tout).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` situé sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec des privilèges globaux à l'instance sur une instance **partagée**.
- Ne modifiez pas les tables de NetBox de cette manière : les migrations de NetBox gèrent ce schéma. Utilisez l'API ou les pages d'import de NetBox pour les données.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; appliquez. Supprimez les fichiers préparés : `gcloud storage rm "gs://gcs-$SERVICE-backups/sqlscripts/**"`. La table `lab_order` demeure dans la base de données.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer NetBox derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'applications web,
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui déploie l'équilibreur de charge et active le trafic entrant) · accéder
à NetBox sur un nom d'hôte `nip.io` automatique · vérifier que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Temps :** 30 à 45 min (le provisionnement du certificat prend la majeure partie du temps) · **Coût :** oui — une règle
de transfert globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis /
configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous gérez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active un WAF Cloud Armor placé derrière un équilibreur de charge HTTPS global. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. : ['203.0.113.0/24']) |
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définir sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Si défini sur true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement avec le module socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définir sur 0 pour désactiver. (ex. : 30)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement avec le module socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |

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
5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes supplémentaires.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_CloudRun`*, qui appelle le même code du module socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# NetBox through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/login/"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/login/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/login/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/login/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un blocage basé sur le débit, et les deux
URL de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `netbox.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["netbox.<your-domain>"]`. Surveillez le certificat à l'aide de
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/login/" | grep -i location`.
- Vérifiez les accès au CDN avec `curl -sI "https://$LB_HOST/static/netbox.ico" | grep -i -E "age|cache"`
  lors de requêtes répétées (n'importe quel chemin sous `/static/` fonctionne).
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan (plan) ; essayez pour voir la protection en action.

#### Points de vigilance {#watch-out-for-8}

- **Les règles du WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la politique ne fonctionne pas.
- **La connexion échoue sur le nouveau nom d'hôte avec l'erreur 403 CSRF verification failed** — les pages se chargent, mais
  chaque soumission de formulaire est refusée, car `CSRF_TRUSTED_ORIGINS` ne mentionne que l'URL `run.app` (le
  problème ouvert lors de la session de référence). Ajoutez vous-même la nouvelle origine dans `environment_variables`
  (Lab 6) ; NetBox lit une liste séparée par des espaces et votre valeur remplace celle du module :
  `CSRF_TRUSTED_ORIGINS = "<the run.app URL> https://<LB_HOST or your domain>"`. Cet override
  n'a pas été testé sur ce module.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- Ne combinez pas le CDN avec l'IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière (rollback) supprime l'équilibreur de charge, la politique, le certificat et l'IP, et rétablit le trafic entrant à votre
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous auriez créé.

---


---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** trouver où NetBox stocke ses fichiers, ajouter un bucket et un second point de montage GCS Fuse
> sans perdre le montage des médias, et prouver qu'un fichier uploadé survit à une nouvelle révision.

**Vous allez :** lire le montage des médias · ajouter un bucket et un montage (en redéfinissant le montage des médias) · forcer
une nouvelle révision et relire le fichier uploadé · comprendre pourquoi NFS reste actif.
**Temps :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** l'image que vous avez uploadée lors de la
tâche 2. Les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test de référence.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | `[]` | **Non** | Liste de buckets GCS supplémentaires à provisionner. Le bucket de médias NetBox est créé automatiquement. |
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run. Requis lorsque enable_redis a la valeur true et qu'aucun redis_host externe n'est fourni. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (ex. : '/mnt/nfs') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une machine virtuelle NFS GCE existante à utiliser. Laissez vide pour effectuer une découverte automatique ou en créer une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la machine virtuelle NFS GCE intégrée (inline) créée lorsqu'aucun serveur NFS existant n'est trouvé. (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **Non** | Buckets GCS à monter en tant que volumes du système de fichiers via GCS Fuse. Un volume de médias par défaut est automatiquement monté sur /etc/netbox/media (le véritable MEDIA_ROOT de NetBox) pour stocker de manière persistante les médias uploadés (images d'équipements/de baies, pièces jointes). Nécessite l'environnement d'exécution gen2. Vos propres entrées y sont ajoutées. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés CMEK KMS et active le chiffrement CMEK sur tous les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement au repos des images de conteneur avec une clé gérée par le client. |

**Où NetBox stocke ses données.** Tout ce que vous modélisez se trouve dans PostgreSQL. Les images et pièces jointes
uploadées vont dans le répertoire de médias de NetBox, `/etc/netbox/media`, que la configuration
de NetBox monte depuis le bucket `gcs-$SERVICE-media` via GCS Fuse. Le partage NFS situé
à `nfs_mount_path` ne contient rien qui appartienne à NetBox : il est monté car `enable_redis` utilise le
serveur Redis qui s'exécute sur la même machine virtuelle NFS.

**Le montage des médias est conservé lorsque vous listez vos propres `gcs_volumes`.** Vos entrées y sont ajoutées. Seule une
entrée avec `mount_path = "/etc/netbox/media"` prend sa place. (Lu à partir du code ; non réexécuté.)

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
storage_buckets = [
  { name_suffix = "exports", storage_class = "STANDARD" },   # added to the module's media bucket
]
gcs_volumes = [
  { name = "exports", bucket_name = "", mount_path = "/mnt/exports", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-exports` et déploie une nouvelle révision avec les deux montages. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code du module socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /etc/netbox/media, gcs-$SERVICE-exports at /mnt/exports,
# the NFS volume at /mnt/nfs and /cloudsql
gcloud storage ls -r "gs://gcs-$SERVICE-media/" | head      # your Task 2 upload (image-attachments/…)
```

**Écriture, redémarrage et lecture.** L'upload de la tâche 2 se trouve déjà dans le bucket. Forcez une nouvelle révision et
rouvrez la page de l'objet dans NetBox — l'image s'affiche toujours :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage ls -r "gs://gcs-$SERVICE-media/" | head      # the object is still there
```

La **mise à jour** suivante supprime à nouveau `LAB_RESTART` ; cela est sans conséquence. La session de référence a prouvé
la même persistance sur ce module.

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- **Ne placez pas votre propre volume à `/etc/netbox/media`** à moins que son bucket ne contienne les fichiers : il prendrait
  la place du montage des médias.
- **Ne désactivez pas `enable_nfs` pendant que `enable_redis` est actif et que `redis_host` est vide :** Redis
  se trouve sur la machine virtuelle NFS, et la file d'attente de tâches ainsi que le cache de NetBox en ont besoin.
- Le bucket `media` existe quel que soit ce que vous transmettez dans `storage_buckets`. Un bucket que vous ajoutez puis
  retirez de la liste est supprimé avec son contenu (`force_destroy` a la valeur true par défaut).

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Le montage des médias de la configuration de NetBox revient de lui-même ; `gcs-$SERVICE-exports` est supprimé.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** identifier la base de données de NetBox, voir quels paramètres la nomment réellement et faire pivoter son mot de passe automatiquement sans perturber NetBox.

**Vous allez :** lire le nom de la base de données, l'utilisateur et l'hôte depuis la révision · confirmer quelles variables sont inactives · activer la rotation automatique des mots de passe et l'exécuter de bout en bout.
**Temps :** 30 à 40 min · **Coût :** faible (un job de rotation et un petit service de routage) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. NetBox nécessite PostgreSQL 14 ou version ultérieure. |
| `db_name` | `"netbox"` | Oui | Nom de la base de données PostgreSQL à créer pour NetBox (par ex. 'netbox'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"netbox"` | Oui | Nom d'utilisateur PostgreSQL créé pour NetBox (par ex. 'netbox'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après une rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run (par ex. 90). |

**`db_name` et `db_user` ne nomment rien.** Le socle crée toujours la base de données et
l'utilisateur avec des noms dérivés du nom du service (`$SERVICE`, les tirets devenant des underscores) et
les injecte en tant que `DB_NAME` et `DB_USER`, que NetBox lit directement. Laissez ces deux variables à leurs
valeurs par défaut. NetBox n'a besoin d'aucun alias ; la seule variable d'alias que ce module transmet,
`db_password_env_var_name` (Annexe), ajoute uniquement une seconde copie du mot de passe sous un autre
nom.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Ajoute le job de rotation, un service de routage, un déclencheur Eventarc et un compte de service de rotation dédié (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_NAME|DB_USER|DB_PASSWORD"
```

Attendez-vous à ce que `DB_HOST = /cloudsql/<project>:<region>:<instance>`, `DB_NAME` et `DB_USER` soient égaux au
nom du service avec des underscores, et à ce que `DB_PASSWORD` soit une référence de secret. Lancez maintenant la rotation :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à une ligne indiquant que la rotation est terminée, à une nouvelle version `ENABLED` et à l'ancienne version `DISABLED`. NetBox
lit le mot de passe au démarrage d'une instance. Forcez une nouvelle instance (effectuez une **Mise à jour** avec une
modification sans incidence telle que `environment_variables = { ROTATION_CHECK = "1" }`), connectez-vous, et ouvrez une
page de liste telle que **Sites** — cela lit la base de données. Vérifiez dans les journaux s'il y a des erreurs de connexion :

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 | grep -i -E "password authentication|OperationalError"
```

#### Pour aller plus loin {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît et `DB_NAME` reste inchangé.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Cela écrit un
  nouveau mot de passe dans Secret Manager alors que la base de données contient toujours l'ancien. Pour rétablir la situation,
  réexécutez le job de base de données idempotent :
  `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`.
- **Ne modifiez pas `database_type`.** NetBox prend uniquement en charge PostgreSQL.

#### Rétablir {#revert-10}

Définissez `enable_auto_password_rotation = false` et appliquez. Le job de rotation, le routeur, le déclencheur et
le compte de service de rotation sont supprimés ; la base de données conserve le mot de passe le plus récent.

---

### Lab 13 — Jobs d'initialisation et contrôles de santé (Groupe 13) {#lab-13--initialization-jobs--health-checks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels autour de NetBox aux côtés du job intégré `db-init` du module, et voir ce qu'ajoute `additional_services`.

**Vous allez :** enchaîner votre propre job après le job intégré `db-init` · lire les deux exécutions dans
l'ordre · comprendre `additional_services`.
**Temps :** 20 à 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois pendant ou après le déploiement pour initialiser l'application. |
| `additional_services` | `[]` | Oui | Liste des services Cloud Run supplémentaires à déployer aux côtés de NetBox (par ex. un service backend de plugin). |

**Ce que le module exécute par défaut.** Un job, `db-init` (image `postgres:15-alpine`, script
`db-init.sh` issu de la configuration de NetBox). Il attend PostgreSQL, crée ou met à jour le rôle
avec le mot de passe actuel, crée la base de données possédée par ce rôle et accorde au rôle le
schéma `public` ; il s'exécute à chaque apply. Les migrations de NetBox et le superutilisateur ne sont pas des jobs d'initialisation : le point d'entrée de l'image les exécute à chaque démarrage d'une instance. Avant le 18/11/2026, le wrapper Cloud
Run ne transmettait pas `initialization_jobs`, et le substitut du socle portant le même nom
s'exécutait à la place ; la base de référence réutilisée est antérieure au correctif (voir *Ce qui a été testé*).

**`additional_services`** ajoute des services Cloud Run distincts à côté de NetBox — par exemple un petit
utilitaire que NetBox appelle par webhook. NetBox n'en définit aucun, et le worker de NetBox n'en est pas un : il s'exécute
à l'intérieur du conteneur principal. Les services que vous ajoutez ici voient leur URL injectée dans NetBox ; le
comportement du socle est vérifié sur `App_CloudRun`, et non sur ce module.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # your job, chained after db-init
    name = "lab-marker", description = "Prove a chained init job runs"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab init job ran' && date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker` et exécute la chaîne dans l'ordre. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Creating|Granting|DB Init complete"
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"
```

Attendu : les deux jobs ont réussi et `lab-marker` s'est terminé après `db-init` ; le journal de `db-init`
contient les propres lignes de NetBox (`Creating User …`, `PostgreSQL DB Init complete.`), et non
`Sample DB Init complete`.

#### Pour aller plus loin {#explore-further-11}

- Définissez `execute_on_apply = false` sur `lab-marker` : le job est toujours créé, mais l'apply ne
  l'exécute plus ; exécutez-le avec
  `gcloud run jobs execute "$SERVICE-lab-marker" --project="$PROJECT" --region="$REGION" --wait`.

#### Points de vigilance {#watch-out-for-11}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **en parallèle** du job intégré `db-init`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- `script_path` est résolu à partir du répertoire du module du socle, comme indiqué.
- Les jobs Cloud Run nécessitent au moins 1 vCPU / 512 Mio.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
additional_services = []
```

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** comprendre la configuration des sondes de NetBox, configurer un test de disponibilité (uptime check) qui vous envoie des alertes, et ajouter votre propre alerte sur une métrique.

**Vous allez :** lire les sondes actives · voir quelles variables de sonde sont actives · créer un test de disponibilité
sur `/login/` · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (une instance toujours active et un test de disponibilité) · **Prérequis :**
`min_instance_count >= 1` pour le test de disponibilité, et `support_users` (Lab 2) pour les notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Modifiable sans redéploiement | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe) de Cloud Run. NetBox sert une page de connexion non authentifiée sur '/login/' (son '/api/status/' nécessite une authentification, il ne convient donc pas pour une sonde). Exemple : &#123; enabled = true, type = "HTTP", path = "/login/", initial_delay_seconds = 60, timeout_seconds = 10, period_seconds = 10, failure_threshold = 60 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness probe) de Cloud Run. Exemple : &#123; enabled = true, type = "HTTP", path = "/login/", initial_delay_seconds = 60, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de démarrage. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de vivacité. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Cloud Monitoring pour NetBox. |
| `alert_policies` | `[]` | Oui | Politiques d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le service via
la configuration de NetBox. `startup_probe_config` et `health_check_config` ne sont **pas utilisés** dans
ce module, quelles que soient leurs descriptions concernant la priorité. Les valeurs par défaut sont des sondes HTTP sur
`/login/` : la sonde de démarrage commence après 60 secondes et tolère 60 échecs espacés de 10 secondes
(environ 11 minutes, pour les migrations lors du premier démarrage) ; la sonde de vivacité s'exécute toutes les 30 secondes.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/login/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "netbox-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 50
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre politique d'alerte.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|path:|periodSeconds|initialDelaySeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : les deux sondes sur `/login/` ; un test de disponibilité `$SERVICE-uptime-check` sur `/login/` ; une politique
`$SERVICE-netbox-request-volume`.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et relancez apply : le test de disponibilité est supprimé, de manière délibérée.
- Modifiez `startup_probe_config` et observez l'absence de changement sur la révision.

#### Points de vigilance {#watch-out-for-12}

- Maintenez une fenêtre longue pour la sonde de démarrage : une mise à niveau de NetBox peut passer plusieurs minutes à effectuer des migrations, et une révision qui ne passe jamais les sondes maintient le trafic sur la précédente.
- Sondez un chemin qui ne nécessite pas de connexion. `/login/` est public ; la plupart des autres pages y redirigent.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/login/" }
alert_policies      = []
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---

### Lab 15 — Paramètres du module (Groupe 15) {#lab-15--module-settings-group-15}

> **Objectif :** configurer le fuseau horaire de NetBox et le superutilisateur initial, et apprendre lesquels de ces paramètres n'agissent qu'une seule fois.

**Vous allez :** modifier le fuseau horaire et le relire · constater que les paramètres du superutilisateur n'agissent qu'au
premier démarrage · créer un deuxième superutilisateur via `admin_user`.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Modifiable sans redéploiement | Ce qu'elle fait |
|---|---|---|---|
| `time_zone` | `"UTC"` | Oui | Fuseau horaire pour les horodatages et les tâches planifiées de NetBox. Utilisez un identifiant TZ valide (par ex., 'UTC', 'Europe/London', 'America/New_York'). |
| `admin_user` | `"admin"` | Oui | Nom d'utilisateur pour le compte superutilisateur NetBox créé automatiquement au premier démarrage. La création est ignorée (ce n'est pas une erreur) si un utilisateur portant ce nom existe déjà (par ex., 'admin'). |
| `admin_email` | `"admin@example.com"` | Oui | Adresse e-mail pour le compte superutilisateur NetBox créé automatiquement (par ex., 'admin@example.com'). |


**Ce que fait réellement chaque paramètre.**

- `time_zone` devient le `TIME_ZONE` de NetBox, la zone qu'il utilise pour afficher les heures ; cela prend effet
  sur la révision suivante.
- `admin_user` et `admin_email` deviennent `SUPERUSER_NAME` et `SUPERUSER_EMAIL`. À chaque démarrage,
  l'image crée un superutilisateur avec ce nom et le mot de passe généré **uniquement si aucun utilisateur avec ce
  nom n'existe**. Modifier `admin_email` par la suite ne change donc rien pour un utilisateur existant, et
  modifier `admin_user` crée un superutilisateur **supplémentaire** doté du même mot de passe généré ; l'ancien
  n'est ni renommé ni supprimé.
- Le mot de passe généré reste dans Secret Manager. Le modifier depuis la page utilisateur de NetBox est la bonne
  méthode ; le secret devient alors obsolète.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
time_zone   = "Europe/London"
admin_user  = "labadmin"
admin_email = "<your-admin-email>"
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Une nouvelle révision avec les nouvelles valeurs (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

*Non vérifié sur aucun module :* ces trois paramètres sont propres à NetBox et n'ont pas été testés dans un test de référence.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "TIME_ZONE|SUPERUSER_NAME|SUPERUSER_EMAIL"
```

Attendez-vous à `TIME_ZONE = Europe/London`, `SUPERUSER_NAME = labadmin`. Connectez-vous en tant qu'`labadmin` avec le
même mot de passe généré que `admin` ; les deux comptes existent désormais (**Admin → Users**). Les heures sur la
page du journal des modifications s'affichent désormais à l'heure du Royaume-Uni.

#### Pour aller plus loin {#explore-further-13}

- Modifiez uniquement `admin_email` dans un sens puis dans l'autre : rien ne change pour les utilisateurs existants.

#### Points de vigilance {#watch-out-for-13}

- Supprimez les superutilisateurs dont vous n'avez plus besoin directement dans NetBox ; le module n'en supprime jamais aucun.
- `time_zone` doit être un nom de zone IANA valide ; un nom incorrect empêche NetBox de démarrer, et la
  nouvelle révision ne reçoit pas de trafic.

#### Rétablir {#revert-13}

```hcl
time_zone   = "UTC"
admin_user  = "admin"
admin_email = "admin@example.com"
```

Supprimez l'utilisateur `labadmin` dans **Admin → Users** si vous n'en avez plus besoin.

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement quelles variables Redis atteignent NetBox, et comment la définition d'un mot de passe les modifie.

**Vous allez :** lire les variables Redis injectées · définir `redis_auth` et observer ce qui est ajouté et
ce qui est supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Modifiable sans redéploiement | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `true` | **Non** | Active Redis, requis pour la file d'attente des tâches d'arrière-plan de NetBox (webhooks, rapports, scripts, jobs planifiés/système — traités par un worker RQ colocalisé) et sa couche de mise en cache. NetBox ne peut pas fonctionner sans Redis. Lorsqu'il est défini sur vrai et qu'aucun redis_host n'est fourni, utilise par défaut l'IP du serveur NFS. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser par défaut l'adresse IP du serveur NFS. Remplacez par une instance Memorystore pour la production (par ex., '10.0.0.5'). |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis (par ex., '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'authentification n'est pas requise. Traité comme sensible. Définir une valeur MODIFIE également ce que le socle injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL construite par la plateforme. Un module dont l'application lit REDIS_URL doit donc la reconstruire lui-même avec le mot de passe intégré. |

**Ce que NetBox utilise.** NetBox a besoin de Redis pour sa file d'attente de tâches et son cache ; le script
de démarrage les place dans les bases de données Redis 0 et 1. Il lit `REDIS_HOST`, `REDIS_PORT` et `REDIS_PASSWORD`.
`REDIS_URL` et `REDIS_AUTH`, que le socle injecte également, ne sont pas lus par NetBox.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_redis = true
redis_auth   = "lab-redis-secret"     # only if your Redis server really has this password
```

Le Redis de la machine virtuelle NFS partagée n'a pas de mot de passe. Ne définissez `redis_auth` que face à un serveur Redis qui
exige ce mot de passe, sous peine de voir NetBox échouer à se connecter ; sur le serveur partagé, lisez le tableau
ci-dessous au lieu d'appliquer cette configuration.

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. Crée les secrets du mot de passe Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 -E "REDIS|NFS_SERVER_IP"
```

| `redis_auth` | Injecté |
|---|---|
| `""` (référence de base) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL`, `REDIS_SSL = false`, `REDIS_PASSWORD` = vide |
| défini | `REDIS_HOST`, `REDIS_PORT`, ainsi que `REDIS_AUTH` et `REDIS_PASSWORD` en tant que références de secrets — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide.

#### Pour aller plus loin {#explore-further-14}

- Pointez `redis_host` vers une instance Memorystore sur le même VPC (et son mot de passe dans `redis_auth`)
  pour détacher NetBox du Redis de la machine virtuelle NFS.

#### Points de vigilance {#watch-out-for-14}

- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas.
- Ne désactivez pas `enable_redis = false` : NetBox ne peut pas fonctionner sans Redis.

#### Rétablir {#revert-14}

```hcl
redis_auth = ""
```

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit détaillés et demander un périmètre VPC-SC tout en vérifiant honnêtement s'il a été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externement. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application des périmètres VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Lorsque défini sur true, les violations VPC-SC sont journalisées mais non bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la règle Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge dans le projet. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 17 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update** (~3 à 5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **alors même que vous avez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement produit, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-15}

- Lire un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et trouver l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-15}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une IP manque dans les niveaux d'accès.
- Avec un `admin_ip_ranges` vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-15}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle (scale)** en modifiant les entrées d'instances min/max et en cliquant sur **Update** sur la page de détails du déploiement — le module gère la spécification du service, la mise à l'échelle relève donc d'une modification de configuration et non d'une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le lab 4.

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page de détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancer un job de base de données** lorsque les identifiants et la base de données ne sont plus synchronisés (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` sont également réexécutés à chaque **Update**.

6. **Effectuer une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrir une session de base de données** pour inspection ou maintenance. L'instance partagée est généralement accessible uniquement via une IP privée, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Surveiller les quotas régionaux.** Un service always-on (toujours actif) consomme du quota de CPU Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant de signaler `Ready`.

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

2. **Surveillance (monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du CPU / de la mémoire. Le module crée des règles d'alerte sur le CPU et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; confirmez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour y déceler les erreurs de démarrage, et vérifiez que les variables d'environnement et les secrets ont été résolus. Un mauvais `container_port` ou une sonde de vivacité (liveness) sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — erreur 404 de l'application, erreur 404 de Google (absence de `run.invoker` ou chemin géré par le frontal comme `/healthz`), ou erreur 404 de l'entrée (ingress) (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply ayant touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. Une ligne `pg_hba.conf … no encryption` suivante correspond à une nouvelle tentative sans SSL de psql, et non à un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **L'application a perdu son URL Redis :** paramétrer `redis_auth` retire `REDIS_URL` (Lab 21).
- **Le test de disponibilité (uptime check) échoue sur un service sain :** il sonde `/healthz` à travers le frontal ; utilisez un chemin desservi par l'application (Lab 14). Aucun test de disponibilité du tout : le service passe à zéro instance.
- **Données manquantes après un redémarrage :** prouvez où l'application écrit avec une opération écriture-redémarrage-lecture (Lab 11) — un point de montage sur le mauvais chemin semble sain mais reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour s'appliquer après l'apply (Lab 10).
- **Échec du plan sur IAP, le périmètre (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes-fous se déclenchent avant toute modification (Labs 5, 2, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec sous Cloud Build → History.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec un périmètre (fence) activé, toute identité extérieure à `fence_administrators` est refusée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid :** le quota de CPU Cloud Run régional est épuisé par les services always-on ; réduisez la voilure des autres services avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à chaque paramètre.

---

## Task 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) : cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD oublie ainsi le déploiement). Cela supprime tout ce que le module a créé — le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser des éléments qui n'appartiennent pas au module — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket partagent le sort du bucket) | supprimer localement |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans effet |
| Lab 10 | Enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | Attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou supprimer intentionnellement |
| Lab 22 | Une règle d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la destruction échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP libère encore les réservations IP serverless du service — patientez 20 à 30 minutes et relancez **Delete** (Supprimer).

---

### Notes spécifiques à NetBox {#netbox-specific-notes}

- **Jour 2 — mises à niveau.** L'image est toujours buildée à partir de `netboxcommunity/netbox:latest` (Lab 3), de sorte que tout nouveau build peut mettre à niveau NetBox, et ses migrations s'exécutent au démarrage suivant. Effectuez d'abord une sauvegarde de la base de données (Lab 7) et copiez le bucket media.
- **Jour 2 — tâches de fond.** Avec le comportement par défaut de mise à l'échelle à zéro (scale-to-zero), les webhooks mis en file d'attente et les jobs planifiés ne s'exécutent que lorsqu'une instance est active (Lab 4).
- **Dépannage — 403 CSRF verification failed lors de la connexion.** Vous utilisez une adresse autre que celle figurant dans `CSRF_TRUSTED_ORIGINS` (Tâche 1, Lab 10).
- **Dépannage — `password authentication failed` au démarrage.** Lisez le dernier journal d'exécution `$SERVICE-db-init` (Lab 13). S'il contient `Sample DB Init complete`, le déploiement a été appliqué pour la dernière fois avant que le wrapper ne transfère `initialization_jobs` ; appliquez un **Update** (Mise à jour) pour exécuter le script propre à NetBox.
- **Dépannage — les fichiers téléversés disparaissent.** Vérifiez que le montage media pointe toujours sur `/etc/netbox/media` (Lab 11) ; une entrée personnelle dans `gcs_volumes` au même chemin prend sa place.
- **Suppression.** La suppression du déploiement supprime le bucket media et son contenu ; copiez-le au préalable si vous avez besoin des fichiers.


## Annexe — Variables de câblage de plateforme du Groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Mise à jour sécurisée | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'UI. Ne pas modifier sauf personnalisation du module. |
| `module_documentation` | `"https://docs.netbox.dev"` | **Non** | URL pointant vers la documentation externe de ce module. Affichée dans l'UI de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Table explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette table (et non module_services, qui est une liste lisible par l'homme pour l'UI de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent en correspondance 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le parcours de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que reçoit tout déploiement automatisé ; passer à Cloud Memorystore / Filestore géré est une optimisation manuelle post-déploiement, jamais demandée d'elle-même par une chaîne de dépendances automatisée. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si défini à true, les utilisateurs doivent disposer de crédits suffisants pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez à true pour le lister publiquement dans le catalogue ; false le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque défini à true, le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service à usurper (emprunt d'identité) lors de l'appel aux API GCP depuis des scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier simple dans le bucket de sauvegardes. Modifier ceci ne change rien ; il est conservé pour que les configurations existantes continuent de s'analyser correctement. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. |
| `cron_jobs` | `[]` | Oui | Liste des tâches récurrentes planifiées déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intra-pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication service à service de Cloud Run ne peut pas acheminer, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (ingress) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `application_database_name` | `"crappdb"` | Oui | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Oui | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Oui | Nom explicite pour l'UI de la plateforme et les tableaux de bord. |
| `container_build_config` | voir `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build personnalisé. |
| `container_image` | `""` | Oui | URI d'image pour `prebuilt` (requis alors — vérification au moment du plan), ou source de mise en miroir. |
| `container_image_source` | `"custom"` | Oui | `custom` compile l'image du module avec Cloud Build ; `prebuilt` déploie `container_image` tel quel. |
| `container_resources` | voir `variables.tf` | Oui | Limites CPU/mémoire (optionnel `cpu_request`, `mem_request`). |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Idem ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données termine son exécution avant d'avorter. Limite les provisioners qui exécutent des jobs via `gcloud run jobs execute --wait`, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se figer jusqu'à l'expiration du délai d'attente externe du build. Définissez-le au moins à la valeur du temps d'attente de la tâche du job multiplié par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID de secret Secret Manager où le SA de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks post-installation écrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (renforcement de la robustesse des mots de passe). Vérifiez la disponibilité du plugin pour votre version spécifique de MySQL dans Cloud SQL avant de l'activer. Non référencé — la liste des plugins est déduite de la configuration du module d'application (local.selected_module.mysql_plugins) lors d'un appel depuis un module wrapper, et non directement à partir de cette variable. Définir cette variable lors d'un déploiement autonome de App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est déduite de la configuration du module d'application (local.selected_module.postgres_extensions) lors d'un appel depuis un module wrapper, et non directement à partir de cette variable. Définir cette variable lors d'un déploiement autonome de App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR de sous-réseau principal du VPC **intégré** (en mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |

**Non transmis par ce wrapper.** Ces variables d'annexe n'atteignent aucune ressource de ce module, quelles que soient leurs descriptions, de sorte que leur modification ne change rien : `backup_uri`, `cron_jobs`, `additional_containers`, `application_database_name`, `application_database_user`, `application_description`, `application_display_name`, `container_build_config`, `container_image`, `container_image_source`, `container_resources`, `enable_postgres_extensions`, `postgres_extensions`, `enable_mysql_plugins`, `mysql_plugins`, `network_name`, `nfs_volume_name`, `sql_instance_name`, `sql_instance_base_name`, `prereq_subnet_cidr_override` et `module_writable_secret_ids`.

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter NetBox sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Modifier le nom d'affichage et la description, et voir ce que `application_version` modifie ou non dans ce module |
| Lab 4 — Runtime et mise à l'échelle | Dimensionner le CPU et la mémoire, maintenir le worker d'arrière-plan de NetBox en activité, supprimer les démarrages à froid (cold starts) et répartir le trafic entre les révisions |
| Lab 5 — Ingress, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google en amont de NetBox |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et issues de Secret Manager, observer le déplacement automatique d'une variable nommée selon un identifiant vers Secret Manager, et ajouter des libellés et annotations au service |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en lancer une à la demande et identifier le fichier lu lors d'une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Disposer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de l'application |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer un équilibreur de charge HTTPS global, un WAF et un CDN en amont de NetBox, et faire fonctionner la connexion sur le nouveau nom d'hôte |
| Lab 11 — Cloud Storage et NFS | Trouver le point de montage des médias de NetBox, ajouter un bucket et un second montage GCS Fuse sans le perdre, et prouver qu'un fichier téléversé survit à une nouvelle révision |
| Lab 12 — Backend de base de données | Trouver la base de données et les identifiants de NetBox, identifier les paramètres qui les désignent réellement et exécuter de bout en bout une rotation automatique de mot de passe |
| Lab 13 — Jobs d'initialisation et sondes de santé | Étendre la chaîne de jobs d'init sans perdre le job `db-init` de NetBox, et voir ce que `additional_services` ajouterait |
| Lab 14 — Observabilité et santé | Ajuster les sondes de NetBox, créer un test de disponibilité (uptime check) et une stratégie d'alerte personnalisée |
| Lab 15 — Paramètres du module | Définir le fuseau horaire de NetBox et le superutilisateur initial, et apprendre lesquels d'entre eux n'agissent qu'une seule fois |
| Lab 21 — Cache Redis | Voir quelles variables Redis atteignent NetBox, et comment le paramètre `redis_auth` les modifie |
| Lab 22 — VPC Service Controls et journalisation d'audit | Activer la journalisation d'audit détaillée, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
