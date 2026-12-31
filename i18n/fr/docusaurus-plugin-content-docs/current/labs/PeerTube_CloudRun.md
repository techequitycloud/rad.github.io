---
title: "PeerTube sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez PeerTube sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/PeerTube_CloudRun.md @ ce7fdd13 sha256:3bc0d3b9b8ef -->

# PeerTube sur Cloud Run — Guide de lab {#peertube-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/PeerTube_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 40 à 50 minutes, dont la majeure partie à attendre le premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble du lab de bout en bout prend environ 7 à 8 heures.

PeerTube est une plateforme d'hébergement vidéo open-source qui fédère via ActivityPub : les chaînes,
les vidéos et les commentaires d'une instance peuvent être suivis et visionnés depuis d'autres instances PeerTube.
Le module **PeerTube on Cloud Run** le déploie en tant que service Cloud Run v2 (gen2) à l'écoute sur le port
9000, adossé à Cloud SQL pour PostgreSQL 15. C'est une fine surcouche : les éléments spécifiques à PeerTube
proviennent de la configuration partagée de l'application PeerTube —

- une **image personnalisée** construite à partir de `chocobozzz/peertube` (tag `v9.0.1` lorsque `application_version`
  vaut `latest`). Son point d'entrée (entrypoint) copie les fichiers `REDIS_HOST`/`REDIS_PORT`/`REDIS_AUTH` de la plateforme vers
  les propres noms `PEERTUBE_REDIS_*` de PeerTube, déduit le nom d'hôte public de PeerTube à partir de l'URL du service
  lorsque `host` est vide, attend PostgreSQL, puis passe le relais au point d'entrée de l'image,
  qui démarre PeerTube en tant qu'utilisateur `peertube` (uid 999). PeerTube crée lui-même son schéma et
  l'administrateur `root` au premier démarrage ;
- le **job `db-init`**, qui crée le rôle de base de données, la base de données et les deux extensions
  dont PeerTube a besoin, `pg_trgm` et `unaccent` ;
- **quatre secrets générés** — `PEERTUBE_SECRET`, le mot de passe `root` `PT_INITIAL_ROOT_PASSWORD`,
  ainsi qu'une clé d'accès et un secret HMAC pour un compte de service de stockage dédié (`pt-store-…`) ;
- **deux buckets** : `gcs-$SERVICE-videos`, dans lequel PeerTube écrit via son client de stockage
  d'objets compatible S3 (vidéos web, listes de lecture de streaming, fichiers originaux, sous-titres et exportations d'utilisateurs sous des préfixes séparés) et qui est **public** afin que les navigateurs récupèrent les fichiers vidéo directement depuis celui-ci ;
  et `gcs-$SERVICE-data`, monté avec GCS Fuse sur `/data` pour l'état local de PeerTube (plugins, journaux).

Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du
socle App_CloudRun. Deux choix de câblage s'appliquent tout au long du lab :

- **Redis est obligatoire.** La file d'attente des jobs de PeerTube (transcodage, livraison de la fédération, notifications)
  s'exécute sur Redis et ne dispose pas de solution de secours en mémoire. Lorsque `redis_host` est vide, le socle pointe
  `REDIS_HOST` vers la VM du serveur NFS `Services_GCP`, qui exécute également Redis. Cette surcouche ne
  monte jamais NFS elle-même (`enable_nfs` est figé à `false` dans son `main.tf`), un déploiement nécessite donc un
  serveur NFS `Services_GCP` dans le projet ou un `redis_host` explicite.
- **La base de données est accessible via TCP, et non via le socket.** La surcouche transmet à PeerTube l'adresse IP
  privée de l'instance en tant qu'`PEERTUBE_DB_HOSTNAME` et active TLS sans vérification de certificat
  (`PEERTUBE_DB_SSL = "true"`, `PEERTUBE_DATABASE_SSL_SETTINGS_REJECT_UNAUTHORIZED = "false"`) ;
  le socket Cloud SQL est toujours monté sur `/cloudsql` mais PeerTube ne l'utilise pas.

`cpu_always_allocated` a pour valeur par défaut `true`, car la file d'attente des jobs fonctionne entre les requêtes. Le
streaming en direct ne peut pas fonctionner du tout sur Cloud Run : l'ingestion RTMP est du TCP brut sur les ports 1935/1936, et un
service Cloud Run achemine un seul port HTTP. (`PeerTube_GKE` contient les ports dans le pod mais ne
les expose pas non plus.)

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non
les fonctionnalités vidéo de PeerTube. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis
vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployez un socle de base avec les valeurs par défaut et vérifiez-le, y compris la première connexion. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Task 1 | 1 | Déployer PeerTube avec les valeurs par défaut, se connecter en tant qu'administrateur `root` et trouver chaque ressource créée | 30–40 min | Baseline | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter PeerTube avec son propre compte de service au lieu de celui partagé par le locataire | 20–25 min | Non | Cloisonnement uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Épingler le tag de l'image PeerTube et tracer le nouveau build et la nouvelle révision, puis définir `host` et l'e-mail `root` avant qu'un contenu réel n'existe | 15–20 min | Non | `host` personnalisé uniquement : un domaine que vous contrôlez |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur et la mémoire pour le transcodage, éliminer les démarrages à froid (cold starts), comprendre pourquoi la file d'attente des jobs nécessite un processeur toujours alloué et répartir le trafic entre les révisions | 30–40 min | Oui (instance toujours active) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app`, placer la connexion Google en amont de PeerTube et fournir à PeerTube un serveur SMTP | 15–30 min | Non | IAP : un écran de consentement OAuth ; SMTP : un fournisseur de messagerie |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et attribuer des libellés/annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir quel fichier une restauration lit réellement | 20–30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données PeerTube | 20–30 min | Non | Télécharger deux fichiers `.sql` (illustrés) |
| [Lab 10](#lab-10--cloud-armor--cdn-group-10) | 10 | Placer le service derrière un équilibreur de charge HTTPS global, un WAF Cloud Armor et un CDN, et observer le blocage d'une sonde XSS | 30-40 min | **Oui** (équilibreur de charge, règle) | Aucun (domaine personnalisé optionnel : nécessite un DNS) |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un bucket et un point de montage GCS Fuse sans perdre le montage `/data` de PeerTube, et voir où vont réellement les vidéos | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de PeerTube, identifier quels paramètres les nomment réellement et exécuter une rotation automatique des mots de passe de bout en bout | 30–40 min | Faible | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation en chaîne et un job planifié qui vérifie les réponses de PeerTube | 25 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes de PeerTube, créer un test de disponibilité sur `/api/v1/config` et ajouter une règle d'alerte personnalisée | 20 min | Petit | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir les variables Redis dont dépend le job de PeerTube et comment la modification de `redis_auth` les influence | 15 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployez PeerTube depuis la plateforme RAD, connectez-vous en tant qu'administrateur `root` et localisez chaque ressource qu'il provisionne.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Reconnaître les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, la mise en réseau Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1). Ce module a également besoin de sa **VM serveur NFS**, car cette VM exécute le Redis utilisé par le job de PeerTube (voir la Vue d'ensemble).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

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

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **PeerTube (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Vérifiez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

   Si vous possédez déjà le domaine sur lequel PeerTube résidera, lisez le Lab 3 avant de déployer : `host` est inscrit dans chaque objet fédéré dès la création du premier contenu réel.

2. La plateforme compile l'image PeerTube dans Cloud Build, crée le mot de passe de la base de données et les secrets PeerTube, le compte de service de stockage et sa clé HMAC, les buckets `videos` et `data`, exécute le job `db-init` (rôle, base de données, `pg_trgm`, `unaccent`) et démarre le service. Au premier démarrage, PeerTube crée son schéma et le compte `root` avant de traiter les requêtes. Les premiers déploiements prennent environ **20 à 35 minutes** (Cloud SQL et la compilation de l'image monopolisent l'essentiel du temps ; ces deux étapes sont ignorées lorsque `Services_GCP` fournit déjà la base de données et que l'image est mise en cache). Dans un projet créé par RAD pour vous, l'apply lève également la politique de prévention de l'accès public du dossier pour ce projet et attend 90 secondes avant de rendre le bucket `videos` public.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~peertube" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~${SERVICE}$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

La configuration de base par défaut : 2 vCPU / 2 Go, processeur toujours alloué, mise à l'échelle à zéro (`min_instance_count = 0`), une seule instance au maximum, une sonde de démarrage TCP sur le port 9000 (laissant jusqu'à environ cinq minutes pour le premier démarrage) et une sonde de vivacité HTTP sur `/api/v1/config`, le socket Cloud SQL monté sur `/cloudsql` (non utilisé par PeerTube), `gcs-$SERVICE-data` monté sur `/data`, et trois buckets : `gcs-$SERVICE-data`, `gcs-$SERVICE-videos` et le bucket `gcs-$SERVICE-backups` du socle. Aucun volume NFS n'est monté.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **No** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que PeerTube est opérationnel. `/api/v1/config` est public, non authentifié, et correspond au chemin utilisé par les deux sondes :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/config"   # expect 200
   curl -s "$SERVICE_URL/api/v1/config" | head -c 400; echo               # PeerTube's instance config as JSON
   ```

   Dans l'enregistrement du 2026-08-12 (variante GKE, même image), ce chemin a répondu **200** depuis le service et à travers la passerelle.

2. Trouvez le nom d'hôte auquel PeerTube s'attend à résider. Lorsque `host` est vide, le point d'entrée le dérive du paramètre `CLOUDRUN_SERVICE_URL` du socle et enregistre le résultat dans les journaux :

   ```bash
   gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"derived from platform service URL\"" \
     --project="$PROJECT" --limit=1 --format="value(textPayload)"
   ```

   Attendu : `PEERTUBE_WEBSERVER_HOSTNAME not set — derived from platform service URL: <service>-<project-number>.<region>.run.app`.
   Cette forme d'URL peut différer de `$SERVICE_URL` ; toutes deux atteignent le même service, mais PeerTube construit chaque lien et adresse de fédération à partir de l'adresse dérivée, utilisez-la donc dans le navigateur.

3. Lisez le mot de passe `root` et connectez-vous :

   ```bash
   ROOT_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~peertube-root-password" \
     --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ROOT_SECRET" --project="$PROJECT"
   ```

   Ouvrez `https://<derived hostname>/login` et connectez-vous en tant qu'**`root`** avec ce mot de passe. PeerTube lit `PT_INITIAL_ROOT_PASSWORD` uniquement lors du premier démarrage, lorsqu'aucun utilisateur n'existe encore ; par la suite, le mot de passe réside dans la base de données de PeerTube. Modifiez-le donc dans PeerTube, et non dans Secret Manager. L'e-mail du compte est `admin_email` (par défaut `admin@example.com` ; Lab 3).

4. Découvrez ce que le socle a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~peertube" --format="value(name)"
   # …-peertube-app-secret, …-root-password, …-s3-access-key, …-s3-secret-key, plus the DB password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   gcloud storage managed-folders get-iam-policy "gs://gcs-$SERVICE-videos/web-videos/" --format=json | grep -A4 allUsers
   # roles/storage.legacyObjectReader for allUsers: anyone who has a file's address can read it, nobody can list
   curl -s -o /dev/null -w "%{http_code}\n" "https://storage.googleapis.com/gcs-$SERVICE-videos"   # expect 403
   ```

   **Certains dossiers du bucket `videos` sont publics par conception** (vidéos, listes de lecture, sous-titres, images, torrents) : le lecteur de PeerTube récupère ces fichiers directement depuis celui-ci. Quiconque découvre l'adresse d'un fichier peut le lire, y compris pour une vidéo marquée comme privée dans PeerTube. Les imports originaux, les exportations de données et les imports non terminés restent privés. **Ne pivotez jamais `PEERTUBE_SECRET` à la légère** : il signe les jetons de PeerTube, et son remplacement déconnecte tout le monde.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter PeerTube avec son propre compte de service à moindre privilège au sein d'un projet partagé.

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
resource_labels              = { environment = "lab", team = "video" } # lowercase keys/values
dedicated_service_account_id = "peertube-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: peertube-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~peertube-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# PeerTube still works under the new identity (secrets, database, /data mount)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/config"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$MASTER_SECRET" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte chaque job et le service ; effectuez cette opération au cours d'une période creuse. Le vider ramène PeerTube vers le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est lié à l'application) ; le compte partagé ne l'est pas.
- `support_users` sont de véritables attributions IAM sur le projet, pas seulement des destinataires d'e-mails.
- Le stockage d'objets de PeerTube n'utilise pas du tout le compte d'exécution : il signe les requêtes avec la clé HMAC de son propre compte de stockage (`pt-store-…`), que ce lab ne modifie pas.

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

> **Objectif :** versionner PeerTube de manière délibérée, suivre un changement de version jusqu'à une nouvelle image et une nouvelle révision, et fixer l'identité publique de PeerTube avant qu'un contenu réel n'existe.

**Vous allez :** épingler `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · découvrir quels champs de nommage ce module utilise réellement · comprendre comment `host`, `admin_email`, l'inscription et la diffusion en direct atteignent PeerTube.
**Durée :** 15 à 20 min · **Coût :** aucun · **Prérequis / configuration externe :** un service `host` personnalisé nécessite un domaine que vous contrôlez et une route vers le service (Lab 10).

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"peertube"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit être en minuscules et ne contenir aucun espace. (ex. 'peertube', 'peertube-prod') |
| `display_name` | `"PeerTube"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme, la console Cloud Run et les tableaux de bord de surveillance. (ex. 'PeerTube', 'PeerTube Production') |
| `description` | see `variables.tf` | Yes | Brève description de l'objectif de l'application. Remplit le champ de description du service Cloud Run et la documentation de la plateforme (par exemple : 'PeerTube - Federated Video Hosting Platform') |
| `application_version` | `"latest"` | Yes | Version (release) de PeerTube à exécuter, sous forme de tag exact de son image. 'latest' correspond à la version testée 'v9.0.1', afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. Un tag mobile tel que 'production' suit chaque nouvelle version sans test et n'est pas recommandé. |
| `host` | `""` | Yes | Domaine public sur lequel PeerTube sera joignable (nom d'hôte nu, sans schéma — par exemple 'videos.example.com'). Intégré (baked) dans chaque URI d'acteur/objet ActivityPub local lors du tout premier démarrage du serveur avec des données réelles, et IMMUTABLE ensuite : PeerTube détecte une inéquation de domaine au démarrage et ne fédérera pas correctement tant que l'opérateur n'aura pas exécuté son script de maintenance `update-host`. Laissez vide pour laisser le point d'entrée le dériver de l'URL de service prédite par Cloud Run au démarrage du conteneur — fonctionne immédiatement sur un déploiement neuf. Remplacez-le par un vrai domaine personnalisé avant une utilisation en production. |
| `admin_email` | `"admin@example.com"` | Yes | Adresse e-mail assignée au compte administrateur 'root' créé automatiquement au premier démarrage. |
| `enable_open_registration` | `false` | Yes | Permet aux nouveaux utilisateurs de s'inscrire eux-mêmes. Vaut false par défaut — activez-le intentionnellement pour une instance publique. |
| `enable_live_streaming` | `false` | Yes | Active l'ingestion de streaming en direct RTMP/RTMPS de PeerTube. Le protocole RTMP est un protocole TCP brut sur les ports 1935/1936, et non HTTP — les services Cloud Run acheminent uniquement un seul port de conteneur HTTP(S) et ne peuvent JAMAIS l'exposer, cela n'a donc AUCUN effet sur cette variante (CloudRun) quelle que sa valeur ; utilisez PeerTube_GKE pour le streaming en direct. Transmis ici uniquement pour des raisons de symétrie de schéma. |

**Ce que chaque paramètre fait réellement dans ce module.**

- `application_version` est le tag `chocobozzz/peertube` à partir duquel l'image est construite (l'argument de build `PEERTUBE_VERSION`). `latest` se résout en la version `v9.0.1` exacte ; toute autre valeur est utilisée telle quelle (par exemple `v7.2.1`).
- `display_name` et `description` ne sont **pas utilisés**. Le wrapper les transmet, mais le socle récupère le nom d'affichage à partir de la configuration de PeerTube, qui le définit sur `application_name` (`peertube`), et la configuration de PeerTube déclare `description` sans l'utiliser, de sorte que la description du service reste vide. Le nom de l'instance visible par les visiteurs est défini dans les pages d'administration de PeerTube.
- `host` devient `PEERTUBE_WEBSERVER_HOSTNAME`. S'il est vide, le point d'entrée le dérive de l'URL du service à chaque démarrage (Tâche 2). PeerTube écrit ce nom d'hôte dans chaque acteur et objet ActivityPub local, **décidez-le donc avant qu'un contenu réel n'existe** : le modifier ultérieurement nécessite le script de maintenance `update-host` de PeerTube. Le wrapper définit toujours `PEERTUBE_WEBSERVER_HTTPS = "true"` et le port 443.
- `admin_email` devient `PEERTUBE_ADMIN_EMAIL`, l'adresse du compte `root`. PeerTube l'applique lorsqu'il crée `root` au premier démarrage.
- `enable_open_registration` devient `PEERTUBE_SIGNUP_ENABLED`.
- `enable_live_streaming` devient `PEERTUBE_LIVE_ENABLED`, mais cela **ne peut pas fonctionner sur Cloud Run** : l'ingestion RTMP nécessite les ports TCP 1935/1936, et un service Cloud Run n'expose qu'un seul port HTTP.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_version      = "<a PeerTube release tag>"   # e.g. a tag published for chocobozzz/peertube; was "latest"
enable_open_registration = true                          # lets visitors create accounts
# host                   = "videos.<your-domain>"        # only before real content, and once that host reaches this service
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** (update) avec le mode avancé. Le changement de version lance Cloud Build et crée une nouvelle révision ; lors de son premier démarrage, PeerTube applique ses propres migrations de base de données. Rien n'est détruit. Un changement de `enable_open_registration` seul crée une nouvelle révision sans build.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The image the revision runs, and the build that produced it
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# What PeerTube was told
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" \
  | grep -A1 -E "PEERTUBE_WEBSERVER_HOSTNAME|PEERTUBE_SIGNUP_ENABLED|PEERTUBE_ADMIN_EMAIL|PEERTUBE_LIVE_ENABLED"
```

Attendez-vous à une nouvelle référence (ou empreinte / digest) d'image, une nouvelle révision à 100 %, `PEERTUBE_SIGNUP_ENABLED` `"true"`, et un `PEERTUBE_WEBSERVER_HOSTNAME` vide à moins de définir `host`. Ouvrez la page de connexion de PeerTube : un lien **Créer un compte** apparaît désormais. Vos vidéos et chaînes sont toujours là : elles résident dans Cloud SQL et dans les buckets, et non dans la révision.

#### Pour aller plus loin {#explore-further-1}

- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une reconstruction nécessite un changement de version.
- Avec `latest`, l'image est taguée `v9.0.1`. Le **digest** de l'image de la révision le confirme (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Définissez `enable_live_streaming = true` : la variable atteint la révision, et PeerTube affiche les options en direct, mais aucun flux ne peut arriver — il n'y a pas de port RTMP.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans chaque nom de ressource ; une modification crée un nouveau service, une nouvelle base de données, de nouveaux buckets et de nouveaux secrets — y compris un nouveau mot de passe `root` et une nouvelle clé HMAC — et rend les anciens orphelins.
- **Ne définissez `host` que sur un nom qui atteint déjà ce service, et avant qu'un contenu réel n'existe.** Ensuite, une modification laisse chaque objet fédéré existant pointer vers l'ancien nom.
- Modifier `admin_email` après le premier démarrage modifie la variable, et non le compte `root` : le compte existe déjà. Modifiez l'adresse dans PeerTube.
- Un retour arrière (downgrade) n'est pas pris en charge par les migrations de PeerTube ; effectuez une sauvegarde (Lab 7) avant de déplacer `application_version` dans un sens ou dans l'autre.

#### Rétablir {#revert-1}

```hcl
application_version      = "latest"
enable_open_registration = false
```

Le retour à `latest` déclenche un autre build.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner PeerTube pour la charge de travail qu'il supporte, supprimer les démarrages à froid (cold starts), comprendre pourquoi sa file d'attente de jobs a besoin de CPU entre les requêtes, et déployer en toute sécurité avec le fractionnement du trafic (traffic splitting).

**Vous allez :** augmenter le CPU et la mémoire · conserver une instance chaude · taguer et répartir le trafic entre les révisions · voir quels champs d'exécution sont dynamiques (live).
**Durée :** 30 à 40 min · **Coût :** oui — `min_instance_count = 1` avec un CPU toujours alloué facture une instance 24h/24 (2 vCPU par défaut) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer le conteneur de l'application PeerTube. Utile pour les déploiements par étapes ou les workflows privilégiant l'infrastructure en premier. |
| `container_image_source` | `"custom"` | **No** | Détermine la source de l'image de conteneur. Utilisez 'custom' (par défaut) pour builder (compiler) une image PeerTube modifiée à partir du code source via Cloud Build (scripts de configuration inclus), ou 'prebuilt' pour déployer directement l'image officielle. (ex. : 'prebuilt' ou 'custom') |
| `container_image` | `""` | Oui | URI complète de l'image de conteneur à déployer sur Cloud Run. Lorsque container_image_source est défini sur 'custom', laissez vide pour utiliser l'image PeerTube intégrée. À remplacer lors du déploiement d'une image personnalisée ou mise en miroir. (ex. : 'us-docker.pkg.dev/my-project/my-repo/peertube:latest') |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Spécifie l'emplacement du Dockerfile, le contexte de build, les arguments de build et le dépôt Artifact Registry cible. Définissez enabled = false pour ignorer l'étape de build. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = "peertube", build_args = &#123;}, artifact_repo_name = "" }. |
| `cpu_limit` | `"2000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. Spécifiée en millicores (ex. : '1000m' = 1 vCPU) ou en nombres entiers (ex. : '2'). La FAQ officielle de PeerTube recommande jusqu'à 8 vCPU lorsque le transcodage s'exécute sur la même machine que le serveur ; cette valeur par défaut est délibérément prudente pour une utilisation de démonstration ou légère (axée sur la VOD) — augmentez-la substantiellement pour une véritable charge de transcodage, ou préférez PeerTube_GKE. (ex. : '4000m') |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Spécifiée en Mi ou Gi (ex. : '512Mi', '2Gi'). La FAQ officielle de PeerTube recommande jusqu'à 8Gi lorsque le transcodage s'exécute sur la même machine que le serveur ; augmentez-la en cas de charge réelle. (ex. : '4Gi') |
| `cpu_always_allocated` | `true` | Oui | Si la valeur est true, le CPU est alloué en permanence (cpu_idle=false, facturation basée sur l'instance). Défini par défaut sur TRUE pour PeerTube : le transcodage, la distribution par fédération et les notifications s'exécutent tous via une file d'attente de jobs BullMQ/Redis intéro-processus qui n'est liée à AUCUNE requête HTTP entrante unique — en mode facturation par requête, le CPU est bridé à presque zéro entre les requêtes et un job de transcodage peut se bloquer ou ne jamais se terminer (même logique de worker d'arrière-plan que pour n8n/Kestra). Ne définissez false que si vous désactivez totalement le transcodage local (par exemple, en le déléguant à des runners distants PeerTube) et ne servez que du trafic de consultation/navigation. |
| `min_instance_count` | `0` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en activité en permanence. Définissez sur 0 pour activer la mise à l'échelle à zéro (les instances s'arrêtent lorsqu'elles sont inactives, ce qui réduit les coûts). Définissez sur 1 ou plus pour éliminer les démarrages à froid. (par ex. 0, 1) |
| `max_instance_count` | `1` | Yes | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Sert de plafond de coût et empêche un scaling incontrôlé. Doit être supérieur ou égal à min_instance_count. (par exemple, 8, 20) |
| `container_port` | `9000` | Oui | Port TCP sur lequel l'application PeerTube écoute à l'intérieur du conteneur. Cloud Run achemine le trafic HTTP entrant vers ce port. Doit correspondre au port sur lequel PeerTube écoute (PEERTUBE_LISTEN_PORT). Défini par défaut sur 9000. (ex. : 9000) |
| `execution_environment` | `"gen2"` | Oui | `gen2` est requis pour NFS et GCS Fuse ; `gen1` avec l'un ou l'autre est rejeté lors du plan. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes que Cloud Run autorise pour qu'une requête unique se termine avant de renvoyer un délai d'attente (timeout) 504. À augmenter pour les opérations PeerTube de longue durée telles que les transferts de fichiers volumineux ou le traitement par lot. Plage valide : 0–3600. (ex. : 300) |
| `enable_cloudsql_volume` | `true` | Oui | Monte l'instance Cloud SQL sur le service Cloud Run en tant que volume exposant un socket de domaine Unix (sur le chemin cloudsql_volume_mount_path), permettant des connexions par socket sécurisées vers Cloud SQL. Requis lorsque l'application se connecte à Cloud SQL via un chemin de socket. Défini par défaut sur true : avec une connexion TCP par IP directe, le point d'entrée utilise sslmode=require, et le client PeerTube/Prisma(pg) actuel VÉRIFIE désormais le certificat du serveur à cet endroit, ce qui échoue face à l'autorité de certification non sécurisée de Cloud SQL en IP privée (« unable to verify the first certificate » — chaque requête renvoie une erreur 500). Le socket du Auth Proxy évite cela (le proxy gère le mTLS ; l'application utilise sslmode=disable). À désactiver uniquement pour une connexion TCP par IP directe dont vous savez qu'elle présente un certificat vérifiable. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées de style Kubernetes appliquées à la ressource de service Cloud Run. À utiliser pour une configuration avancée de Cloud Run non exposée en tant d'attribut Terraform de premier niveau. (par ex. &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées spécifiquement à la ressource de service Cloud Run. Celles-ci s'ajoutent à resource_labels et peuvent être utilisées pour l'attribution des coûts au niveau du service ou pour le regroupement opérationnel. (par ex. &#123; category = "production", tier = "frontend" }) |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les révisions Cloud Run pour des déploiements canari (canary) ou bleu-vert. Chaque entrée attribue un pourcentage de trafic à une révision spécifique ou à la révision la plus récente. Le total de toutes les entrées doit être exactement égal à 100. Laissez vide pour envoyer tout le trafic vers la révision la plus récente. Exemple : [&#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 90 }, &#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "app-00002", percent = 10 }]. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le protocole HTTP/1.1 standard (valeur par défaut pour la plupart des applications) ou 'h2c' pour HTTP/2 en clair lorsque l'application le prend en charge (ex. : 'http1' ou 'h2c'). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix de Cloud SQL Auth Proxy est monté. La configuration de la base de données de l'application doit référencer ce chemin lors de l'utilisation de connexions par socket. Utilisé uniquement lorsque enable_cloudsql_volume est à true (ex. : '/cloudsql'). |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur PeerTube dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des tirages (pulls) dans les environnements de production. À désactiver uniquement si l'image est déjà disponible dans un registre privé. |

**Remarques spécifiques au module.** `container_build_config` remplace les paramètres de build de la configuration PeerTube uniquement pour les clés dont vous définissez une valeur non vide ; la valeur par défaut (`enabled = true`, contexte `peertube`) conserve le Dockerfile du module, qui ajoute le point d'entrée décrit dans la Vue d'ensemble. `container_image_source = "prebuilt"` déployerait l'image amont (upstream) sans ce point d'entrée, de sorte que PeerTube n'obtiendrait aucun hôte Redis ni aucun nom d'hôte public dérivé — conservez `custom`. `container_port` doit rester `9000` : la configuration PeerTube définit également `PEERTUBE_LISTEN_PORT` à partir de celui-ci.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "4000m"   # transcoding runs inside this container
memory_limit         = "4Gi"
cpu_always_allocated = true      # the job queue (transcoding, federation) runs between requests
min_instance_count   = 1         # no cold starts; queued jobs keep running while nobody browses
max_instance_count   = 1
timeout_seconds      = 900       # long uploads
service_labels       = { tier = "video" }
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

Attendu : `cpu: 4000m` (ou `'4'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '1'`, `cpu-throttling: 'false'` (toujours alloué), `timeoutSeconds: 900`, ainsi que votre libellé et votre annotation. Confirmez ensuite qu'une instance reste active : attendez 20 minutes sans trafic et chronométrez une requête — elle doit répondre rapidement au lieu de subir le temps de démarrage de PeerTube.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/config"
```

#### Pour aller plus loin {#explore-further-2}

- **Fractionnement du trafic / canari.** Listez les révisions, puis envoyez 10 % vers la plus récente et conservez 90 % sur la précédente, avec une balise stable pour chacune :

  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" --limit=2
  ```

  ```hcl
  max_instance_count = 2   # two revisions serve at once during a split
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"` ; chaque tag obtient sa propre URL. Les entrées dont la somme n'est pas égale à 100, ou une entrée REVISION sans `revision`, entraînent l'échec du plan. PeerTube construit ses liens à partir de son propre nom d'hôte, de sorte que les pages ouvertes via l'URL d'un tag renvoient vers la page principale.
- **CPU basé sur les requêtes.** Définissez `cpu_always_allocated = false` : le CPU est bridé entre les requêtes, si bien qu'un transcodage ou une distribution par fédération mis en file d'attente après un transfert peut être ralenti ou bloqué. Cela n'a pas été mesuré sur ce module ; la description du module elle-même recommande `false` uniquement lorsque le transcodage est délégué à des runners distants PeerTube.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- **L'utilisation de plusieurs instances n'a pas été testée.** Chaque instance exécute ses propres workers de file d'attente de jobs sur le Redis partagé et monte le même compartiment `/data` via GCS Fuse ; conservez `max_instance_count = 1` hors d'un déploiement canary.
- `container_port` doit rester à 9000.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité du Lab 14 ; revenir à 0
  le supprime.
- Avec `min_instance_count = 0`, l'instance est supprimée environ 15 minutes après la dernière requête, et à partir de ce moment-là, plus rien ne traite la file d'attente de jobs tant qu'un utilisateur ne visite pas à nouveau la page.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "2000m"
memory_limit         = "2Gi"
cpu_always_allocated = true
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

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` de PeerTube, exiger une connexion Google avant qu'équiconque puisse voir PeerTube et fournir un serveur de messagerie à PeerTube.

**Vous ferez :** restreindre l'ingress et observer le 404 distinct · choisir un mode d'égress · lire (ou appliquer) IAP et voir les barrières de sécurité (guardrails) au moment du plan · lire la manière dont les paramètres SMTP atteignent PeerTube.
**Durée :** 15 min (ingress/égress) ; +15 min pour IAP ou SMTP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée. Le SMTP nécessite un compte auprès d'un fournisseur de messagerie.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | `all`, `internal`, `internal-and-cloud-load-balancing`. Forcé au dernier choix lorsque Cloud Armor/CDN est activé (Lab 17). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | `PRIVATE_RANGES_ONLY` ou `ALL_TRAFFIC` via le VPC (et son Cloud NAT). |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs puissent accéder à l'application PeerTube. Utilise l'intégration IAP native de Cloud Run — aucun équilibreur de charge requis. Une fois activé, configurez iap_authorized_users et iap_authorized_groups pour accorder l'accès. Recommandé pour les déploiements internes ou réservés aux administrateurs. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés à accéder à l'application via l'IAP. S'applique uniquement lorsque enable_iap est défini sur true. Utilisez le format 'user:email@example.com' ou 'serviceAccount:sa@project.iam.gserviceaccount.com'. Les utilisateurs doivent posséder un compte Google. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder à l'application via l'IAP. S'applique uniquement lorsque enable_iap est défini sur true. Utilisez le format 'group:name@example.com'. Préférable aux utilisateurs individuels pour la gestion des accès au niveau d'une équipe. Au moins l'un des paramètres iap_authorized_users ou iap_authorized_groups doit être spécifié lorsque l'IAP est activé. (par ex., ['group:engineering@example.com']) |
| `smtp_host` | `""` | Yes | Nom d'hôte du serveur SMTP utilisé pour les e-mails sortants (par ex. 'smtp.gmail.com', 'smtp.sendgrid.net', 'smtp.mailgun.org'). Active la vérification des e-mails, la réinitialisation du mot de passe et l'e-mail de notification ; une valeur non vide provisionne également le secret smtp-password et injecte les variables d'environnement PEERTUBE_SMTP_*. Par défaut : "" (désactivé) — à définir délibérément avec smtp_user, car le transport SMTP propre à PeerTube nécessite des identifiants réels et fonctionnels une fois activé. |
| `smtp_port` | `587` | Yes | Port TCP du serveur SMTP. Utilisez 587 pour STARTTLS (recommandé) ou 465 pour le TLS implicite. Utilisé uniquement lorsque smtp_host est défini. |
| `smtp_user` | `""` | Yes | Nom d'utilisateur pour l'authentification SMTP. Souvent identique à l'adresse e-mail de l'expéditeur. Utilisé uniquement lorsque smtp_host est défini. |
| `smtp_password` | `""` | Yes | Mot de passe pour l'authentification SMTP. S'il est laissé vide, une valeur aléatoire générée automatiquement est stockée dans Secret Manager. Fournissez une valeur explicite pour utiliser des identifiants SMTP existants (par ex. une clé API ou un mot de passe d'application). Traité comme sensible. |
| `smtp_secure_enabled` | `false` | Yes | Active le TLS implicite sur la connexion SMTP. Définissez sur true lorsque smtp_port est 465. Laissez à false pour le port 587 (STARTTLS est négocié automatiquement). |
| `mail_from` | `""` | Yes | Adresse e-mail de l'expéditeur affichée dans tous les e-mails sortants de PeerTube (par ex. 'noreply@videos.example.com'). Utilisé uniquement lorsque smtp_host est défini ; vaut par défaut noreply@&lt;host> s'il est laissé vide. |

**Les paramètres SMTP appartiennent à PeerTube, et c'est tout ou rien sur `smtp_host`.** Lorsque `smtp_host` est vide (valeur par défaut), le module ne définit aucune variable de messagerie. Lorsqu'il est défini, PeerTube reçoit `PEERTUBE_SMTP_HOSTNAME`, `_PORT`, `_USERNAME`, `_TLS` (depuis `smtp_secure_enabled`) et `_FROM` (`mail_from`, ou `noreply@<host>` lorsqu'il est vide — `noreply@example.com` tant que `host` est vide), ainsi que `PEERTUBE_SMTP_PASSWORD` en tant que référence de secret. `smtp_password` vide ne signifie **pas** « pas de mot de passe » : le module en génère alors un aléatoire, que votre fournisseur rejettera.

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
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/api/v1/config` renvoie 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : un appel non authentifié à `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/config"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à PeerTube.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invocateur et aucun `allUsers`.
- **Barrières de sécurité, sans marque :** configurez `enable_iap = true` sans aucun utilisateur, ou dans un projet sans écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est délibéré : l'activation d'IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait PeerTube accessible par personne.
- **SMTP** (nécessite un fournisseur de messagerie ; non testé sur ce module) :

  ```hcl
  smtp_host           = "smtp.<your-provider>"
  smtp_port           = 587
  smtp_user           = "<smtp-user>"
  smtp_password       = "<smtp-password>"   # stored in Secret Manager, injected as PEERTUBE_SMTP_PASSWORD
  smtp_secure_enabled = false               # true for implicit TLS on port 465
  mail_from           = "noreply@<your-domain>"
  ```

  Relisez `gcloud run services describe … --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 PEERTUBE_SMTP` :
  les cinq variables en clair et `PEERTUBE_SMTP_PASSWORD` en tant que référence de secret. Utilisez ensuite le formulaire de réinitialisation de mot de passe de PeerTube pour `root` et vérifiez la boîte de réception.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de PeerTube (fédération, SMTP) via Cloud NAT. Vérifiez que le service répond toujours par 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ; la page `Error 404 (Not Found)!!1` de Google = autorisation d'invocateur manquante ; la page 404 propre à PeerTube = mauvais chemin.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- **IAP ferme PeerTube au Fediverse.** D'autres instances récupèrent les acteurs et les vidéos de ce service sans identité Google, de sorte que la fédération s'arrête tant qu'IAP est activé. Les fichiers vidéo situés dans le bucket public `videos` restent lisibles dans les deux cas : IAP ne couvre pas le bucket.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
smtp_host             = ""
```

La désactivation d'IAP restaure la liaison d'appelant public. Effacer `smtp_host` supprime les variables de messagerie et le secret du mot de passe SMTP.

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant que vous auriez placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en clair nommée comme un identifiant en secret · ajouter une annotation de service personnalisée et des labels de service.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | see `variables.tf` | Yes | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour les configurations PeerTube non sensibles telles que les paramètres SMTP, les indicateurs de fonctionnalités (feature flags) ou les points de terminaison d'API. Pour les valeurs sensibles, utilisez plutôt secret_environment_variables. (par ex., &#123; EMAIL_SMTP_HOST = "smtp.example.com", EMAIL_SMTP_PORT = "587" }) |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement dans la révision Cloud Run. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. La valeur du secret est résolue au moment de l'exécution ; le texte en clair n'est jamais stocké dans l'état Terraform. (par ex., &#123; API_KEY = "my-api-key-secret", DB_PASSWORD = "peertube-db-password" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager. Configure une notification Pub/Sub pour alerter lorsqu'une rotation est requise. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours, '7776000s' pour 90 jours) |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes, après la création ou la mise à jour d'un secret, avant de procéder aux opérations dépendantes. Permet à la réplication globale de Secret Manager de se terminer avant que l'application n'essaie de lire la valeur du secret. Augmentez cette valeur si les déploiements échouent avec des erreurs de secret introuvable. Plage valide : 0 à 300. (par ex., 30) |

Les clés que vous ajoutez à `environment_variables` écrasent les variables propres à la configuration de PeerTube par fusion, de sorte qu'une clé telle que `PEERTUBE_SIGNUP_ENABLED` ici remplace ce que le module a calculé.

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
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde à importer. Utilisez 'auto' pour détecter automatiquement le format à partir de l'extension du fichier. Pour les sources GCS, tous les formats sont pris en charge. Pour les sources Google Drive, utilisez 'sql', 'tar' ou 'zip'. Utilisé uniquement lorsque enable_backup_import est à true. (ex. 'sql', 'gz', 'tar') |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'import. Utilisé uniquement lorsque enable_backup_import est à true (ex. : 'backup.sql', '2024-01-15-dump.sql.gz'). |

**`backup_file` est le fichier qu'une restauration lit**, sous forme de nom de fichier simple dans le bucket de sauvegardes du module. `enable_backup_import = true` restaure `gs://gcs-$SERVICE-backups/<backup_file>` (par défaut, `backup.sql`) ; rien ne prépare ce fichier pour PeerTube, vous devez donc d'abord importer votre dump sous ce nom (voir *Pour aller plus loin*). La sauvegarde couvre **uniquement la base de données** : les fichiers vidéo dans `gcs-$SERVICE-videos` et l'état local de PeerTube dans `gcs-$SERVICE-data` n'y figurent pas.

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
- **Restauration (lue depuis le code, non exécutée sur ce module).** Une sauvegarde s'effectue uniquement dans une base de données **vide** ; sur un site contenant déjà des données, l'import s'arrête et ne modifie rien. Effectuez donc un deuxième déploiement avec d'autres `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom de fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`. PeerTube applique toutes les migrations plus récentes lors de son prochain démarrage.
- Pour conserver également les vidéos, copiez le bucket : `gcloud storage cp -r "gs://gcs-$SERVICE-videos/*" gs://<your-archive-bucket>/`.

#### Points de vigilance {#watch-out-for-5}

- Une base de données restaurée sans le contenu correspondant des buckets `videos` et `data` produit un PeerTube qui liste des vidéos dont les fichiers sont manquants.
- Activer `enable_backup_import` sans avoir préalablement transféré le fichier génère un job d'importation sans fichier à lire, ce qui provoque l'échec de l'apply.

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
| `enable_cicd_trigger` | `false` | Oui | Crée une connexion GitHub Cloud Build v2 et un déclencheur (trigger) de push. Nécessite `github_repository_url` (vérification au moment du plan) et un jeton ou un jeton stocké existant. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui | Personal Access Token (PAT) GitHub utilisé pour authentifier Cloud Build auprès du dépôt GitHub. Requis lorsque enable_cicd_trigger est à true. Pour le générer : GitHub Settings → Developer settings → Personal access tokens → Generate new token (classic). Portées requises : repo, admin:repo_hook, workflow, read:user, user:email, read:org. Exclusif avec github_app_installation_id. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application Cloud Build GitHub, utilisé comme alternative à un Personal Access Token pour s'authentifier auprès de GitHub. Pour le trouver : GitHub Settings → Applications → Configure Google Cloud Build → copiez l'ID depuis l'URL (ex. .../installations/12345678). Exclusif avec github_token. Préféré pour les dépôts au niveau d'une organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `description`, `substitutions`. |
| `enable_cloud_deploy` | `false` | Oui | Fait passer le pipeline CI/CD de déploiements Cloud Build directs à un pipeline Google Cloud Deploy géré avec des étapes de promotion définies. Permet une livraison progressive contrôlée avec des approbations facultatives entre les étapes. Lorsqu'il est activé, Cloud Build crée une release Cloud Deploy déployant automatiquement sur dev ; la promotion vers staging et prod s'effectue via la console Cloud ou la commande 'gcloud deploy releases promote'. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | Oui | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Chaque étape crée une cible Cloud Deploy et le service Cloud Run associé. Les noms d'étapes deviennent des noms de profils Skaffold et doivent être uniques. Définissez require_approval = true pour imposer une validation manuelle avant la promotion. Utilisé uniquement lorsque enable_cloud_deploy est à true. Pipeline par défaut : dev → staging → prod (prod nécessite une approbation). Exemple : [&#123; name = "dev", require_approval = false, auto_promote = true }, &#123; name = "prod", require_approval = true }]. |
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

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données PeerTube dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont bien été exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** nul · **Prérequis / configuration externe :** un bucket pour les scripts. Ce lab utilise le bucket de sauvegardes du module, `gcs-$SERVICE-backups`, qui existe toujours.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute le job `$SERVICE-custom-sql`, lançant chaque `.sql` situé sous le chemin dans l'ordre lexicographique. Nécessite un bucket, un chemin et une base de données (vérifications au moment du plan). |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL à exécuter sur la base de données (sans le préfixe gs://). Le compte de service Cloud Run doit disposer d'un accès en lecture à ce bucket. Requis lorsque enable_custom_sql_scripts est à true. (ex. : 'my-sql-scripts-bucket') |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Tous les fichiers .sql trouvés sous ce préfixe sont exécutés dans l'ordre lexicographique. Nommez les scripts avec des préfixes numériques pour contrôler l'ordre d'exécution (ex. : '001_schema.sql', '002_data.sql'). Requis lorsque enable_custom_sql_scripts est à true. (ex. : 'scripts/init/', 'migrations/v2/') |
| `custom_sql_scripts_use_root` | `false` | Oui | `true` s'exécute en tant qu'utilisateur root de l'instance au lieu de l'utilisateur de l'application. |
| `nfs_instance_name` | `""` | Oui | Cible une VM NFS spécifique au lieu d'utiliser la découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une VM NFS intégrée (mode autonome uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**`nfs_instance_name` et `nfs_instance_base_name`** font également partie de ce groupe. Ce wrapper ne monte jamais NFS, mais le socle découvre tout de même la VM serveur NFS `Services_GCP` par ces noms, et l'IP de cette VM est celle vers laquelle `REDIS_HOST` bascule en cas de repli (lab 21). Laissez ces deux valeurs sur leurs paramètres par défaut sur un socle `Services_GCP` ; nommer une VM qui n'existe pas privera PeerTube de Redis.

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, de sorte qu'un ordre erroné échouerait nettement.
Ils utilisent leur propre table et ne touchent pas aux tables de PeerTube :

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

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Attendez-vous à `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`.

#### Pour aller plus loin {#explore-further-7}

- `pg_trgm` et `unaccent` existent déjà dans cette base de données (lab 12) ; ajoutez `03-ext.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et cela n'aura aucun effet, quel que soit le cas.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait rien silencieusement).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- Ne modifiez pas les tables de PeerTube de cette manière : ses migrations gèrent ce schéma.
- `use_root = true` exécute du SQL arbitraire avec les privilèges globaux de l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites un apply. Supprimez les fichiers préparés : `gcloud storage rm "gs://gcs-$SERVICE-backups/sqlscripts/**"`. La table `lab_order` reste dans la base de données.

---

### Lab 10 — Cloud Armor & CDN (Groupe 10) {#lab-10--cloud-armor--cdn-group-10}

> **Objectif :** placer un équilibreur de charge HTTPS global (Global HTTPS Load Balancer) doté d'un WAF Cloud Armor et d'un CDN en amont du service, et prouver que le WAF bloque les attaques.

**Vous allez :** voir la protection CDN-sans-Armor se déclencher · provisionner l'équilibreur de charge, la règle (policy) et un certificat nip.io sans configuration · confirmer que la règle est associée et que le CDN est activé · observer une sonde XSS transformée en erreur 403 · voir l'URL directe `run.app` fermée.
**Durée :** 30 à 40 min (l'émission du certificat prend 10 à 30 min) · **Coût :** **oui** — les règles de transmission (forwarding rules), une IP globale et la règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun ; un domaine personnalisé est optionnel et nécessite le contrôle du DNS.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une règle de sécurité Cloud Armor Web Application Firewall (WAF) sur l'équilibreur de charge d'application. Offre une protection contre les attaques Web courantes, notamment les menaces du Top 10 de l'OWASP, l'atténuation des attaques DDoS et des contrôles de listes d'autorisation/de blocage d'IP. Nécessite la configuration d'un équilibreur de charge. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR d'IP autorisées à contourner certaines restrictions réseau pour l'accès administratif. À utiliser pour mettre en liste blanche les plages d'IP du bureau ou du VPN pour un accès direct au service Cloud Run ou à Cloud SQL. (ex. : ['203.0.113.0/24', '198.51.100.0/24']) |
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Le module provisionne des certificats SSL gérés par Google pour chaque domaine. Le DNS doit être configuré pour pointer vers l'IP de l'équilibreur de charge avant que les certificats ne puissent être provisionnés. Utilisé uniquement lorsque enable_cloud_armor est à true. (ex. : ['app.example.com', 'www.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global pour mettre en cache les ressources statiques et les réponses API sur les emplacements de périphérie de Google. Réduit la latence pour les utilisateurs finaux et déleste le service Cloud Run. Utilisé uniquement lorsque enable_cloud_armor est à true. |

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

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/v1/config"   # expect 200
curl -s -o /dev/null -w "direct run.app: %{http_code}\n" "$SERVICE_URL/"   # expect 404 (ingress)
```

Testez ensuite le WAF. Prévoyez **5 à 10 minutes après l'apply** pour que les règles prennent effet :

```bash
curl -s -o /dev/null -w "XSS:  %{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E"   # expect 403
curl -s -o /dev/null -w "SQLi: %{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27%3D%271"          # expect 403
curl -s -o /dev/null -w "OK:   %{http_code}\n" "https://$LB_HOST/api/v1/config"                         # expect 200
```

Un code 200 renvoyé par PeerTube à travers l'équilibreur de charge (LB) prouve la chaîne — LB → Cloud Armor → NEG sans serveur → Cloud Run. Les tests de santé backend ne sont pas pris en charge pour les NEG sans serveur, la réponse HTTP constitue donc le seul signal.

#### Pour aller plus loin {#explore-further-8}

- `curl -sI "http://$LB_HOST/"` renvoie une redirection vers `https://$LB_HOST/` avec conservation de l'hôte. Appeler l'application par son IP brute génère une erreur de non-correspondance de certificat ; utilisez toujours l'hôte nip.io.
- **PeerTube pense toujours se trouver à l'URL `run.app`**, que le LB vient de fermer :
  si `host` est vide, son nom d'hôte provient de l'URL du service (tâche 2). Par conséquent, les pages servies via le LB pointent vers une adresse qui renvoie désormais une erreur 404, et la fédération est rompue. Servir PeerTube via le LB implique de configurer `host` (lab 3) avec l'hôte du LB ou votre domaine — avant que du contenu réel n'existe, car `host` est inscrit dans chaque objet fédéré.
- Derrière le LB, `X-Forwarded-For` contient votre IP suivie des ajouts du LB ; seule l'entrée la plus à **droite** est digne de confiance. PeerTube est configuré pour n'accepter les en-têtes de proxy que depuis la boucle locale (loopback), les plages locales de lien (link-local) et les plages privées.
- Les fichiers vidéo sont servis depuis le bucket public `videos`, et non via ce LB ; le CDN et le WAF ne les couvrent donc pas.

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

> **Objectif :** ajouter un bucket et un point de montage GCS Fuse sans perdre le montage `/data` propre à PeerTube,
> et découvrir où PeerTube conserve les vidéos ainsi que son état local.

**Vous allez :** ajouter un bucket · ajouter un second point de montage GCS Fuse aux côtés du montage `data` du module · relire les deux buckets PeerTube.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un anneau de clés et des clés KMS ; elles n'ont pas été testées lors du test de référence.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Commutateur principal pour `storage_buckets`. |
| `storage_buckets` | voir `variables.tf` | **No** | Liste des buckets GCS à provisionner pour l'application. Chaque entrée définit un bucket doté d'un suffixe de nom (ajouté au nom du projet et de l'application), d'une classe de stockage, du versionnage, de règles de cycle de vie et de contrôles d'accès. Utilisé uniquement lorsque create_cloud_storage est défini sur true. Exemple : [&#123; name_suffix = "data", location = "US", storage_class = "STANDARD", force_destroy = true, versioning_enabled = false, public_access_prevention = "enforced" }]. |
| `nfs_mount_path` | `"/mnt/nfs"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. PeerTube lira et écrira les fichiers partagés à cet emplacement. Utilisé uniquement lorsque enable_nfs est à true. (ex. : '/mnt/nfs', '/mnt', '/data') |
| `gcs_volumes` | `[]` | Yes | Liste des buckets GCS à monter en tant que volumes de système de fichiers dans le conteneur à l'aide de GCS Fuse. Chaque entrée spécifie le nom du bucket, le chemin de montage dans le conteneur et des options de montage facultatives. Nécessite l'environnement d'exécution gen2. Exemple : [&#123; name = "assets", bucket_name = "my-assets-bucket", mount_path = "/peertube/uploads", readonly = false }]. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée le trousseau de clés CMEK du projet / `storage-key` s'il est absent et accorde au compte de service les droits de chiffrement/déchiffrement sur celui-ci. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé KMS pour Artifact Registry et l'accorde à l'identité de service du registre. **[Externe]** dans le sens où elle modifie l'état KMS du projet. |
| `enable_gcs_storage_volume` | `true` | Yes | Monter le bucket GCS 'data' via FUSE sur /data. L'état local de PeerTube (hors stockage objet) — plugins, logs, tmp/cache — se trouve toujours sous /data, que le stockage objet soit activé ou non pour le contenu vidéo, cela doit donc normalement rester vrai. |

**Où PeerTube conserve ses données.** Trois endroits, dont aucun n'est du NFS :

- **Cloud SQL** — utilisateurs, chaînes, métadonnées des vidéos, commentaires, état de fédération.
- **`gcs-$SERVICE-videos`** — vidéos, images et autres fichiers, écrits par le client compatible S3 de PeerTube via l'API XML de GCS avec la clé HMAC du compte de stockage, chaque type dans son propre dossier. Les dossiers depuis lesquels les lecteurs effectuent leurs requêtes sont publics, et le bucket dispose d'une règle CORS pour ces derniers.
- **`gcs-$SERVICE-data`**, monté avec GCS Fuse sur `/data` tandis que `enable_gcs_storage_volume =
  true` (la valeur par défaut) — plugins et logs.
  Le montage définit `uid=999,gid=999`, l'utilisateur de PeerTube. Avec `enable_gcs_storage_volume = false`,
  cet état atterrit sur le propre disque du conteneur et est perdu à chaque nouvelle révision.

`enable_nfs` n'est pas utilisé ici sous cette forme et le wrapper le corrige en `false`, donc **`nfs_mount_path`
ne fait rien sur ce module** (sa description indique que PeerTube y lit et écrit des fichiers partagés ; rien n'est monté).

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the extra mount
]
gcs_volumes = [
  # A new mount; bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# expect gcs-$SERVICE-data, gcs-$SERVICE-videos, gcs-$SERVICE-media and gcs-$SERVICE-backups
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-data at /data, gcs-$SERVICE-media at /mnt/gcs-media, and /cloudsql
```

Lisez ensuite les deux buckets de PeerTube :

```bash
gcloud storage ls "gs://gcs-$SERVICE-data/"      # PeerTube's local-state directories (for example logs/)
gcloud storage ls "gs://gcs-$SERVICE-videos/"    # empty until a video is uploaded
```

Téléchargez une courte vidéo dans PeerTube (connecté en tant que `root`), attendez qu'elle termine son traitement, et
listez à nouveau `gcs-$SERVICE-videos` : des objets apparaissent sous les préfixes ci-dessus. Forcez ensuite une nouvelle
révision et lisez à nouveau la vidéo :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

La vidéo et sa vignette se chargent toujours, car aucune d'entre elles ne réside dans la révision. (La **Mise à jour** (Update) suivante
retire à nouveau la variable `LAB_RESTART` ; cela est sans danger.) Ce test de téléchargement et de relecture
n'a pas été exécuté sur ce module ; la disposition ci-dessus est lue à partir du code du module.

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- **Ne nommez pas une entrée `gcs_volumes` de la manière suivante : `data`.** Vos entrées sont ajoutées au propre
  montage `/data` du module, et seule une entrée portant ce nom le remplace. Avec un autre chemin, ou sans les options `uid`/`gid`,
  PeerTube ne peut pas y conserver son état local.
- **Ne redéfinissez pas `videos` dans `storage_buckets`.** Votre entrée l'emporte sur celle du module, et la valeur par défaut
  de la variable `public_access_prevention = "enforced"` bloquerait alors l'accès public
  dont dépend le lecteur de PeerTube.
- La suppression d'une entrée que vous avez ajoutée à `storage_buckets` supprime ce bucket et son contenu
  (`force_destroy` est défini par défaut sur true). `data` et `videos` proviennent également de la configuration
  PeerTube, les omettre de votre liste ne les supprime donc pas.
- L'état local de PeerTube sur GCS Fuse convient pour une seule instance ; l'utilisation de plusieurs instances écrivant
  dans le même `/data` n'a pas été testée (Lab 4).

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data", location = "" }]
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` et restitue `/data` au propre montage du module.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver l'identité de la base de données de PeerTube, identifier les paramètres qui la nomment réellement, et faire pivoter son mot de passe automatiquement sans perturber PeerTube.

**Vous allez :** lire le nom de la base de données, l'utilisateur et l'hôte reçus par PeerTube · confirmer quelles variables sont inertes · relire les deux extensions · activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Temps :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `db_name` | `"peertube"` | Yes | Nom de la base de données PostgreSQL à créer au sein de l'instance Cloud SQL. Injecté dans l'application PeerTube sous la forme PEERTUBE_DB_NAME. — le renommage nécessite une migration manuelle des données. (par ex. 'peertube', 'peertube_prod') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci ainsi que son utilisateur sont nommés d'après le déploiement. |
| `db_user` | `"peertube"` | Yes | Nom d'utilisateur de l'utilisateur de base de données créé pour l'application PeerTube. Injecté dans l'application sous la forme PEERTUBE_DB_USERNAME. Le mot de passe est généré automatiquement, stocké dans Secret Manager et injecté sous la forme PEERTUBE_DB_PASSWORD. (par ex. 'peertube', 'peertube_svc') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci ainsi que son utilisateur sont nommés d'après le déploiement. |
| `database_type` | `"POSTGRES_15"` | Yes | Type de base de données : MYSQL, POSTGRES, SQLSERVER (ou versions spécifiques telles que MYSQL_8_0, POSTGRES_15). (par ex. 'MYSQL' ou 'POSTGRES') |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré (16–64). La modifier sur un déploiement en cours d'exécution interrompt la connexion à la base de données — voir la section *Points de vigilance*. |
| `sql_instance_name` | `""` | Yes | Cibler une instance spécifique au lieu d'utiliser la découverte. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données à l'aide de Cloud Run et Eventarc. Lorsqu'il est activé, le mot de passe de la base de données est renouvelé selon la planification définie par secret_rotation_period, et la nouvelle valeur est propagée à l'application via Secret Manager. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run pour prendre en compte la nouvelle valeur du secret. Permet à la réplication de Secret Manager de se terminer avant que l'application ne se reconnecte. (ex. : 90) |
| `enable_postgres_extensions` | `true` | Yes | Permet l'installation des extensions PostgreSQL listées dans postgres_extensions une fois la base de données provisionnée. Le guide d'installation de production de PeerTube exige que pg_trgm et unaccent existent avant le premier démarrage (PeerTube ne les crée pas lui-même) — activé par défaut, transmis à PeerTube_Common. |
| `postgres_extensions` | `["pg_trgm", "unaccent"]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_postgres_extensions = true. PeerTube requiert pg_trgm (recherche textuelle par trigrammes) et unaccent (recherche insensible aux accents) — transmis à PeerTube_Common, qui les pré-crée en tant que superutilisateur postgres via db-init.sh. |

**`db_name` et `db_user` ne nomment rien.** Leurs descriptions indiquent qu'ils sont injectés sous les noms
`PEERTUBE_DB_NAME` et `PEERTUBE_DB_USERNAME`. Le socle crée toujours la base de données et l'utilisateur
avec des noms dérivés du nom du service (`$SERVICE`, les tirets devenant des underscores) et
injecte ces derniers. Le wrapper les transmet à PeerTube sous les noms propres de PeerTube : `PEERTUBE_DB_HOSTNAME`
(l'**IP privée** de l'instance), `PEERTUBE_DB_PORT`, `PEERTUBE_DB_USERNAME`, `PEERTUBE_DB_NAME`
et `PEERTUBE_DB_PASSWORD`. Ces noms sont fixés dans `main.tf` ; les
variables `db_*_env_var_name` de l'annexe ne les modifient pas.

**`enable_postgres_extensions` et `postgres_extensions`** (par défaut `pg_trgm`, `unaccent`) pilotent
le job `$SERVICE-db-extensions` du socle. Le propre script `db-init` de PeerTube crée également
ces deux mêmes extensions ; elles existent donc même si vous désactivez le job du socle. Gardez
`database_type` sur PostgreSQL : PeerTube ne prend rien d'autre en charge.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Ajoute le job de rotation, un service répartiteur, un déclencheur Eventarc et un compte de service dédié au rotateur (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code de socle ; le job `db-extensions` est *vérifié sur `Wikijs_CloudRun`* (exécuté de référence le 2026-11-18). Cette étape n'a pas été relancée sur ce module.

```bash
# The database identity the revision uses
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" \
  | grep -A2 -E "DB_HOST|PEERTUBE_DB_|PEERTUBE_DATABASE_SSL"
```

Attendez-vous à `DB_HOST = /cloudsql/<project>:<region>:<instance>` mais `PEERTUBE_DB_HOSTNAME = <private IP>`. **Ils sont en désaccord intentionnel** : PeerTube se connecte via TCP à l'adresse IP privée, le wrapper définit donc
`PEERTUBE_DB_SSL = "true"` et `PEERTUBE_DATABASE_SSL_SETTINGS_REJECT_UNAUTHORIZED =
"false"` (le certificat de Cloud SQL ne comporte aucun nom IP à vérifier). `PEERTUBE_DB_NAME` et
`PEERTUBE_DB_USERNAME` sont égaux au nom du service avec des underscores ; `PEERTUBE_DB_PASSWORD` est une
référence de secret. Le job des extensions s'est également exécuté :

```bash
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-extensions\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -i -E "extension|pg_trgm|unaccent"
```

À présent, effectuez une rotation du mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à une ligne de fin de rotation, à une nouvelle version de `ENABLED` et à la précédente `DISABLED` (conservée
pour le retour arrière). Les instances lisent le mot de passe au démarrage, forcez donc une instance fraîche (appliquez une
**Update** (mise à jour) avec une modification anodine telle que `environment_variables = { ROTATION_CHECK = "1" }`),
puis connectez-vous à PeerTube et ouvrez **My library** (Ma bibliothèque) : cette page lit la base de données. Vérifiez dans le journal des révisions qu'il n'y a pas d'erreurs de connexion :

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 | grep -i -E "password authentication|ECONNREFUSED|sequelize"
```

La rotation s'exécute également selon sa propre planification : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît
  (`gcloud sql databases list --instance=<instance> --project="$PROJECT"`) et `PEERTUBE_DB_NAME`
  reste inchangé.
- Lisez les extensions dans **Cloud SQL Studio** (base de données `$SERVICE` avec des underscores, utilisateur
  identique, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) :
  `SELECT extname FROM pg_extension;` liste `pg_trgm` et `unaccent`.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` rompt la connexion en cas de modification sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager alors que la base de données détient toujours l'ancien. Pour rétablir la situation, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **Ne modifiez pas `database_type`.** PeerTube fonctionne exclusivement sur PostgreSQL.
- `enable_cloudsql_volume` (Lab 4) ne modifie pas la manière dont PeerTube se connecte : l'application utilise toujours
  l'adresse IP privée. Sa description, qui mentionne un client Prisma et `sslmode`, ne décrit pas
  ce module.

#### Rétablir {#revert-10}

Définissez `enable_auto_password_rotation = false` et appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajoutez vos propres jobs uniques et récurrents autour de PeerTube sans perdre le
> job `db-init` essentiel du module.

**Vous allez :** enchaîner votre propre job après le job intégré `db-init` · ajouter un job planifié qui
vérifie les réponses de PeerTube · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste de jobs Cloud Run exécutés une seule fois pendant ou après le déploiement pour initialiser l'application. Les utilisations courantes incluent les migrations de schémas de base de données, le chargement de données de référence (seed) et la compilation d'actifs. Chaque job s'exécute séquentiellement dans l'ordre indiqué, sauf si depends_on_jobs est spécifié. Définissez execute_on_apply = true pour exécuter le job à chaque apply Terraform. Exemple : [&#123; name = "db-migrate", image = "peertube/peertube:latest", command = ["npx", "peertube", "database", "migrate:latest"], execute_on_apply = true }]. |
| `cron_jobs` | `[]` | Oui | Liste de tâches récurrentes planifiées déployées sous forme de jobs Cloud Run déclenchés par Cloud Scheduler. Chaque entrée définit le conteneur du job, le calendrier au format cron, les limites de ressources et les montages de volumes NFS ou GCS facultatifs. Définissez paused = true pour désactiver un job sans le supprimer. Exemple : [&#123; name = "cache-purge", schedule = "0 */4 * * *", image = "peertube/peertube:latest", command = ["npx", "peertube", "cache", "clear"] }]. |

Le seul job par défaut du module est `db-init` ; vos propres jobs s'exécutent à côté. PeerTube exécute ses propres
migrations de schéma à l'intérieur du service au démarrage, il n'y a donc pas de job de migration séparé.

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
cron_jobs = [{
  name = "peertube-ping", schedule = "17 * * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -fsS -o /dev/null <service-url>/api/v1/config && echo peertube-ok"]   # paste $SERVICE_URL
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-peertube-ping` ainsi que son déclencheur de planification, et exécute la
chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-peertube-ping-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-peertube-ping-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-peertube-ping\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # peertube-ok
```

Attendu : chaque job d'initialisation a réussi dans l'ordre de la chaîne (`lab-marker` se termine après `db-init`), le
planificateur est `ENABLED` avec votre cron, et l'exécution manuelle consigne `peertube-ok`. Le journal de `db-init`
se termine par `DB Init complete.`.

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- Une requête provenant du ping horaire réveille également une instance mise à l'échelle à zéro, qui traite ensuite
  les éventuels jobs en file d'attente. Il s'agit d'un effet secondaire, et non d'un substitut à `min_instance_count = 1` (Lab 4).

#### Points de vigilance {#watch-out-for-11}

- Les jobs répertoriés dans `initialization_jobs` s'exécutent **en plus** du job intégré `db-init`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- Un chemin `script_path` relatif est résolu à partir du répertoire du socle (`modules/App_CloudRun`),
  ce qui explique pourquoi le paramètre `db-init` de l'exemple pointe vers `../PeerTube_Common/…`.
- Les jobs d'initialisation contournent le point d'entrée du conteneur PeerTube ; ce sont des conteneurs simples dotés de votre commande.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Le `db-init` par défaut du module revient ; vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** comprendre comment les sondes de PeerTube sont configurées, obtenir un test de disponibilité qui vous envoie une alerte,
> et ajouter votre propre alerte de métrique.

**Vous allez :** lire les sondes en direct · voir quelles variables de sonde sont actives · créer un test de disponibilité
sur `/api/v1/config` · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez recevoir des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run, qui détermine quand le conteneur PeerTube est prêt à recevoir du trafic après son démarrage. Cloud Run n'acheminera pas les requêtes vers l'instance tant que cette sonde n'aura pas réussi. Exemple : &#123; enabled = true, path = "/api/v1/config", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 15, failure_threshold = 20 }. |
| `liveness_probe` | voir `variables.tf` | Yes | Configuration de la sonde de vivacité (liveness) Cloud Run, qui vérifie périodiquement si le conteneur PeerTube en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. Utilise l'endpoint public et non authentifié '/api/v1/config' de PeerTube. Exemple : &#123; enabled = true, path = "/api/v1/config", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration de la sonde de démarrage standard App_CloudRun transmise directement au service Cloud Run. Contrôle la sonde de démarrage au niveau du service indépendamment de la variable spécifique à PeerTube `startup_probe` (qui est transmise à Peer_Common et configure la sonde du conteneur d'application). Ajustez `startup_probe` pour le comportement de la sonde spécifique à PeerTube ; n'utilisez cette variable que pour les surcharges de sonde de service Cloud Run de bas niveau. Exemple : &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 0, timeout_seconds = 240, period_seconds = 240, failure_threshold = 1 }. |
| `health_check_config` | see `variables.tf` | Yes | Configuration de la sonde de vivacité standard App_CloudRun transmise directement au service Cloud Run. Contrôle la sonde de vivacité au niveau du service indépendamment de la variable spécifique à PeerTube `liveness_probe` (qui est transmise à PeerTube_Common et configure la sonde du conteneur d'application). Ajustez `liveness_probe` pour le comportement de la sonde spécifique à PeerTube ; n'utilisez cette variable que pour les surcharges de sonde de service Cloud Run de bas niveau. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v2/health", initial_delay_seconds = 0, timeout_seconds = 1, period_seconds = 10, failure_threshold = 3 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration d'un test de disponibilité Google Cloud Monitoring qui envoie périodiquement des requêtes HTTP à l'application PeerTube à partir de plusieurs emplacements mondiaux. Déclenche une alerte si l'endpoint devient inaccessible. Les valeurs check_interval et timeout doivent être spécifiées en secondes avec un suffixe 's'. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le service.
`startup_probe_config` et `health_check_config` ne sont **pas utilisés** : le socle récupère ses sondes
depuis la configuration de PeerTube, qui porte `startup_probe` et `liveness_probe`. La sonde de
démarrage est en **TCP** sur le port 9000 (délai de 30 s, toutes les 15 s, jusqu'à 20 échecs — environ cinq minutes et demie),
car PeerTube migre son schéma et crée `root` avant de diffuser des requêtes HTTP proprement.
La sonde de vivacité est en **HTTP** sur `/api/v1/config`, l'endpoint de configuration publique de PeerTube,
toutes les 30 s après un délai de 60 s.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/api/v1/config", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "peertube-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (quand `support_users` est défini) et votre politique d'alerte.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : un `startupProbe` avec `tcpSocket` et un `livenessProbe` avec `httpGet` sur
`/api/v1/config` ; un test de disponibilité `$SERVICE-uptime-check` sur `/api/v1/config` vers l'hôte
du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une règle
`$SERVICE-peertube-request-volume`. Dans la console, **Monitoring → Uptime checks** montre le
test réussi depuis plusieurs régions en quelques minutes.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est voulu — un
  test ciblant un service passant à zéro instance signalera soit qu'il est hors service pendant son sommeil, soit le maintiendra chaud
  et le facturera discrètement comme toujours actif.
- Modifiez `startup_probe_config` et observez l'absence de modification sur la révision — ce qui confirme quels champs
  sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin.
- Ne basculez pas la sonde de démarrage en HTTP avec un délai court : lors du premier démarrage, PeerTube
  migre son schéma et crée `root`.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** découvrir les variables Redis dont dépend la file d'attente de jobs de PeerTube, et comment la définition d'un mot de passe les modifie.

**Vous allez :** lire les variables Redis injectées · voir comment le point d'entrée les transmet à PeerTube ·
définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la VM NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `true` | **No** | Active Redis comme backend de file d'attente de jobs BullMQ de PeerTube. Redis est OBLIGATOIRE pour PeerTube (le transcodage, la livraison de fédération et les notifications s'exécutent tous via BullMQ) — PeerTube n'a pas de solution de repli en mémoire. Lorsqu'il est défini sur true et qu'aucun redis_host n'est fourni, le module utilise par défaut l'IP du serveur NFS comme hôte Redis. |
| `redis_host` | `""` | Yes | Nom d'hôte ou adresse IP du serveur Redis utilisé par la file d'attente de jobs BullMQ de PeerTube. Laissez vide pour utiliser par défaut l'IP du serveur NFS lorsque enable_redis est défini sur true. Remplacez par un hôte Redis externe tel qu'une instance Memorystore (par ex. '10.0.0.5', 'redis.example.internal'). |
| `redis_port` | `"6379"` | Yes | Port TCP sur lequel le serveur Redis écoute. Doit correspondre au port configuré sur l'instance Redis (par ex. '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laisser vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification activée, définir cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie pouvant être stockée dans l'état Terraform, restreignez l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement, et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**Redis est obligatoire pour PeerTube** — le transcodage, la livraison de fédération et les notifications s'exécutent
tous via sa file d'attente basée sur Redis, sans solution de repli en mémoire. Conservez `enable_redis = true` ; il n'est pas
sécurisé pour les mises à jour. Avec `redis_host` vide, `REDIS_HOST` est l'IP
de la VM du serveur NFS `Services_GCP` (ce wrapper ne monte aucun NFS, mais la VM exécute
toujours Redis). PeerTube ne lit pas `REDIS_URL` : le point d'entrée
copie `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH` dans `PEERTUBE_REDIS_HOSTNAME`,
`PEERTUBE_REDIS_PORT` et `PEERTUBE_REDIS_AUTH` au démarrage, de sorte que la suppression
de `REDIS_URL` par `redis_auth` ne l'affecte pas.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
# the shared Redis has no password, so PeerTube now fails to authenticate: revert straight away
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour (Update)**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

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
| défini | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` en tant que référence de secret — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.

#### Pour aller plus loin {#explore-further-13}

- Dans un projet sans serveur NFS détectable et avec `redis_host` vide, le plan échoue, car
  il n'y a pas d'hôte de repli. Ce wrapper transmet toujours `enable_nfs = false`, donc sur ce
  module, c'est la seule façon de satisfaire la règle de validation.
- Surveillez le journal des révisions après l'apply : PeerTube ne peut pas utiliser un mot de passe que le serveur
  n'attend pas, sa file d'attente génère donc des erreurs jusqu'à ce que vous fassiez un retour arrière.

#### Points de vigilance {#watch-out-for-13}

- Une application qui ne lit que `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire l'URL elle-même à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Les configurer de manière erronée génère une application qui ne peut pas se connecter tandis que le déploiement réussit.
- Définissez `enable_redis = false` pour les applications qui n'utilisent pas Redis.

#### Rétablir {#revert-13}

```hcl
redis_port = "6379"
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

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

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
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **Erreurs de file d'attente de jobs / Connexion Redis refusée :** `REDIS_HOST` doit atteindre le Redis de la VM NFS partagée ; vérifiez `redis_host` et `redis_auth` (Lab 21).
- **Test de disponibilité en échec sur un service sain :** il sonde `/healthz` via le front-end ; utilisez `/api/v1/config` (Lab 14). Aucun test de disponibilité du tout : le service passe à zéro.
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
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket partent avec le bucket) | supprimer localement |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |
| Tâche 1 | Dans un projet créé par RAD pour vous, la surcharge au niveau du projet de `storage.publicAccessPrevention` | supprimée par le destroy lui-même |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes spécifiques à PeerTube pour les tâches 3 à 6 {#peertube-specific-notes-for-tasks-36}

- **Mise à niveau de PeerTube.** Éinglez `application_version` à un tag de version (Lab 3). L'image est
  reconstruite à partir de ce tag et PeerTube applique ses migrations lors du premier démarrage de la nouvelle
  révision. Effectuez d'abord une sauvegarde (Lab 7) : une migration ne peut pas être annulée en faisant un retour arrière
  sur la révision.
- **La révision ne devient jamais prête.** Lisez d'abord les logs de révision. `Waiting for database...` qui
  se termine par `Database connection timeout` signifie que PostgreSQL est inaccessible sur l'IP privée. Une
  erreur mentionnant Redis indique que la VM NFS/Redis ne tourne pas ou que `redis_host` est incorrect (Lab 21).
- **Les liens ou la fédération pointent vers le mauvais hôte.** Le nom d'hôte de PeerTube provient de `host`, ou de
  l'URL du service lorsque `host` est vide (Tâche 2). Une fois que le Lab 10 ferme l'URL `run.app`, configurez
  délibérément `host` ; après la création de contenu réel, un changement nécessite le script de maintenance
  `update-host` de PeerTube.
- **Le téléchargement ou la lecture de vidéos échoue avec une erreur d'accès.** Le compte de stockage nécessite
  `roles/storage.objectAdmin` sur `gcs-$SERVICE-videos` (écritures) et `allUsers` nécessite
  `roles/storage.legacyObjectReader` sur ses dossiers (lecture) :
  `gcloud storage managed-folders get-iam-policy "gs://gcs-$SERVICE-videos/web-videos/"`. Vérifiez également que
  `gcloud storage buckets describe "gs://gcs-$SERVICE-videos" --format="value(iamConfiguration.publicAccessPrevention)"`
  est à `inherited` et non à `enforced`.
- **Le streaming en direct ne fait rien.** C'est le comportement attendu sur Cloud Run (Lab 3) ; utilisez `PeerTube_GKE`.
- **Suppression (tear-down).** La suppression du déploiement supprime la base de données PeerTube ainsi que **les deux buckets contenant
  toutes les vidéos** (`force_destroy` est activé). Exportez la base de données (Lab 7) et copiez
  `gcs-$SERVICE-videos` et `gcs-$SERVICE-data` au préalable si vous pensez en avoir besoin. Exécuter à la fois
  `PeerTube_CloudRun` et `PeerTube_GKE` dans un même projet créé par RAD partage une règle de
  sur-définition (override) au niveau du projet : détruire l'un la supprime pour les deux.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit. Deux remarques spécifiques à ce module :
les lignes `db_*_env_var_name` et `service_url_env_var_name` ne sont **pas utilisées** — `main.tf` corrige les
alias de base de données vers les noms `PEERTUBE_DB_*` de PeerTube et ne définit aucun alias d'URL de service ; et
`enable_nfs` n'est **pas utilisé** non plus — `main.tf` transmet `false` au socle quelle que soit sa
valeur.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'UI. Ne pas modifier sauf en cas de personnalisation du module. (par ex., « PeerTube : Déployer l'hébergement vidéo fédéré PeerTube sur Google Cloud Run avec PostgreSQL, Redis et Cloud Storage compatible S3 gérés. ») |
| `module_documentation` | voir `variables.tf` | **Non** | URL pointant vers la documentation externe de ce module. Affichée dans l'UI de la plateforme comme référence d'aide. Métadonnées uniquement. (par ex., 'https://docs.radmodules.dev/docs/modules/PeerTube_CloudRun') |
| `module_dependency` | `["Services_GCP"]` | **Non** | Répertorie les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement (par ex. ['Services_GCP']). |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. (ex. : ["Cloud Run", "Cloud SQL (PostgreSQL 15)", "Artifact Registry"]) |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lorsque ce module est déployé. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement (par ex. 100). |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si le paramètre est défini sur vrai (true), les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai (true) pour qu'il soit répertorié publiquement dans le catalogue ; faux le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. Remplacez cette valeur par un compte de service propre au projet pour les déploiements en production. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Les révisions plus anciennes dépassant cette limite sont automatiquement supprimées. Les révisions qui desservent activement du trafic ne sont jamais supprimées. Définissez sur 0 pour désactiver le nettoyage (par ex. 7). Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Modifier cette valeur ne change rien ; elle est conservée pour que les configurations existantes puissent toujours être analysées. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour un verrouillage complet. Utilisé uniquement lorsque enable_binary_authorization est défini sur vrai (true) et que Services_GCP n'a pas préconfiguré la politique. Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_nfs` | `false` | Oui | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run en tant que volume persistant partagé. À utiliser pour le stockage de fichiers PeerTube tels que les assets téléchargés et les médias. Lorsque cette option est activée, configurez le chemin de montage du conteneur à l'aide de nfs_mount_path. Nécessite l'environnement d'exécution gen2. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry pour ce déploiement. Sert de filet de sécurité — les images au-delà de ce nombre peuvent être supprimées par d'autres politiques de nettoyage, mais ne sont pas supprimées de manière indépendante. S'applique uniquement au référentiel créé de manière intégrée (inline) et se limite aux images de ce déploiement par nom de paquet. Définissez sur 0 pour désactiver la protection de rétention. (ex. : 7) Non référencée — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `delete_untagged_images` | `true` | Oui | Lorsqu'elle est vraie (true), supprime automatiquement les images de conteneur sans tag (couches orphelines et artefacts de build intermédiaires) du référentiel Artifact Registry créé de manière intégrée (inline). N'affecte que les images associées au nom d'application de ce déploiement — les autres images du même référentiel ne sont pas touchées. (ex. : true) Non référencée — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage ; cette valeur n'a donc AUCUN effet à cet endroit — vérifié en direct : fixer à 7 jours a laissé la politique du référentiel à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées du dépôt Artifact Registry créé de manière intégrée. Les images comprises dans le compte max_images_to_retain sont toujours conservées quel que soit leur âge. Concerne uniquement les images associées au nom d'application de ce déploiement — les autres images du même dépôt ne sont pas modifiées. Définir sur 0 pour désactiver la suppression basée sur l'âge (par ex. 30). Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée. Dans un déploiement de type socle (Foundation), Services_GCP fournit un dépôt Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas (vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 définie par Services_GCP). |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod), ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des services additionnels (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service de Cloud Run ne peut pas transporter, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à l'emplacement nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous la forme `<NAME>_URL` (ou `output_env_var_name`). L'entrée par défaut est interne uniquement. |
| `application_database_name` | `"crappdb"` | Yes | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Yes | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Nom lisible par l'humain pour l'UI de la plateforme et les tableaux de bord. |
| `container_resources` | voir `variables.tf` | Yes | Limites de CPU/mémoire (`cpu_request`, `mem_request` optionnels). |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir des images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur (par ex. 'deployer@my-project.iam.gserviceaccount.com'). |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend l'exécution d'un job d'initialisation ou de configuration de base de données avant d'abandonner. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai maximal externe du build. Définissez cette valeur au moins sur les durées de timeout du job multipliées par (max_retries + 1), plus une marge. |
| `guardrails_admin_identity_email` | `""` | **Non** | Compte de service dont l'identité doit être empruntée uniquement pour la sur-définition (override) storage.publicAccessPrevention au niveau du projet (voir provider-auth.tf). Laissez vide pour ignorer complètement cette sur-définition. L'appelant doit déjà détenir le rôle roles/iam.serviceAccountTokenCreator sur cette identité. (par ex., 'rad-guardrails-admin@host-project.iam.gserviceaccount.com') |
| `is_self_serve_project` | `false` | **Non** | Indique si le projet de ce déploiement est un projet GCP en libre-service géré par RAD. Injecté par le serveur ; ne le définissez jamais manuellement. |
| `module_writable_secret_ids` | `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Définis par les modules d'application dont les hooks de post-installation réécrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lors d'un appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume utilisé sur la révision. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajoutez des destinataires d'alertes et des libellés de coûts, et exécutez PeerTube avec son propre compte de service au lieu de celui partagé par le locataire |
| Lab 3 — Identité de l'application | Épinglez le tag d'image PeerTube et tracez le nouveau build et la nouvelle révision, puis déterminez `host` et l'e-mail `root` avant que le contenu réel n'existe |
| Lab 4 — Exécution et mise à l'échelle | Dimensionnez le processeur et la mémoire pour le transcodage, supprimez les démarrages à froid (cold starts), comprenez pourquoi la file d'attente de jobs a besoin d'un processeur toujours alloué, et répartissez le trafic entre les révisions |
| Lab 5 — Ingress, VPC et IAP | Contrôlez qui peut accéder à l'URL `run.app`, ajoutez la connexion Google en amont de PeerTube et dotez PeerTube d'un serveur SMTP |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et provenant de Secret Manager, observer le déplacement automatique d'une variable nommée d'après ses identifiants vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et identifier le fichier réellement lu lors d'une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Placez des scripts SQL ordonnés dans un bucket et demandez au module de les exécuter sur la base de données PeerTube |
| Lab 10 — Cloud Armor et CDN | Placez un équilibreur de charge HTTPS global, le WAF Cloud Armor et un CDN en amont du service, et observez le blocage d'une sonde XSS |
| Lab 11 — Cloud Storage et NFS | Ajoutez un bucket et un point de montage GCS Fuse sans perdre le montage `/data` de PeerTube, et découvrez où vont réellement les vidéos |
| Lab 12 — Backend de base de données | Trouvez la base de données et les identifiants de PeerTube, voyez quels paramètres les nomment réellement, et exécutez une rotation automatique des mots de passe de bout en bout |
| Lab 13 — Jobs et tâches planifiées | Ajoutez votre propre job d'initialisation chaîné et un job planifié qui vérifie les réponses de PeerTube |
| Lab 14 — Observabilité et santé | Lisez les sondes de PeerTube, créez un test de disponibilité sur `/api/v1/config` et ajoutez une politique d'alerte personnalisée |
| Lab 21 — Cache Redis | Examinez les variables Redis dont dépend la file d'attente de jobs de PeerTube, et voyez comment la configuration de `redis_auth` les modifie |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
