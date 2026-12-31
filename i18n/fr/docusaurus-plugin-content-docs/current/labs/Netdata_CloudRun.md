---
title: "Netdata sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Netdata sur Cloud Run dans votre propre projet Google Cloud — mise en place guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Netdata_CloudRun.md @ ce7fdd13 sha256:a6e3b5ae41ae -->

# Netdata sur Cloud Run — Guide de lab {#netdata-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Netdata_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (Tâches 1 à 2) environ 25 à 35 minutes, dont la plus grande partie d'attente pour le premier
apply ; chaque lab thématique 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 6 à 7 heures.

Netdata est un agent de surveillance en temps réel : il collecte des métriques à la fréquence d'une par seconde sur la machine où il s'exécute
et les expose via un tableau de bord intégré et une API REST. Le module **Netdata on Cloud Run**
le déploie en tant que service Cloud Run v2 unique (gen2) sur le port 19999. L'image est construite `FROM
netdata/netdata` (épinglée à `v2.13.1` lorsque `application_version` est `latest`) avec un binaire
**Caddy** statique intégré : le tableau de bord de Netdata ne dispose pas de système d'authentification propre ; par conséquent, avec
`enable_admin_password = true` (valeur par défaut), Caddy écoute sur le port 19999 et exige une authentification HTTP de base (basic auth)
(utilisateur `admin`, mot de passe généré de 32 caractères stocké dans Secret Manager) pour tous les chemins à l'exception
de `/api/v1/info`, que les sondes appellent ; Netdata lui-même n'écoute que sur `127.0.0.1:19998` derrière lui.
Il ne comporte **aucune base de données**. Le bucket Cloud Storage `gcs-$SERVICE-storage` est monté avec GCS Fuse
sur `/var/lib/netdata`, ce qui héberge uniquement **l'identité et le registre** de Netdata (GUID de la machine, clé
d'API, paramètres cloud). La base de données de séries temporelles (fichiers dbengine et métadonnées SQLite) réside dans
`/var/cache/netdata` sur le disque temporaire du conteneur, et ce de manière délibérée : dbengine utilise un mappage en mémoire (memory-mapped)
et des fichiers secondaires SQLite, que GCS Fuse corrompt. **Sur Cloud Run, l'historique des métriques est
par conséquent perdu chaque fois que l'instance est remplacée** ; pour un historique durable, utilisez la variante GKE, dont
le disque persistant se trouve sur `/var/cache/netdata`. Une instance est maintenue en cours d'exécution
(`min_instance_count = max_instance_count = 1`). Gardez à l'esprit ce qu'il mesure : l'instance
Cloud Run dans laquelle il s'exécute, et non vos autres services. Il n'y a pas de job d'initialisation ni de Redis.
Tout le reste — réseau, identité, sécurité et surveillance — provient du socle App_CloudRun.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non
les collecteurs et les alertes de Netdata. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une
configuration de référence, puis vous choisissez les labs thématiques qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployez une configuration de référence avec les valeurs par défaut et vérifiez-la, notamment
  en vous connectant avec le mot de passe généré et en vérifiant le contenu du bucket. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables du formulaire de déploiement, numéroté par groupe (lab 4 = groupe 4). Après la référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration -> apply -> vérification -> exploration -> retour arrière. Trois groupes (7, 9 et 12) concernent principalement une base de données SQL que cette application ne possède pas ; ces labs montrent ce que font les gardes-fous à la place.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Task 1 | 1 | Déployez Netdata avec les valeurs par défaut, connectez-vous avec le mot de passe généré et identifiez toutes les ressources créées | 25–35 min | Référence | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajoutez des destinataires d'alertes et des libellés de coûts, et exécutez Netdata avec son propre compte de service au lieu de celui partagé par le locataire | 20–25 min | Non | Cloisonnement uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'application, incrémenter `application_version` et tracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionnez le processeur et la mémoire, comprenez pourquoi cette application exécute exactement une instance toujours active (always-on), et découvrez ce que signifie un processeur basé sur les requêtes pour un collecteur | 25–30 min | Non | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôlez qui peut accéder à l'URL `run.app` et observez le plan refuser un tableau de bord public sans authentification | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et attribuer des libellés/annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Découvrez ce que la sauvegarde planifiée copie pour une application sans base de données, l'effet d'une importation de sauvegarde dans ce cas, et sauvegardez vous-même le bucket d'identité | 15–20 min | Faible | Aucun |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Observer le plan refuser du SQL personnalisé sur une application sans base de données, et comprendre ce que feraient les paramètres de découverte NFS de ce groupe | 10 à 15 min | Non | Aucune |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placez un équilibreur de charge HTTPS global, un WAF et un CDN en amont de Netdata, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajoutez un bucket et un point de montage GCS Fuse, et observez que cette action supprime silencieusement le point de montage de l'identité | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Confirmer que l'application n'a pas de base de données et quels paramètres de base de données ne mènent à rien | 15 min | Non | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation et un job planifié qui interroge l'endpoint d'informations publiques de Netdata | 25 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes `/api/v1/info`, créer un test de disponibilité et ajouter une politique d'alerte personnalisée | 20 min | Petit | Aucun |
| [Lab 23](#lab-23--vpc-service-controls--audit-logging-group-23) | 23 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20 à 30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployez Netdata depuis la plateforme RAD, connectez-vous avec le mot de passe généré par le module et localisez chaque ressource provisionnée par le module.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en relisant le service, le job, le bucket ou la politique déployés.
- Expliquez ce que ce module conserve sur Cloud Run et ce qu'il ne conserve pas, et pourquoi la base de données de métriques est délibérément tenue à l'écart de GCS Fuse.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service
  partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même
  au préalable — la plateforme détecte automatiquement s'il existe déjà dans le
  projet cible et, sinon, le provisionne avant ce module (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
```

Le module nomme le service `<application_name><tenant_id><8-character hash>` (par exemple
`netdatademo1a2b3c4d`) et les ressources associées à l'application en découlant : le bucket de stockage est
`gcs-$SERVICE-storage`. La tâche 1 définit `SERVICE` et `SERVICE_URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Modifiable sans risque ou non.** Les champs marqués comme modifiables sans risque (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non marqué** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe administrateur ou l'équilibreur de charge. Lisez l'*Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non marqués sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, tableau de bord public sans connexion). La mise à jour échoue au moment du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le garde-fou qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérifier en relisant l'objet déployé.** Un apply vert prouve seulement que Terraform a terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la politique en direct, ou teste l'end-point. Des tests de groupe sur le socle (foundation) appelé par ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Netdata (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme construit l'image avec Cloud Build (l'image Netdata amont plus Caddy et un
   petit point d'entrée), crée le bucket `storage` et le secret du mot de passe administrateur, et démarre le
   service avec le bucket monté sur `/var/lib/netdata`. Il n'y a pas de base de données ni
   de job d'initialisation, de sorte qu'un premier déploiement consiste principalement en la construction de l'image : environ **10 à 20 minutes**,
   voire plus si `Services_GCP` doit être provisionné au préalable.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~netdata" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

La configuration de référence avec les valeurs par défaut : 1 vCPU / 1 GiB, **une instance toujours en cours d'exécution et jamais plus d'une** (`min_instance_count = max_instance_count = 1`), facturation du processeur basée sur les requêtes (le module ne
propose pas `cpu_always_allocated`, c'est donc la valeur par défaut du socle `false` qui s'applique), gen2, trafic
entrant public (`ingress_settings = "all"`), proxy de connexion activé, pas de NFS, pas de Redis, pas de Cloud SQL, et le
bucket `gcs-$SERVICE-storage` monté sur `/var/lib/netdata`.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **No** | L'ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Le chemin de la sonde est public ; tout le reste nécessite une connexion.**

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/info"     # 200 — the probe path
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                # 401 — login required
   ```

   `/api/v1/info` est le chemin que la sonde de démarrage et la sonde de vivacité appellent toutes les deux ; Caddy le transmet à
   Netdata sans connexion pour que les sondes fonctionnent. Les deux résultats sont vérifiés.

2. **Première connexion.** Lisez le mot de passe généré depuis Secret Manager :

   ```bash
   SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~netdata-admin-password" --format="value(name)" --limit=1)
   PASS=$(gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT")
   curl -s -o /dev/null -w "%{http_code}\n" -u "admin:$PASS" "$SERVICE_URL/"   # 200
   ```

   Ouvrez ensuite `$SERVICE_URL` dans un navigateur et connectez-vous en tant que **`admin`** avec ce mot de passe. Contrairement à une
   application disposant de sa propre base de données d'utilisateurs, il n'y a rien à modifier dans Netdata : le mot de passe est
   vérifié par Caddy par rapport à la valeur du secret à **chaque** requête, de sorte que le secret *est*
   l'identifiant tant que le déploiement existe. Conservez-le dans Secret Manager ; pour le modifier, voir
   le Lab 3.

3. **Ce que contient le bucket.** Le point de montage est visible depuis l'extérieur du conteneur :

   ```bash
   gcloud storage ls -r "gs://gcs-$SERVICE-storage/" | head -20
   ```

   Attendez-vous à y trouver le registre de Netdata et ses fichiers d'identité (un GUID de machine et similaires) — de petits fichiers, pas
   de métriques. L'historique des métriques se trouve dans `/var/cache/netdata` à l'intérieur du conteneur et disparaît lorsque
   l'instance est remplacée. (Code dérivé des commentaires du module et d'une découverte antérieure ;
   l'enregistrement précédent mesurait cette division de répertoire sur la variante GKE, et non sur la liste du bucket.)

4. Vérifiez ce que le module a communiqué au conteneur :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']; c=s['spec']['containers'][0]; \
   print({e['name']: e.get('value') or 'secretRef' for e in c['env'] if e['name'] in ('NETDATA_LISTENER_PORT','NETDATA_ADMIN_PASSWORD','CLOUDRUN_SERVICE_URL')}); \
   print('port', c['ports'][0]['containerPort']); print({k: v for k, v in s['metadata']['annotations'].items() if 'Scale' in k or 'throttling' in k})"
   gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"rad-auth\"" \
     --project="$PROJECT" --limit=3 --format="value(textPayload)"
   ```

   Attendu : `NETDATA_LISTENER_PORT = 19999`, `NETDATA_ADMIN_PASSWORD` une référence de secret (et non une
   valeur en clair), le port `19999`, `minScale` et `maxScale` tous deux à `1`, `cpu-throttling` `true` et la
   ligne de journal `[rad-auth] dashboard requires a login (user admin) on :19999; Netdata on
   127.0.0.1:19998`. Une ligne `[rad-auth] WARNING: NETDATA_ADMIN_PASSWORD is not set` signifie quant à elle
   que le tableau de bord est ouvert — voir le Lab 5.

---
## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter
> Netdata sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM et des notifications d'alerte de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources. (ex. : &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice-versa. À utiliser pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut casser une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM (deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est actif : quiconque déploie l'application et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "monitoring" } # lowercase keys/values
dedicated_service_account_id = "netdata-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications de libellés sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: netdata-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~netdata-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Netdata still serves under the new identity, and the login still works,
# which proves the dedicated account can read the admin-password secret
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/info"              # expect 200
curl -s -o /dev/null -w "%{http_code}\n" -u "admin:$PASS" "$SERVICE_URL/"        # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$SECRET" --project="$PROJECT"` (`SECRET` de la tâche 2).
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte tous les jobs et le service ; effectuez
  cette opération lors d'une période calme. Le vider remet Netdata sur le compte partagé.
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

> **Objectif :** modifier le nom et la version de l'application, et suivre une montée de version jusqu'à une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"netdata"` | **Non** | Identifiant interne pour le service Netdata. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit commencer par une lettre et comporter de 1 à 20 caractères alphanumériques minuscules ou tirets (par exemple, 'netdata', 'netdata-prod'). |
| `application_display_name` | `"Netdata Vector Database"` | Oui | Nom explicite affiché dans l'interface utilisateur de la plateforme et la console Cloud Run (par exemple, 'Netdata Vector Database'). |
| `description` | see `variables.tf` | Yes | Brève description de l'objectif du déploiement (par exemple, 'Netdata Vector Database for AI applications'). |
| `application_version` | `"latest"` | Yes | Tag de version de l'image Docker Netdata. Utilisez 'latest' pour la version la plus récente ou épinglez une version spécifique (par exemple, 'latest', 'v1.9.0'). |
| `enable_admin_password` | `true` | **No** | Exige une connexion sur le tableau de bord (par défaut, true). Un mot de passe aléatoire est généré dans Secret Manager (secret-&lt;prefix>-&lt;app>-admin-password) et appliqué par un proxy d'authentification basique intégré à l'image : utilisateur admin, tous les chemins sauf la sonde /api/v1/info. Netdata n'ayant pas de système de connexion propre, désactiver cette option laisse le tableau de bord accessible à quiconque peut l'atteindre — refusé au moment du plan sur un point de terminaison public, sauf si enable_iap = true. |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Netdata (lab)"        # free text, safe to change any time
description              = "Lab: real-time monitoring agent"  # becomes the Cloud Run service description
application_version      = "v2.13.1"               # was "latest" — a new tag forces a new build + revision
```

`description` est la variable propre de ce module : la configuration partagée la transmet au socle en tant que description de l'application, qui est inscrite sur le service Cloud Run. Le paramètre `application_description` du socle (Annexe) n'est pas lu par ce wrapper. `application_version` parvient au Dockerfile sous forme d'argument de build `NETDATA_VERSION` ; `latest` est converti en la version épinglée `v2.13.1` pour le build, de sorte que passer de `latest` à `v2.13.1` compile la même version sous un tag honnête. Les tags de Netdata comportent un préfixe `v`.

`enable_admin_password` est également la variable propre de ce module. Elle n'est pas modifiée dans ce lab — lisez d'abord la section *Attention*.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. Le changement de version exécute Cloud Build (~3 à 5 min) et crée une nouvelle révision ; les champs de nom mettent à jour le service en place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/netdata:v2.13.1 (or its @sha256 digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect v2.13.1

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"

# The new image still carries the login proxy
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                         # 401
```

La nouvelle révision démarre une nouvelle instance, de sorte que les graphiques du tableau de bord repartent du moment de son démarrage : l'historique des métriques est resté dans la variable `/var/cache/netdata` de l'ancienne instance. Le registre dans le bucket est conservé. Vérifié sur App_CloudRun (montée de version → nouveau build et nouvelle révision).

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_version = "latest"` et réappliquez : le tag `latest` est réutilisé, il est donc impossible de deviner ce qui s'exécute à partir du tag. Lisez plutôt le **digest** de l'image à partir de la révision (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une reconstruction nécessite un changement de version.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier apply**, même si le formulaire n'émet aucun avertissement. Toutes deux sont intégrées dans chaque nom de ressource ; toute modification crée un service, un bucket et un secret flambant neufs, et rend orphelins ou détruit les anciens.
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.
- **`enable_admin_password = false` supprime la connexion.** Le secret est supprimé, les logs du point d'entrée affichent `[rad-auth] WARNING: NETDATA_ADMIN_PASSWORD is not set; the dashboard has no login`, et Netdata dessert directement le port 19999. Le plan refuse cette configuration tant que le service est accessible publiquement sans IAP (Lab 5). Réactiver l'option génère un **nouveau** mot de passe ; le module ne propose aucun autre moyen de le faire pivoter.
- Les valeurs par défaut `application_display_name` et `description` ("Netdata Vector Database … for AI applications") ainsi que l'exemple `application_version` `'v1.9.0'` sont des textes hérités d'un autre module ; Netdata est un agent de surveillance.

#### Rétablir {#revert-1}

Rétablissez `application_display_name = "Netdata Vector Database"` (la valeur par défaut du module) et la description par défaut. Laissez `application_version` à la valeur modifiée (il s'agit de la même version), ou remettez-la à `latest` si vous préférez.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner l'instance unique de Netdata, comprendre pourquoi elle est toujours active et jamais plus
> d'une seule, et voir ce que signifie un processeur (CPU) basé sur les requêtes pour un collecteur.

**Vous allez :** augmenter le CPU et la mémoire · étiqueter et annoter le service · relire le mode de facturation ·
voir la vérification de mise à l'échelle au moment du plan · apprendre quels champs d'exécution sont dynamiques.
**Durée :** 25 à 30 min · **Coût :** aucun au-delà de la référence, sauf si vous augmentez les limites ·
**Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez cette variable sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer Netdata. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur (par exemple, « 1000m », « 2000m »). |
| `memory_limit` | `"1Gi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur. Netdata charge les index vectoriels en mémoire ; dimensionnez cette valeur en fonction de vos collectes (par exemple, '1Gi', '4Gi'). |
| `min_instance_count` | `1` | Yes | Nombre minimal d'instances de conteneur Cloud Run à maintenir en vie. Définissez cette valeur sur 1 ou plus pour éviter les démarrages à froid (cold starts) lors du chargement des index Netdata (par exemple, 1). |
| `cpu_always_allocated` | `false` | Oui | Conserver le processeur entre les requêtes (facturation basée sur les instances). Nécessaire pour le travail effectué par l'application sans requête : planificateurs, workers de file d'attente, jobs programmés. Valeur par défaut `false` : processeur uniquement pendant le traitement d'une requête, ce qui coûte moins cher. |
| `max_instance_count` | `1` | Yes | Nombre maximal d'instances de conteneur Cloud Run. Pour une instance unique de Netdata, maintenez cette valeur à 1 pour garantir la cohérence des données (par exemple, 1). |
| `container_port` | `19999` | Yes | Port TCP sur lequel le conteneur Netdata écoute. Cloud Run achemine le trafic HTTP entrant vers ce port. La valeur par défaut est 19999 (tableau de bord/API Netdata) (par exemple, 19999). |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez « gen2 » (recommandé) pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour une requête unique avant le renvoi d'une erreur 504 (timeout). Plage valide : 0 à 3600 (par exemple, 300). |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run (par exemple, &#123; "run.googleapis.com/ingress" = "internal" }). |
| `service_labels` | `{}` | Oui | Libellés (labels) personnalisés appliqués spécifiquement à la ressource de service Cloud Run (par exemple, &#123; category = "production", tier = "database" }). |
| `enable_image_mirroring` | `true` | Yes | Met en miroir l'image du conteneur Netdata dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les réplicas Cloud Run pour les déploiements canary ou blue-green. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers le dernier réplica. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisé par le service Cloud Run. Utilisez 'http1' pour le protocole HTTP/1.1 standard, ou 'h2c' pour HTTP/2 en clair (par exemple, 'http1' ou 'h2c'). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin de montage du socket Cloud SQL Auth Proxy. Non applicable — Netdata n'utilise pas de base de données Cloud SQL. |

`cpu_limit` et `memory_limit` sont les variables propres de ce module : la configuration partagée les convertit en limites de ressources du conteneur (le paramètre `container_resources` du socle indiqué dans l'Annexe n'est pas lu par ce wrapper). `min_instance_count` et `max_instance_count` transitent également par la configuration partagée. **Ce module ne propose pas `cpu_always_allocated`** : ce paramètre n'est ni déclaré ni transmis, de sorte que la valeur par défaut `false` du socle (CPU basé sur les requêtes) s'applique toujours. Plusieurs descriptions ci-dessus sont des textes hérités d'un module de base de données vectorielle et ne décrivent pas cette application : Netdata ne comporte ni index vectoriels, ni collectes, ni chargement d'index, il n'a pas d'interface gRPC (conservez `container_protocol = "http1"`), et le port 19999 de `container_port` est celui sur lequel Caddy écoute, et non Netdata (qui se trouve sur 127.0.0.1:19998 lorsque la connexion est active). L'image provient bien de Docker Hub (`netdata/netdata`), la logique de `enable_image_mirroring` s'applique donc.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit           = "2000m"   # 2 vCPU: headroom for the collectors
memory_limit        = "2Gi"     # dbengine page cache lives in memory
min_instance_count  = 1         # the default: a collector must exist to collect
max_instance_count  = 1         # the default: one instance, one set of charts
service_labels      = { tier = "monitoring" }
service_annotations = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et **d'une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'true'` (processeur basé sur les requêtes, car ce module ne le définit jamais autrement), plus
votre libellé et votre annotation. Le mode de facturation et le comportement du dimensionnement en général sont vérifiés sur
App_CloudRun. La nouvelle révision est une nouvelle instance, de sorte que les graphiques du tableau de bord recommencent
à zéro (voir la Vue d'ensemble).

**Ce que signifie ici le processeur basé sur les requêtes, lu à partir du code et non mesuré sur ce module :**
Netdata est un collecteur continu — il effectue un échantillonnage chaque seconde, que quelqu'un regarde ou non.
Avec `cpu-throttling = true`, le processeur de l'instance est bridé entre les requêtes, de sorte que la collecte peut
ralentir ou laisser des trous lorsque personne n'a ouvert le tableau de bord. La référence précédente ne mesurait pas
cela. Une mesure comparable sur une application légère pilotée par minuteur (Changedetection) n'a révélé aucune
pénurie, mais l'échantillonnage par seconde de Netdata est plus lourd ; ouvrez le tableau de bord après une heure de calme
et recherchez des trous avant de vous y fier.

#### Pour aller plus loin {#explore-further-2}

- **L'arrêt à zéro stoppe la collecte.** `min_instance_count = 0` permet à Cloud Run de supprimer l'instance
  environ 15 minutes après la dernière requête ; à partir de ce moment, plus rien ne collecte, et le visiteur suivant
  démarre une nouvelle instance avec des graphiques vides. Conservez `min_instance_count = 1`.
- **Répartition du trafic** (à lire, ne pas exécuter). `traffic_split` maintient deux révisions actives en même temps,
  ce qui signifie deux instances, chacune avec ses propres graphiques ; un visiteur voit l'une ou l'autre.
- Essayez `min_instance_count = 2` avec `max_instance_count = 1` pour observer la vérification du module au moment du plan (plan-time check).

#### Points de vigilance {#watch-out-for-2}

- **Conservez `max_instance_count = 1`.** Chaque instance est un Netdata indépendant doté de ses propres
  métriques en mémoire et sur disque ; avec deux instances, le tableau de bord que vous voyez dépend de celle qui a
  répondu. Rien dans le plan ne s'y oppose.
- `container_port` doit rester 19999 — Caddy (ou Netdata, avec la connexion désactivée) y écoute et les
  sondes l'appellent. `NETDATA_LISTENER_PORT` est fixé à 19999 par la configuration partagée et votre
  `environment_variables` ne peut pas le remplacer.
- `memory_limit` inférieur à 512Mi est rejeté par Cloud Run gen2.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité du Lab 14.

#### Rétablir {#revert-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "1Gi"
min_instance_count  = 1
max_instance_count  = 1
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Le retour arrière (revert) crée une révision supplémentaire.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de Netdata, placer une connexion Google
> en amont de la page de connexion propre au module, et observer le plan refuser un tableau de bord public sans authentification.

**Vous allez :** restreindre les entrées et observer le code 404 distinct · choisir un mode de sortie · voir le
plan refuser `enable_admin_password = false` sur un service public · lire (ou appliquer) IAP.
**Durée :** 15 min (entrées/sorties) ; +15 min pour IAP · **Coût :** nul · **Prérequis / configuration
externe :** IAP nécessite un **écran de consentement OAuth (OAuth brand)** dans le projet, créé dans la
console Cloud (APIs & Services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux
projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle les sources de trafic autorisées à atteindre le service Cloud Run. Utilisez 'all' pour un accès Internet public (nécessaire pour accéder directement à l'interface Web), 'internal' pour un accès VPC uniquement, ou 'internal-and-cloud-load-balancing' lorsqu'il est placé derrière un équilibreur de charge. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle le trafic sortant routé via le VPC. Utilisez 'PRIVATE_RANGES_ONLY' pour le trafic RFC 1918 ou 'ALL_TRAFFIC' pour un routage VPC complet. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP (ex. : ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés via IAP (ex. : ['group:engineering@example.com']). |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe requise) :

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
curl -s "$SERVICE_URL/api/v1/info" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/api/v1/info` renvoie 200. Vérifié sur App_CloudRun (l'entrée, la sortie et IAP sont du code de socle). La collecte n'est pas affectée par les entrées : Netdata échantillonne sa propre instance, il continue donc à collecter pendant que l'URL est fermée (tant que l'instance reste active, lab 4).

#### Pour aller plus loin {#explore-further-3}

- **La protection par authentification.** Avec `ingress_settings = "all"`, définissez `enable_admin_password = false` et
  validez. Le plan échoue avec le message *"enable_admin_password = false with no IAP and a public path …
  puts Netdata's dashboard and REST API on the internet with no login"* et rien ne change —
  comme testé. La protection vérifie les entrées que le socle applique réellement :
  `enable_cloud_armor`, `enable_cdn` (qui imposent tous deux un équilibreur de charge public, lab 10) et
  `enable_cloud_deploy` (les environnements de non-production s'exécutent avec l'entrée `all`, lab 8) comptent également comme
  publics. Avec `ingress_settings = "internal"` et aucun de ces éléments, le mot de passe peut être désactivé.
- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/info"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à l'invite `admin`
  de Caddy puis au tableau de bord. Avec IAP activé, le plan accepte également `enable_admin_password = false`.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` montre
  l'agent de service IAP en tant qu'invoqueur et aucun `allUsers`.
- **Garde-fous, sans marque :** configurez `enable_iap = true` sans aucun utilisateur ou dans un projet sans écran de
  consentement. Le plan échoue avant toute modification. C'est voulu : l'activation d'IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait l'application
  inaccessible à tout le monde.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine tout le trafic sortant de Netdata (par exemple, une
  connexion à Netdata Cloud ou des notifications d'alerte que vous configurez) via le VPC et Cloud NAT.
  Vérifiez que le service renvoie toujours 200 sur `/api/v1/info`.

#### Points de vigilance {#watch-out-for-3}

- Les deux codes 404 se ressemblent mais ont des significations différentes : `404 Page not found` = entrée interne ;
  la page `Error 404 (Not Found)!!1` de Google = autorisation d'appel manquante. Un code **401** sur n'importe quel chemin autre que
  `/api/v1/info` indique que la connexion propre au module fonctionne.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- Avec `ingress_settings = "all"` et sans IAP, le service accorde à `allUsers` le rôle d'invoqueur :
  tout le monde peut accéder à l'URL, et la connexion par authentification de base (basic-auth) est le seul rempart entre les utilisateurs et le
  tableau de bord ainsi que l'API REST. L'authentification de base transmet le mot de passe à chaque requête ; elle est protégée par
  HTTPS sur `run.app`, mais traitez le secret comme un véritable identifiant.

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
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run. (ex. : &#123; NETDATA_LOG_LEVEL = "INFO" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association du nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création d'un secret avant de continuer. Permet la fin de la réplication globale de Secret Manager. Plage valide : 0 à 300 (ex. : 30). |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager (ex. : '2592000s' pour 30 jours). |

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
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez le secret créé par le module pour `LAB_PASSWORD` : `gcloud secrets describe "$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name)" --limit=1)" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le paramètre `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification ; rien ne fait pivoter automatiquement une valeur. Cette application n'a pas de mot de passe de base de données, donc `enable_auto_password_rotation` (Lab 12) ne s'applique pas.
- Vérifié sur App_CloudRun. Par défaut, Netdata ne lit aucun secret dans l'environnement ; utilisez ce groupe pour les paramètres que vous ajoutez vous-même, tels que les identifiants de notification. `NETDATA_LISTENER_PORT` est défini par la configuration partagée et **l'emporte** sur votre `environment_variables`, il ne peut donc pas être modifié ici.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** comprendre le rôle de ce groupe pour une application sans base de données, apprendre ce qu'y fait un import de sauvegarde, et sauvegarder l'unique élément que ce module conserve sur Cloud Run.

**Vous allez :** trouver le planificateur de sauvegardes et le job de sauvegarde des fichiers · lire ce qu'un import de sauvegarde fait sur ce site · copier le bucket de stockage (identité et registre de Netdata) vers une sauvegarde datée.
**Durée :** 15–20 min · **Coût :** faible (une copie du bucket) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron pour les sauvegardes automatisées en UTC. Laissez vide pour désactiver (ex. : '0 2 * * *'). |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex. 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'import de sauvegarde lors du déploiement. Configurez backup_source, backup_file et backup_format avant l'activation. |
| `backup_source` | `"gcs"` | **Non** | Système source pour l'import de sauvegarde. Utilisez 'gcs' pour Cloud Storage ou 'gdrive' pour Google Drive (ex. : 'gcs'). |
| `backup_uri` | `""` | **Non** | Non utilisé. L'importation lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'identifiant de fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"tar"` | Oui | Format du fichier de sauvegarde (ex. : 'tar'). |

Ce que cela fait ici, d'après le code :

- Le job `db-export` du socle sauvegarde une **base de données Cloud SQL**. Il n'est créé que lorsque le socle en trouve une pour cette application, et avec `database_type = "NONE"` (fixé par la configuration partagée) il ne recherche aucun moteur. Étant donné que ce site possède son propre bucket, le socle crée à la place le job `$SERVICE-files-export`, et le planificateur `$SERVICE-backup-schedule` le lance à `backup_schedule`. Le job copie les fichiers de `gcs-$SERVICE-storage` vers `files/storage/` du bucket `gcs-$SERVICE-backups`, tels quels (un fichier SQLite n'est pas vérifié). Un site sans dossier sur le disque partagé ne reçoit aucune archive `backups/backup-<time>.tar.gz`, uniquement cette copie. `backup_retention_days` n'a rien à supprimer sur ce site : le job de sauvegarde supprime les archives plus anciennes que ce nombre de jours, et un site doté uniquement de buckets n'en a aucune ; la copie en cours d'exécution dans `files/` n'est jamais élaguée.
- `enable_backup_import = true` n'est plus refusé au moment du plan (ce qui était le cas avant l'existence de la sauvegarde de fichiers). La mise à jour crée le job `$SERVICE-files-import` et l'exécute. Sur un site doté uniquement de buckets, il recopie chaque bucket depuis `files/<bucket>/` du bucket de sauvegardes, vers un nouveau site dont les buckets ne contiennent aucun fichier ; l'étape 1 indique ce qu'il fait sur celui-ci.
- **`backup_uri` est inerte.** Sa description indique qu'il est transmis en tant que `backup_file`, mais `main.tf` transmet la variable d'annexe `backup_file`, et non `backup_uri`. Rien ne lit `backup_uri`.

#### Étape 1 — Configurer {#step-1--configure-5}

Rien à configurer : le job de sauvegarde des fichiers et sa planification existent dès la base de référence. Ne soumettez pas `enable_backup_import = true` ici. Avant l'existence de la sauvegarde de fichiers, le plan la refusait avec `enable_backup_import = true requires database_type to be set to a valid database engine
(not "NONE")`. Désormais, la mise à jour créerait `$SERVICE-files-import` et l'exécuterait. Le job ne nécessite aucune archive sur un site doté uniquement de buckets : il recopie chaque bucket depuis `files/<bucket>/` du bucket de sauvegardes, et uniquement lorsqu'aucun des buckets du site ne contient de fichier. Le bucket de ce site en cours d'exécution contient des fichiers, le job s'arrête donc avec l'erreur : *« ERROR: bucket … already holds files. Files that are there are never replaced. Nothing has been changed. »* (ou, tant qu'aucune sauvegarde n'a encore été exécutée, avec *« … holds no copy of a bucket of this site, so there is nothing to restore. »*) et la mise à jour échoue.
Pour restaurer, déployez un nouveau site avec `deploy_application = false`, copiez le dossier `files/` du bucket de sauvegardes de l'ancien site dans le nouveau (`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), puis mettez à jour avec `deploy_application = true` et `enable_backup_import = true` ; consultez la section *A site that has only buckets* dans le [guide App_CloudRun](../modules/App_CloudRun.md). *Lu à partir du code du socle ; non exécuté sur Netdata.*

#### Étape 2 — Appliquer {#step-2--apply-5}

Aucune mise à jour n'est nécessaire pour ce lab.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
# No database backup job exists for this app; the files backup job and its schedule do
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --format="value(name)" | grep "$SERVICE" || echo "no scheduler jobs"
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"
# expect the …-backup-schedule scheduler job and the …-files-export job (no …-db-export job)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Prenez maintenant une copie personnelle de ce qui persiste — le bucket de stockage monté sur `/var/lib/netdata` :

```bash
STAMP=$(date -u +%Y%m%d-%H%M)
gcloud storage buckets create "gs://$SERVICE-backup-$STAMP" --project="$PROJECT" --location="$REGION"
gcloud storage cp -r "gs://gcs-$SERVICE-storage/*" "gs://$SERVICE-backup-$STAMP/"
gcloud storage ls -r "gs://$SERVICE-backup-$STAMP/"       # registry and identity files
```

Le job de sauvegarde des fichiers fait partie du code du socle (`App_CloudRun/files_backup.tf`) ; sa présence avec `database_type = "NONE"` relève *uniquement du code* sur Netdata — lisez les deux commandes de liste ci-dessus plutôt que de vous fier à cette phrase.

#### Pour aller plus loin {#explore-further-5}

- **L'historique des métriques ne peut pas être sauvegardé sur cette variante.** Il réside dans `/var/cache/netdata` sur le disque temporaire de l'instance et disparaît lorsque l'instance est remplacée. Si vous avez besoin d'un historique persistant, exécutez la variante GKE (son disque persistant contient `/var/cache/netdata`) ou exportez les métriques vers un stockage de séries temporelles à l'aide de l'un des exportateurs de Netdata.
- Les fichiers d'identité importent principalement si vous connectez l'agent à Netdata Cloud : un GUID de machine restauré conserve l'identité du nœud lors d'un nouveau déploiement.

#### Points de vigilance {#watch-out-for-5}

- Une restauration par copie de fichiers sous une instance en cours d'exécution peut être écrasée par la prochaine sauvegarde de Netdata ; effectuez la restauration lorsqu'aucune instance ne tourne.
- La suppression du déploiement supprime `gcs-$SERVICE-storage` ainsi que tout son contenu (`force_destroy`). Votre bucket de sauvegarde vous appartient et n'est pas supprimé avec lui.

#### Rétablir {#revert-5}

```hcl
enable_backup_import = false
```

Supprimez le bucket de sauvegarde lorsque vous n'en avez plus besoin :
`gcloud storage rm -r "gs://$SERVICE-backup-$STAMP"`.

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses dépendances associées · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build lors d'un push · *(externe)* promouvoir une release à travers dev → staging → prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit une installation de l'application Cloud Build GitHub. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur (trigger) Cloud Build pour les déploiements automatisés. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub à connecter à Cloud Build (ex. : 'https://github.com/my-org/my-repo'). |
| `github_token` | `""` | Oui | Personal Access Token (PAT) GitHub pour l'authentification Cloud Build. Requis lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule le pipeline CI/CD vers un pipeline managé Google Cloud Deploy. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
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
- Cloud Deploy est un **second chemin de code** : chaque étape possède son propre service et son propre stockage. Pour cette application, cela signifie que chaque étape correspond à un Netdata distinct doté de son propre bucket. Les étapes hors production s'exécutent avec l'ingress `all`, ce qui explique pourquoi le filtre de connexion du Lab 5 compte `enable_cloud_deploy` comme chemin public.
- Vérifié sur App_CloudRun (relecture de l'autorisation binaire et protections Cloud Deploy au moment du plan) ; les chemins GitHub et Cloud Deploy nécessitent une configuration externe et relèvent du *code uniquement* pour ce module.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** voir le plan refuser du SQL personnalisé sur une app sans base de données, et comprendre les
> deux paramètres de découverte NFS qui partagent ce groupe.

**Vous allez :** soumettre une configuration SQL personnalisé et lire l'erreur du plan · lire ce que les paramètres de découverte NFS sélectionneraient si vous activiez le NFS.
**Temps :** 10–15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécuter des scripts SQL personnalisés à partir d'un bucket GCS. Non applicable à Netdata (pas de base de données SQL). |
| `custom_sql_scripts_bucket` | `""` | Yes | Bucket GCS contenant les scripts SQL. Non applicable à Netdata. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin pour les scripts SQL dans GCS. Non applicable à Netdata. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécuter les scripts SQL en tant qu'utilisateur root. Non applicable à Netdata. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

`nfs_instance_name` et `nfs_instance_base_name` sont transmis au socle mais ne comptent que lorsque `enable_nfs = true` (Lab 11), que ce module laisse désactivé : Netdata conserve son identité dans le bucket de stockage et ses métriques sur le disque temporaire de l'instance, et non sur NFS. Lorsque NFS est activé, un champ `nfs_instance_name` vide découvre automatiquement le serveur NFS partagé fourni par `Services_GCP` ; un nom épingle une VM spécifique ; et `nfs_instance_base_name` nomme la VM que le socle crée lui-même uniquement lors d'un déploiement autonome sans `Services_GCP`.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "gcs-<service>-storage"   # any bucket; the plan fails before it is read
custom_sql_scripts_path   = "sqlscripts"
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. La mise à jour échoue au stade du **plan** avec `enable_custom_sql_scripts = true requires
database_type to be set to a valid database engine (not "NONE")`. Rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE-custom-sql" --format="value(metadata.name)"
# expect nothing: no custom-SQL job was created
```

La protection est du code du socle (`App_CloudRun/validation.tf`) ; le job de SQL personnalisé en lui-même est
vérifié sur Odoo_CloudRun, qui dispose d'une base de données pour l'exécuter.

#### Pour aller plus loin {#explore-further-7}

- Lire le résultat de découverte NFS du socle sans activer le NFS pour cette app : lister les VM NFS
  que `Services_GCP` exécute avec `gcloud compute instances list --project="$PROJECT" --filter="name~nfs"`.
  C'est le serveur qu'un `nfs_instance_name` vide sélectionnerait.

#### Points de vigilance {#watch-out-for-7}

- Activer `enable_nfs` ne rend pas les métriques persistantes : le partage est monté sur le point `/mnt/nfs` par défaut, un chemin sur lequel Netdata n'écrit jamais. Orienter `nfs_mount_path` vers `/var/cache/netdata` à la place placerait dbengine et ses fichiers SQLite sur NFS ; cela n'a pas été testé sur ce module et le module ne le propose pas comme configuration.

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Netdata derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application Web (WAF), d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et commute le trafic entrant) · joindre Netdata sur un nom d'hôte `nip.io` automatique · prouver que les sondes XSS et d'injection SQL sont bloquées · activer le CDN et comprendre pourquoi il met si peu en cache derrière une authentification.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transmission globale, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une politique de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global (Global HTTPS Load Balancer). |
| `admin_ip_ranges` | `[]` | Yes | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. ['203.0.113.0/24']) |
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor est défini sur true (par ex. ['netdata.example.com']). |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneurs sans tag d'Artifact Registry. (ex. : true) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage. Cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : définir 7 jours laisse la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. Définissez sur 0 pour désactiver. (ex. : 30) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage. Cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : définir 7 jours laisse la politique du dépôt à la valeur de 30 jours de Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # see Explore further: little is cacheable behind basic auth
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant (ingress) sur le service. L'apply prend
5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre
15 à 60 minutes supplémentaires.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Netdata through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/v1/info"                           # 200
curl -s -o /dev/null -w "%{http_code}\n" -u "admin:$PASS" "https://$LB_HOST/"                     # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/info"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un blocage basé sur le taux, et les deux URLs de sonde renvoient **403** — depuis Cloud Armor, avant que le 401 de Caddy ne puisse s'appliquer. Vérifié sur App_CloudRun (l'équilibreur de charge, les règles WAF, la commutation du trafic entrant et la protection CDN font partie du code du socle).

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `netdata.<your-domain>` pointant vers `LB_IP`, puis configurez `application_domains = ["netdata.<your-domain>"]`. Surveillez le certificat avec `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le protocole HTTP sur le port 80 redirige vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- **CDN derrière une authentification.** Cloud CDN ne met pas en cache la réponse à une requête portant un en-tête `Authorization` à moins que la réponse n'autorise explicitement la mise en cache publique, et chaque requête de tableau de bord en comporte un. Attendez-vous à ce que `enable_cdn` change peu ici ; vérifiez avec `curl -sI -u "admin:$PASS" "https://$LB_HOST/" | grep -i -E "^age|cache"` répété à quelques reprises.
  Les données en temps réel de Netdata ne doivent de toute façon pas être mises en cache.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Le mécanisme de protection des connexions considère ce lab comme public.** Avec `enable_cloud_armor` ou `enable_cdn` activé, le plan refuse `enable_admin_password = false` même si `ingress_settings = "internal"`, car l'équilibreur de charge rend le service public (Lab 5).
- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Une fois Cloud Armor activé, utilisez le nom d'hôte de l'équilibreur de charge pour le tableau de bord ; l'URL `run.app` renvoie le 404 du trafic entrant. La collecte se poursuit quoiqu'il arrive.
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

> **Objectif :** ajouter un bucket et un second montage GCS Fuse sans perdre le montage d'identité, et prouver ce qui survit à une nouvelle révision et ce qui n'y survit pas.

**Vous allez :** ajouter un bucket et un montage en plus de celui propre au module · relire les montages · remplacer la révision et comparer le bucket avec le tableau de bord.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un anneau de clés KMS et des clés ; elles n'ont pas été exercées sur ce module.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | `[]` | **Non** | Buckets GCS supplémentaires à provisionner. Le bucket de stockage Netdata est créé automatiquement. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) monté dans le service Cloud Run. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (ex. : '/mnt/nfs') |
| `gcs_volumes` | `[]` | **Non** | Buckets GCS à monter en tant que volumes de système de fichiers via GCS Fuse. Le bucket de stockage Netdata est ajouté automatiquement. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés (keyring) et une clé de chiffrement de stockage KMS CMEK. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK des images de conteneurs dans Artifact Registry. |

Fonctionnement du stockage sur ce module, d'après la lecture du code :

- Le bucket `storage` (`gcs-$SERVICE-storage`) est toujours ajouté par la configuration partagée, et
  les entrées `storage_buckets` y sont **ajoutées**, associées par `name_suffix`.
- Vos entrées `gcs_volumes` sont ajoutées au montage propre du module (`storage` sur `/var/lib/netdata`), mises en correspondance par `name`. Seule une entrée nommée `storage` le remplace, n'utilisez donc pas ce nom : avec un autre chemin, Netdata écrirait un nouveau GUID de machine sur le disque temporaire du conteneur à chaque démarrage.
- La base de données des métriques (`/var/cache/netdata`) n'est jamais sur un bucket, par conception : dbengine utilise une projection en mémoire (memory-mapped) avec des fichiers auxiliaires SQLite, que GCS Fuse corrompt. N'y ajoutez pas d'entrée `gcs_volumes`.
- `enable_nfs` reste `false` : rien dans cette application n'écrit sur le point `nfs_mount_path` par défaut (Lab 9).

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
storage_buckets = [
  { name_suffix = "exports", storage_class = "STANDARD" },  # a new bucket for the extra mount
]
gcs_volumes = [
  # A new mount; bucket_name empty = derived from the storage_buckets entry "exports"
  { name = "exports", bucket_name = "", mount_path = "/mnt/exports", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-exports` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucket:|bucketName|mountPath"
# expect gcs-$SERVICE-storage at /var/lib/netdata and gcs-$SERVICE-exports at /mnt/exports
```

**Ce qui survit à une nouvelle révision.** Listez le bucket, forcez une nouvelle révision et comparez :

```bash
gcloud storage ls -r "gs://gcs-$SERVICE-storage/" > /tmp/before.txt
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage ls -r "gs://gcs-$SERVICE-storage/" | diff /tmp/before.txt - && echo "identity unchanged"
```

Les fichiers de registre du bucket restent inchangés, le nœud conserve donc son identité. Rechargez le tableau de bord : les graphiques repartent de l'heure de démarrage de la nouvelle instance, car l'historique des métriques se trouvait sur le disque temporaire de l'ancienne instance. C'est le comportement attendu de cette variante, et non un défaut. Cette étape est issue du code ; la référence initiale mesurait la division des répertoires sur GKE. La dérivation du nom du bucket fait partie du code du socle vérifié sur Odoo_CloudRun. (La **Mise à jour** suivante supprime à nouveau la variable `LAB_RESTART` ; cela est sans conséquence.)

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets à l'aide d'une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- **Ne nommez pas une entrée `gcs_volumes` avec la valeur `storage`.** Cela remplacerait le montage `/var/lib/netdata` du module.
- `create_cloud_storage = false` supprime le bucket de stockage, et avec lui l'identité persistante.
- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy`
  vaut true par défaut).
- Les fichiers d'identité se trouvent sur GCS Fuse, un stockage d'objets sans verrouillage de fichiers. C'est acceptable uniquement parce qu'exactement une seule instance les écrit (Lab 4) ; veillez à ce qu'il en reste ainsi.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-exports` et revient au montage propre du module.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** confirmer depuis le service en cours d'exécution que Netdata ne possède pas de base de données, et observer le plan refuser la rotation des mots de passe.

**Vous allez :** lire les variables de base de données et les montages de la révision · soumettre une rotation de mot de passe et lire l'erreur du plan.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Non référencé — Netdata n'a pas de base de données SQL ; le type database_type est fixé à NONE par Netdata_Common. |
| `database_password_length` | `32` | **No** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — Netdata n'a pas de base de données SQL. Transmis au module socle pour compatibilité. (par ex. 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, il n'y a donc aucun retour arrière. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est pas le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. À définir une seule fois, lors du premier apply. |
| `enable_auto_password_rotation` | `false` | Yes | Déploie la rotation automatisée des mots de passe de base de données. Non applicable — Netdata n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Yes | Secondes à attendre après une rotation du mot de passe de base de données avant de redémarrer Cloud Run. Non applicable — Netdata n'a pas de base de données SQL. (par ex. 90) |

Rien dans ce groupe ne modifie le service en cours d'exécution. Le moteur est fixé à `NONE` par la configuration
partagée, qui est ce que lit le module socle ; `database_type` sur le formulaire alimente uniquement
les gardes de phase de plan du module socle, et le module définit également en dur `enable_cloudsql_volume = false`.
(`service_url_env_var_name`, dans l'Annexe, est déclaré mais **non transmis** par le paramètre `main.tf`
de ce module, il est donc inerte ici ; Netdata n'a pas besoin de sa propre URL.)

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation = true               # will be refused at plan
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Le plan échoue avec `enable_auto_password_rotation = true requires database_type to
be set to a valid database engine (not "NONE")`, et rien n'est modifié. Le mot de passe
administrateur (Tâche 2) n'est pas un mot de passe de base de données et n'est pas affecté par ce paramètre.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']['spec']; \
print({e['name']: e.get('value') for e in s['containers'][0]['env'] if e['name'].startswith(('DB_','CLOUDRUN'))}); \
print('volumes:', [v['name'] for v in s.get('volumes', [])])"
```

Attendu : `CLOUDRUN_SERVICE_URL` défini, pas de socket Cloud SQL parmi les volumes (uniquement `storage`), et
toutes les valeurs `DB_*` vides ou absentes — il n'y a pas d'instance vers laquelle pointer. Le chemin `database_type = "NONE"` et ses gardes sont vérifiés sur App_CloudRun.

#### Points de vigilance {#watch-out-for-10}

- `database_password_length` et les paramètres de rotation n'ont aucun effet ici ; les modifier
  ne présente ni avantage ni inconvénient.

#### Rétablir {#revert-10}

```hcl
enable_auto_password_rotation = false
```

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs Cloud Run ponctuels et récurrents aux côtés de Netdata, y compris
> un job qui interroge l'endpoint d'informations publiques de Netdata.

**Vous allez :** ajouter une paire de jobs d'initialisation enchaînés · ajouter un job nocturne qui enregistre
la version et les détails de l'hôte de Netdata · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Cloud Run exécutés pendant le déploiement. Netdata ne nécessite aucun job d'init par défaut ; fournissez uniquement des jobs pour des tâches personnalisées de chargement de données ou de migration. |
| `cron_jobs` | `[]` | Oui | Tâches récurrentes planifiées déployées en tant que jobs Cloud Run. (par exemple, pour des instantanés de collections ou des tâches de maintenance). |

Contrairement aux modules adossés à une base de données, celui-ci ne fournit **aucun** job d'initialisation propre, il n'y a donc
rien à reformuler : tout ce que vous listez constitue l'ensemble complet. Un job ne peut atteindre Netdata que par
son URL, et seul `/api/v1/info` répond sans authentification ; un job nécessitant davantage doit se voir attribuer
le mot de passe administrateur via `secret_env_vars`.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { name = "lab-first", description = "First job in the chain"
    image = "alpine:3.19", execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab-first ran'; date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi" },     # Cloud Run Jobs floor: 1 vCPU / 512Mi
  { name = "lab-second", description = "Runs after lab-first"
    image = "alpine:3.19", execute_on_apply = true, depends_on_jobs = ["lab-first"]
    command = ["/bin/sh", "-c"], args = ["echo 'lab-second ran after lab-first'"]
    cpu_limit = "1000m", memory_limit = "512Mi" },
]
cron_jobs = [{
  name = "netdata-info", schedule = "17 3 * * *", image = "curlimages/curl:8.11.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -s https://<your-service-url-host>/api/v1/info | head -c 400"]   # paste $SERVICE_URL's host
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-netdata-info` et le déclencheur
Scheduler, puis exécute la chaîne d'init dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-netdata-info-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-netdata-info-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-netdata-info\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)"     # JSON with Netdata's version and host details
```

Attendu : les deux jobs d'init ont réussi, `lab-second` s'exécutant après `lab-first` ; le planificateur est
`ENABLED` avec votre expression cron ; l'exécution manuelle journalise le début du JSON `/api/v1/info` de Netdata.
Le chaînage des jobs et la planification cron sont vérifiés sur Odoo_CloudRun ; l'accès sans authentification à `/api/v1/info` est vérifié.

#### Pour aller plus loin {#explore-further-10}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.

#### Points de vigilance {#watch-out-for-11}

- Ne montez pas le compartiment `storage` dans un job qui écrit : l'instance en cours d'exécution est son seul
  auteur (Lab 4).
- Avec l'ingress `internal` (Lab 5) ou Cloud Armor (Lab 10), l'URL `run.app` est fermée à un job
  situé sur le chemin Internet public ; utilisez plutôt le nom d'hôte de l'équilibreur de charge.
- Les jobs d'init exécutent des conteneurs simples avec votre commande ; ils n'exécutent pas Netdata.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajuster les sondes de Netdata, configurer un test de disponibilité qui vous alerte, et ajouter votre
> propre alerte de métrique.

**Vous allez :** inspecter et ajuster les sondes en direct · créer un test de disponibilité sur `/api/v1/info` · ajouter
une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (le choix par défaut ici) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Yes | Configuration de la sonde de démarrage (startup) Cloud Run. Netdata expose /api/v1/info une fois totalement prêt. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v1/info", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Yes | Configuration de la sonde de vivacité Cloud Run. Utilise /api/v1/info (l'endpoint de vivacité dédié de Netdata). Ne modifiez pas vers /api/v1/info — Netdata se déclare non prêt (not-ready) lors du chargement de grands volumes de données, ce qui provoque des redémarrages intempestifs du conteneur. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v1/info", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de démarrage. |
| `health_check_config` | voir `variables.tf` | Yes | Configuration alternative de la sonde de vivacité. Utilise /api/v1/info (l'endpoint de vivacité dédié de Netdata). |
| `uptime_check_config` | voir `variables.tf` | **No** | Configuration d'un test de disponibilité Google Cloud Monitoring pour le service Netdata. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4 default; a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/api/v1/info", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/v1/info"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

Conservez toutes les sondes et le test de disponibilité sur `/api/v1/info` : c'est le seul chemin que le proxy
d'authentification laisse passer sans mot de passe, tout autre chemin renvoyant une erreur 401 et faisant échouer la sonde. La
description de `liveness_probe` indiquant *"Ne modifiez pas vers /api/v1/info — Netdata se déclare non prêt (not-ready) lors du chargement de grands volumes de données"* est un texte hérité d'un module de base de données vectorielle ; la sonde
utilise déjà `/api/v1/info`, et Netdata ne possède pas de collections.

`startup_probe` et `liveness_probe` sont les variables propres de ce module et sont celles qui sont actives : la
configuration partagée les transmet au module socle, qui en déduit les sondes de la révision.
`startup_probe_config` et `health_check_config` (également dans ce groupe) ne sont **pas lues** par le cheminement du socle de
cet intermédiaire — les modifier ne change rien.

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre règle d'alerte,
et déploie une nouvelle révision pour la modification de la sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de vivacité (liveness) indique `periodSeconds: 60` ; un test de disponibilité (uptime check)
`$SERVICE-uptime-check` sur `/api/v1/info` vers l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le lab 10
est appliqué) ; une règle `$SERVICE-request-volume`. Dans la console, **Monitoring → Uptime checks**
montre que le test passe depuis plusieurs régions en quelques minutes. Le câblage de la sonde, du test de disponibilité et des alertes est vérifié sur App_CloudRun ; le fait que cet `/api/v1/info` réponde 200 sans authentification sur cette image est vérifié.

#### Pour aller plus loin {#explore-further-11}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est voulu — un
  test ciblant un service passant à zéro instance signalera soit qu'il est hors service pendant son sommeil, soit le maintiendra chaud
  et le facturera discrètement comme toujours actif.
- Modifiez `startup_probe_config` ou `health_check_config` et constatez qu'aucun changement n'a lieu sur la révision —
  ce qui confirme quels champs sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain.
- Un `/api/v1/info` sain prouve que Caddy et Netdata répondent, mais pas que la connexion fonctionne. Vérifiez cela
  séparément : `/` sans identifiants doit renvoyer 401 (tâche 2).
- Le test de disponibilité ici ne modifie pas le profil de coût, car le module maintient déjà une
  instance en cours d'exécution. Sur un module à `min_instance_count = 0`, un test fréquent le
  maintiendrait en veille de manière silencieuse.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/api/v1/info" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/v1/info"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

---

### Lab 23 — VPC Service Controls et journalisation d'audit (Groupe 23) {#lab-23--vpc-service-controls--audit-logging-group-23}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**Ce que vous allez faire :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la politique Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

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

**Mise à jour (Update)** (~3–5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; le déploiement (apply) réussit tout de même.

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

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-12}

- Lisez un objet du bucket de stockage (`gcloud storage cat "$(gcloud storage ls -r "gs://gcs-$SERVICE-storage/**" | head -1)" > /dev/null`) et trouvez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe qu'avec la journalisation d'audit activée.
- Vérifié sur App_CloudRun (relecture de la configuration d'audit et signalement de VPC-SC comme ignoré dans un projet sans organisation).

#### Points de vigilance {#watch-out-for-13}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-13}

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
   gcloud secrets list --project="$PROJECT" --filter="name~netdata" --format="value(name.basename())"   # the admin password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Effectuez une sauvegarde avant des modifications risquées** en copiant le bucket de stockage (lab 7). Il n'y a pas de base de données pour cette application ; la sauvegarde planifiée est le job de sauvegarde de fichiers `$SERVICE-files-export`, qui copie le même bucket, et l'historique des métriques ne peut pas être sauvegardé sur cette variante.

6. **Attention aux quotas régionaux.** Ce service maintient une instance 24 h/24 et 7 j/7 par conception. Ne le réduisez pas à zéro pour économiser du quota, à moins d'accepter que rien ne soit collecté pendant qu'il est arrêté (lab 4) ; n'utilisez jamais `gcloud run services update --scaling=0`, ce qui fige définitivement le service à zéro instance tout en continuant de signaler `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-<job>\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; vérifiez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez Alertes (Alerting) → Règles (Policies).

3. **Activité de connexion** — Caddy écrit ses journaux dans le même flux que Netdata. La ligne `[rad-auth]` à chaque démarrage (tâche 2) confirme que la connexion est en place ; le tableau de bord de Netdata (protégé par la connexion) est l'endroit où consulter ce qu'il collecte.

4. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 23), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Un mauvais `container_port` ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (lab 5) — 404 de Google (absence de `run.invoker` ou chemin géré par le front-end tel que `/healthz`), ou 404 de l'ingress (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **401 sur chaque page :** c'est la connexion (tâche 2). Utilisez `admin` et la valeur du secret. Un code 401 avec le bon mot de passe signifie généralement que le secret a été régénéré (lab 3) et que vous utilisez une ancienne copie ; lisez-le à nouveau depuis Secret Manager.
- **Le tableau de bord n'a pas de connexion :** le journal indique `[rad-auth] WARNING: NETDATA_ADMIN_PASSWORD is not set` — `enable_admin_password` est désactivé (autorisé uniquement avec IAP ou un ingress interne uniquement, lab 5).
- **Les graphiques commencent à vide :** c'est normal après toute nouvelle révision ou tout remplacement d'instance sur cette variante ; les métriques résident sur le disque temporaire de l'instance (Vue d'ensemble). Utilisez la variante GKE pour un historique durable.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
  Hormis le job de sauvegarde `files-export` du socle (lab 7), le module ne fournit aucun job propre ; par conséquent, tout autre job répertorié est un job que vous avez ajouté (lab 13).
- **Échec du test de disponibilité sur un service sain :** il teste `/healthz` à travers le front-end, ou un chemin situé derrière la connexion (401) ; utilisez `/api/v1/info` (lab 14). Aucun test de disponibilité du tout : le service passe à l'échelle à zéro.
- **L'identité du nœud change à chaque redémarrage :** lisez les montages de la révision (lab 11). Une entrée `gcs_volumes` personnelle nommée `storage` avec un autre chemin remplace le montage d'identité.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Échec du plan sur la protection de connexion, IAP, la barrière, le SQL personnalisé ou la rotation des mots de passe :** lisez le message — ces protections se déclenchent avant toute modification (labs 2, 5, 9, 12).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec sous Cloud Build → Historique (History).
- **403 / Erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Si une barrière est active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services toujours actifs (always-on) ; réduisez l'échelle des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de **corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, les buckets GCS (y compris `gcs-$SERVICE-storage`), le secret du mot de passe administrateur, les jobs Cloud Run que vous avez ajoutés, ainsi que les images Artifact Registry. Les ressources gérées par **Services_GCP** (le VPC, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 7 | Le bucket de sauvegarde daté que vous avez créé | `gcloud storage rm -r "gs://$SERVICE-backup-<stamp>"` |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 23 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | gérée par l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Remarques spécifiques à Netdata pour les tâches 3 à 6 {#netdata-specific-notes-for-tasks-36}

- **Mise à niveau de Netdata.** Définissez `application_version` sur un tag amont exact tel que `v2.13.1`
  (lab 3). L'image est reconstruite à partir de ce tag avec le même proxy de connexion ; l'identité dans le
  bucket est réutilisée par la nouvelle révision, et les graphiques redémarrent.
- **Le mot de passe administrateur** réside uniquement dans Secret Manager et est vérifié à chaque requête. Il n'y a
  rien à modifier au sein de Netdata. Désactiver puis réactiver `enable_admin_password` est le seul moyen
  d'en obtenir un nouveau, et l'étape de désactivation est refusée sur un service public (lab 5).
- **Les métriques durables** constituent une fonctionnalité de la variante GKE sur ce catalogue ; sur Cloud Run, considérez le
  tableau de bord comme une vue en direct.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **No** | Décrit l'objectif du module (par exemple, « Netdata Cloud Run : déployez l'agent de surveillance des performances et de la santé en temps réel Netdata sur Google Cloud Run »). |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement (par ex. ['Services_GCP']). |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `40` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement (par ex. 50). |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde des crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. (par ex., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `enable_cloudsql_volume` | `false` | Yes | Injecte un sidecar Cloud SQL Auth Proxy. Netdata n'utilise pas Cloud SQL — cela doit rester faux. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | **Inerte ici.** Déclaré mais non transféré par le `main.tf` de ce module ; seul `CLOUDRUN_SERVICE_URL` est injecté. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod), ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des services additionnels (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service de Cloud Run ne peut pas transporter, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à l'emplacement nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous la forme `<NAME>_URL` (ou `output_env_var_name`). L'entrée par défaut est interne uniquement. |
| `application_database_name` | `"crappdb"` | Yes | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | **Non lu par ce wrapper.** La description du service provient de `description` (Lab 3). |
| `backup_file` | `"backup.sql"` | **Non** | Un **nom de fichier** brut que le socle importerait ; transféré par `main.tf`. Cette application sans base de données n'a pas d'archive, donc l'importation n'en a pas besoin : elle copie uniquement le seau à partir de `files/` du seau de sauvegardes, vers un nouveau site (Lab 7). |
| `container_build_config` | see `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, référentiel cible, `base_image` pour le build personnalisé. |
| `container_image` | `""` | Oui | URI de l'image pour `prebuilt` (requis alors — vérification au moment du plan), ou source de mise en miroir. |
| `container_image_source` | `"custom"` | Oui | **Non lu par ce wrapper.** La configuration partagée fixe la source de l'image à `custom` : Cloud Build construit le Dockerfile `FROM netdata/netdata` avec Caddy intégré. |
| `container_resources` | voir `variables.tf` | Oui | **Non lu par ce wrapper.** Les limites du conteneur proviennent de `cpu_limit` et `memory_limit` (Lab 4). |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `enable_redis` | `false` | Oui | **Inerte ici.** `main.tf` définit en dur `enable_redis = false` pour le socle : Netdata n'utilise pas Redis. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend l'exécution d'un job d'initialisation ou de configuration de base de données avant d'abandonner. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai maximal externe du build. Définissez cette valeur au moins sur les durées de timeout du job multipliées par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Définis par les modules d'application dont les hooks de post-installation réécrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lors d'un appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lors d'un appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laisser vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification activée, définir cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie pouvant être stockée dans l'état Terraform, restreignez l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement, et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |
| `redis_host` | `""` | Oui | Hôte Redis explicite (par ex. une IP Memorystore). Memorystore n'est jamais découvert automatiquement. |
| `redis_port` | `"6379"` | Oui | Injecté en tant que `REDIS_PORT`. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Netdata sous son propre compte de service au lieu de celui partagé par le locataire |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision qu'elle produit |
| Lab 4 — Runtime et mise à l'échelle | Dimensionner le CPU et la mémoire, comprendre pourquoi cette application exécute exactement une instance toujours active (always-on), et voir ce que signifie un CPU basé sur les requêtes pour un collecteur |
| Lab 5 — Ingress, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app`, et voir le plan refuser un tableau de bord public sans authentification |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et provenant de Secret Manager, observer le déplacement automatique d'une variable nommée d'après ses identifiants vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Sauvegarde et maintenance | Voir ce que la sauvegarde planifiée copie pour une application sans base de données, ce que fait une importation de sauvegarde ici, et sauvegarder vous-même le seau d'identité |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Voir le plan refuser du SQL personnalisé sur une application sans base de données, et comprendre à quoi servent les paramètres de découverte NFS de ce groupe |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer Netdata derrière un équilibreur de charge HTTPS global, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Ajouter un seau et un montage GCS Fuse, et constater que cela supprime silencieusement le montage d'identité |
| Lab 12 — Backend de base de données | Confirmer que l'application n'a pas de base de données, et identifier quels paramètres de base de données n'affectent rien |
| Lab 13 — Jobs et tâches planifiées | Ajouter votre propre job d'initialisation et un job planifié qui interroge l'endpoint d'informations publiques de Netdata |
| Lab 14 — Observabilité et santé | Ajuster les sondes `/api/v1/info`, créer un test de disponibilité et ajouter une politique d'alerte personnalisée |
| Lab 23 — VPC Service Controls et journaux d'audit | Activer la journalisation détaillée des audits et tenter de configurer un périmètre VPC-SC, tout en vérifiant s'il a réellement été créé |
