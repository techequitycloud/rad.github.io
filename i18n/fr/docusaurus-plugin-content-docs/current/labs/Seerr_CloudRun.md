---
title: "Seerr sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Seerr sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Seerr_CloudRun.md @ ce7fdd13 sha256:4cc7ca396417 -->

# Seerr sur Cloud Run — Guide de lab {#seerr-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Seerr_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 30 à 40 minutes, la majeure partie étant consacrée à l'attente du premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 7 à 8 heures.

Seerr est une interface de demande de médias pour Jellyfin, Plex et Emby (résultant de la fusion de Jellyseerr et
Overseerr) : les utilisateurs parcourent les titres et font des demandes, qu'un administrateur approuve. Le
module **Seerr on Cloud Run** déploie l'image préconstruite officielle `ghcr.io/seerr-team/seerr`
(mise en miroir dans Artifact Registry) en tant que service Cloud Run v2 unique (gen2) sur le port 5055, adossé à
Cloud SQL for PostgreSQL 15 via le socket Cloud SQL.

Seerr conserve son état à deux endroits, et le module fournit les deux :

- **Les demandes, utilisateurs et enregistrements de médias** dans PostgreSQL. La configuration partagée définit
  `DB_TYPE = postgres` ; sans cela, Seerr revient silencieusement à un fichier SQLite local au conteneur
  qui est perdu à chaque redémarrage. Le socle injecte la connexion, et le module ajoute le
  mot de passe sous le nom lu par Seerr, `DB_PASS`. Seerr crée et migre son propre schéma au
  démarrage, de sorte que le module n'embarque **aucun job d'initialisation**.
- **Les paramètres de l'application** — le serveur multimédia connecté, les règles de demande, les agents de notification — dans un
  fichier `settings.json` sous `/app/config`. Le module y monte le bucket Cloud Storage
  `gcs-$SERVICE-storage` avec GCS Fuse, de sorte que les paramètres survivent aux redémarrages.

Le module **crée lui-même l'administrateur** : avant que Seerr n'écoute, la commande de démarrage du conteneur
crée un administrateur local (`admin_email`, mot de passe généré dans Secret Manager) sur un
site ne comportant aucun utilisateur, et l'assistant de configuration publique n'est pas proposé. Le service s'exécute avec **une
seule instance, toujours active, avec un processeur toujours alloué** (`min = max = 1`, `cpu_always_allocated = true`,
2 vCPU / 4 GiB) : Seerr exécute des synchronisations planifiées de disponibilité des médias au sein du processus dès qu'un serveur
multimédia est connecté, et `settings.json` doit disposer d'un rédacteur unique. Tout le reste — réseau,
identité, sécurité et surveillance — provient du socle App_CloudRun.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non le workflow de
demande de Seerr. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez
les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Part 1 — Core (Tasks 1–2).** Déployez un socle avec les valeurs par défaut et vérifiez-le, notamment en prouvant que Seerr utilise PostgreSQL et le bucket de paramètres. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Seerr avec les valeurs par défaut, prouver qu'il utilise PostgreSQL et son bucket de paramètres, et identifier toutes les ressources créées | 30–40 min | Socle (une instance toujours active) | Optionnel : un serveur Jellyfin, Emby ou Plex à connecter |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Seerr sous son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Isolation uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage et la description de l'application, épingler `application_version` à une version de Seerr et tracer la nouvelle révision | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU et la mémoire, déterminer si l'instance toujours active vaut son coût, et répartir le trafic entre les révisions | 30–40 min | Inférieur, si vous le réduisez | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app`, permettre à Seerr d'atteindre votre serveur multimédia et protéger l'accès avec la connexion Google | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Transmettre la configuration et les identifiants à Seerr en toute sécurité, et observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager | 20 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en lancer une à la demande et observer ce qu'une restauration rétablit ou non | 20–30 min | Faible | Un dump personnel à restaurer (optionnel) |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de Seerr | 20–30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS mondial, un WAF et un CDN devant Seerr, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : un DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un bucket et un point de montage GCS Fuse sans perdre le montage des paramètres, et prouver que les paramètres de Seerr survivent à une nouvelle révision | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de Seerr, comprendre pourquoi `DB_PASS` existe et exécuter une rotation automatique des mots de passe de bout en bout | 30–40 min | Faible | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter vos propres jobs d'initialisation chaînés et un job planifié qui vérifie l'endpoint de santé de Seerr | 25 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Pointer les sondes de Seerr et un test de disponibilité vers un chemin qui renvoie réellement 200, et ajouter une règle d'alerte personnalisée | 20 min | Petit | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Confirmer que Seerr n'a pas besoin de Redis et voir ce que le module injecterait si vous l'activiez | 10 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Seerr depuis la plateforme RAD, prouver qu'il écrit dans PostgreSQL et dans son bucket de paramètres, et localiser chaque ressource provisionnée par le module.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Expliquer pourquoi Seerr exécute exactement une instance toujours active et ce que contient chacun de ses deux stockages.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes
  de service partagés dont dépend ce module). Vous n'avez pas besoin de le
  déployer vous-même au préalable — la plateforme détecte automatiquement s'il
  existe déjà dans le projet cible et, sinon, le provisionne avant ce module
  (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- **Pour connecter un serveur multimédia :** un serveur Jellyfin, Emby ou Plex accessible par le service Cloud Run. Sans cela, vous pouvez tout de même réaliser toutes les tâches Google Cloud de ce lab et vous connecter à Seerr en tant qu'administrateur.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

Le module nomme le service `<application_name><tenant_id><8-character hash>` (par exemple `seerrdemo1a2b3c4d`) et les ressources associées à l'application en découlent : le bucket de paramètres est `gcs-$SERVICE-storage`. La tâche 1 définit `SERVICE`, `SERVICE_URL` et `DB_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérification par relecture de l'objet déployé.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Seerr (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme met en miroir l'image de Seerr dans Artifact Registry, crée la base de données et l'utilisateur sur l'instance Cloud SQL partagée avec son secret de mot de passe, crée le bucket de paramètres et démarre le service. Lors de son premier démarrage, Seerr crée son schéma dans PostgreSQL. Les premiers apply prennent environ **15 à 30 minutes**, principalement en raison de Cloud SQL lorsque `Services_GCP` doit le fournir ; la sonde de démarrage (startup probe) accorde à Seerr environ huit minutes maximum pour démarrer.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~seerr" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

Le socle avec les valeurs par défaut : 2 vCPU / 4 GiB, **une seule instance toujours en cours d'exécution et jamais plus d'une**, CPU toujours alloué (ce qui facture l'instance en continu), gen2, trafic public entrant, PostgreSQL 15 via le socket Cloud SQL, le bucket `gcs-$SERVICE-storage` monté sur `/app/config`, un second bucket inutilisé `gcs-$SERVICE-data` (provenant de la valeur par défaut `storage_buckets`) et un partage NFS monté sur `/opt/seerr/storage` (`enable_nfs = true`), sur lequel Seerr n'écrit jamais — voir le Lab 11.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que le service répond :

   ```bash
   curl -s "$SERVICE_URL/api/v1/status"; echo                        # JSON with Seerr's version
   curl -s -o /dev/null -w "/ -> %{http_code} %{redirect_url}\n" "$SERVICE_URL/"
   ```

   `/api/v1/status` est l'endpoint de statut non authentifié de Seerr et le seul chemin connu pour renvoyer un
   200 simple. `/` répond avec une redirection **307** vers la page de connexion — c'est normal,
   et c'est important pour les tests de santé (lab 14).

2. **Connectez-vous en tant qu'administrateur.** Il n'y a pas d'assistant de configuration. Avant que Seerr ne commence à écouter pour la première fois, la commande de démarrage du conteneur a créé un administrateur local avec l'e-mail indiqué dans `admin_email` (par défaut `admin@example.com`) et un mot de passe généré stocké dans Secret Manager ; la sortie `admin_password_secret` nomme le secret. Elle a également marqué le site comme configuré et désactivé la connexion via un serveur multimédia. Un inconnu ne peut plus devenir administrateur en se connectant en premier avec un compte Plex, Jellyfin ou Emby ou en nommant son propre serveur. Un site qui possède déjà des utilisateurs et sa propre configuration n'est jamais modifié.

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~seerr AND name~admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"; echo
   ```

   Ouvrez `$SERVICE_URL/login` et connectez-vous avec l'e-mail et ce mot de passe (la connexion « Seerr account »).

   **Connectez le serveur multimédia.** Ces étapes ont été testées avec un serveur Jellyfin ; Emby et Plex n'ont pas été testés :

   1. Sous **Paramètres** (Settings), entrez votre serveur multimédia. Son type est celui indiqué dans `media_server_type` (`jellyfin` par défaut, `emby` ou `plex`). Pour Jellyfin ou Emby, entrez l'adresse du serveur et une clé API créée dans le tableau de bord du serveur multimédia ; jusque-là, la clé stockée est un texte indicatif.
   2. Si les utilisateurs du serveur multimédia doivent se connecter à Seerr, activez la connexion via le serveur multimédia sous **Paramètres → Utilisateurs** (Settings → Users).
   3. Connectez Sonarr/Radarr si vous les utilisez.

   Le serveur multimédia doit être joignable depuis Cloud Run (une adresse publique, ou privée avec
   le paramètre d'egress du lab 5).
   `media_server_type` peut être modifié et appliqué à nouveau tant qu'aucun serveur n'est connecté ;
   ensuite, il est ignoré. La connexion d'un serveur Plex avec cet administrateur local n'est pas testée.

3. **Prouvez que Seerr utilise PostgreSQL et son bucket de paramètres**, et non des fichiers locaux au conteneur :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']; c=s['spec']['containers'][0]; \
   print({e['name']: e.get('value', '<secret>') for e in c['env'] if e['name'] in ('DB_TYPE','DB_HOST','DB_PORT','DB_USER','DB_NAME','DB_PASS','DB_PASSWORD')}); \
   print([ (m['name'], m['mountPath']) for m in c.get('volumeMounts', [])]); \
   print({k: v for k, v in s['metadata']['annotations'].items() if 'Scale' in k or 'throttling' in k})"
   gcloud storage ls "gs://gcs-$SERVICE-storage/"     # settings.json (once Seerr has started) and logs/
   ```

   Attendu : `DB_TYPE = postgres` ; `DB_HOST` le répertoire de sockets `/cloudsql/<project>:<region>:<instance>` ;
   `DB_USER` et `DB_NAME` les noms préfixés par le tenant créés par le socle (et non `seerr`) ;
   `DB_PASS` et `DB_PASSWORD` deux références de secret ; un volume monté sur `/app/config` ; `minScale`
   et `maxScale` tous deux `1` ; `cpu-throttling` `false`. Les objets dans le bucket prouvent que les paramètres de Seerr
   sont écrits en dehors du conteneur.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts, et exécuter
> Seerr sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs autorisés à accéder via IAM et à recevoir les alertes de surveillance (par exemple, ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module (par exemple, &#123; env = "prod", team = "support" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice-versa. À utiliser pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut casser une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM (deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est actif : quiconque déploie l'application et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "media" } # lowercase keys/values
dedicated_service_account_id = "seerr-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: seerr-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~seerr-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Seerr still works under the new identity (DB secret, Cloud SQL and the settings bucket reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/status"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne tous les jobs et le service ; effectuez cette opération lors d'une période de calme. La vider replace Seerr sur le compte partagé.
- Vérifié sur App_CloudRun (compte dédié, étiquettes, règles d'alerte, barrière de protection) ; ce module n'ajoute rien au Groupe 2.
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

> **Objectif :** modifier le nom de Seerr dans la plateforme, le fixer sur une version connue, et suivre un
> changement de version jusqu'à une nouvelle révision.

**Vous allez :** définir le nom d'affichage et la description · fixer `application_version` à un tag Seerr et
observer la remise en miroir de l'image et le déploiement d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** un tag d'image Seerr qui
existe sur `ghcr.io/seerr-team/seerr`.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"seerr"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run et les secrets Secret Manager (par exemple, « seerr »). |
| `display_name` | `"Seerr"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'UI de la plateforme (par exemple, « Seerr »). |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application (par exemple, « Interface de demande de médias Seerr sur Cloud Run »). |
| `application_version` | `"latest"` | Oui | Tag de version de Seerr. Incrémentez-le pour déclencher un nouveau build d'image et une nouvelle révision (par exemple, « latest » ou « 2.2.15 »). |
| `admin_email` | `"admin@example.com"` | **Non** | E-mail de connexion de l'administrateur du site. Sur un site qui n'a pas d'utilisateur, le module crée cet administrateur avec un mot de passe généré (Secret Manager, output admin_password_secret) avant que le site ne soit accessible ; l'assistant de configuration n'est pas affiché (par exemple, « you@example.com »). |
| `media_server_type` | `"jellyfin"` | Oui | Type de serveur multimédia que vous allez connecter : « jellyfin », « emby » ou « plex ». Après l'installation, connectez-vous en tant qu'administrateur, saisissez le serveur sous Settings, puis activez la connexion via le serveur multimédia sous Settings, Users. Le type peut être modifié ici et appliqué à nouveau tant qu'aucun serveur n'est connecté. |

`display_name` et `description` atteignent le socle via la configuration partagée : la
description est écrite sur le service Cloud Run et le nom d'affichage étiquette le tableau de bord
de surveillance. `application_version` est le tag de l'image précompilée que le module met en miroir ; il n'y a pas
de build.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "Seerr (lab)"
description         = "Seerr media requests — lab walkthrough"
application_version = "<a-seerr-tag>"   # pin a release instead of latest
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. Le changement de version met en miroir le nouveau tag dans Artifact Registry et
crée une nouvelle révision (~3–5 min) ; Seerr exécute d'éventuelles nouvelles migrations sur sa base de données au démarrage de cette révision. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # …/seerr:<your tag>
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description
curl -s "$SERVICE_URL/api/v1/status"; echo                           # the version Seerr reports
```

Attendu : le chemin de l'image se termine par votre tag, une nouvelle révision dessert 100 % du trafic, la description du service est la vôtre, et `/api/v1/status` indique la version correspondante. Vos requêtes et
vos paramètres sont inchangés — ils résident dans PostgreSQL et le bucket de paramètres, et non dans l'image.
La mise en miroir d'images précompilées est vérifiée sur Homepage_CloudRun (exécution représentative du 2026-11-18) ; rien
ici n'a été mesuré sur Seerr.

#### Pour aller plus loin {#explore-further-1}

- Avec `application_version = "latest"`, le tag est réutilisé, il est donc impossible de deviner ce qui s'exécute
  uniquement d'après le tag. Lisez plutôt le **digest** de l'image à partir de la révision
  (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le
  formulaire n'affiche aucun avertissement. Les deux sont intégrés dans le nom de chaque ressource ; une modification crée un service,
  une base de données, des buckets et des secrets flambant neufs, et rend les anciens obsolètes ou les détruit.
- Passer à une version de Seerr **plus ancienne** que celle qui a migré la base de données n'est pas pris en charge par
  Seerr ; effectuez d'abord une sauvegarde de la base de données (lab 7).

#### Rétablir {#revert-1}

Restaurez `display_name = "Seerr"` et la description par défaut ; remettez `application_version` à
`latest` ou conservez le pin.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner Seerr, décider si son instance toujours active vaut la dépense, et déployer
> en toute sécurité avec la répartition du trafic.

**Vous allez :** lire le dimensionnement par défaut du module et ses raisons · redimensionner le processeur et la mémoire · tester le processeur
basé sur les requêtes et voir ce que cela coûterait à Seerr · étiqueter et répartir le trafic entre les révisions.
**Temps :** 30–40 min · **Coût :** la base facture déjà une instance toujours active à 2 vCPU /
4 Go ; ce lab peut réduire ce coût · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `"prebuilt"` | **Non** | Détermine la provenance de l'image conteneur. Utilisez « prebuilt » pour déployer directement l'image officielle ghcr.io/seerr-team/seerr, ou « custom » pour compiler l'image à partir des sources. Valeur par défaut : « prebuilt » — Seerr prend uniquement en charge l'image officielle. |
| `container_image` | `""` | Yes | URI complète de l'image de conteneur à déployer. Laissez vide pour utiliser l'image Seerr par défaut. |
| `cpu_limit` | `"2000m"` | Yes | Limite de processeur allouée à chaque instance de conteneur. (par ex., '2000m') |
| `memory_limit` | `"4Gi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur. Seerr requiert au moins 2Gi pour un fonctionnement fiable. (par ex., '4Gi') |
| `cpu_always_allocated` | `true` | Yes | Lorsque cette option est définie sur true, le CPU est alloué en tout temps (cpu_idle=false, facturation par instance). Définie par défaut à TRUE pour Seerr : une fois qu'un serveur Jellyfin/Plex/Emby est connecté, Seerr exécute ses propres jobs planifiés en interne (synchronisation de la disponibilité des médias) qui doivent continuer à fonctionner entre les requêtes. La facturation basée sur les requêtes briderait ces jobs à un CPU proche de 0 en cas d'inactivité. Maintenez cette valeur à true avec min_instance_count>=1 pour un déploiement avec un serveur multimédia connecté. |
| `container_resources` | `null` | Yes | Limites de ressources processeur et mémoire allouées à chaque instance de conteneur. cpu_limit est spécifié en millicores (par ex., '2000m'). memory_limit est spécifié en Mo ou Go (par ex., '4Gi'). Lorsqu'il est défini, remplace cpu_limit et memory_limit. |
| `min_instance_count` | `1` | Yes | Nombre minimal d'instances de conteneur Cloud Run à maintenir en cours d'exécution. Seerr utilise par défaut 1 pour que ses jobs planifiés en interne (synchronisation de la disponibilité des médias, une fois qu'un serveur multimédia est connecté) continuent à fonctionner entre les requêtes. |
| `max_instance_count` | `1` | Yes | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Seerr écrit ses paramètres d'application dans un fichier unique settings.json sur son volume persistant (et non dans la base de données) — des instances concurrentes risquent une collision d'écriture perdue sur ce fichier. Maintenez à 1 (un seul rédacteur) à moins d'avoir vérifié que la persistance des paramètres de Seerr est sûre à votre échelle. Doit être >= min_instance_count. (par ex., 1) |
| `container_port` | `5055` | Yes | Port TCP sur lequel Seerr écoute à l'intérieur du conteneur. Seerr se lie à 0.0.0.0:5055 par défaut (confirmé par des tests de conteneur locaux). |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez « gen2 » (recommandé). |
| `timeout_seconds` | `300` | Yes | Durée maximale d'une requête en secondes avant que Cloud Run ne renvoie une erreur 504. (par ex., 300) |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un proxy d'authentification Cloud SQL en sidecar pour des connexions sécurisées via socket Unix à PostgreSQL. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées à la ressource de service Cloud Run. |
| `enable_image_mirroring` | `true` | Yes | Met en miroir l'image du conteneur dans Artifact Registry avant le déploiement. Toujours activé pour Seerr (image Docker Hub). |
| `traffic_split` | `[]` | Yes | Allocation du trafic entre les réplicas Cloud Run pour les déploiements canaris. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. (par ex., 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers pour le socket Unix Cloud SQL Auth Proxy. (par ex., '/cloudsql') |

Pourquoi les valeurs par défaut sont ce qu'elles sont, d'après les descriptions de variables et la configuration partagée :

- `min_instance_count = 1` et `cpu_always_allocated = true` : une fois qu'un serveur multimédia est connecté, Seerr exécute ses synchronisations de disponibilité selon une minuterie à l'intérieur du processus. Sans instance, ou avec un CPU bridé entre les requêtes, ces synchronisations s'arrêtent ou ralentissent jusqu'à ce qu'un utilisateur visite l'application.
- `max_instance_count = 1` : les paramètres constituent un unique fichier `settings.json` sur le bucket ; deux instances pourraient écraser mutuellement leurs modifications.
- `container_resources`, lorsqu'il est défini, remplace `cpu_limit` et `memory_limit` ; `container_port` doit rester à 5055.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "1000m"   # 1 vCPU
memory_limit         = "2Gi"     # the module's stated minimum for reliable operation
timeout_seconds      = 300
service_labels       = { tier = "media" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et **d'une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/status"     # 200
```

Attendu : `cpu: 1000m` (ou `'1'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`, `cpu-throttling: 'false'`, ainsi que votre libellé et votre annotation. Le redimensionnement et les libellés sont vérifiés sur Odoo_CloudRun.

#### Pour aller plus loin {#explore-further-2}

- **CPU basé sur les requêtes.** Définissez `cpu_always_allocated = false` et conservez `min_instance_count = 1` : l'instance reste active, mais le CPU est bridé entre les requêtes, de sorte que la facture diminue et que les synchronisations planifiées de Seerr ralentissent. Avec un serveur multimédia connecté, comparez **Settings → Jobs & Cache** (prochaine/dernière exécution de chaque job) avant et après. Non mesuré sur Seerr.
- **Fractionnement du trafic / canary.** Listez les révisions, puis envoyez 10 % du trafic vers la plus récente et conservez 90 % sur la précédente :

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"`. Avec `max_instance_count = 1`, les deux révisions partagent toujours le même fichier de paramètres, conservez donc une période canary courte.
- Essayez `min_instance_count = 2` avec `max_instance_count = 1` pour voir la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- **N'augmentez pas `max_instance_count` au-delà de 1** sans test : des instances concurrentes risquent une écriture perdue sur `settings.json`.
- `min_instance_count = 0` arrête la facturation en continu, mais arrête également les synchronisations planifiées en cas d'inactivité et supprime le test de disponibilité (Lab 14).
- `execution_environment = "gen1"` est refusé au moment du plan lorsque NFS est activé.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "2000m"
memory_limit         = "4Gi"
cpu_always_allocated = true
min_instance_count   = 1
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de Seerr, s'assurer que Seerr peut joindre votre serveur multimédia et exiger une connexion Google avant que quiconque ne voie Seerr.

**Vous allez :** restreindre le trafic entrant (ingress) et observer le 404 distinct · choisir un mode de trafic sortant (egress) pour un serveur multimédia sur une adresse privée · lire (ou appliquer) IAP et voir les garde-fous au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** nul · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services → OAuth consent screen) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Contrôle quelles sources de trafic peuvent accéder au service Cloud Run. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Contrôle quel trafic sortant est acheminé via le VPC. |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs autorisés à accéder via l'IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Groupes Google autorisés à accéder via l'IAP. (ex. : ['group:support@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe requise) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/api/v1/status" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/api/v1/status` renvoie 200. Le comportement de l'ingress et d'IAP est vérifié sur Odoo_CloudRun.

#### Pour aller plus loin {#explore-further-3}

- **Atteindre le serveur multimédia.** Avec `PRIVATE_RANGES_ONLY`, les appels vers des adresses privées (une VM Jellyfin dans le VPC ou sur site via VPN) transitent par le VPC, et les appels vers des adresses publiques (métadonnées TMDB, serveur Plex public) sortent directement. `ALL_TRAFFIC` achemine tout par le VPC et Cloud NAT.
- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : une requête non authentifiée `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/status"` renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de Seerr.
- **Garde-fous, sans marque :** définissez `enable_iap = true` sans utilisateurs, ou dans un projet sans écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est intentionnel : l'activation d'IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Seerr inatteignable par quiconque.

#### Points de vigilance {#watch-out-for-3}

- Les trois 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ; la page `Error 404 (Not Found)!!1` de Google = permission d'appel (invoker) manquante ; la page propre de Seerr = mauvais chemin.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- IAP ajoute une authentification en amont de Seerr ; Seerr exige toujours sa propre authentification en aval. Les applications de serveurs multimédias qui appellent directement l'API de Seerr (par exemple une application mobile) ne peuvent pas contourner IAP.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants à Seerr en toute sécurité, et voir le module empêcher les valeurs d'apparence sensible d'apparaître en texte clair.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion automatique d'une variable au nom d'identifiant en secret.
**Temps :** 20 min · **Coût :** négligeable (un ou deux secrets) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement en texte clair injectées dans la révision Cloud Run. À utiliser pour la configuration non sensible de Seerr. (par ex., &#123; POLLING_FREQUENCY = "60" }) |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `explicit_secret_values` | `{}` | Yes | Valeurs sensibles brutes écrites directement dans Secret Manager lors du déploiement. À utiliser lorsque la valeur du secret est connue au moment du plan et doit être injectée sans référencer un secret existant. Toutes les valeurs sont traitées comme sensibles. (ex. : &#123; MY_API_KEY = "secret-value" }) |
| `secret_propagation_delay` | `30` | Yes | Secondes à attendre après la création d'un secret avant de continuer. (ex. : 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets dans Secret Manager. (ex. : '2592000s' pour 30 jours) |

`environment_variables` est fusionné **par-dessus** les propres `DB_TYPE = postgres` du module, l'ajout de variables ne le supprime donc pas, mais ne définissez jamais `DB_TYPE` vous-même. `explicit_secret_values` écrit des valeurs brutes dans de nouveaux secrets Secret Manager lors de l'apply et les injecte ; préférez référencer un secret que vous avez créé (`secret_environment_variables`) pour que la valeur ne transitent jamais par le formulaire.

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que vous allez référencer (épinglé à votre région, ce qui est requis pour les projets gérés par RAD) :

```bash
printf 'lab-secret-value' | gcloud secrets create seerr-lab-marker --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  TZ                = "UTC"            # Seerr's scheduled jobs use the container time zone
  LOG_LEVEL         = "info"
  SMTP_PASSWORD     = "not-a-real-password"   # credential-named: will be moved to Secret Manager
}
secret_environment_variables            = { SEERR_LAB_SECRET = "seerr-lab-marker" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Attendez-vous à la création d'un nouveau secret (pour `SMTP_PASSWORD`), à l'attribution de rôles IAM sur les secrets et à une nouvelle révision. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (TZ|LOG_LEVEL|DB_TYPE|SEERR_LAB_SECRET|SMTP_PASSWORD)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-smtp-password"
```

Attendu : `TZ`, `LOG_LEVEL` et `DB_TYPE` possèdent des lignes en clair `value:` ; `SEERR_LAB_SECRET` et `SMTP_PASSWORD` disposent de blocs `secretKeyRef` (pas de texte en clair) ; un secret pour `SMTP_PASSWORD` existe. Vérifié sur App_CloudRun et Odoo_CloudRun.

#### Pour aller plus loin {#explore-further-4}

- Définissez `protect_sensitive_environment_variables = false` et relancez apply : `SMTP_PASSWORD` s'affiche
  désormais en texte clair pour toute personne ayant un accès en lecture au service — c'est la raison pour laquelle la valeur par défaut est `true`.
- **Notifications par e-mail.** Les paramètres de messagerie de Seerr sont saisis dans son interface (**Settings → Notifications → Email**) et stockés dans `settings.json` sur le bucket de paramètres, et non récupérés depuis l'environnement ; une variable `SMTP_PASSWORD` n'est ici qu'une démonstration.

#### Points de vigilance {#watch-out-for-4}

- Les secrets sont lus au démarrage d'une instance. Une nouvelle version d'un secret référencé n'atteint Seerr qu'à la révision suivante.
- Dans un projet géré par RAD, les secrets doivent être épinglés à la région de déploiement ; un secret avec réplication automatique (globale) est refusé par la politique d'emplacement.

#### Rétablir {#revert-4}

```hcl
environment_variables                   = {}
secret_environment_variables            = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

Supprimez ensuite le secret que vous avez créé : `gcloud secrets delete seerr-lab-marker --project="$PROJECT" --quiet`.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes de base de données, en effectuer une à la demande et comprendre ce qu'une restauration restitue pour Seerr.

**Vous allez :** modifier la planification et la conservation des sauvegardes · exécuter une sauvegarde à la demande et trouver le fichier · voir quel fichier une restauration lit et ce qu'elle omet.
**Temps :** 20 à 30 min · **Coût :** faible (stockage bucket) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour la sauvegarde automatisée de la base de données. (ex. : '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (ex. : 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de base de données ponctuel lors du déploiement. |
| `backup_source` | `"gcs"` | **Non** | Source pour l'import de la sauvegarde : 'gcs' ou 'gdrive'. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à importer. Pour une source GCS, indiquez le nom du fichier dans le bucket de sauvegardes (ex. : 'backup.sql'). Pour une source Google Drive, indiquez l'ID du fichier. Utilisé uniquement lorsque enable_backup_import est défini sur true. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. (ex. : 'sql', 'gz') |

L'import du socle lit `backup_file`, un nom de fichier simple situé dans le bucket de sauvegardes du module. Rien ne prépare de fichier à cet endroit pour Seerr, donc pour restaurer, vous devez d'abord importer votre dump sous ce nom.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Attendez-vous à voir la nouvelle planification, une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : dès sa prochaine exécution, il supprime les archives situées dans `backups/` plus anciennes que cette durée et conserve les trois plus récentes), ainsi qu'un nouveau fichier de dump dans le bucket de sauvegardes après l'export. Vérifié sur App_CloudRun, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

#### Pour aller plus loin {#explore-further-5}

- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restauration (lue à partir du code, non exécutée sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site contenant des données, l'import s'arrête et ne modifie rien. Effectuez donc un second déploiement avec d'autres `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`.
- **Sauvegardez également les paramètres.** Le dump de la base de données ne contient pas les paramètres de Seerr. Copiez le bucket : `gcloud storage cp -r "gs://gcs-$SERVICE-storage/*" "gs://<your-backup-bucket>/seerr-settings/"`.

#### Points de vigilance {#watch-out-for-5}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- Une restauration de base de données sans le fichier `settings.json` correspondant vous restitue vos requêtes et vos utilisateurs, mais pas votre connexion au serveur de médias ni votre configuration de notification.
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
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build pour le déploiement automatique depuis GitHub. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub. (ex. : 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer la CI/CD des déploiements directs Cloud Build vers un pipeline Cloud Deploy. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (aucune configuration externe requise). Le mode d'application correspond à la variable `ALWAYS_ALLOW` du socle : ce wrapper déclare `binauthz_evaluation_mode` uniquement en tant que variable d'annexe cachée et ne la transmet pas.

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

**Mise à jour**. `enable_binary_authorization` ne gère pas les mises à jour sans risque : le service est mis à jour avec une référence de politique Binary Authorization (~5 min). L'image mise en miroir de Seerr comporte un chemin de registre complet, requis par Binary Authorization. CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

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

- **Barrière de sécurité.** Soumettez `enable_cloud_deploy = true` sans `enable_cicd_trigger` : le plan échoue avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, configurez `enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services d'étape `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière (rollbacks) compris.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service, sa propre base de données et son propre bucket de paramètres, de sorte qu'un serveur de médias connecté dans `dev` ne l'est pas dans `prod`. Seerr est préconstruit, et un déploiement Cloud Deploy préconstruit met son image en miroir comme le chemin direct.
- Vérifié sur App_CloudRun (relecture de Binary Authorization et règle de sécurité Cloud Deploy au moment du plan) ; les chemins GitHub et Cloud Deploy nécessitent une configuration externe et relèvent du *code uniquement* pour ce module.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false` et `enable_cloud_deploy = false` si vous les avez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de Seerr dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont été exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket pour vos fichiers `.sql` — ce lab utilise le propre bucket inutilisé `gcs-$SERVICE-data` du module.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts dont le second dépend du premier, de sorte qu'un mauvais ordre échoue de manière explicite. Utilisez un nom de table que Seerr ne possède pas :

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

Attendez-vous à voir `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`. Vérifié sur App_CloudRun (PostgreSQL) ; non réexécuté sur ce module.

#### Pour aller plus loin {#explore-further-7}

- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe
  vide n'exécuterait silencieusement rien).

#### Points de vigilance {#watch-out-for-7}

- **Ne modifiez pas les tables propres de Seerr** avec du SQL personnalisé. Seerr gère son schéma via ses propres migrations à chaque démarrage ; une modification manuelle peut empêcher la mise à niveau suivante de réussir.
- Chaque `.sql` situé sous le préfixe s'exécute à chaque apply où le job est exécuté — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec les privilèges globaux de l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites un apply. Supprimez les fichiers préparés : `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. La table `lab_order` reste dans la base de données ; supprimez-la dans Cloud SQL Studio si vous le souhaitez.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Seerr derrière un équilibreur de charge HTTPS mondial doté d'un pare-feu d'application Web (WAF), d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder à Seerr sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · activer le CDN.
**Temps :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transmission globale, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active le WAF Cloud Armor frontal d'un équilibreur de charge HTTPS global. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées pour l'accès administratif. |
| `application_domains` | `[]` | Oui | Noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. (ex. : 30)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |

Les trois paramètres de rétention d'images situés à la fin du groupe sont décrits comme nettoyant les anciennes images ; ils ne peuvent pas purger le dépôt Artifact Registry **partagé** que possède `Services_GCP`.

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

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Seerr through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/v1/status"                                  # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/v1/status?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/v1/status?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/status"                                       # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` vaut `True`, les règles incluent votre plage d'administration, les règles WAF préconfigurées et un bannissement basé sur le débit, et les deux URLs de sonde renvoient **403**. L'équilibreur de charge, le WAF et le certificat nip.io sont vérifiés sur Odoo_CloudRun ; rien ici n'a été mesuré sur Seerr.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `requests.<your-domain>` pointant vers `LB_IP`, puis définissez `application_domains = ["requests.<your-domain>"]`. Surveillez le certificat jusqu'à ce qu'il soit `ACTIVE`.
- Seerr dispose d'un paramètre **Application URL** (**Settings → General**) utilisé dans les liens contenus dans ses notifications ; définissez-le sur le nom d'hôte de l'équilibreur de charge une fois Cloud Armor activé.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200 jusque-là.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- Le WAF inspecte chaque requête, y compris les propres appels API de Seerr provenant du navigateur ; si une recherche ou une requête légitime renvoie 403, lisez les journaux de la politique avant d'assouplir une règle.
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

> **Objectif :** ajouter un bucket et un point de montage GCS Fuse sans perdre le montage des paramètres de Seerr, et prouver que les paramètres survivaient à une nouvelle révision.

**Vous allez :** ajouter un bucket et un second montage à côté du montage des paramètres · effectuer un cycle écriture-redémarrage-lecture sur un paramètre Seerr · voir à quoi sert (et ne sert pas) le partage NFS du module.
**Temps :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les options CMEK créent un anneau de clés et des clés KMS ; elles ne sont pas utilisées ici.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Liste des buckets GCS à provisionner pour l'application. |
| `enable_nfs` | `true` | **Non** | Monte le partage NFS partagé sur `nfs_mount_path`. Seerr n'y écrit pas (voir ci-dessous). |
| `nfs_mount_path` | `"/opt/seerr/storage"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (par exemple, '/opt/seerr/storage') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés CMEK KMS et active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK sur le dépôt Artifact Registry. |

Ce que le module monte par défaut, lu à partir du code : la configuration partagée ajoute un volume
GCS Fuse `storage` sur `/app/config` adossé à `gcs-$SERVICE-storage` (un bucket que la configuration
crée également). L'entrée `storage_buckets` par défaut ajoute `gcs-$SERVICE-data`, que rien ne monte.
`enable_nfs = true` monte le partage NFS partagé sur `nfs_mount_path` (`/opt/seerr/storage`), un chemin
que Seerr n'utilise pas, et le module n'active aucun Redis qui aurait besoin de la VM NFS non plus. Vos
entrées `gcs_volumes` sont destinées à être ajoutées au propre point de montage du module ; seule une entrée nommée
`storage` le remplace, n'utilisez donc pas ce nom.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the extra mount
]
gcs_volumes = [
  # A new mount; bucket_name empty = derived from storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-storage at /app/config, gcs-$SERVICE-media at /mnt/gcs-media,
# the NFS volume at /opt/seerr/storage, and /cloudsql
```

**Écriture-redémarrage-lecture sur un paramètre.** Dans Seerr (connecté en tant qu'administrateur), modifiez un élément stocké dans
`settings.json` — par exemple **Settings → General → Application Title**. Forcez ensuite une nouvelle
revision et relisez-le :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-storage/settings.json" | grep -o '"applicationTitle":"[^"]*"'
```

Rechargez Seerr : le titre est toujours le vôtre, et la même valeur se trouve dans le dossier `settings.json` du bucket.
(Le prochain **Update** supprime à nouveau la variable `LAB_RESTART` ; c'est sans conséquence.) Les montages GCS Fuse
sont vérifiés sur Odoo_CloudRun ; le cycle complet des paramètres n'a pas été mesuré sur Seerr.

#### Pour aller plus loin {#explore-further-9}

- Examinez l'utilisation du partage NFS : il est monté, mais rien dans le module n'écrit sur
  `/opt/seerr/storage`. Désactiver `enable_nfs` supprime le montage et constitue une source d'économie potentielle, mais
  le champ ne supporte pas la mise à jour sécurisée ; testez-le sur un déploiement frais plutôt que sur celui-ci.
- `manage_storage_kms_iam = true` chiffre les buckets à l'aide d'une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- Ne nommez pas une entrée `gcs_volumes` de la manière suivante `storage` : il s'agit du montage `/app/config` du module. Avec un autre
  chemin, Seerr écrit un `settings.json` frais sur le disque du conteneur et affiche à nouveau l'assistant de configuration
  après le redémarrage suivant, tandis que vos requêtes sont toujours dans PostgreSQL.
- Supprimer une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy`
  vaut true par défaut). `gcs-$SERVICE-storage` provient de la configuration partagée, et non de cette liste.

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` et revient au montage des paramètres du module.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver l'identité et les identifiants de la base de données de Seerr, comprendre l'alias
> `DB_PASS` et faire pivoter le mot de passe automatiquement sans perturber Seerr.

**Vous allez :** confirmer quelles variables nomment réellement la base de données · lire les alias de mot de passe ·
activer la rotation automatique des mots de passe et l'exécuter de bout en bout.
**Temps :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) ·
**Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. Seerr nécessite PostgreSQL. (par exemple, 'POSTGRES_15') |
| `db_name` | `"seerr"` | Oui | Nom de la base de données PostgreSQL pour Seerr. (par exemple, 'seerr') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"seerr"` | Oui | Nom d'utilisateur de la base de données PostgreSQL pour Seerr. (par exemple, 'seerr') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré aléatoirement pour l'utilisateur de la base de données. Plage valide : 16-64. (par ex., 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe avant de redémarrer le service Cloud Run. (par ex., 90) |
| `db_password_env_var_name` | `"DB_PASS"` | Oui | Nom de variable d'environnement supplémentaire pour exposer le secret du mot de passe de la base de données en plus du DB_PASSWORD standard. La source de données TypeORM de Seerr lit spécifiquement DB_PASS (confirmé via /app/dist/datasource.js), et non DB_PASSWORD. (par exemple, 'DB_PASS') |

Ce qui est actif ici, lu depuis le code :

- `db_name` et `db_user` sont transmis à la configuration partagée mais **ne nomment rien** :
  le socle nomme toujours la base de données et l'utilisateur d'après le service, et les injecte sous les noms
  `DB_NAME` et `DB_USER`.
- `db_password_env_var_name = "DB_PASS"` ajoute une seconde copie du secret du mot de passe sous le nom
  que la couche de base de données de Seerr lit (`DB_PASS`) ; le propre `DB_PASSWORD` du socle est toujours injecté.
  Le vider laisse Seerr sans mot de passe.
- `database_type` accepte les options PostgreSQL et `NONE` ; Seerr fonctionne exclusivement avec PostgreSQL.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Ajoute le job de rotation, le service de répartition (dispatcher), le déclencheur Eventarc et un compte de service dédié au rotateur (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 -E "name: DB_"

gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/status"
```

Attendez-vous à voir `DB_HOST` pour le répertoire des sockets, `DB_PASS` et `DB_PASSWORD` comme références secrètes vers le
même secret ; puis `=== Rotation complete. … ===`, une nouvelle version `ENABLED` avec la précédente
`DISABLED`, et Seerr répondant toujours 200. Les instances lisent le mot de passe au démarrage, de sorte que la
rotation redémarre le service après `rotation_propagation_delay_sec`. La rotation est vérifiée sur
App_CloudRun et Odoo_CloudRun ; elle n'est pas réexécutée sur Seerr.

#### Pour aller plus loin {#explore-further-10}

- Ouvrez **Cloud SQL → your instance → Cloud SQL Studio**, connectez-vous à la base de données nommée dans
  `DB_NAME` en tant qu'utilisateur `DB_USER` avec le mot de passe provenant
  de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`, et répertoriez
  les tables de Seerr (`\dt` n'y est pas disponible ; interrogez `information_schema.tables`).

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` provoque des échecs de connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau
  mot de passe dans Secret Manager alors que la base de données contient toujours l'ancien. Pour rétablir la situation, réexécutez le
  job de base de données idempotent du socle :
  `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`.
  Utilisez `enable_auto_password_rotation` pour changer les mots de passe.
- **Ne définissez pas `database_type = "NONE"`** sur un Seerr en cours d'exécution : cela supprimerait la connexion à la base de données,
  et le composant `DB_TYPE = postgres` du module laisserait Seerr sans aucune cible de connexion. Le plan
  refuse également `NONE` lorsque `enable_cloudsql_volume = true`.

#### Rétablir {#revert-10}

```hcl
enable_auto_password_rotation  = false
rotation_propagation_delay_sec = 90
```

Le job de rotation, le répartiteur, le déclencheur et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs Cloud Run ponctuels et périodiques à côté de Seerr.

**Vous allez :** ajouter une paire enchaînée de jobs d'initialisation · ajouter un job nocturne qui vérifie
l'endpoint de santé de Seerr · exécuter le job planifié à la demande.
**Temps :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés lors du déploiement pour initialiser Seerr. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes pour la maintenance de Seerr. |

Le module n'intègre **aucun** job d'initialisation propre : le socle crée la base de données et l'utilisateur, et Seerr migre son schéma au démarrage. Il n'y a donc rien à reformuler — tout ce que vous listez constitue l'ensemble complet.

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
  name = "status-check", schedule = "17 3 * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -s \"$CLOUDRUN_SERVICE_URL/api/v1/status\""]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

Les jobs cron reçoivent l'environnement du socle, qui inclut `CLOUDRUN_SERVICE_URL` (l'URL `run.app` du service).

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-status-check` et le déclencheur du planificateur (scheduler), et exécute la chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-status-check-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-status-check-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-status-check\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                # Seerr's status JSON
```

Attendu : les deux jobs d'init ont réussi, `lab-second` après `lab-first` ; le planificateur est `ENABLED` avec votre cron ; l'exécution manuelle journalise le JSON d'état de Seerr. Le chaînage des jobs et la planification cron sont vérifiés sur Odoo_CloudRun ; ils ne sont pas réexécutés sur Seerr.

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- Le travail récurrent propre à Seerr (analyses de bibliothèque, synchronisation de la disponibilité) se configure dans son interface utilisateur sous **Settings → Jobs & Cache**, et non en tant que jobs Cloud Run.

#### Points de vigilance {#watch-out-for-11}

- N'écrivez pas dans `/app/config` depuis un job : l'instance en cours d'exécution est le seul auteur du fichier de paramètres.
- Les jobs d'init exécutent des conteneurs standard avec votre commande ; ils n'exécutent pas Seerr.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** pointer les sondes de Seerr et un test de disponibilité (uptime check) vers un chemin qui renvoie réellement 200, et ajouter votre propre alerte de métrique.

**Vous allez :** lire les sondes en direct · les déplacer vers le point de terminaison d'état de Seerr · créer un test de disponibilité susceptible de réussir · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité) · **Prérequis :** `support_users` (Lab 2) si vous souhaitez des notifications. La ligne de base maintient déjà une instance active, ce dont un test de disponibilité a besoin.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run. Seerr présente un démarrage lent en raison de la migration du schéma. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité Cloud Run. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage au niveau du service Cloud Run. Détermine à quel moment le conteneur est prêt à recevoir du trafic après son démarrage. Seerr présente un démarrage lent en raison de la migration du schéma au premier démarrage. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité au niveau du service Cloud Run. Vérifie périodiquement si le conteneur en cours d'exécution est sain. En cas d'échec pendant failure_threshold fois consécutives, Cloud Run redémarre le conteneur. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration pour un test de disponibilité Google Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

Quels champs sont dynamiques et lus depuis le wrapper : `startup_probe` et `liveness_probe` passent par la configuration partagée sur la révision. `startup_probe_config` et `health_check_config` sont transmis au socle, qui les ignore au profit des sondes de la configuration. Les valeurs par défaut des sondes du wrapper utilisent `/`, auquel Seerr répond par une redirection 307 ; les valeurs par défaut de la configuration partagée, que le wrapper remplace, utilisent `/api/v1/status`.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/api/v1/status"
  initial_delay_seconds = 60, timeout_seconds = 10, period_seconds = 15, failure_threshold = 30
}
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/v1/status"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
uptime_check_config = { enabled = true, path = "/api/v1/status", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "seerr-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre règle d'alerte,
et déploie une nouvelle révision pour la modification de la sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : les deux sondes sur `/api/v1/status` ; un test de disponibilité `$SERVICE-uptime-check` sur `/api/v1/status` ciblant l'hôte du service (ou le nom d'hôte du répartiteur de charge si le Lab 10 est appliqué) ; une règle `$SERVICE-seerr-request-volume`. Dans la Console, **Monitoring → Uptime checks** montre le test passer avec succès depuis plusieurs régions en quelques minutes. Les sondes, les tests de disponibilité et les règles d'alerte sont vérifiés sur Odoo_CloudRun ; le code 307 sur `/` a été mesuré sur la variante GKE.

#### Pour aller plus loin {#explore-further-12}

- Activez plutôt le test de disponibilité avec le chemin par défaut du module `/` : un test de disponibilité s'attend par défaut à une réponse 2xx, un code 307 doit donc signaler le service comme étant hors service alors qu'il est sain. Non mesuré sur ce module — essayez-le et lisez le résultat du test.
- Définissez `min_instance_count = 0` (Lab 4) et effectuez un nouvel apply : le test de disponibilité est supprimé. C'est délibéré — un test ciblant un service passant à zéro soit le signale comme hors service pendant qu'il dort, soit le maintient actif et le facture silencieusement comme toujours activé.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin.
- Conservez une sonde de démarrage généreuse : lors d'un premier démarrage, ou après une mise à jour de version, Seerr migre sa base de données avant de répondre.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

Conservez la modification de la sonde ; `/api/v1/status` est le meilleur chemin.

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** confirmer que Seerr n'a pas besoin de Redis et voir exactement ce que le module injecterait si vous l'activiez.

**Vous allez :** lire les paramètres de Redis et comprendre pourquoi ils sont désactivés · (en option) activer Redis et lire les variables injectées.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active Redis. Seerr stocke tout son état dans PostgreSQL et n'utilise pas Redis, laissez donc cette valeur à false. |
| `redis_host` | `""` | Oui | Nom d'hôte ou IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS lorsque enable_redis est true. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis. (par ex., '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si non requis. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se trouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

Seerr conserve tout son état dans PostgreSQL et `settings.json` ; il ne dispose d'aucun paramètre Redis et le module n'en définit aucun. Avec `enable_redis = true`, le socle injecterait `REDIS_HOST`, `REDIS_PORT` et `REDIS_URL` (pointant vers `redis_host`, ou vers la VM NFS partagée, qui héberge également Redis) ; Seerr les ignore. La vérification au moment du plan (plan-time check) du module requiert `redis_host` ou `enable_nfs` lorsque Redis est activé.

#### Étape 1 — Configurer {#step-1--configure-13}

Rien à configurer pour Seerr. Pour voir l'injection malgré tout :

```hcl
enable_redis = true
redis_host   = ""        # the shared NFS VM; enable_nfs is already true on this module
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour** (non sécurisée pour les mises à jour : le formulaire prévient). Une nouvelle révision, environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 REDIS
```

Attendu : `REDIS_HOST` égal à l'adresse de la VM NFS, `REDIS_PORT = 6379` et un `REDIS_URL`. Seerr se comporte exactement comme avant. L'injection Redis du socle est vérifiée sur App_CloudRun.

#### Pour aller plus loin {#explore-further-13}

- Aucun pour cette application.

#### Points de vigilance {#watch-out-for-13}

- Laissez `enable_redis = false` pour Seerr ; l'activer ajoute des variables et rien d'autre.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
```

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**Ce que vous allez faire :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la politique Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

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
- Un périmètre régit les appels aux API Google, et non les appels de Seerr vers votre serveur multimédia ou vers le service de métadonnées TMDB.
- La journalisation d'audit et le chemin d'exclusion VPC-SC sont vérifiés sur App_CloudRun.

#### Rétablir {#revert-14}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions :**

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle (Scale)** en modifiant les entrées de CPU/mémoire et d'instances, puis en cliquant sur **Update** — le module gère la spécification du service. Conservez `max_instance_count = 1` (Lab 4).

3. **Mettez à jour Seerr** en modifiant `application_version` via **Update** ; le nouveau tag est mis en miroir et une nouvelle révision est déployée, et Seerr migre sa base de données au démarrage (Lab 3). Effectuez d'abord une sauvegarde.

4. **Inspectez les secrets, les buckets et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   ```

5. **Relancez le job de base de données** lorsque les identifiants et la base de données ne sont plus synchronisés (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`.

6. **Effectuez une sauvegarde avant des modifications risquées** : la base de données avec `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait`, et les paramètres en copiant `gs://gcs-$SERVICE-storage` (Lab 7).

7. **Attention aux quotas régionaux.** L'instance always-on mobilise 2 vCPU de quota CPU Cloud Run en
   permanence. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais
   `gcloud run services update --scaling=0`, qui fixe définitivement le service à zéro instance tout
   en continuant à rapporter `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   gcloud storage ls "gs://gcs-$SERVICE-storage/logs/"      # Seerr's own log files on the settings bucket
   ```

   Filtre du Logs Explorer :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et consultez le nombre de requêtes,
   la latence, le nombre d'instances (une, en permanence) et l'utilisation CPU / mémoire. Le module crée des
   politiques d'alerte CPU et mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un
   test de disponibilité). Un test de disponibilité n'existe que si vous l'avez activé (Lab 14) ; utilisez `/api/v1/status`.

3. **Piste d'audit (Audit trail)** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données
   pour le secret du mot de passe de la base de données apparaissent dans **Logging → Logs Explorer** avec
   `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Des techniques durables pour les modes de défaillance que vous rencontrerez le plus probablement.

- **Révision non saine / le service ne répond pas :** examinez la dernière révision et ses logs. Seerr
  migre sa base de données au démarrage, un premier démarrage lent est donc normal ; une erreur de base de données dans les logs ne l'est pas.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **L'assistant de configuration réapparaît après un redémarrage :** `settings.json` n'est pas activé sur le bucket — vérifiez le
  point de montage `/app/config` (Lab 11). Si les requêtes et les utilisateurs ont également disparu, vérifiez `DB_TYPE = postgres`
  (Tâche 2) : sans cela, Seerr utilise un fichier SQLite local au conteneur.
- **`password authentication failed` :** le secret du mot de passe et la base de données ont divergé (par
  exemple après une modification de `database_password_length`) — relancez `$SERVICE-db-create` (Tâche 3).
- **Test de disponibilité en échec sur un service sain :** il sonde `/`, qui effectue une redirection ; utilisez
  `/api/v1/status` (Lab 14).
- **Seerr ne parvient pas à joindre le serveur multimédia :** le serveur doit être accessible depuis Cloud Run ; vérifiez le
  paramètre de trafic sortant (egress) pour une adresse privée (Lab 5).
- **404 sans logs de conteneur :** lisez le titre de la page — une erreur 404 de Google signifie que l'attribution d'invoker
  `allUsers` est manquante (`gcloud run services get-iam-policy "$SERVICE" …`) ; `404 Page not found`
  correspond au rejet de l'ingress interne (Lab 5).
- **Échec de la mise en miroir des images :** consultez l'historique de Cloud Build pour voir le log du build en échec.
- **`Quota exceeded` / 503 sans logs lors d'un démarrage à froid :** le quota CPU Cloud Run pour la région est épuisé ;
  réduisez l'échelle des autres services et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). La suppression (Delete) supprime le service Cloud Run, la base de données et l'utilisateur de Seerr, le secret du mot de passe, les buckets `storage` et `data` **avec les paramètres de Seerr qu'ils contiennent** (`force_destroy`), tous les jobs que vous avez ajoutés, ainsi que l'image mise en miroir. Les ressources gérées par **Services_GCP** (le VPC, l'instance Cloud SQL partagée, le registre et la VM NFS) sont gérées séparément et ne sont pas supprimées ici. Effectuez d'abord les sauvegardes du Lab 7 si vous souhaitez conserver quoi que ce soit.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Secret `seerr-lab-marker` que vous avez créé | `gcloud secrets delete seerr-lab-marker --project="$PROJECT"` |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket partent avec le bucket) | supprimer localement |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objet du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. (ex. : 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Non référencé dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `elasticsearch_url` | `""` | Oui | Point de terminaison (endpoint) HTTP Elasticsearch pour la recherche en texte intégral de Seerr. Définissez-le sur la sortie elasticsearch_endpoint provenant de Elasticsearch_GKE (par ex. 'http://10.0.0.20:9200'). Laissez vide pour désactiver Elasticsearch. |
| `elasticsearch_username` | `""` | Oui | Nom d'utilisateur pour l'authentification Elasticsearch. Laissez vide lorsque xpack.security.enabled est à false. |
| `elasticsearch_password_secret` | `""` | Oui | ID de secret Secret Manager contenant le mot de passe Elasticsearch (émis en tant qu'elasticsearch_password_secret_id par le module Elasticsearch). Lorsqu'il est défini, injecté sous forme de ELASTICSEARCH_PASSWORD et le socle accorde au compte de service de la charge de travail le rôle secretAccessor. Laissez vide pour un cluster non authentifié. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Nom lisible par l'humain pour l'UI de la plateforme et les tableaux de bord. |
| `application_description` | voir `variables.tf` | Yes | Description enregistrée sur le service Cloud Run. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration du build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Spécifie l'emplacement du Dockerfile, le contexte de build, les arguments de build et le dépôt Artifact Registry cible. Définissez enabled = false pour ignorer l'étape de build. |
| `additional_services` | `[]` | Oui | Liste des services Cloud Run supplémentaires déployés aux côtés de l'application principale (modèle sidecar tel qu'un Redis, un worker ou un proxy dédié). L'URL de chacun peut être injectée dans l'application principale via output_env_var_name. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod, ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). Le conteneur principal (proxy d'entrée) démarre après chaque sidecar dont le paramètre startup_tcp_port est défini. |
| `module_writable_secret_ids` | `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Définis par les modules d'application dont les hooks de post-installation réécrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume Cloud Run utilisé pour le montage NFS. À surcharger lorsqu'un déploiement nécessite un second partage NFS avec un nom de volume distinct. (ex. : 'nfs-data-volume', 'nfs-media-volume') |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `application_database_name` | `"crappdb"` | Yes | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `enable_postgres_extensions` | `false` | Yes | Permet l'installation des extensions PostgreSQL listées dans postgres_extensions une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante de PostgreSQL. La liste et l'indicateur d'activation sont normalement injectés à partir de la configuration du module d'application lors d'un appel depuis un wrapper. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis', 'uuid-ossp', 'pg_trgm', 'pgcrypto'. |
| `enable_mysql_plugins` | `false` | Yes | Permet l'installation des plugins MySQL listés dans mysql_plugins une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante de MySQL. Utilisé uniquement pour la validation des entrées. |
| `mysql_plugins` | `[]` | Yes | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log', 'validate_password'. |
| `job_execution_wait_timeout` | `900` | Yes | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'avorter. Borne les provisioners qui exécutent des jobs via `gcloud run jobs execute --wait`. Définissez cette valeur au moins sur le produit du temps d'attente du job par ses tentatives (max_retries + 1), plus une marge. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Ajoutez des destinataires d'alertes et des libellés de coût, et exécutez Seerr sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Application Identity | Renommez le nom d'affichage et la description de l'application, épinglez `application_version` à une version (release) de Seerr, et tracez la nouvelle révision |
| Lab 4 — Runtime & Scaling | Dimensionnez le CPU et la mémoire, décidez si l'instance always-on vaut la peine d'être payée, et répartissez le trafic entre les révisions |
| Lab 5 — Ingress, VPC & IAP | Contrôlez qui peut accéder à l'URL `run.app`, permettez à Seerr de joindre votre serveur multimédia, et ajoutez la connexion Google en amont |
| Lab 6 — Environment Variables & Secrets | Transmettez la configuration et les identifiants à Seerr en toute sécurité, et observez une variable nommée d'après un identifiant basculer automatiquement dans Secret Manager |
| Lab 7 — Backup & Maintenance | Reprogrammez la sauvegarde de la base de données, effectuez-en une à la demande, et découvrez ce qu'une restauration rétablit ou non |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Custom Initialisation & SQL | Organisez des scripts SQL ordonnés dans un bucket et demandez au module de les exécuter sur la base de données de Seerr |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Protégez Seerr avec un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage & NFS | Ajoutez un bucket et un point de montage GCS Fuse sans perdre le montage des paramètres, et prouvez que les paramètres de Seerr survivent à une nouvelle révision |
| Lab 12 — Database Backend | Trouvez la base de données et les identifiants de Seerr, comprenez pourquoi `DB_PASS` existe, et exécutez une rotation automatique de mot de passe de bout en bout |
| Lab 13 — Jobs & Scheduled Tasks | Ajoutez vos propres jobs d'initialisation chaînés ainsi qu'un job planifié qui vérifie le point de terminaison de statut de Seerr |
| Lab 14 — Observability & Health | Pointez les sondes et un test de disponibilité de Seerr vers un chemin qui renvoie réellement un code 200, et ajoutez une politique d'alerte personnalisée |
| Lab 21 — Redis Cache | Confirmez que Seerr n'a pas besoin de Redis, et voyez ce que le module injecterait si vous l'activiez |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
