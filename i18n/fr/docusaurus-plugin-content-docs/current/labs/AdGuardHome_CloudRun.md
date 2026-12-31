---
title: "AdGuardHome on Cloud Run — Guide de lab"
description: "Lab pratique : déployez AdGuardHome sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/AdGuardHome_CloudRun.md @ ce7fdd13 sha256:a48bb03a4fe5 -->

# AdGuardHome on Cloud Run — Guide de lab {#adguardhome-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/AdGuardHome_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (Tâches 1 à 2) environ 25 à 35 minutes, dont une grande partie passée à attendre le build de l'image et le premier déploiement ; chaque lab de fonctionnalité prend de 5 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 6 à 7 heures.

AdGuard Home est un serveur open source de blocage de publicités et de traqueurs DNS à l'échelle du réseau, doté d'une console d'administration Web. Le module **AdGuard Home on Cloud Run** construit une image enveloppe légère avec Cloud Build (`FROM adguard/adguardhome:<tag>`, le tag étant tiré de `application_version` ; la valeur par défaut `latest` résout vers la version épinglée `v1.0.3`) et l'exécute en tant que service Cloud Run v2 (gen2, 1 vCPU / 512 Mio, CPU basé sur les requêtes) écoutant sur le port **3000**, avec une mise à l'échelle comprise entre zéro et une instance. Il n'y a **pas de base de données** (`database_type = "NONE"`) : AdGuard Home conserve toute sa configuration dans un fichier YAML unique et son journal des requêtes ainsi que ses statistiques dans un répertoire de travail. Le module y monte deux buckets Cloud Storage avec **GCS Fuse** — `gcs-$SERVICE-conf` sur `/opt/adguardhome/conf` et `gcs-$SERVICE-work` sur `/opt/adguardhome/work` (deux montages plutôt qu'un, car le répertoire parent contient également le binaire AdGuard Home et un montage unique le masquerait). Le point d'entrée de l'enveloppe vérifie que les deux répertoires disposent des droits d'écriture, affiche une bannière de portée et démarre `AdGuardHome --no-check-update -c <conf>/AdGuardHome.yaml -h 0.0.0.0 -w <work>`. Les éléments spécifiques à AdGuard Home proviennent de la configuration partagée de l'application AdGuard Home ; tout le reste — réseau, secrets, jobs, sécurité et surveillance — provient du socle App_CloudRun. Le module crée un secret : le mot de passe généré de l'administrateur `admin`. Lors du premier démarrage d'un nouveau site, le point d'entrée configure AdGuard Home avec cet administrateur avant que le site ne soit accessible, de sorte que personne ne voie d'assistant de configuration.

> **Ce déploiement ne dessert pas le DNS.** L'objectif d'AdGuard Home est de répondre aux requêtes DNS sur le port 53 (UDP et TCP) et au DNS chiffré sur des ports tels que 853. Cloud Run n'accepte que les requêtes HTTP(S) sur un seul port de conteneur, aucun de ces flux ne peut donc atteindre le conteneur, peu importe votre configuration. Ce que vous obtenez, c'est la **console d'administration Web** sur le port 3000 pour gérer les listes de filtres, les règles, les clients et les serveurs amont. Ne pointez pas vos appareils vers ce service en tant que résolveur DNS.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de filtrage d'AdGuard Home. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Base (Tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris la connexion à AdGuard Home. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables du formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes configurer → apply → vérifier → explorer → restaurer. Deux groupes (SQL personnalisé, base de données) n'ont aucune action à réaliser car il n'y a pas de base de données ; leurs labs expliquent pourquoi et montrent les protections. Le groupe de sauvegarde copie les buckets d'AdGuard Home au lieu d'une base de données.
- **Partie 3 — Exploiter, observer, dépannorer, supprimer (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer AdGuard Home avec les valeurs par défaut, vous connecter en tant qu'administrateur et retrouver chaque ressource créée | 25 à 35 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter AdGuard Home avec son propre compte de service au lieu de celui partagé par le locataire | 20 à 25 min | Non | Cloisonnement uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage et la description de l'application, épingler `application_version` et tracer la nouvelle image ainsi que la révision produite | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner les vCPU/la mémoire, maintenir une instance active, lire la configuration du build et comprendre pourquoi une seule instance constitue la limite | 25 à 35 min | Faible (uniquement lorsqu'une instance est maintenue active) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app`, placer l'authentification Google devant la console d'administration et accorder un rôle supplémentaire au compte de service | 15 à 30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et issues de Secret Manager, observer le déplacement automatique d'une variable nommée comme un identifiant vers Secret Manager, et ajouter des libellés/annotations au service | 20 à 30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Découvrir ce que la sauvegarde planifiée copie lorsqu'il n'y a pas de base de données, et apprendre à extraire la configuration d'AdGuard Home de son bucket | 10 min | Non | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur AdGuard Home et à quoi servent les champs de nommage NFS | 5 min | Non | Aucune |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant la console d'administration, sur un domaine nip.io ou personnalisé | 30 à 45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Relire les deux montages GCS Fuse, ajouter un bucket sans les perdre et prouver que la configuration survit à une nouvelle révision | 25 min | Faible | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Comprendre la configuration « sans base de données » d'AdGuard Home, quels champs de base de données sont sans effet ici, et les protections appliquées lors du plan | 10 min | Non | Aucune |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Ajouter des jobs d'initialisation chaînés, un job planifié qui lit le bucket de configuration et un service Cloud Run compagnon | 30 à 40 min | Faible | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes d'AdGuard Home, identifier les champs de sonde actifs, et ajouter un test de disponibilité ainsi qu'une alerte personnalisée | 20 min | Faible (nécessite une instance active) | Aucune |
| [Lab 15](#lab-15--access--networking-group-15) | 15 | Épingler le réseau VPC par son nom au lieu de vous fier à la découverte | 10 min | Non | Aucune |
| [Lab 16](#lab-16--redis-cache-group-16) | 16 | Observer ce que le module injecte lorsque Redis est activé — sur une application qui ne l'utilise pas | 10 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, puis vérifier s'il a réellement été créé | 20 à 30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer AdGuard Home depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser chaque ressource provisionnée.
- Expliquer ce que ce déploiement peut et ne peut pas faire sur Cloud Run (une console d'administration, pas un résolveur DNS), et où se trouve sa configuration.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a bien pris effet en consultant le service, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanné et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris l'ensemble des labs de fonctionnalités — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La Tâche 1 ajoute `SERVICE` et `SERVICE_URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les entrées indiquées par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms des variables.
- **Sécurité des mises à jour.** Les champs marqués comme sûrs pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non marqué** génère un avertissement indiquant que le changement risque de détruire ou de remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non marqués sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au niveau du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites **Revert** avant de commencer le lab suivant — à moins qu'un lab n'indique qu'un lab ultérieur s'appuie dessus. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; veillez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent présents, sauf si vous donnez à une entrée le même nom.
- **Vérifier en relisant l'objet déployé.** Un apply réussi au vert prouve seulement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la politique en direct, ou teste l'endpoint. Les tests de groupe sur ce module ont révélé que plusieurs paramètres s'appliquaient proprement sans aucun effet ; la relecture est le seul signal fiable.
- **Les variables du Groupe 0 ne sont jamais affichées dans le formulaire** — elles sont définies par la plateforme ou par un module wrapper. Voir l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **AdGuard Home (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue de confirmation du déploiement (**Deployment Confirmation**) et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme crée les buckets `conf` et `work`, construit l'image wrapper avec Cloud Build
   (`FROM adguard/adguardhome:v1.0.3` pour l'élément `latest` par défaut), et démarre le service avec
   les deux buckets montés. Il n'y a pas de base de données ni de job d'initialisation ; un secret contient le
   mot de passe administrateur généré. Les premiers
   déploiements prennent environ **10 à 20 minutes**, la majeure partie de ce temps étant consacrée à la construction de l'image.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~adguardhome" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL   (web admin console only, not a DNS resolver)"
   ```

La ligne de base avec les valeurs par défaut : 1 vCPU / 512 Mio, processeur basé sur les requêtes, `min_instance_count = 0`
(passage à zéro) et `max_instance_count = 1`, gen2, trafic public entrant, pas de base de données
(`database_type = "NONE"`), pas de NFS, pas de Redis, et trois buckets : `gcs-$SERVICE-conf` et
`gcs-$SERVICE-work` (ajoutés par la configuration d'AdGuard Home et montés) et
`gcs-$SERVICE-backups` (toujours créé par le socle).

Paramètres du Groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms (namespace) distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (ex. : prod, dev, t1) — la limite est fixée par la contrainte de GCP sur la longueur maximale de 30 caractères des ID de compte de service. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Vérifiez qu'AdGuard Home répond. Le site est déjà configuré, de sorte que le chemin racine redirige vers
   la page de connexion :

   ```bash
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$SERVICE_URL/"
   ```

   Attendez-vous à une redirection (3xx) vers `/login.html`. *La ligne de base du 2026-08-15 a enregistré une redirection vers `/install.html`, l'assistant d'installation (setup wizard) ; c'était avant que le module ne configure un nouveau site dès son premier démarrage. La redirection vers
   `/login.html` est un comportement amont, non mesuré ici.* Le service passe à l'échelle à zéro,
   de sorte que la première requête après une période d'inactivité entraîne l'attente d'un démarrage à froid (cold start).

2. Vérifiez le câblage de démarrage :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; c=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]; \
   print([p['containerPort'] for p in c.get('ports', [])]); \
   print([(m['name'], m['mountPath']) for m in c.get('volumeMounts', [])])"
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50 \
     | grep -E "WEB ADMIN CONSOLE ONLY|Config :|Work   :|WARN"
   ```

   Attendu : port `3000` ; volumes montés sur `/opt/adguardhome/conf` et `/opt/adguardhome/work` ;
   la bannière du point d'entrée nommant les deux répertoires, et **aucune** ligne `WARN … falling back to /tmp`
   (cette ligne indique qu'un point de montage est manquant et que rien ne sera persistant).

3. Lisez le mot de passe administrateur généré depuis Secret Manager :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~adguardhome-admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous en tant que `admin` avec ce mot de passe (la propre authentification d'AdGuard Home, et non une authentification gérée par RAD). Il n'y a pas d'assistant d'installation : le module a créé l'administrateur dès le premier démarrage, avant même que le site ne soit accessible. Il a également défini le port de l'interface web sur 3000 — les sondes et l'URL publique sont fixées sur ce port — et le port DNS sur 53 (qui ne peut de toute façon pas être atteint sur Cloud Run). Conservez le mot de passe en lieu sûr : quiconque peut lire le secret peut se connecter en tant que `admin`.

4. Confirmez que la configuration a bien été enregistrée dans le bucket :

   ```bash
   gcloud storage ls -r "gs://gcs-$SERVICE-conf/" "gs://gcs-$SERVICE-work/" | head -20
   ```

   Attendez-vous à trouver `AdGuardHome.yaml` dans le bucket `conf` : le point d'entrée l'a écrit lors du premier démarrage.
   *La connexion et la persistance ne faisaient pas partie du jeu de données de test ;
   le Lab 11 prouve que la configuration survit à une nouvelle révision.*

Ce que la ligne de base a provisionné, en un coup d'œil :

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # $SERVICE-files-export
gcloud secrets list --project="$PROJECT" --filter="name~adguardhome-admin-password" --format="value(name.basename())"            # the administrator password
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
```

Attendez-vous à un job (`$SERVICE-files-export`, la sauvegarde des fichiers du Lab 7), un secret (le mot de passe administrateur généré) et les trois buckets listés ci-dessus.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter AdGuard Home avec son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière IAM-deny facultative et pourquoi elle nécessite un accès au niveau de l'organisation.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire (Owner) de projet seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant destinataires pour les alertes de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. (ex. : &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécuter cette application avec SON PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et qu'elles ne peuvent pas lire les siens. Utilisez-le pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours d'exécution peut perturber une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une stratégie de refus IAM (deny policy) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé du locataire perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes qui peuvent toujours accéder aux ressources cloisonnées de cette application lorsque fence_enabled est activé : quiconque la déploie, ainsi que les administrateurs d'urgence (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "network" } # lowercase keys/values
dedicated_service_account_id = "adguardhome-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles attributions IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois stratégies d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: adguardhome-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~adguardhome-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-conf" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# AdGuard Home still starts under the new identity (both buckets reachable): no /tmp fallback warning
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect a 3xx (to the login page)
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50 | grep -c "falling back"   # 0
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du locataire : répertoriez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet pour les secrets de chaque application dans le locataire ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la stratégie IAM du bucket de stockage pour voir l'attribution par bucket : `gcloud storage buckets get-iam-policy "gs://gcs-$SERVICE-conf"`. (AdGuard Home possède son propre secret, le mot de passe administrateur généré.)
- **Barrière (procédure pas à pas en lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan sonde d'abord les autorisations de l'identité qui effectue le déploiement ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant l'autorisation manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application et une stratégie de refus qui bloque tout principal à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte chaque job et le service ; effectuez cette opération pendant une période calme. Le vider remet AdGuard Home sur le compte partagé. La nouvelle identité doit également pouvoir accéder aux buckets `conf` et `work` ; le module socle lui accorde l'accès aux propres buckets de l'application. Si elle ne le pouvait pas, le point d'entrée (entrypoint) se replierait sur `/tmp` et la configuration cesserait d'être persistante — vérifiez la présence de l'avertissement `falling back`.
- Le compte dédié et ses rôles de projet **sont supprimés lors de la destruction** (il est limité à l'application) ; le compte partagé du locataire ne l'est pas.
- `support_users` sont de véritables attributions IAM sur le projet, pas seulement des destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant en tant que compte partagé ; le compte dédié est supprimé par l'apply.

*Compte de service dédié vérifié sur `Odoo_CloudRun` ; la barrière n'a pas non plus été testée ici (elle nécessite des rôles d'organisation) ; non réexécuté sur AdGuard Home.*

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre une mise à jour de version jusqu'à une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"adguardhome"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. (ex. : 'adguardhome') |
| `application_display_name` | `"AdGuard Home"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme et la console Cloud Run. (ex. : 'AdGuard Home') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (ex. : 'AdGuard Home web admin console on Cloud Run') |
| `application_version` | `"latest"` | Oui | Tag de version appliqué à l'image de conteneur. Utilisez un tag préfixé par 'v' (ex. : 'latest', 'v1.0.3'). |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "AdGuard Home (lab)"              # free text
application_description  = "AdGuard Home admin console - lab" # becomes the Cloud Run service description
application_version      = "<an exact adguard/adguardhome tag, e.g. vX.Y.Z>"   # default "latest" builds v1.0.3
```

**Ce que font les champs AdGuard Home de ce groupe :**

- `application_display_name` est le nom affiché sur la plateforme et sur le tableau de bord de surveillance.
- `application_description` est transmis à la configuration de l'application AdGuard Home, et le module socle utilise cette valeur comme description du service Cloud Run.
- `application_version` est le tag `adguard/adguardhome` avec lequel l'image conteneur wrapper est construite `FROM`. Il est transmis en tant qu'argument de build `ADGUARDHOME_VERSION` (et non `APP_VERSION`, que le module socle définit lui-même). La valeur `latest` est traduite vers le `v1.0.3` épinglé, de sorte que le build par défaut soit reproductible ; toute autre valeur est utilisée telle quelle. Les tags d'AdGuard Home comportent un préfixe `v`.
- `application_name` (`adguardhome`) est la base de chaque nom de ressource — voir *Watch out for*.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** avec le mode avancé. Un changement de version lance un build **Cloud Build** de l'image wrapper (quelques minutes) et crée une nouvelle révision ; la description met à jour le service sur place. La configuration se trouve dans le bucket `conf`, et non dans le conteneur, de sorte qu'une nouvelle révision la conserve.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(description,spec.template.spec.containers[0].image)"
# AdGuard Home admin console - lab   …/adguardhome:<your tag> (or its digest)
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
```

Ouvrez ensuite l'URL : vous obtenez la page de connexion et le même administrateur, car `AdGuardHome.yaml` se trouve dans le bucket `conf`. *Augmentation de version, build et nouvelle révision vérifiés sur `App_CloudRun` ; non réexécuté sur AdGuard Home.*

#### Pour aller plus loin {#explore-further-1}

- Le pied de page du tableau de bord indique la version d'AdGuard Home en cours d'exécution ; comparez-la avec le tag que vous avez défini. L'image s'exécute avec `--no-check-update`, de sorte que le propre système de mise à jour intégré d'AdGuard Home est désactivé — les mises à niveau s'effectuent uniquement via `application_version`.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Tous deux sont intégrés dans chaque nom de ressource ; une modification crée un service, des buckets et des secrets entièrement nouveaux et rend orphelins ou détruit les anciens — y compris `gcs-$SERVICE-conf`, qui contient toute la configuration.
- `application_name` plus `tenant_id` doivent respecter la limite de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.
- Un tag qui n'existe pas fait échouer l'étape Cloud Build ; le service conserve sa révision précédente.
- AdGuard Home migre `AdGuardHome.yaml` vers son schéma actuel lorsqu'une version plus récente démarre (comportement en amont). Revenir à un `application_version` plus ancien après une mise à niveau n'est pas testé ; copiez d'abord le bucket `conf` (Lab 7).

#### Rétablir {#revert-1}

```hcl
application_display_name = "AdGuard Home"
application_description  = "AdGuard Home web admin console on Cloud Run (configuration management only — see module docs for the DNS-port limitation)"
application_version      = "latest"
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner le conteneur d'AdGuard Home, choisir entre la mise à l'échelle à zéro et une instance chaude, et découvrir comment l'image est construite.

**Vous allez :** augmenter le CPU/la mémoire et maintenir une instance chaude · étiqueter et annoter le service · lire la configuration du build et le sélecteur de source d'image · comprendre pourquoi une seule instance constitue la limite.
**Durée :** 25–35 min · **Coût :** faible — uniquement tant que `min_instance_count = 1` maintient une instance chaude · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support sans déployer le conteneur AdGuard Home. |
| `container_image_source` | `"custom"` | **Non** | Détermine la source de l'image de conteneur. Utilisez 'custom' (par défaut) pour construire une image wrapper légère via Cloud Build (ajoute le point d'entrée compatible avec le stockage persistant à l'image officielle), ou 'prebuilt' pour déployer directement l'image officielle AdGuard Home (les répertoires de configuration/de travail ne seront pas reliés au stockage persistant). |
| `container_image` | `"adguard/adguardhome"` | Oui | URI complète de l'image de conteneur à déployer. Par défaut, l'image officielle AdGuard Home provenant de Docker Hub. Remplacez-la pour utiliser une image personnalisée ou une copie mise en miroir (par ex. 'us-docker.pkg.dev/my-project/my-repo/adguardhome:latest'). |
| `container_build_config` | voir `variables.tf` | Oui | Configuration du build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = "" &#125;. |
| `enable_image_mirroring` | `true` | Oui | Met l'image de conteneur en miroir dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de téléchargement de GitHub Container Registry en production. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. (par ex. '1000m', '2000m') |
| `memory_limit` | `"512Mi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. (par ex. '512Mi', '1Gi', '2Gi') |
| `min_instance_count` | `0` | Oui | Nombre minimal d'instances de conteneur Cloud Run. Définissez sur 0 (valeur par défaut du module) pour activer la mise à l'échelle à zéro — sûr ici puisque la configuration et le journal des requêtes d'AdGuard Home persistent sur des volumes GCS et non en mémoire. Plage valide : 0–1000. |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Plage valide : 1–1000. |
| `container_port` | `3000` | Oui | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. La console d'administration web d'AdGuard Home écoute sur le port 3000 (le module définit cette valeur au premier démarrage). REMARQUE : il s'agit uniquement du port de l'interface utilisateur web — ce n'est PAS le port DNS 53, que ce module ne peut pas exposer sur Cloud Run. Conservez le port web propre d'AdGuard Home à 3000, sous peine de voir la sonde de santé et l'URL publique de cette plateforme (toutes deux fixées à container_port) ne plus correspondre à ce sur quoi le conteneur écoute réellement. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le protocole HTTP/1.1 standard ou 'h2c' pour HTTP/2 en clair. |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour un démarrage plus rapide et une mise en réseau améliorée. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes que Cloud Run autorise pour une seule requête. Plage valide : 0–3600. (par ex. 300) |
| `cpu_always_allocated` | `false` | Oui | Lorsque cette option est activée, le conteneur Cloud Run se voit allouer du CPU à tout moment (facturation basée sur l'instance). La console d'administration web d'AdGuard Home est une application simple de type requête/réponse dans cette configuration de déploiement (la résolution DNS n'est pas accessible — consultez la documentation du module). Par conséquent, la valeur par défaut du module est false (facturation basée sur les requêtes, compatible avec la mise à l'échelle à zéro). Ne définissez sur true que si vous comptez sur le travail d'arrière-plan en cours d'exécution d'AdGuard Home (rafraîchissement programmé de la liste de filtres) pour qu'il continue de s'exécuter même lorsqu'aucune requête de la console d'administration n'est en cours. |
| `enable_cloudsql_volume` | `false` | Oui | Monte l'instance Cloud SQL sur le service Cloud Run en tant que volume exposant un socket de domaine Unix pour les connexions par socket à Cloud SQL. Le point d'entrée résout automatiquement les chemins de socket vers localhost TCP. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté. (par ex. '/cloudsql') |
| `traffic_split` | `[]` | Oui | Définit l'attribution du trafic entre les révisions Cloud Run pour les déploiements canary ou blue-green. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées spécifiquement à la ressource de service Cloud Run. |

**Pourquoi les valeurs par défaut sont celles-ci.** La console d'administration étant un petit programme Go, 1 vCPU / 512 Mo suffisent. Rien d'autre n'étant accessible que la console, il n'y a aucune raison de maintenir une instance active : `min_instance_count = 0` se réduit à zéro après environ 15 minutes d'inactivité et `cpu_always_allocated = false` ne facture le CPU que pendant le traitement d'une requête. Le compromis est un démarrage à froid (cold start) lors de la première visite. `max_instance_count = 1` maintient un rédacteur unique sur `AdGuardHome.yaml` et le répertoire de travail, qui résident sur des montages GCS Fuse ne fournissant aucun verrouillage entre les instances.

**Les champs d'image de ce groupe.**

- `container_image_source = "custom"` (par défaut) construit le wrapper avec Cloud Build : `ADGUARDHOME_VERSION` provient de `application_version`, et le Dockerfile ainsi que le point d'entrée proviennent du répertoire `scripts` de la configuration de l'application AdGuard Home. `"prebuilt"` déploierait `container_image` (`adguard/adguardhome`) directement, **sans le point d'entrée du wrapper**, de sorte que la commande de démarrage et les chemins propres de l'image s'appliqueraient à la place. *Non testé sur ce module.*
- `container_build_config` est fusionné par le socle par-dessus les paramètres de build de l'application : tout `dockerfile_path`, `context_path` ou `artifact_repo_name` non vide que vous définissez remplace la valeur de l'application, vos `build_args` sont ajoutés à `ADGUARDHOME_VERSION`, puis le socle ajoute `APP_VERSION`. Laissez cette valeur sur `{ enabled = true }` à moins d'ajouter un argument de build que votre propre Dockerfile lit ; `enabled = false` désactive le build.
- `enable_image_mirroring` détermine si le socle copie les images dans l'Artifact Registry du projet.
- `deploy_application = false` provisionne tout à l'exception du service Cloud Run lui-même.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "1Gi"                     # headroom for large filter lists
min_instance_count  = 1                         # no cold starts; bills one instance continuously
timeout_seconds     = 600
service_labels      = { tier = "network" }
service_annotations = { "lab/owner" = "<your-name>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Une nouvelle révision est créée (les ressources, la mise à l'échelle, les étiquettes et les annotations font partie du modèle). Les buckets ne sont pas modifiés. Comptez environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier|lab/owner|execution-environment"
```

Attendu : `memory: 1Gi`, `minScale: '1'`, `maxScale: '1'`, `cpu-throttling: 'true'` (CPU basé sur les requêtes), `execution-environment: gen2`, `timeoutSeconds: 600`, ainsi que votre étiquette et votre annotation. *Vérifié sur `App_CloudRun` ; non réexécuté sur AdGuard Home.*

#### Pour aller plus loin {#explore-further-2}

- Lisez le build qui a produit l'image en cours d'exécution : `gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3` et ouvrez le journal le plus récent pour voir `ADGUARDHOME_VERSION` transmis en tant qu'argument de build.
- `cpu_always_allocated = true` maintient le CPU alloué entre les requêtes. La console ne fait rien entre les requêtes, cela ne fait donc qu'ajouter des coûts ici.
- Essayez `min_instance_count = 2` avec `max_instance_count = 1` pour observer la validation au moment du plan (plan-time validation).

#### Points de vigilance {#watch-out-for-2}

- `container_port` doit rester `3000` **et** correspondre au port de l'interface web dans `AdGuardHome.yaml`, que le module définit sur 3000 au premier démarrage. Le module transmet `container_port` à la configuration de l'application, de sorte que sa modification déplace le port Cloud Run ainsi que les deux sondes — vers un port sur lequel AdGuard Home n'écoute pas, à moins de le modifier également dans `AdGuardHome.yaml`.
- N'augmentez pas `max_instance_count` et n'utilisez pas `traffic_split` : ces deux actions risquent de placer deux instances sur la même configuration et le même répertoire de travail.
- `execution_environment = "gen1"` n'est pas pris en charge pour les volumes GCS Fuse ; conservez `gen2`.
- `enable_cloudsql_volume = true` est rejeté au moment du plan (nécessite une base de données), et `cloudsql_volume_mount_path` ainsi que `container_protocol` n'ont rien sur quoi agir ici.

#### Rétablir {#revert-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "512Mi"
min_instance_count  = 0
timeout_seconds     = 300
service_labels      = {}
service_annotations = {}
```

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL de la console d'administration `run.app`, exiger une
> connexion Google avant d'y accéder et accorder un rôle supplémentaire au compte de service.

**Vous allez :** restreindre l'ingress et observer les différentes erreurs 404 · choisir un mode d'egress · lire (ou
appliquer) l'IAP et voir les garde-fous au moment du plan · ajouter un rôle IAM au compte de service d'exécution.
**Durée :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration
externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la
Console Cloud (API et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux
projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic sont autorisées à atteindre le service Cloud Run (par ex. 'all', 'internal', 'internal-and-cloud-load-balancing'). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est routé à travers le réseau VPC. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs puissent accéder à la console d'administration d'AdGuard Home. Recommandé, puisque la console elle-même contrôle la politique de filtrage DNS pour le récepteur (non fonctionnel sur cette plateforme). |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via l'IAP. S'applique uniquement lorsque enable_iap est à true (par ex. ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés via l'IAP. S'applique uniquement lorsque enable_iap est à true (par ex. ['group:engineering@example.com']). |
| `additional_cloudrun_sa_roles` | `[]` | Oui | Rôles IAM supplémentaires à accorder au compte de service Cloud Run en plus de l'ensemble standard. |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (sans configuration externe) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise sur place (in-place), environ 2 minutes. Aucun changement de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/` répond à nouveau avec sa redirection. *Vérifié sur `App_CloudRun` ; non réexécuté sur AdGuard Home.*

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion d'AdGuard Home.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoker et aucun `allUsers`.
- **Garde-fous, sans marque :** définissez `enable_iap = true` sans utilisateurs ou dans un projet sans
  écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est délibéré : activer l'IAP
  supprime l'accès public lors du même apply, donc un échec ultérieur laisserait l'application
  inaccessible par quiconque.
- `vpc_egress_setting = "ALL_TRAFFIC"` envoie les appels sortants d'AdGuard Home (téléchargements
  de listes de filtres, recherches DNS amont effectuées par la console) via Cloud NAT. Vérifiez que le service renvoie toujours 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais signifient des choses différentes : `404 Page not found` = ingress interne ;
  la page `Error 404 (Not Found)!!1` de Google = permission d'invoker manquante ; la réponse d'AdGuard Home elle-même =
  chemin incorrect.
- L'IAP et Cloud CDN sont mutuellement exclusifs — ne combinez pas l'IAP avec le `enable_cdn` du lab 10.
- L'IAP ajoute une connexion Google devant la console ; AdGuard Home demande toujours sa propre
  connexion administrateur derrière. L'IAP est bien adapté ici : la console est la seule chose accessible, et seuls
  les administrateurs en ont besoin.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

Désactiver l'IAP restaure la liaison d'invoker public.

**`additional_cloudrun_sa_roles`** ajoute des rôles IAM au niveau du projet au compte de service
avec lequel la révision s'exécute (celui partagé par le tenant, ou le dédié du lab 2). AdGuard Home n'appelle aucune
API Google, il n'en a donc pas besoin ; le champ existe pour les applications qui le nécessitent. Pour le voir fonctionner :

```hcl
additional_cloudrun_sa_roles = ["roles/monitoring.viewer"]
```

```bash
SA=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)")
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~$SA" --format="value(bindings.role)" | grep monitoring.viewer
```

Le rôle est accordé à l'ensemble du compte, donc avec le compte partagé par le tenant, chaque application du
tenant l'obtient — préférez d'abord le compte dédié (lab 2). Remettez la liste à `[]` pour
le supprimer. *Code uniquement ; non testé lors d'un test enregistré.*

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en clair portant un nom d'identifiant en secret · ajouter une annotation de service personnalisée et des labels de service.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. AdGuard Home lit la quasi-totalité de sa configuration depuis son propre fichier YAML plutôt que depuis des variables d'environnement, ce qui rend cette option rarement nécessaire. |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. Le mot de passe de l'administrateur est généré par le module et ne nécessite aucune saisie ici (par ex. &#123; MY_SECRET = "my-secret-name" }). |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte sous forme de secret portant le même nom. Masqué dans les projets gérés par RAD. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez à null pour désactiver les notifications de rotation (par ex. '2592000s' pour 30 jours). |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. Plage valide : 0 à 300 (par ex. 30). |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service va référencer (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les politiques d'organisation restreignant l'emplacement) :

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`. *Vérifié sur `App_CloudRun` ; non réexécuté sur AdGuard Home.*

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez le secret créé par le module pour `LAB_PASSWORD` : `gcloud secrets describe "$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())" --limit=1)" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le `s` pour voir la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — ce sont des annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification ; rien n'est soumis à rotation (AdGuard Home n'a pas de mot de passe de base de données à faire pivoter — lab 12).
- **AdGuard Home ne lit aucune de ses propres variables d'environnement.** Tous ses paramètres résident dans `AdGuardHome.yaml` (écrits au premier démarrage et par la console), de sorte que les variables de ce lab atteignent le conteneur mais ne modifient en rien le comportement d'AdGuard Home ; le lab démontre le mécanisme de la plateforme. Modifiez les paramètres d'AdGuard Home dans sa console.
- **Ne définissez jamais `PORT`.** Cloud Run le définit à partir de `container_port` et rejette une révision qui le définit.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et faites un apply. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** voir ce que la sauvegarde planifiée du socle copie sur un module sans base de données, et comment effectuer vous-même une copie de la configuration d'AdGuard Home.

**Vous allez :** trouver le job de sauvegarde de fichiers et sa planification · voir ce que fait `backup_retention_days` ici · comprendre le rôle d'un import ici · copier les buckets `conf` et `work`.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucune.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron définissant le moment où le job automatisé de sauvegarde de la base de données s'exécute. Laissez vide pour désactiver les sauvegardes planifiées (par ex. '0 2 * * *' pour tous les jours à 02:00 UTC). |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde dans le bucket de sauvegarde GCS (par ex. 7, 30). |
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'import de base de données lors du déploiement. Configurez backup_source, backup_file et backup_format avant d'activer. |
| `backup_source` | `"gcs"` | **Non** | Système source depuis lequel le fichier de sauvegarde est récupéré. Utilisez 'gcs' ou 'gdrive'. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à importer. Utilisé uniquement lorsque enable_backup_import est à true (par ex. 'backup.sql'). |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde à importer (par ex. 'sql', 'gz', 'tar', 'auto'). |

**Ce qui s'applique ici.** Avec `database_type = "NONE"`, le socle ne trouve aucune instance Cloud SQL et ne crée donc aucun job `db-export`. Comme ce site possède ses propres buckets, il crée à la place le job `$SERVICE-files-export`, et le planificateur `$SERVICE-backup-schedule` le lance à `backup_schedule`. Le job copie les fichiers de `gcs-$SERVICE-conf` et `gcs-$SERVICE-work` dans `files/conf/` et `files/work/` du bucket de sauvegardes `gcs-$SERVICE-backups` ; un site sans dossier sur le disque partagé n'obtient aucune archive `backups/backup-<time>.tar.gz`, seulement cette copie. Les fichiers sont copiés tels quels ; contrairement à un disque partagé, les fichiers SQLite ne sont pas vérifiés. `backup_retention_days` n'a rien à supprimer sur ce site : le job de sauvegarde supprime les archives plus anciennes que ce nombre de jours, et un site ne comportant que des buckets n'en a aucune ; la copie active dans `files/` n'est jamais purgée. `enable_backup_import = true` n'est plus refusé lors du plan ; la fin de l'étape 3 indique son rôle ici. `backup_source` et `backup_format` ne sont lus que par un import, tout comme `backup_file` (un nom de fichier brut que le socle recherche dans le bucket de sauvegardes).

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_retention_days = 21          # how long the backup job keeps archives (this site has none)
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Seul le paramètre de rétention du job de sauvegarde change ; le service n'est pas touché. Environ 1 minute.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-files-export"   # one job
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep "$SERVICE"                       # $SERVICE-backup-schedule
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle            # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Ne soumettez pas `enable_backup_import = true` sur ce site en cours d'exécution. Avant que la sauvegarde des fichiers n'existe, le plan le refusait (*"enable_backup_import = true requires database_type to be set to a valid database engine (not "NONE")."*). Désormais, la mise à jour crée le job `$SERVICE-files-import` et l'exécute. Un site sans dossier sur le disque partagé n'a pas d'archive, de sorte que `backup_file` peut rester en l'état : le job recopie chaque bucket depuis `files/<bucket>/` du bucket de sauvegardes du site, et ce uniquement lorsqu'aucun des buckets du site ne contient de fichier. Sur ce site actif, dont les buckets contiennent des fichiers, il s'arrête avec le message *"ERROR: bucket … already holds files. Files that are there are never replaced. Nothing has been changed."* (ou, tant qu'aucune sauvegarde n'a encore été exécutée, avec *"… holds no copy of a bucket of this site, so there is nothing to restore."*) et la mise à jour échoue. Pour restaurer, déployez un nouveau site avec `deploy_application = false`, copiez le dossier `files/` de l'ancien bucket de sauvegardes du site vers le nouveau (`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), puis mettez à jour avec `deploy_application = true` et `enable_backup_import = true` ; consultez *A site that has only buckets* dans le [guide App_CloudRun](../modules/App_CloudRun.md). *Lu à partir du code du socle (`App_CloudRun/files_backup.tf` et ses deux scripts) ; non exécuté sur AdGuard Home. La configuration "sans base de données" est validée sur `App_CloudRun`, et l'enregistrement de test du 2025-08-15 a appliqué le groupe 7 sur AdGuard Home avec succès.*

**Protéger votre configuration.** Tout ce qu'AdGuard Home conserve se trouve dans deux buckets : `gcs-$SERVICE-conf` contient `AdGuardHome.yaml` (filtres, règles, clients, serveurs amont et compte administrateur) et `gcs-$SERVICE-work` contient le journal des requêtes et les statistiques. Le fichier de configuration est ce qui importe ; copiez-le avant des modifications risquées :

```bash
gcloud storage cp -r "gs://gcs-$SERVICE-conf/*" "gs://gcs-$SERVICE-backups/manual-$(date +%Y%m%d)/conf/"
gcloud storage ls -r "gs://gcs-$SERVICE-backups/"
```

Pour restaurer, recopiez le fichier dans le bucket `conf` et forcez une nouvelle révision (le lab 11 montre comment faire). *Code uniquement ; non testé ici.*

#### Points de vigilance {#watch-out-for-5}

- `backup_retention_days` s'applique uniquement aux archives du job de sauvegarde dans `backups/` : une copie que vous placez vous-même dans le bucket de sauvegardes n'est jamais supprimée par celui-ci. Effectuez une copie ailleurs pour une conservation à long terme.
- Le bucket de sauvegardes et le bucket de stockage sont tous deux supprimés lors de la suppression du déploiement (`force_destroy`). Téléchargez une copie avant de tout détruire.
- `AdGuardHome.yaml` contient le hachage du mot de passe administrateur ; traitez toute copie de ce fichier comme une information d'identification (credential).

#### Rétablir {#revert-5}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, voir ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses dépendances · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build lors d'un push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** aucun (les environnements de Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (scopes `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build qui compile et déploie automatiquement l'application lorsqu'un code est poussé sur le dépôt GitHub configuré. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui | Jeton d'accès personnel GitHub (PAT) utilisé pour authentifier Cloud Build auprès du dépôt GitHub. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Préféré pour les dépôts au niveau d'une organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. Utilisé uniquement lorsque enable_cicd_trigger est à true. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer le pipeline CI/CD vers un pipeline Google Cloud Deploy géré. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Utilisé uniquement lorsque enable_cloud_deploy est à true. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `cicd_enable_cloud_deploy` | `false` | Oui | Détermine si le déclencheur Cloud Build CI/CD crée des releases Google Cloud Deploy (true) ou met directement à jour le service Cloud Run (false). |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique de Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de chaque image. Les images ne sont refusées que lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (sans configuration externe) :

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est déclaré sur ce module (groupe 0) mais **non transmis** par `AdGuardHome_CloudRun/main.tf`, de sorte que la valeur par défaut du socle (`ALWAYS_ALLOW`) s'applique quel que soit votre choix ; Binary Authorization est enregistré sur le service mais rien n'est bloqué.

CI/CD (externe — uniquement si vous disposez d'un dépôt et d'identifiants) :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$", ignored_files = ["**.md"] }
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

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

Attendez-vous à un déclencheur dont le nom contient votre tenant et le nom de votre application, ainsi qu'un nouveau build (et une nouvelle révision) pour chaque push sur la branche. *Binary Authorization vérifié sur `App_CloudRun` ; le pipeline GitHub constitue une configuration externe et ne fait pas partie de cet enregistrement.*

AdGuard Home est déjà compilé à partir d'un Dockerfile (le wrapper et son script de point d'entrée dans la configuration d'AdGuard Home), de sorte qu'un dépôt contenant ces deux fichiers suffit pour que le déclencheur le compile.

#### Pour aller plus loin {#explore-further-5}

- **Barrières de sécurité.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au plan avec un message explicite.
- **Cloud Deploy** *(externe)* : lorsque le déclencheur fonctionne, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attesteur de la politique, y compris lors des retours arrière (rollbacks).
- Cloud Deploy constitue un **second chemin d'exécution** : chaque étape possède son propre service et ses propres jobs. Le fait de savoir si chaque étape bénéficie de ses propres montages `conf`/`work` sur AdGuard Home n'a pas été testé ; vérifiez les volumes des services d'étape avant de configurer une étape.
- Le jeton GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attesteur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** comprendre que les scripts SQL personnalisés nécessitent une base de données, et que le module les refuse au lieu de ne rien faire silencieusement.

**Vous allez :** soumettre la fonctionnalité et lire le refus au moment du plan · apprendre à quoi servent les deux champs NFS renseignés dans ce groupe.
**Temps :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL à exécuter. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin au sein du bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur de base de données root. Utilisé uniquement lorsque enable_custom_sql_scripts est à true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume Cloud Run utilisé pour le montage NFS. (ex. 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour effectuer une découverte automatique ou en créer une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée. L'ID de déploiement est ajouté pour garantir l'unicité. (ex. 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. AdGuard Home n'en a pas — sa configuration est un fichier YAML situé dans le bucket `conf`.

Les trois champs NFS de ce groupe appartiennent au Lab 11 : `nfs_instance_name` cible une VM de serveur NFS spécifique au lieu de découvrir automatiquement celle de Services_GCP, `nfs_instance_base_name` nomme une VM NFS intégrée dans un déploiement autonome, et `nfs_volume_name` est le nom du volume dans la révision. Les trois sont transmis au socle mais ne sont lus que lorsque `enable_nfs = true`, que AdGuard Home laisse désactivé.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Le plan échoue : *"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not "NONE")."* Rien n'est modifié. `custom_sql_scripts_use_root` est lu uniquement par ce job.

#### Étape 3 — Vérifier {#step-3--verify-7}

La dernière opération du déploiement indique l'échec du plan et le service dessert toujours sa révision actuelle (`curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` → la redirection habituelle). *La protection est assurée par la validation du socle ; "pas de base de données" est prouvé sur `App_CloudRun`.*

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer la console d'administration d'AdGuard Home derrière un équilibreur de charge HTTPS global doté d'un pare-feu applicatif web, d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule les entrées) · accéder à la console sur un nom d'hôte `nip.io` automatique · prouver que les sondes XSS et d'injection SQL sont bloquées · activer le CDN.
**Temps :** 30–45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert globale, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une politique de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. ['203.0.113.0/24']) |
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor est à true. (ex. ['analytics.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global. Utilisé uniquement lorsque enable_cloud_armor est à true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définir à 0 pour désactiver. (ex. 7) |
| `delete_untagged_images` | `true` | Oui | Lorsque défini à true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée. Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définir à 0 pour désactiver la suppression basée sur l'âge. (ex. 30)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée. Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (politique de sécurité, NEG, service backend, table de routage URL, IP globale, certificat, proxy HTTPS, règles de transfert) et à une modification des entrées sur le service. L'apply prend entre 5 et 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes de plus.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# The console through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                      # the usual 3xx
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles incluent votre plage administrative, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un b bannissement basé sur le taux, et les deux URLs de sonde renvoient **403**. *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur AdGuard Home.*

#### Pour aller plus loin {#explore-further-6}

- **Domaine personnalisé :** créez un enregistrement `A` pour `adguard.<your-domain>` pointant vers `LB_IP`, puis définissez `application_domains = ["adguard.<your-domain>"]`. Surveillez le certificat avec `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte : `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès au CDN avec `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` lors de requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-7}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200 jusque-là. Patientez avant de conclure que la politique ne fonctionne pas.
- Pointez votre navigateur vers le nom d'hôte de l'équilibreur de charge une fois que Cloud Armor est activé ; l'URL `run.app` est fermée.
- Les règles OWASP inspectent le corps des requêtes. Enregistrer une règle de filtrage personnalisée contenant du texte ressemblant à du script ou du SQL peut les déclencher et renvoyer 403 ; consultez le journal des requêtes de l'équilibreur de charge pour identifier la règle qui s'est déclenchée. *Non testé sur AdGuard Home.*
- Le module ne définit aucune politique de cache CDN propre, les valeurs par défaut de Cloud CDN décident donc de ce qui est mis en cache. La console étant une interface d'administration authentifiée, le CDN n'apporte pas grand-chose ici ; vérifiez les en-têtes ci-dessus avant de vous y fier.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est activé.
- `image_retention_days`, `max_images_to_retain` et `delete_untagged_images` ne peuvent pas nettoyer l'Artifact Registry partagé que possède Services_GCP (voir le tableau).
- Ne combinez pas le CDN avec IAP (Lab 5).
- **L'équilibreur de charge ne rend pas le DNS accessible.** Il s'agit d'un équilibreur de charge HTTPS destiné uniquement à la console ; le port 53 n'est toujours pas desservi.

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière supprime l'équilibreur de charge, la politique, le certificat et l'adresse IP, et remet les entrées à votre valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** relire les deux points de montage GCS Fuse qui conservent l'état d'AdGuard Home, ajouter un bucket sans les perdre, et prouver que la configuration survit à un nouveau réplica (revision).

**Vous allez :** lire les montages `conf` et `work` du réplica · ajouter un bucket et un troisième montage à côté d'eux · effectuer une modification → nouveau réplica → relecture.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un anneau de clés et des clés KMS ; elles n'ont pas été testées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Liste des buckets GCS à provisionner en plus du déploiement d'AdGuard Home, EN PLUS des deux buckets ('conf' et 'work') que ce module provisionne toujours pour la configuration et la persistance des journaux de requêtes et des statistiques d'AdGuard Home. Laissez la valeur par défaut sauf si vous avez besoin de buckets supplémentaires. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs a la valeur true. (par ex., '/mnt/nfs') |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers à l'intérieur du conteneur via GCS Fuse. Vos entrées sont ajoutées aux propres montages de ce module pour les répertoires 'conf' et 'work' d'AdGuard Home ; une entrée portant l'un de ces noms remplace ce montage. |
| `manage_storage_kms_iam` | `false` | **Non** | Lorsque cette option est activée (true), crée un anneau de clés KMS CMEK et accorde au compte de service GCS le rôle d'chiffreur/déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Lorsque cette option est activée (true), crée une clé KMS Artifact Registry et active le chiffrement au repos des images de conteneur avec une clé gérée par le client. |

**Comment AdGuard Home utilise ce groupe.** La configuration d'AdGuard Home ajoute deux buckets,
`gcs-$SERVICE-conf` et `gcs-$SERVICE-work` (via la propre liste de buckets du module, de sorte qu'ils existent
quoi que vous mettiez dans `storage_buckets`), et les monte avec GCS Fuse à
`/opt/adguardhome/conf` et `/opt/adguardhome/work`, avec les options de montage `implicit-dirs`,
`stat-cache-ttl=60s` et `type-cache-ttl=60s`.

**Vos entrées `gcs_volumes` sont ajoutées aux deux montages.** Le socle joint votre liste et celle du
module par `name`. Seule une entrée nommée `conf` ou `work` remplace le montage du module, n'utilisez donc pas ces noms. Avec un autre chemin, le point d'entrée constate que le répertoire n'est pas accessible en écriture, journalise
`WARN … falling back to '/tmp/…'`, et AdGuard Home démarre **comme un site neuf et vide** sur le
disque du conteneur (administrateur `admin`, mot de passe généré). Votre configuration réelle se trouve alors
toujours dans le bucket. *À lire dans le code.*

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "lab-files", versioning_enabled = true },   # a new bucket
]
gcs_volumes = [
  # A new mount; bucket_name empty = derived from the storage_buckets entry "lab-files"
  { name = "lab-files", bucket_name = "", mount_path = "/mnt/lab-files", readonly = true },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-lab-files` et un nouveau réplica avec trois volumes. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|mountOptions"
# expect the conf, work and lab-files buckets at their three mount paths
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50 | grep -c "falling back"   # 0
```

**Modification → nouveau réplica → relecture.** Dans la console, ajoutez une règle de filtrage personnalisée (par exemple
`||example.org^`). Forcez ensuite un nouveau réplica :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Ouvrez à nouveau l'URL : vous obtenez la page de connexion, et après vous être connecté, la règle est toujours présente. La
règle se trouve également dans le bucket :
`gcloud storage cat "gs://gcs-$SERVICE-conf/AdGuardHome.yaml" | grep -n "example.org"`. (La prochaine
**mise à jour** (Update) supprime à nouveau la variable `LAB_RESTART` ; cela est sans conséquence.) *Montages GCS Fuse vérifiés
sur `Odoo_CloudRun` ; le test
du 15/08/2026 a appliqué le groupe 11 sur AdGuard Home et s'est soldé par un succès, mais n'a pas testé la persistance d'une modification.*

#### Pour aller plus loin {#explore-further-7}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-conf" --format="value(default_kms_key)"`.
- `enable_nfs = true` monterait le partage NFS partagé sur `nfs_mount_path` (`/mnt/nfs`), que
  AdGuard Home n'utilise pas. *Non testé.*

#### Points de vigilance {#watch-out-for-8}

- **Ne nommez pas une entrée `gcs_volumes` `conf` ou `work`** (ci-dessus). Si vous le faisiez, sa suppression réafficherait les données du
  bucket lors du réplica suivant.
- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy`
  vaut par défaut true). Les buckets `conf` et `work` sont ajoutés par le module et ne sont pas affectés.
- **Chevauchement de réplicas.** La version amont d'AdGuard Home conserve ses statistiques et ses sessions dans des fichiers de base de données bbolt dans le répertoire work, et bbolt détient un verrou de fichier exclusif pendant toute la durée de vie du processus. Sur Cloud Run, un réplica sortant peut rester actif pendant que le nouveau démarre ; sur un autre module utilisant bbolt, cela empêchait tous les réplicas suivants de démarrer. Si cela se produit ici via GCS Fuse, cela **n'a pas été testé**. La valeur par défaut `min_instance_count = 0` permet aux réplicas inactifs de s'arrêter ; si un nouveau réplica échoue à sa sonde de démarrage après une mise à jour, consultez ses journaux pour y déceler une erreur de verrouillage ou de délai d'attente (timeout) sur le répertoire work.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []     # DELETES gs://gcs-<SERVICE>-lab-files and its objects
gcs_volumes     = []     # the module's own conf and work mounts stay
```

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** comprendre la configuration « sans base de données » du module et les mécanismes de protection qui garantissent sa cohérence.

**Vous allez :** confirmer l'absence de base de données ou de proxy Cloud SQL · voir le plan refuser la rotation ·
apprendre quels champs de ce groupe n'ont aucun effet sur ce module, et utiliser celui qui en a un.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **Non** | Moteur de base de données. AdGuard Home ne possède pas de base de données externe (toute la configuration réside dans un fichier YAML local), cette valeur prend donc NONE par défaut et ne doit pas être modifiée. (par ex., 'NONE') |
| `application_database_name` | `"adguardhome"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. Non utilisé — AdGuard Home n'a pas de base de données externe (database_type est NONE). (par ex., 'adguardhome') REMARQUE : cette valeur NE nomme PAS la base de données. Les deux socles déduisent le nom réel de la base de données du NOM DU SERVICE seul (database_name_full, les tirets étant remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"adguardhome"` | Oui | Nom d'utilisateur de la base de données créé pour l'application. Non utilisé — AdGuard Home n'a pas de base de données externe (database_type est NONE). (par ex., 'adguardhome') REMARQUE : cette valeur NE nomme PAS l'utilisateur de la base de données. Les deux socles déduisent l'utilisateur réel du NOM DU SERVICE seul (database_user_full, les tirets étant remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur en caractères du mot de passe de l'utilisateur de la base de données généré aléatoirement. Plage valide : 16 à 64 caractères. (par ex., 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours l'ancienne, et l'ancienne version est détruite, il n'y a donc aucun retour arrière (rollback). Toute connexion à la base de données échoue alors jusqu'à ce que le job de création de base de données (db-create) soit relancé manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run. (par ex., 90) |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline) créée lorsqu'aucune instance existante n'est trouvée. L'ID de déploiement y est ajouté pour garantir l'unicité. (par ex., 'app-sql') |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer le secret du mot de passe de la base de données en plus du DB_PASSWORD standard. Laissez vide pour n'utiliser que DB_PASSWORD. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'hôte de la base de données en plus du DB_HOST standard. Laissez vide pour n'utiliser que DB_HOST. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'utilisateur de la base de données en plus du DB_USER standard. Laissez vide pour n'utiliser que DB_USER. |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer le nom de la base de données en plus du DB_NAME standard. Laissez vide pour n'utiliser que DB_NAME. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer le port de la base de données en plus du DB_PORT standard. Laissez vide pour n'utiliser que DB_PORT. |
| `service_url_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'URL du service Cloud Run en plus du CLOUDRUN_SERVICE_URL standard. Laissez vide pour n'utiliser que CLOUDRUN_SERVICE_URL. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation des extensions PostgreSQL énumérées dans postgres_extensions après le provisionnement de la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste d'extensions de base de données. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_postgres_extensions = true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste d'extensions de base de données. |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation des plugins MySQL. Ne s'applique pas à AdGuard Home (pas de base de données externe). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste de plugins de base de données. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. Ne s'applique pas à AdGuard Home (pas de base de données externe). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste de plugins de base de données. |

**Ce qui s'applique ici.** La configuration d'AdGuard Home fixe `database_type = "NONE"`, et le
socle récupère le type de base de données à partir de la configuration de l'application, et non du formulaire : le
champ `database_type` est transmis par `AdGuardHome_CloudRun/main.tf` puis écarté, de sorte que
sa modification ne provisionne rien. *Cela a été mesuré sur ce module lors du test du 15/08/2026
(groupe 12).* Sans base de données, le socle ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe ni aucun job de base de données. Par conséquent, dans ce groupe :

- `application_database_name` et `application_database_user` sont transmis à la configuration
  de l'application, ce qui définit un nom de base de données et un utilisateur vides — ils ne modifient rien.
- `database_password_length`, `enable_auto_password_rotation` et
  `rotation_propagation_delay_sec` agissent sur un mot de passe qui n'existe pas.
- `sql_instance_name` et `sql_instance_base_name` nomment une instance Cloud SQL à utiliser ou à créer ;
  aucune n'est utilisée.
- `db_host_env_var_name`, `db_user_env_var_name`, `db_name_env_var_name` et
  `db_port_env_var_name` ajoutent des alias qui ne feraient que répéter les valeurs fictives `DB_*` (ci-dessous) ;
  `db_password_env_var_name` n'ajoute rien, car il nécessite une base de données.
- `enable_postgres_extensions`/`postgres_extensions` et `enable_mysql_plugins`/`mysql_plugins`
  installent des extensions ou des plugins dans une base de données de ce moteur ; ces deux options sont refusées au moment du plan ici.
- **`service_url_env_var_name` est le seul champ actif** : il ajoute une variable contenant l'URL propre du service.
  AdGuard Home ne la lit pas, mais cela illustre le mécanisme.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
service_url_env_var_name = "LAB_PUBLIC_URL"   # live: injects the service URL
```

Ensuite, soumettez séparément chacune de ces commandes et lisez l'erreur du plan (rien n'est modifié) :

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
enable_postgres_extensions    = true     # refused: needs a PostgreSQL engine
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour (Update)**. Le premier changement crée un nouveau réplica avec la variable supplémentaire. Les deux autres échouent
au plan avec les messages *"enable_auto_password_rotation = true requires database_type to be set to a valid database engine (not "NONE")."* et *"enable_postgres_extensions = true requires database_type to be a PostgreSQL variant …"*.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "LAB_PUBLIC_URL|DB_HOST|DB_PORT"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -c -E "cloudsql|DB_PASSWORD"                                                            # 0
```

Résultat attendu : `LAB_PUBLIC_URL` défini sur l'URL `https://…run.app` du service, `DB_PORT = "0"` et un
champ `DB_HOST` vide (le socle injecte `DB_*` quel que soit le type de base de données — l'autre constatation du rapport du 15/08/2026), et aucun volume ni mot de passe Cloud SQL. *`database_type = "NONE"` avec
`enable_cloudsql_volume = false` est prouvé le `App_CloudRun`.*

#### Points de vigilance {#watch-out-for-9}

- Les contrôles au moment du plan lisent la valeur `database_type` du formulaire. La définir sur un moteur permettrait à ces
  fonctionnalités de passer leurs vérifications alors que le socle ne provisionne toujours aucune base de données ; laissez-la à
  `NONE`.

#### Rétablir {#revert-10}

```hcl
service_url_env_var_name      = ""
enable_auto_password_rotation = false
enable_postgres_extensions    = false
```

---

### Lab 13 — Tâches cron, services additionnels et sidecars (Groupe 13) {#lab-13--cron-jobs-additional-services--sidecars-group-13}

> **Objectif :** exécuter vos propres travaux à côté d'AdGuard Home (des jobs ponctuels, un job planifié et
> un service Cloud Run secondaire) et voir comment l'URL du service secondaire atteint le conteneur principal.

**Vous allez :** ajouter une paire de jobs d'initialisation enchaînés · ajouter un job nocturne qui lit le
bucket de configuration · déployer un service secondaire et voir son URL injectée.
**Temps :** 30 à 40 min · **Coût :** faible (un service supplémentaire, mise à l'échelle à zéro) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois lors du déploiement pour initialiser l'application. AdGuard Home ne nécessite aucun bootstrap de base de données (pas de base de données externe) et aucun compte administrateur n'est précréé — cette liste est réservée aux jobs d'initialisation personnalisés fournis par l'opérateur. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. |
| `additional_services` | `[]` | Oui | Liste des services Cloud Run supplémentaires déployés aux côtés de l'application principale. |

AdGuard Home n'a **aucun job d'initialisation par défaut** (le point d'entrée crée la configuration lors
du premier démarrage) ;
ainsi, `initialization_jobs` vous appartient entièrement. La configuration d'AdGuard Home transmet chaque entrée en
remplissant les valeurs par défaut pour tout ce que vous omettez (1 vCPU / 512 MiB, délai d'attente de 1 200 s, une
nouvelle tentative, `execute_on_apply = false`). Les jobs peuvent monter les volumes du module par nom
(`mount_gcs_volumes = ["conf"]`), mais ne doivent les lire que pendant que le service est en cours d'exécution.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { name = "lab-first", description = "First lab job"
    image = "alpine:3.19", execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab first job ran'"]
    cpu_limit = "1000m", memory_limit = "512Mi" },        # Cloud Run Jobs floor: 1 vCPU / 512Mi
  { name = "lab-second", description = "Runs after lab-first"
    image = "alpine:3.19", execute_on_apply = true, depends_on_jobs = ["lab-first"]
    command = ["/bin/sh", "-c"], args = ["echo 'lab second job ran'"]
    cpu_limit = "1000m", memory_limit = "512Mi" },
]
cron_jobs = [{
  name = "conf-check", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["ls -l /opt/adguardhome/conf && grep -c '' /opt/adguardhome/conf/AdGuardHome.yaml"]
  mount_gcs_volumes = ["conf"]                            # the module's conf volume, by name
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
additional_services = [{
  name = "hello", image = "us-docker.pkg.dev/cloudrun/container/hello", port = 8080
  output_env_var_name = "LAB_HELLO_URL"                   # injected into AdGuard Home's container
}]
```

`execute_on_apply = true` est défini explicitement car la configuration d'AdGuard Home lui attribue par défaut
`false` pour vos jobs.

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-conf-check` avec son déclencheur
scheduler, ainsi que le service secondaire, puis exécute les deux jobs d'initialisation dans l'ordre. Le service principal reçoit une
nouvelle révision portant `LAB_HELLO_URL`. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs run "$SERVICE-conf-check-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-conf-check\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                     # the file listing and a line count
gcloud run services list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE" \
  --format="table(metadata.name,status.url)"                   # the main service and the sibling
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 LAB_HELLO_URL
```

Attendu : les deux jobs d'initialisation ont réussi, `lab-second` après `lab-first` ; l'exécution manuelle du cron liste
`AdGuardHome.yaml` ; un deuxième service existe ; et `LAB_HELLO_URL` contient l'URL du service secondaire. *L'ordre
des jobs et le planificateur ont été vérifiés sur `Odoo_CloudRun` ; le paramètre `additional_services` fourni par l'appelant a
été vérifié sur `App_CloudRun` ; non réexécuté sur
AdGuard Home.*

#### Pour aller plus loin {#explore-further-8}

- Définissez `paused = true` sur l'entrée cron et ré-appliquez : le job du planificateur devient `PAUSED`.
- L'ingress du service secondaire est configuré par défaut sur interne uniquement, de sorte que `curl` depuis votre ordinateur portable obtient une erreur 404 sur l'ingress interne, tandis qu'un job à l'intérieur du VPC l'atteint.

#### Points de vigilance {#watch-out-for-10}

- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512 Mo ; les valeurs inférieures sont rejetées.
- `mount_gcs_volumes` nomme un volume provenant de la liste des volumes GCS du service. Les volumes `conf` et
  `work` du module restent dans cette liste lorsque vous ajoutez le vôtre dans le lab 11.
- N'écrivez pas dans les points de montage `conf` ou `work` depuis un job pendant que le service est en cours d'exécution.
- Une entrée `additional_services` hérite de `cpu_always_allocated` du service principal et fait l'objet d'une
  sonde HTTP sur `/` par défaut ; choisissez une image qui y répond.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

Vos jobs, le déclencheur et le service secondaire sont supprimés ; le service principal récupère une révision
sans `LAB_HELLO_URL`.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire les sondes d'AdGuard Home, voir quels champs de sonde sont actifs, puis ajouter un test de
> disponibilité et votre propre alerte.

**Vous allez :** lire les sondes actives · maintenir une instance active (warm) et ajouter un test de disponibilité sur `/` · ajouter une alerte sur le volume de requêtes · voir quels champs de sonde sont inertes.
**Temps :** 20 min · **Coût :** faible (une instance active et le test de disponibilité) · **Prérequis :**
`support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration pour la sonde de démarrage (startup probe) de Cloud Run. AdGuard Home n'a pas de point de terminaison de santé dédié ; la racine '/' de la console d'administration renvoie 200 avant et après la configuration initiale. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité (liveness probe) de Cloud Run. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration pour un test de disponibilité Google Cloud Monitoring. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Politiques d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de démarrage de Cloud Run transmise à AdGuardHome_Common. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité de Cloud Run transmise à AdGuardHome_Common. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |

**Les sondes actives proviennent de `startup_probe` et `liveness_probe`**, que la configuration d'AdGuard
Home transmet au socle :

- `startup_probe` — **HTTP** `GET /`, délai initial de 15 s, délai d'attente de 10 s, toutes les 10 s, jusqu'à 30 échecs.
- `liveness_probe` — **HTTP** `GET /`, délai initial de 15 s, délai d'attente de 10 s, toutes les 30 s, 3 échecs.

AdGuard Home n'a pas de point de terminaison de santé dédié ; `/` répond par une redirection, que les sondes
acceptent — la version de référence 2026-08-15 s'est initialisée correctement sur une redirection (vers l'assistant de configuration à ce moment-là).

`startup_probe_config` et `health_check_config` sont déclarés et transférés, mais le socle
utilise plutôt les sondes de la configuration de l'application, de sorte que leur modification n'a aucun effet sur
la révision.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1
uptime_check_config = { enabled = true, path = "/login.html", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "adguardhome-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

**Pourquoi `/login.html`, et non `/`.** Le test de disponibilité créé par le module ne définit aucun code d'état accepté,
il ne considère donc que le code 2xx comme opérationnel, or `/` répond par une redirection. AdGuard
Home sert sa page de connexion sur `/login.html` sans authentification. *Le chemin est un
comportement amont, non mesuré ici.*

**Définissez également `min_instance_count = 1` (Lab 4).** AdGuard Home a une valeur par défaut de 0, et le socle
ne crée aucun test de disponibilité sur un service avec mise à l'échelle à zéro (scale-to-zero). Avec 1, une instance est facturée en continu.

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour**. Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre
politique d'alerte ; la révision reste inchangée. Environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A8 -E "startupProbe|livenessProbe"        # httpGet path / on both
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,httpCheck.path,period)"                                  # /login.html 60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~adguardhome-request-volume" \
  --format="table(displayName,enabled)"
```

*Vérifié sur `App_CloudRun` ; non réexécuté sur AdGuard Home.*

#### Pour aller plus loin {#explore-further-9}

- Modifiez `health_check_config.path` en `/nope` et appliquez : la sonde de vivacité de la révision
  appelle toujours `/`. C'est le champ inerte, ainsi démontré.

#### Points de vigilance {#watch-out-for-11}

- Un test de disponibilité sur `/` indique que le service est arrêté en permanence, car il reçoit une redirection.
- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal (front-end) de Cloud Run répond lui-même à ce chemin, de sorte qu'
  un test externe échouerait indéfiniment alors que le service se porte bien.
- Remettre `min_instance_count` à 0 supprime le test de disponibilité lors du prochain apply — un test
  effectué sur un service à mise à l'échelle à zéro (scale-to-zero) indique soit qu'il est arrêté pendant son sommeil, soit le maintient actif (warm).
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
min_instance_count  = 0
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

### Lab 15 — Accès et réseau (Groupe 15) {#lab-15--access--networking-group-15}

> **Objectif :** épingler le réseau VPC auquel le service se connecte, au lieu de s'en remettre à la découverte.

**Vous allez :** trouver le réseau utilisé actuellement par la révision · l'épingler par son nom · voir ce qu'il se passe avec un nom inconnu.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_name` | `""` | Yes | VPC à rattacher ; vide = découvrir le réseau `Services_GCP`. |

`network_name` est le seul champ de ce groupe. S'il est laissé vide, le socle découvre le unique réseau géré par Services_GCP dans le projet et y rattache la révision pour le trafic sortant (accès VPC direct). Épinglez-le lorsque le projet contient plusieurs réseaux de ce type ; les modes d'entrée et de sortie se trouvent dans le lab 5.

#### Étape 1 — Configurer {#step-1--configure-13}

Trouvez le réseau utilisé actuellement par le service :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A3 network-interfaces
```

```hcl
network_name = "<the network shown above>"
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update**. Épingler le même réseau que celui qu'utilise déjà le service ne modifie rien sur la révision.
Environ 1 à 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A3 network-interfaces           # the same network, now by name
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # the usual redirect
```

*Vérifié sur `App_CloudRun` ; non rejoué sur
AdGuard Home.*

#### Pour aller plus loin {#explore-further-10}

- Soumettez un nom de réseau qui n'existe pas et lisez l'erreur du plan ; rien ne change.

#### Points de vigilance {#watch-out-for-12}

- Épingler un réseau qui n'est pas celui de Services_GCP désactive la découverte du serveur NFS partagé et d'autres ressources partagées. AdGuard Home n'en utilise aucune, mais le mécanisme de secours Redis du lab 16, si.

#### Rétablir {#revert-13}

```hcl
network_name = ""
```

---

### Lab 16 — Cache Redis (Groupe 16) {#lab-16--redis-cache-group-16}

> **Objectif :** voir exactement ce que le module transmet à l'application concernant Redis — sur une application qui ne l'utilise pas.

**Vous allez :** activer Redis et lire les variables injectées · voir la vérification au moment du plan lorsqu'il n'y a pas d'hôte Redis · le désactiver à nouveau.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Active la configuration de Redis pour l'application en injectant les variables d'environnement REDIS_HOST et REDIS_PORT dans le service Cloud Run. AdGuard Home ne nécessite pas Redis ; laissez sur false. |
| `redis_host` | `""` | Yes | Nom d'hôte ou adresse IP du serveur Redis injecté en tant que variable d'environnement REDIS_HOST. Utilisé uniquement lorsque enable_redis est défini sur true. (ex. : '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | Injecté en tant que `REDIS_PORT`. |

AdGuard Home n'utilise pas Redis, et le texte du formulaire indique de laisser `enable_redis = false`. Les trois champs sont transmis au socle, leur activation injecte donc bien les variables ; le conteneur les ignore tout simplement. `redis_auth` ne figure pas sur ce formulaire : le wrapper ne le transmet pas, aucun mot de passe n'est donc jamais injecté.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_redis = true
redis_host   = ""          # empty: the foundation falls back to the shared NFS VM's IP
redis_port   = "6379"
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update**. `enable_redis` n'est pas update-safe : attendez-vous à une nouvelle révision dotée des variables supplémentaires (environ 2 minutes).

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "REDIS|NFS_SERVER_IP"
```

Attendu : `REDIS_HOST` (l'IP de la machine virtuelle NFS), `REDIS_PORT = 6379` et `REDIS_URL = redis://<ip>:6379`.
Le comportement d'AdGuard Home demeure inchangé. *Vérifié sur `App_CloudRun` ; non rejoué sur AdGuard Home.*

#### Pour aller plus loin {#explore-further-11}

- Dans un projet sans serveur NFS détectable, `enable_redis = true` avec un champ `redis_host` vide échoue lors du plan : *"enable_redis = true with an empty redis_host requires either an explicit redis_host, enable_nfs = true, or a discoverable NFS server …"*.

#### Points de vigilance {#watch-out-for-13}

- `redis_host` et `redis_port` décrivent un serveur ; ils n'en créent ni n'en reconfigurent un.

#### Rétablir {#revert-14}

```hcl
enable_redis = false
redis_host   = ""
redis_port   = "6379"
```

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Temps :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet niché dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Yes | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement lorsqu'elles sont vides. (ex. : ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Yes | Si défini sur true, les violations VPC-SC sont enregistrées mais non bloquées — recommandé pour un déploiement initial. |
| `organization_id` | `""` | Yes | ID d'organisation GCP pour la stratégie Access Context Manager VPC-SC. Découvert automatiquement à partir du projet lorsqu'il est vide. |
| `enable_audit_logging` | `false` | **No** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge dans le projet. |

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

**Update** (~3 à 5 min). Dans un projet sans organisation, ou niché dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **alors même que vous avez défini `enable_vpc_sc = true`** — le module indique ce qui s'est réellement produit, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-12}

- AdGuard Home possède son propre secret, le mot de passe administrateur généré. Lisez-le (tâche 2, étape 3), ou créez et lisez l'un des vôtres (lab 6), et trouvez l'entrée correspondante dans l'explorateur de journaux (Logs Explorer) — les entrées d'accès aux données n'existent que lorsque la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-14}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si le champ `admin_ip_ranges` est vide, VPC-SC est ignoré afin d'éviter de bloquer l'accès aux administrateurs.

*Vérifié sur `App_CloudRun`, avec la journalisation d'audit et le chemin d'évitement de VPC-SC ; non rejoué sur AdGuard Home.*

#### Rétablir {#revert-15}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Task 3 — Exploiter et maintenir en conditions opérationnelles (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les valeurs d'instances min/max et en cliquant sur **Update** (Mettre à jour) sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration et non une modification manuelle de `gcloud` (une modification manuelle serait annulée lors du prochain apply). Conservez `max_instance_count = 1` (Lab 4) ; `min_instance_count = 1` supprime les démarrages à froid au prix d'une instance toujours active.

3. **Mettre à jour la version de l'application** en modifiant la saisie de version via **Update** (Mettre à jour) sur la page des détails du déploiement ; l'image wrapper est recompilée par Cloud Build et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"   # the ones you added; the administrator password is listed as in Task 2, step 3
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # the files backup job and your jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   gcloud storage ls -l "gs://gcs-$SERVICE-conf/" "gs://gcs-$SERVICE-work/"                            # configuration and query log
   ```

5. **Copier le bucket de données avant toute modification risquée** (changement de version, modification du stockage, suppression) — le Lab 7 indique la commande. Il n'y a pas de job de base de données à relancer.

6. **Surveiller les quotas régionaux.** Un service actif en permanence consomme le quota de CPU Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** (Mettre à jour) ; n'utilisez jamais `gcloud run services update --scaling=0`, qui fixe définitivement le service à zéro instance tout en continuant à comptabiliser `Ready`.

---

## Task 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-conf-check\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.
   Chaque révision commence par la bannière du point d'entrée (`WEB ADMIN CONSOLE ONLY`) ; une ligne `WARN … falling back to '/tmp/…'` indique qu'un montage est manquant et que les modifications ne seront pas persistantes.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du CPU / de la mémoire. Le module crée des règles d'alerte CPU et mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; vérifiez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et consultez Alertes (Alerting) → Politiques (Policies).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** (Journaux → Explorateur de journaux) avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Task 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus fréquents. Il s'agit de diagnostics au niveau de la plateforme qui ne dépendent pas de la charge de travail déployée dans le conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour identifier les erreurs de démarrage, et vérifiez que les variables d'environnement et les secrets ont bien été résolus. Un mauvais `container_port` (il doit être 3000, ce qui correspond au port de l'interface Web dans `AdGuardHome.yaml`) ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — réponse de l'application, 404 de Google (`run.invoker` manquant ou chemin géré par le front-end tel que `/healthz`), ou 404 de l'ingress (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Le service ne démarre pas et le journal indique `AdGuard Home was not started` :** le dossier de configuration est illisible, ou le site est nouveau et le mot de passe administrateur n'est pas parvenu au conteneur. Vérifiez le montage `conf` (Tâche 2, étape 2) et assurez-vous que le secret du mot de passe administrateur existe (Tâche 2, étape 3).
- **Vos paramètres ont disparu après un redémarrage :** le montage `conf` est absent, AdGuard Home a donc basculé sur `/tmp` et a démarré en tant que nouveau site vide à cet emplacement (administrateur `admin`, mot de passe généré). Recherchez l'avertissement `falling back` et vérifiez les montages de volume de la révision (Tâche 2, étape 2) ; la cause habituelle est une entrée `gcs_volumes` personnelle nommée `conf` avec un autre chemin (Lab 11). La configuration se trouve toujours dans `gcs-$SERVICE-conf`.
- **Chaque nouvelle révision échoue à sa sonde de disponibilité (readiness) après une modification de `AdGuardHome.yaml` :** le port de l'interface Web a été modifié et n'est plus 3000. Remettez le `address` de la section `http` à `0.0.0.0:3000` dans `AdGuardHome.yaml` au sein du bucket `conf` (effectuez une copie au préalable), puis forcez une nouvelle révision.
- **« Est-ce que cela bloque les publicités sur mon réseau ? »** Non. Le DNS (port 53) ne peut pas atteindre un service Cloud Run ; seule la console est accessible.
- **Une révision ne devient jamais prête après une mise à jour, avec une erreur de verrouillage ou de délai d'expiration (timeout) sur le répertoire de travail :** consultez la note sur bbolt dans le Lab 11 ; laissez l'ancienne révision s'arrêter (`min_instance_count = 0`) et réessayez. *Non observé sur ce module ; inclus car le moteur de stockage appartient à cette catégorie.*
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
- **Le test de disponibilité (uptime check) échoue sur un service sain :** il sonde `/healthz` (répondu par le front-end) ou `/` (une redirection) ; utilisez `/login.html` (Lab 14). Aucun test de disponibilité du tout : `min_instance_count` a été abaissé à 0 (Lab 4).
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor mettent 5 à 10 minutes à prendre effet après l'apply (Lab 10).
- **L'apply échoue sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces vérifications s'exécutent avant toute modification (Labs 2, 5, 10).
- **Échec du build ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour lire le journal du build en échec sous Cloud Build → History (Historique). Un tag `application_version` inexistant provoque cet échec.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière active, toute identité extérieure à `fence_administrators` est bloquée par conception.
- **`Quota exceeded` / 503 sans journaux au démarrage à froid :** le quota CPU Cloud Run régional est saturé par les services permanents ; réduisez la voilure des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du guide de configuration pour connaître les spécificités à surveiller.

---

## Task 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete** / Supprimer). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue de suppression) — cela retire le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD oublie simplement le déploiement). Cela supprime tout ce que le module a créé — le service Cloud Run, les buckets `conf` et `work` **avec toute la configuration** (`force_destroy`), le bucket de sauvegardes, les jobs Cloud Run, tout service associé du Lab 13 et les images Artifact Registry. Les ressources gérées par **Services_GCP** (le VPC, le registre partagé) sont gérées séparément et ne sont pas supprimées ici. Téléchargez d'abord une copie de `AdGuardHome.yaml` depuis `gcs-$SERVICE-conf` si vous souhaitez conserver votre configuration.

Les labs de fonctionnalités peuvent laisser des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans incidence |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer auprès de votre fournisseur DNS |
| Lab 8 | Attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | gérée par l'organisation ; non supprimée |

Si la suppression échoue avec l'erreur `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur (serverless IP reservations) du service — attendez 20 à 30 minutes et relancez **Delete** (Supprimer).

---

### Notes propres à AdGuard Home pour les tâches 3 à 6 {#adguard-home-specific-notes-for-tasks-36}

- **Il s'agit d'une console, pas d'un résolveur.** Rien dans les tâches 3 à 6 ne rend le DNS accessible sur Cloud Run.
  Pour un véritable service DNS, AdGuard Home a besoin d'un hôte capable d'exposer le port 53 (UDP et TCP), ce que
  ni ce module ni sa variante GKE ne fournissent.
- **Votre configuration se résume à un seul fichier.** `gcs-$SERVICE-conf/AdGuardHome.yaml` contient les filtres, les règles,
  les clients, les amonts (upstreams) et le compte administrateur (sous forme de hachage de mot de passe). Copiez-le avant les mises à niveau et
  avant la suppression ; le bucket `work` ne contient que le journal des requêtes et les statistiques.
- **Premier accès.** Le module crée l'administrateur `admin` avec un mot de passe généré
  avant que le site ne soit accessible. Le mot de passe se trouve dans Secret Manager (Tâche 2, étape 3). Conservez-le
  en lieu sûr et limitez les personnes autorisées à lire le secret.
- **Conservez le port web à 3000** dans `AdGuardHome.yaml` ; `container_port` et les deux
  sondes y sont fixés.
- **Mises à niveau.** Modifiez `application_version` (Lab 3) ; le wrapper est reconstruit par Cloud Build.
  L'outil de mise à niveau intégré d'AdGuard Home est désactivé (`--no-check-update`).

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit. Certaines sont déclarées uniquement pour refléter le socle : `AdGuardHome_CloudRun/main.tf` ne les transmet pas, donc les modifier n'a aucun effet — ces lignes le signalent.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface. Ne pas modifier sauf si vous personnalisez le module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe de ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Map explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut des variables propres à Services_GCP. La plateforme lit cette map (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent les noms des variables booléennes de Services_GCP selon un rapport de 1:1. create_redis et create_filestore_nfs doivent rester faux pour le parcours de déploiement automatisé : la VM NFS+Redis gratuite de Compute Engine (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | `40` | **Non** | Nombre de crédits de la plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si la valeur est vraie, les utilisateurs doivent disposer de crédits suffisants pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement efface toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai pour qu'il soit répertorié publiquement dans le catalogue ; faux le réserve aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Exige que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est vraie, le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel aux API GCP depuis des scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `max_revisions_to_retain` | `7` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximum de révisions Cloud Run à conserver après chaque déploiement. Définissez sur 0 pour désactiver le nettoyage (pruning). Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Mode d'application (enforcement) pour la politique Binary Authorization. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `additional_containers` | `[]` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Conteneurs SIDECAR au sein du pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). À utiliser pour les sidecars que l'application doit joindre via un protocole autre que HTTP/loopback que le service Cloud Run de service à service ne peut pas acheminer, par ex. un MongoDB auquel l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (d'entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par ex. pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `container_resources` | voir `variables.tf` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Limites de ressources CPU et mémoire pour le conteneur. cpu_limit accepte les millicores (par ex., '1000m' = 1 vCPU). memory_limit accepte Mi ou Gi (par ex., '512Mi', '2Gi'). Les requêtes (requests) sont facultatives et prennent par défaut les valeurs des limites. Exemple : &#123; cpu_limit = "1000m", memory_limit = "512Mi" }. |
| `job_execution_wait_timeout` | `900` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'interrompre l'opération. Délimite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se suspendre jusqu'au délai d'attente externe du build. Définissez-le au moins sur le produit du temps de tâche du job par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** ID de secret Secret Manager pour lesquels le SA de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les scripts de post-installation écrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `prereq_subnet_cidr_override` | `""` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Substitution pour le CIDR du sous-réseau primaire VPC intégré (inline). Lorsqu'il est vide (par défaut), le socle dérive un /24 unique par déploiement à partir de l'ID de déploiement aléatoire. Définissez sur la valeur précédemment appliquée (par ex., '10.200.0.0/24') sur les déploiements existants pour éviter le remplacement de ressources. |
| `redis_auth` | `""` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec l'authentification activée (AUTH), définissez ceci sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux (logs), mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à cet état. La définition d'une valeur MODIFIE également ce que le Socle injecte : tant que cette valeur est vide, le Socle injecte REDIS_URL (redis://host:port) ; une fois qu'elle est définie, le Socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et CESSE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL que la plateforme compose. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des labels de coût, et exécuter AdGuard Home sous son propre compte de service au lieu de celui partagé par le locataire |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, épingler `application_version` et suivre la nouvelle image et la révision qu'elle produit |
| Lab 4 — Exécution et mise à l'échelle | Dimensionner le CPU et la mémoire, garder une instance chaude, lire la configuration du build et comprendre pourquoi une seule instance constitue la limite |
| Lab 5 — Ingress, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app`, placer la connexion Google devant la console d'administration et attribuer un rôle supplémentaire au compte de service |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et issues de Secret Manager, observer le déplacement automatique d'une variable nommée avec des identifiants vers Secret Manager, et ajouter des labels et des annotations au service |
| Lab 7 — Sauvegarde et maintenance | Découvrir ce que copie la sauvegarde planifiée lorsqu'il n'y a pas de base de données, et comment copier la configuration d'AdGuard Home hors de son bucket |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur AdGuard Home et à quoi servent les champs de nommage NFS |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant la console d'administration, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Relire les deux montages GCS Fuse, ajouter un bucket sans les perdre et prouver que la configuration survit à une nouvelle révision |
| Lab 12 — Backend de base de données | Comprendre la configuration « sans base de données » d'AdGuard Home, les champs de base de données qui n'ont aucun effet ici et les gardes lors du plan |
| Lab 13 — Jobs Cron, services additionnels et sidecars | Ajouter des jobs d'initialisation chaînés, un job planifié qui lit le bucket de configuration et un service Cloud Run compagnon |
| Lab 14 — Observabilité et santé | Lire les sondes d'AdGuard Home, identifier les champs de sonde actifs, et ajouter un test de disponibilité et une alerte personnalisée |
| Lab 15 — Accès et mise en réseau | Épingler le réseau VPC par son nom au lieu de s'en remettre à la découverte |
| Lab 16 — Cache Redis | Voir ce que le module injecte lorsque Redis est activé — sur une application qui ne l'utilise pas |
| Lab 22 — VPC Service Controls et journalisation d'audit | Activer la journalisation d'audit détaillée, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
