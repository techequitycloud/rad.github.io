---
title: "Ntfy on Cloud Run — Guide de lab"
description: "Lab pratique : déployer Ntfy sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Ntfy_CloudRun.md @ ce7fdd13 sha256:9b365ae3ff12 -->

# Ntfy on Cloud Run — Guide de lab {#ntfy-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Ntfy_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 25 à 35 minutes, dont une grande partie passée à attendre le build de l'image et le premier déploiement ; chaque lab de fonctionnalité prend 10 à 40 minutes ; chaque lab suivant le socle est optionnel et indépendant.

[ntfy](https://ntfy.sh) est un serveur de notification de type publication/abonnement open source : un script ou un service envoie un message via une requête HTTP simple `PUT`/`POST` vers un *topic*, et les téléphones, navigateurs et autres scripts abonnés à ce topic le reçoivent. Le module **Ntfy on Cloud Run** le déploie en tant qu'unique service Cloud Run v2 (gen2) écoutant sur le port **80**, à partir d'une image de wrapper légère construite avec Cloud Build (`FROM binwiederhier/ntfy:<version>`, `latest` épinglé à `v2.39.0`) dont le script de démarrage exécute `ntfy serve`. ntfy ne nécessite **aucune base de données** : il conserve son cache de messages dans un fichier SQLite, `/var/cache/ntfy/cache.db`, sur le disque partagé par défaut. Ce lab démarre sans ce disque, le cache est donc en mémoire jusqu'au lab 11. Exactement une instance s'exécute à tout moment (`min_instance_count =
max_instance_count = 1`) avec un processeur toujours alloué (`cpu_always_allocated = true`), car ntfy maintient ouvertes les connexions de streaming des abonnés et les dessert depuis ce processus unique. Le module ne crée aucun secret, aucun job d'initialisation ni aucun bucket d'application, et ntfy démarre **ouvert** : toute personne pouvant accéder à l'URL peut publier et s'abonner tant que vous ne configurez pas le contrôle d'accès propre à ntfy. Tout le reste — réseau, identité, sécurité et surveillance — provient du socle App_CloudRun.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non les applications clientes de ntfy. C'est un lab multiple en un : tout le monde déploie et vérifie un socle, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1–2).** Déployez un socle avec les valeurs par défaut et vérifiez-le avec un aller-retour publication-scrutation. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numérotés par groupe (Lab 4 = Groupe 4). Après le socle, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun énonce son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière. Trois groupes (7, 9 et 12) concernent principalement une base de données SQL que cette application ne possède pas ; ces labs montrent ce que font les mécanismes de protection à la place.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (Tâches 3–6).**

### Ce qui a été testé, et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer ntfy avec les valeurs par défaut, publier un message et le relire, et identifier chaque ressource créée | 25–35 min | Socle | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter ntfy sous son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Isolation seule : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision produites | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur et la mémoire, comprendre pourquoi ntfy conserve une instance toujours active, et l'effet du fractionnement du trafic sur son cache | 25–35 min | Oui (l'allocation de processeur est déjà toujours active) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app`, activer la connexion Google devant ntfy, et accorder des rôles supplémentaires au compte de service | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Configurer ntfy via les variables d'environnement et Secret Manager, et voir une valeur en clair portant un nom d'identifiant être déplacée dans un secret | 20–30 min | Non | Aucun (vous créez un secret) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Constater que la sauvegarde de la base de données n'a rien à sauvegarder, voir le plan refuser un import, et copier le cache de ntfy à la place | 15 min | Non | Aucun |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; parcourir le déclencheur GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **La CI/CD nécessite un dépôt GitHub + un jeton** |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Voir le plan refuser le SQL personnalisé sur une application sans base de données, et comprendre les paramètres de découverte NFS de ce groupe | 10–15 min | Non | Aucun |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF et un domaine nip.io ou personnalisé devant ntfy | 30–45 min | Oui (équilibreur de charge, IP, politique) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Placer le cache de messages de ntfy sur le partage NFS, ajouter un bucket et un point de montage GCS Fuse | 25–30 min | Faible (bucket) | Aucun |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Confirmer que ntfy n'a pas de base de données, voir le plan refuser la rotation, et injecter l'URL du service sous la variable propre à ntfy | 15 min | Non | Aucun |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Ajouter des jobs d'initialisation ordonnés, un job planifié qui publie sur un topic, et un service compagnon | 25–30 min | Faible (un service supplémentaire) | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes de vivacité de ntfy, créer un test de disponibilité et une alerte personnalisée | 20 min | Faible (test de disponibilité) | Aucun |
| [Lab 15](#lab-15--access--networking-group-15) | 15 | Épingler le réseau VPC par nom, restreindre le trafic entrant, et différencier les trois erreurs 404 de Cloud Run | 20–30 min | Non | Aucun |
| [Lab 16](#lab-16--redis-cache-group-16) | 16 | Lire exactement quelles variables Redis le module injecterait, et pourquoi ntfy ne les utilise pas | 15 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'journalisation d'audit détaillée, et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de logs) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer ntfy depuis la plateforme RAD, publier un message, le relire et localiser chaque ressource provisionnée.
- Choisir l'emplacement du cache de messages de ntfy et prouver votre choix à l'aide d'un cycle publication-redémarrage-scrutation.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry, le serveur NFS et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du locataire et la région). Tout autre paramètre — y compris l'ensemble des labs de fonctionnalités — se modifie par la suite avec **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
```

Le module nomme le service `<application_name><tenant_id><8-character hash>` (par exemple
`ntfydemo1a2b3c4d`), et les ressources associées à l'application prennent leur nom à partir de celui-ci : le bucket de sauvegardes est
`gcs-$SERVICE-backups`. La Tâche 1 définit `SERVICE` et `SERVICE_URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour en mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les paramètres indiqués par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Mise à jour sans risque vs risquée.** Les champs signalés comme sûrs pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** déclenche un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Le rejet au moment du plan est attendu et formateur.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue lors du *plan* avec une erreur mentionnant la variable et rien n'est modifié — c'est le mécanisme de sécurité qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis **Revert** avant de commencer le lab suivant, sauf si un lab indique qu'un lab ultérieur s'appuie sur lui. Une liste que vous fournissez (jobs, buckets, volumes) remplace celle du formulaire ; pensez donc à répéter vos entrées précédentes ainsi que les valeurs par défaut du formulaire. Les jobs et volumes intégrés du module sont conservés, sauf si vous donnez à une entrée le même nom.
- **Vérification par relecture de l'objet déployé.** Un apply réussi indique seulement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste l'point de terminaison (endpoint). Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans aucun effet ; la relecture est le seul signal fiable.
- **Les variables du Groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur (wrapper). Voir l'[Appendice](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

> **Un paramètre à modifier pour ce lab : `enable_nfs = false`.** Par défaut, le module conserve les messages sur un disque.
> Le lab commence sans cette option, afin que le Lab 11 puisse montrer la différence. Sur un site en production, laissez-la activée.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Ntfy (Cloud Run)** dans la liste des **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur le **Conversational Assistant** si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme compile l'image conteneur (wrapper) avec Cloud Build et démarre le service. Il n'y a
   pas de base de données, pas de secret et pas de job d'initialisation, si bien que le premier déploiement consiste principalement en la compilation de l'image :
   comptez environ **10 à 20 minutes**, voire plus si `Services_GCP` doit être provisionné au préalable.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres indépendants des noms :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~^ntfy" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   # gcs-<SERVICE>-backups only — the module adds no application buckets
   ```

La ligne de base avec les valeurs par défaut : 1 vCPU / 512 Mo, **une instance toujours active et jamais plus d'
une**, CPU toujours alloué (`cpu-throttling` désactivé), gen2, trafic public entrant (ingress) (`ingress_settings =
"all"`) avec `allUsers` comme invocateur, pas de NFS, pas de Redis, pas de Cloud SQL, et le cache des messages sur le
système de fichiers propre à l'instance. `region` est figé au moment du déploiement : il n'est **pas** sûr pour la mise à jour (not update-safe), et
le modifier sur un déploiement en cours remplace le service dans la nouvelle région (avec une nouvelle URL et
un cache vide).

Paramètres du Groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant de locataire (tenant) utilisé dans le nommage des ressources. Partagé par tous les modules déployés sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple, prod, dev, t1) — la limite est imposée par la restriction de GCP sur la longueur de l'ID de compte de service (30 caractères max). |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** `/v1/health` est le chemin que le démarrage et la sonde de vivacité (liveness probe) appellent tous les deux :

   ```bash
   curl -s "$SERVICE_URL/v1/health"; echo           # {"healthy":true}
   ```

2. **Publication et relecture.** Il n'y a pas de connexion ni d'identifiant généré — le module ne crée
   **aucun secret** pour ntfy. Publiez sur un sujet (topic) de votre choix, puis interrogez-le :

   ```bash
   export TOPIC="lab-$(date +%s)"                   # topics are public names — pick an unguessable one
   curl -s -d "hello from the lab" "$SERVICE_URL/$TOPIC"; echo   # the message as JSON, with an id
   curl -s "$SERVICE_URL/$TOPIC/json?poll=1"                      # the same message, from the cache
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur pour accéder à l'application web de ntfy et abonnez-vous au sujet pour voir les
   messages arriver en direct.

   *Enregistré sur ce module lors de la ligne de base du 2026-09-10.* *Cet enregistrement ne fournit pas de corps de réponse ; les
   commentaires ci-dessus décrivent donc les réponses documentées de ntfy, et non une sortie capturée.*

3. Vérifiez les informations transmises au conteneur par le module :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.spec.containers[0].env,spec.template.spec.containers[0].ports,spec.template.metadata.annotations)" \
     | grep -E -A1 "NTFY_|CLOUDRUN_SERVICE_URL|containerPort|Scale|cpu-throttling"
   ```

   Attendu : `NTFY_LISTEN_HTTP = :80`, `NTFY_CACHE_FILE = /var/cache/ntfy/cache.db`,
   `CLOUDRUN_SERVICE_URL`, port `80`, `minScale` et `maxScale` tous deux à `1`, `cpu-throttling`
   `false`. Pas de `NTFY_BASE_URL` : rien dans cette configuration n'en a besoin (les pièces jointes et les notifications push web
   ne sont pas configurées). Consultez le journal de démarrage pour connaître le chemin du cache :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50 | grep -E "Listen|Cache|WARN"
   # Listen : :80   Cache : /var/cache/ntfy/cache.db   (no WARN line)
   ```

4. **Accès ouvert.** Quiconque connaît l'URL et le nom d'un sujet peut y lire et y écrire. Avant une
   utilisation réelle, configurez les utilisateurs et le contrôle d'accès propres à ntfy (Tâche 3) ou placez IAP en amont (Lab 5) —
   ce qui bloque également les applications mobiles et les scripts qui ne peuvent pas se connecter à Google.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts, et exécuter ntfy avec son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne l'option de barrière IAM deny (IAM-deny fence) et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière (fence) nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — le seul rôle de Propriétaire du projet (Project Owner) ne suffit pas pour l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant destinataires pour les alertes de surveillance. (par exemple, ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. (par exemple, &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé du tenant cloudrun-sa-&lt;tenant>. Le compte dédié se voit attribuer uniquement les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et que celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application qui exécute des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Le changement d'un déploiement en cours peut perturber une application qui dépendait des autorisations à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, service et jobs sont étiquetés, et une règle de refus IAM (IAM deny policy) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé du tenant perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes qui peuvent toujours accéder aux ressources isolées (fenced) de cette application lorsque fence_enabled est activé : quiconque la déploie, ainsi que les administrateurs d'urgence (break-glass). (par exemple, ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                       # alerts + project access
resource_labels              = { environment = "lab", team = "notify" } # lowercase keys/values
dedicated_service_account_id = "ntfy-lab-sa"      # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false             # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"]  # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et au compte dédié, aux canaux de notification et règles d'alerte,
à des modifications d'étiquettes sur les ressources existantes et à une **nouvelle révision** (le compte de service fait partie du
modèle de révision) — ce qui remplace également l'instance et vide un cache éphémère. Environ 5 à 8
minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# ntfy-lab-sa@<your-project-id>.iam.gserviceaccount.com
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~ntfy-lab-sa@" --format="value(bindings.role)"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"
curl -s "$SERVICE_URL/v1/health"; echo                 # {"healthy":true} under the new identity
```

*Vérifié sur `App_CloudRun` ; non réexécuté sur ntfy.* ntfy ne nécessite aucun accès propre à l'API Google (pas de secrets, pas
de buckets), de sorte que l'identité restreinte ne coûte rien.

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le
  compte partagé peut lire les secrets de chaque application dans le tenant ; le compte dédié ne le peut pas.
- **Barrière (walkthrough en lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le
  plan commence par sonder les autorisations de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est
  absent, il **échoue au moment du plan** en indiquant la permission manquante, avant qu'une quelconque ressource ne soit créée.

#### Points de vigilance {#watch-out-for}

- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction (destroy)** ; le compte partagé du tenant
  ne l'est pas.
- `support_users` sont de véritables attributions IAM sur le projet, et pas seulement des destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
```

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier la manière dont l'application est nommée et versionnée, et suivre l'augmentation d'une version jusqu'à une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"ntfy"` | **No** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. (par exemple, 'ntfy', 'ntfy-analytics') |
| `application_display_name` | `"Ntfy"` | Yes | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme et la console Cloud Run. (par exemple, 'Ntfy', 'Ntfy Analytics') |
| `application_description` | voir `variables.tf` | Yes | Brève description de l'objectif de l'application. (par exemple, 'Ntfy on Cloud Run') |
| `application_version` | `"latest"` | Yes | Tag de version appliqué à l'image conteneur. Utilisez un tag préfixé par 'v' (par exemple, 'latest', 'v2.39.0'). |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "ntfy (lab)"           # free text, safe to change any time
application_description  = "Lab: notification server"
application_version      = "v2.39.0"              # was "latest" — a new tag forces a new build + revision
```

`application_version` atteint le Dockerfile en tant qu'argument de build `NTFY_VERSION` ; `latest` est
traduit vers le `v2.39.0` épinglé, de sorte que passer de `latest` à `v2.39.0` compile la même version
sous un tag honnête. Les tags de ntfy commencent par `v`.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour (Update)**. Le changement de version exécute Cloud Build (~3 à 5 min) et crée une nouvelle révision ; les champs de nom
sont mis à jour sur place. La nouvelle révision démarre avec un cache vide, sauf si NFS est activé (Lab 11).

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # …/ntfy:v2.39.0 (or its digest)
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

*Vérifié sur `App_CloudRun` ; non réexécuté sur ntfy.*

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement.** Tous deux sont intégrés
  dans le nom de chaque ressource ; un changement crée un service flambant neuf et détruit l'ancien.
- Réappliquer la *même* version ne déclenche pas de recompilation (rebuild) ; une recompilation nécessite un changement de version.

#### Rétablir {#revert-1}

Restaurez `application_display_name = "Ntfy"` et la description par défaut. Laisser
`application_version = "v2.39.0"` est sans conséquence ; le rétablir à `latest` déclenche un autre build.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner ntfy, comprendre pourquoi il exécute une seule instance toujours active (always-on) avec un vCPU toujours alloué, et voir l'impact du fractionnement du trafic (traffic splitting) et de la montée en charge (scale-out) sur son cache et ses abonnés.

**Vous allez :** augmenter le CPU/la mémoire et relire la révision · lire les annotations de mise à l'échelle (scaling) et d'allocation de CPU · observer les vérifications du module au moment du plan concernant la mise à l'échelle et le proxy de base de données.
**Durée :** 25 à 35 min · **Coût :** la valeur par défaut maintient déjà une instance avec un vCPU complet alloué 24h/24 et 7j/7 · **Prérequis :** `TOPIC` de la Tâche 2.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support sans déployer le conteneur Ntfy. |
| `container_image_source` | `"custom"` | **No** | Détermine la source de l'image conteneur. Utilisez 'custom' (par défaut) pour construire une image wrapper via Cloud Build avec mappage automatique des variables d'environnement DB_*, ou 'prebuilt' pour déployer directement l'image Ntfy officielle (nécessite une configuration manuelle de la base de données). |
| `container_image` | `"ghcr.io/ntfy/server"` | Yes | URI complète de l'image conteneur à déployer. Par défaut, utilise l'image Ntfy officielle provenant du GitHub Container Registry. À surcharger pour utiliser une image construite sur mesure ou une copie mise en miroir. (par exemple, 'us-docker.pkg.dev/my-project/my-repo/ntfy:latest') |
| `container_build_config` | voir `variables.tf` | Yes | Configuration de build pour Cloud Build lorsque container_image_source est 'custom'. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = "" }. |
| `enable_image_mirroring` | `true` | Yes | Met en miroir l'image conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux (rate limits) du GitHub Container Registry en production. |
| `cpu_limit` | `"1000m"` | Yes | Limite de CPU allouée à chaque instance de conteneur. (par exemple, '1000m', '2000m') |
| `memory_limit` | `"512Mi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur. (par exemple, '512Mi', '1Gi', '2Gi') |
| `min_instance_count` | `1` | Yes | Nombre minimal d'instances de conteneur Cloud Run. Définissez sur 0 pour activer la mise à l'échelle à zéro (scale-to-zero). Plage valide : 0–1000. |
| `max_instance_count` | `1` | Yes | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Plage valide : 1–1000. |
| `container_port` | `80` | Yes | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. Ntfy utilise le port 80 par défaut. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le HTTP/1.1 standard ou 'h2c' pour le HTTP/2 en texte clair (cleartext). |
| `execution_environment` | `"gen2"` | Yes | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour un démarrage plus rapide et une mise en réseau améliorée. |
| `timeout_seconds` | `300` | Yes | Durée maximale en secondes autorisée par Cloud Run pour une seule requête. Plage valide : 0–3600. (par exemple, 300) |
| `cpu_always_allocated` | `true` | Yes | Lorsqu'il est défini sur true (valeur par défaut du module), le conteneur Cloud Run se voit allouer du CPU à tout moment. Ntfy maintient des flux WebSocket longue durée ouverts pour pousser les messages aux clients connectés en temps réel et utilise un bus de messages interne au processus, de sorte que le CPU ne doit pas être bridé entre les requêtes. Pour réduire les coûts d'une instance à faible trafic, vous pouvez basculer cette valeur sur false, en acceptant que la diffusion de flux en temps réel s'arrête pendant que l'instance est inactive. |
| `enable_cloudsql_volume` | `false` | Yes | Monte l'instance Cloud SQL sur le service Cloud Run en tant que volume exposant un socket de domaine Unix pour les connexions par socket vers Cloud SQL. Le point d'entrée résout automatiquement les chemins de socket vers localhost TCP. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix du Cloud SQL Auth Proxy est monté. (par exemple, '/cloudsql') |
| `traffic_split` | `[]` | Yes | Définit la répartition du trafic entre les révisions Cloud Run pour les déploiements canary ou bleu-vert. Toutes les entrées doivent totaliser exactement 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. |
| `service_annotations` | `{}` | Yes | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Yes | Étiquettes personnalisées appliquées spécifiquement à la ressource de service Cloud Run. |

Comment ces éléments atteignent le service, d'après la lecture du code : `cpu_limit`, `memory_limit`,
`min_instance_count` et `max_instance_count` transitent par la configuration de ntfy ;
`cpu_always_allocated`, `execution_environment`, `timeout_seconds` et `traffic_split` vont directement
vers le socle (foundation). `container_image` est utilisé uniquement avec `container_image_source = "prebuilt"` ;
avec la valeur par défaut `custom`, l'image wrapper est construite et `container_image` est ignoré.
`container_build_config` est fusionné par-dessus la configuration de ntfy : les champs non vides que vous définissez remplacent
ceux du module, et `build_args` sont ajoutés à ses `NTFY_VERSION`.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"
memory_limit         = "1Gi"     # the cache lives in the in-memory filesystem; more memory = more room
cpu_always_allocated = true      # the default: subscriber streams are served from one live process
min_instance_count   = 1         # the default
max_instance_count   = 1         # the default: one process, one cache
service_labels       = { tier = "notify" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et à **une nouvelle révision** (ainsi qu'à un nouveau cache éphémère vide).
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 1Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'false'`, plus votre étiquette et votre annotation. *Vérifié sur `App_CloudRun` ; non réexécuté sur ntfy.*

#### Pour aller plus loin {#explore-further-1}

- **Pourquoi une seule instance.** ntfy n'a pas de bus de messages partagé entre les processus. Avec
  `max_instance_count = 2`, Cloud Run peut acheminer une publication vers une instance et le flux
  ou l'interrogation (poll) d'un abonnée vers l'autre, ce qui donne l'impression que des messages se perdent. *Code uniquement.*
- **Le fractionnement du trafic** (`traffic_split`) maintient deux révisions en service simultanément — deux caches et deux
  ensembles d'abonnés. À lire, ne pas exécuter sur un déploiement dont dépendent des utilisateurs.
- **La mise à l'échelle à zéro (Scale to zero).** `min_instance_count = 0` permet à Cloud Run de supprimer l'instance environ 15 minutes
  après la dernière requête ; le cache éphémère disparaît avec elle, et la connexion suivante d'un abonnée
  démarre une nouvelle instance. `cpu_always_allocated = true` ne maintient pas une instance en vie — il
  détermine si une instance *en cours d'exécution* reçoit du CPU entre les requêtes.
- `enable_cloudsql_volume = true` fait échouer le plan : il n'y a pas d'instance de base de données pour le proxy.
- `container_image_source = "prebuilt"` déploie `container_image` (par défaut `ghcr.io/ntfy/server`)
  sans le script de démarrage du wrapper, qui est ce qui exécute `ntfy serve` sur le port 80 avec le chemin
  du cache. *Non testé ; attendez-vous à fournir vous-même la commande `serve`.*

#### Points de vigilance {#watch-out-for-2}

- `container_port` doit rester `80` — `NTFY_LISTEN_HTTP` s'y lie et les sondes l'appellent.
- `memory_limit` en dessous de 512Mi est rejeté par Cloud Run gen2. Le système de fichiers en mémoire compte
  dedans, de sorte qu'une longue durée de cache (Lab 6) sur un cache éphémère nécessite de la marge.
- `cpu_always_allocated = false` fait des économies mais bride le CPU entre les requêtes ; la description du
  module prévient que la livraison des flux s'arrête alors. Non mesuré sur ntfy.
- La description de `container_protocol` mentionne gRPC ; ntfy n'en a pas — conservez `http1`.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "1000m"
memory_limit         = "512Mi"
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` de ntfy, exiger une connexion Google avant tout accès et accorder un rôle supplémentaire au compte de service.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) IAP et voir les garde-fous au moment du plan · ajouter un rôle avec `additional_cloudrun_sa_roles`.
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (OAuth brand)** dans le projet, créé dans la Cloud Console — gcloud ne peut plus en créer sur les nouveaux projets. Une marque (brand) ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle les sources de trafic autorisées à atteindre le service Cloud Run (par ex. 'all', 'internal', 'internal-and-cloud-load-balancing'). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est acheminé par le réseau VPC. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification d'identité Google avant que les utilisateurs n'accèdent à Ntfy. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true (par ex. ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true (par ex. ['group:engineering@example.com']). |
| `additional_cloudrun_sa_roles` | `[]` | Oui | Rôles IAM supplémentaires à accorder au compte de service Cloud Run en plus de l'ensemble standard. |

#### Étape 1 — Configurer {#step-1--configure-3}

```hcl
ingress_settings             = "internal"            # only VPC / Google-internal callers
vpc_egress_setting           = "PRIVATE_RANGES_ONLY"
additional_cloudrun_sa_roles = ["roles/monitoring.viewer"]   # extra project role for the runtime SA
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place et nouvelle révision, environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # internal
curl -s "$SERVICE_URL/v1/health" | grep -o "<title>[^<]*</title>"
# <title>404 Page not found</title>  (the internal-ingress rejection)
SA=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(spec.template.spec.serviceAccountName)")
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~$SA" --format="value(bindings.role)" | grep monitoring.viewer
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/v1/health` répond. *Vérifié sur `App_CloudRun` ; non réexécuté sur ntfy.*

#### Pour aller plus loin {#explore-further-2}

- **IAP** (nécessite l'écran de consentement) : `enable_iap = true`, `iap_authorized_users = ["user:<your-email>"]`.
  Un appel non authentifié à `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/v1/health"`
  renvoie alors **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à l'application web. **IAP bloque les clients pour lesquels ntfy existe** : les scripts publiant avec `curl` et les applications mobiles ntfy ne peuvent pas finaliser une connexion Google. À n'utiliser que pour un serveur ntfy privé, accessible uniquement par navigateur.
- **Garde-fous :** `enable_iap = true` sans aucun utilisateur échoue au moment du plan avant toute modification.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de ntfy (web push, transfert amont, si vous les configurez) par le VPC et Cloud NAT.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 ont des significations différentes : `404 Page not found` = ingress interne ; page `Error 404 (Not Found)!!1` de Google = autorisation d'appel (invoker) manquante ; 404 propre à ntfy = chemin erroné.
- IAP et Cloud CDN sont mutuellement exclusifs.
- Avec `ingress_settings = "all"` et sans IAP, le service accorde `allUsers` le rôle d'appelant, de sorte que chaque topic est accessible en lecture et en écriture publiques tant que le contrôle d'accès de ntfy n'est pas configuré.

#### Rétablir {#revert-3}

```hcl
ingress_settings             = "all"
vpc_egress_setting           = "PRIVATE_RANGES_ONLY"
enable_iap                   = false
iap_authorized_users         = []
iap_authorized_groups        = []
additional_cloudrun_sa_roles = []
```

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** configurer ntfy via des variables d'environnement, transmettre un secret depuis Secret Manager et voir le module protéger un secret placé au mauvais endroit.

**Vous allez :** ajouter un paramètre ntfy en tant que variable simple · référencer un secret Secret Manager existant · voir une variable simple portant un nom de secret convertie en secret.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour les configurations Ntfy non sensibles (par ex. &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager (par ex. &#123; APP_SECRET = "ntfy-app-secret" }). |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un secret (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, etc.) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation (par ex. '2592000s' pour 30 jours). |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. Plage valide : 0 à 300 (par ex. 30). |

ntfy lit sa configuration depuis les variables d'environnement `NTFY_*`, ce groupe sert donc à configurer le serveur. Le module définit `NTFY_LISTEN_HTTP` et `NTFY_CACHE_FILE` ; vos `environment_variables` s'y superposent, ne remplacez donc pas ces deux paramètres (le port doit rester 80 et le chemin du cache doit correspondre au montage NFS du lab 11).

#### Étape 1 — Configurer {#step-1--configure-4}

```bash
printf 'lab-demo-value' | gcloud secrets create lab-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  NTFY_CACHE_DURATION = "24h"                 # an ntfy setting: keep messages a day (default 12h)
  LAB_PASSWORD        = "not-a-real-secret"   # credential-named: will be moved into Secret Manager
}
secret_environment_variables = { LAB_API_KEY = "lab-api-key" }   # existing secret by NAME
secret_propagation_delay     = 45
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Update**. Crée un nouveau secret pour `LAB_PASSWORD`, des attributions de rôles IAM sur les deux secrets et une nouvelle révision (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A4 -E "NTFY_CACHE_DURATION|LAB_PASSWORD|LAB_API_KEY"
# NTFY_CACHE_DURATION with a plain value; LAB_PASSWORD and LAB_API_KEY with valueFrom.secretKeyRef
gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())"
gcloud secrets get-iam-policy lab-api-key --project="$PROJECT" --format="table(bindings.role,bindings.members)"
curl -s "$SERVICE_URL/v1/health"; echo        # {"healthy":true} on the new revision
```

*Vérifié sur `App_CloudRun` ; non réexécuté sur ntfy.*

#### Pour aller plus loin {#explore-further-3}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec : les secrets référencés doivent exister avant le déploiement.
- Essayez `secret_rotation_period = "604800"` (sans `s`) pour observer la vérification du format au moment du plan.

#### Points de vigilance {#watch-out-for-4}

- **La limitation de débit (rate limiting) ne voit qu'un seul visiteur.** ntfy limite les requêtes par visiteur en fonction de l'adresse source. Sur Cloud Run, l'adresse vue par le conteneur est celle du frontal Google, identique pour chaque client, et le module ne définit pas `NTFY_BEHIND_PROXY`, de sorte que tous les clients partagent probablement les limites d'un seul visiteur.
  Définir `NTFY_BEHIND_PROXY = "true"` indique à ntfy de lire `X-Forwarded-For` à la place ; vérifiez quelle entrée votre version de ntfy utilise avant de vous y fier, car seule l'entrée la plus à droite sur Cloud Run est digne de confiance. *Lecture du code et documentation de ntfy ; non testé.*
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; une nouvelle version de secret n'atteint l'application qu'lors d'une nouvelle révision.
- `secret_rotation_period` programme seulement une notification ; rien ne fait pivoter une valeur automatiquement.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `secret_propagation_delay = 30`, puis faites un apply. Supprimez ensuite votre secret : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret créé par le module `LAB_PASSWORD` est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** comprendre l'action de ce groupe pour une application sans base de données, observer le plan refuser un import de sauvegarde et savoir comment conserver une copie du cache de ntfy.

**Vous allez :** confirmer qu'aucun planificateur de sauvegarde ni aucun job d'export n'existe · soumettre un import de sauvegarde et lire l'erreur du plan · lire le cycle de vie du bucket de sauvegardes.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Modifiable sans recréation | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron définissant le moment où le job automatisé de sauvegarde de base de données s'exécute. Laissez vide pour désactiver les sauvegardes planifiées. (ex. : '0 2 * * *' pour tous les jours à 02:00 UTC) |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde dans le bucket GCS de sauvegardes. (ex. : 7, 30) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'import de base de données lors du déploiement. Configurez backup_source, backup_file et backup_format avant d'activer. |
| `backup_source` | `"gcs"` | **Non** | Système source à partir duquel le fichier de sauvegarde est récupéré. Utilisez 'gcs' ou 'gdrive'. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à importer. Utilisé uniquement lorsque enable_backup_import est à true. (ex. : 'backup.sql') |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde à importer. (ex. : 'sql', 'gz', 'tar', 'auto') |

Ce que cela fait ici, d'après la lecture du code :

- Le planificateur de sauvegarde et le job d'export du socle sauvegardent une **base de données Cloud SQL** ou, pour un site sans base de données, son dossier sur le disque partagé et ses buckets. Avec `database_type = "NONE"` et, comme sur le profil de base, sans NFS et sans bucket propre, ils ne sont pas créés, donc `backup_schedule` ne change rien. `backup_retention_days` n'a pas d'effet : il ne s'agit pas d'une règle de cycle de vie de bucket mais de l'âge après lequel un job de sauvegarde supprime ses propres archives, et ce site n'a pas de job de sauvegarde. Le socle crée toujours le bucket `gcs-$SERVICE-backups` pour chaque déploiement ; rien n'y écrit.
- `enable_backup_import = true` est refusé au moment du plan sur le profil de base, car il n'y a rien dans quoi restaurer ; `backup_source`, `backup_file` et `backup_format` sont uniquement lus par un import.
- Avec le cache sur NFS (Lab 11), cela change : le socle crée alors le job `$SERVICE-files-export` et le planificateur `$SERVICE-backup-schedule`, qui écrivent `backups/backup-<time>.tar.gz` dans le bucket de sauvegardes, et le plan ne refuse plus un import. *Code uniquement ; non exécuté sur ntfy.*

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
enable_backup_import = true
backup_source        = "gcs"
backup_file          = "backup.sql"
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. La mise à jour échoue au **plan** avec `enable_backup_import = true needs something to
restore into: this site has no database (database_type = "NONE"), no folder on the shared disk
(enable_nfs) and no bucket of its own.`, et rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --format="value(name)" | grep "$SERVICE" || echo "no scheduler jobs"
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"
# no …-db-export job
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

La protection du plan fait partie du code du socle (`App_CloudRun/validation.tf`) ; l'absence de job de sauvegarde avec `database_type = "NONE"` relève du *code uniquement* — lisez les commandes de liste plutôt que de vous fier à cette phrase.

**Protection des messages de ntfy.** Le cache a une durée de vie courte par conception (12 heures par défaut), et sur le profil de base, il réside uniquement dans la mémoire de l'instance — il n'y a rien à copier depuis l'extérieur. Avec le cache sur NFS (Lab 11), le job de sauvegarde des fichiers archive `/var/cache/ntfy` avec une copie vérifiée de `cache.db`, et un job Cloud Run avec `mount_nfs = true` (Lab 13) peut copier `/var/cache/ntfy/cache.db` vers le bucket de sauvegardes au moment de votre choix. *Code uniquement.*

#### Rétablir {#revert-5}

```hcl
enable_backup_import = false
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer l'autorisation binaire (Binary Authorization) pour le service, voir ce qu'elle fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer l'autorisation binaire et relire le paramètre · voir une protection au moment du plan sur les options Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur push.
**Temps :** 20 min (autorisation binaire) / 40+ min (CI/CD) · **Coût :** aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Modifiable sans recréation | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build qui compile et déploie automatiquement l'application lorsque du code est poussé vers le dépôt GitHub configuré. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub (PAT) utilisé pour authentifier Cloud Build auprès du dépôt GitHub. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Préféré pour les dépôts au niveau de l'organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. Utilisé uniquement lorsque enable_cicd_trigger est à true. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer le pipeline CI/CD vers un pipeline Google Cloud Deploy géré. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Utilisé uniquement lorsque enable_cloud_deploy est à true. Supprimer une étape de la liste supprime la base de données et les buckets de cette étape. |
| `cicd_enable_cloud_deploy` | `false` | Oui | Détermine si le déclencheur Cloud Build CI/CD crée des versions (releases) Google Cloud Deploy (true) ou met directement à jour le service Cloud Run (false). |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique d'autorisation binaire du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter chaque image. Les images sont refusées uniquement lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est déclaré sur ce module (masqué, Groupe 0) mais **non transmis au socle**, de sorte que la valeur par défaut `ALWAYS_ALLOW` du socle s'applique.

CI/CD (externe — uniquement si vous disposez d'un dépôt et d'identifiants) :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$" }
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour**. `enable_binary_authorization` n'est pas modifiable sans recréation : le service reçoit une référence de politique d'autorisation binaire (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i "binary-authorization"
# run.googleapis.com/binary-authorization: default
gcloud container binauthz policy export --project="$PROJECT"
gcloud builds triggers list --project="$PROJECT" --region="$REGION" --format="table(name,disabled)"   # if you set up CI/CD
```

*Vérifié sur `App_CloudRun` ; non réexécuté sur ntfy.* Les chemins GitHub et Cloud Deploy nécessitent une configuration externe et relèvent du *code uniquement* pour ce module.

#### Pour aller plus loin {#explore-further-4}

- **Règles de sécurité (guard rails).** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au plan avec un message explicite.
- Cloud Deploy attribue à chaque étape son propre service — et, pour ntfy, son propre cache et ses propres sujets (topics) distincts.

#### Points de vigilance {#watch-out-for-5}

- La politique d'autorisation binaire s'applique à l'ensemble du projet ; l'attestateur et la politique créés par le module s'ils sont absents sont partagés et ne sont pas supprimés lors d'un retour arrière.
- Le token GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (et `enable_cicd_trigger`, `enable_cloud_deploy`, `cicd_enable_cloud_deploy` à `false` si vous les aviez définis).

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** voir le plan refuser du SQL personnalisé sur une application sans base de données, et comprendre les paramètres de découverte NFS qui partagent ce groupe.

**Vous allez :** soumettre une configuration SQL personnalisée et lire l'erreur du plan · découvrir quel serveur NFS les paramètres de découverte sélectionnent.
**Durée :** 10–15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL à exécuter. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin au sein du bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur de base de données root. Utilisé uniquement lorsque enable_custom_sql_scripts est à true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume Cloud Run utilisé pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour effectuer une découverte automatique ou en créer une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). L'ID de déploiement y est ajouté pour garantir l'unicité. (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

`nfs_instance_name`, `nfs_instance_base_name` et `nfs_volume_name` sont transmis au socle et n'importent que lors de `enable_nfs = true` (Lab 11). Un paramètre `nfs_instance_name` vide découvre automatiquement le serveur NFS partagé que `Services_GCP` fournit ; un nom épingle une VM spécifique ; `nfs_instance_base_name` nomme la VM créée par le socle lui-même uniquement dans un déploiement autonome sans `Services_GCP` ; `nfs_volume_name` est le nom du volume dans la révision.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "gcs-<service>-backups"   # any bucket; the plan fails before it is read
custom_sql_scripts_path   = "sqlscripts"
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. La mise à jour échoue au stade du **plan** avec `enable_custom_sql_scripts = true requires
database_type to be set to a valid database engine (not "NONE")`. Rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE-custom-sql" --format="value(metadata.name)"
# nothing: no custom-SQL job was created
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
# the NFS server an empty nfs_instance_name would select
```

La protection fait partie du code du socle (`App_CloudRun/validation.tf`) ; le job de SQL personnalisé en lui-même est vérifié sur `Odoo_CloudRun`, qui dispose d'une base de données pour l'exécuter.

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer ntfy derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application Web (WAF) et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder à ntfy sur un nom d'hôte `nip.io` automatique · prouver que les sondes XSS et d'injection SQL sont bloquées.
**Durée :** 30–45 min (le provisionnement du certificat prend la plus grande part) · **Coût :** oui — une règle de transfert globale, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une politique de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global (Global HTTPS Load Balancer). |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. : ['203.0.113.0/24']) |
| `application_domains` | `[]` | Oui | Liste de noms de domaines personnalisés à associer à l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor est à true. (ex. : ['analytics.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global. Utilisé uniquement lorsque enable_cloud_armor est à true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définir à 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Si défini à true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement avec socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définir à 0 pour désactiver la suppression basée sur l'âge. (ex. : 30) REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement avec socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à ce que la politique de sécurité, le NEG sans serveur, le service backend, la table de routage (URL map), l'IP globale, le certificat, le proxy HTTPS et les règles de transfert soient créés, ainsi qu'un changement de trafic entrant sur le service. L'apply prend 5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE` (15 à 60 minutes).

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" --format="value(securityPolicy)"
curl -s "https://$LB_HOST/v1/health"; echo                                                   # {"healthy":true}
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/v1/health"                     # 404: run.app is closed
```

*Vérifié sur `App_CloudRun` ; non réexécuté sur ntfy.* Les règles du WAF prennent 5 à 10 minutes pour se propager après l'apply.

#### Pour aller plus loin {#explore-further-5}

- **Domaine personnalisé :** créez un enregistrement `A` pointant vers `LB_IP`, puis définissez `application_domains = ["ntfy.<your-domain>"]` ; surveillez `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Publication via le nouveau nom d'hôte (`curl -d hi "https://$LB_HOST/$TOPIC"`) : les clients et les applications mobiles doivent désormais l'utiliser, car l'URL `run.app` est fermée.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan. Avec Armor activé, laissez CDN désactivé pour ntfy : les réponses de sondage en cache deviennent obsolètes et les abonnements en streaming n'y gagnent rien.

#### Points de vigilance {#watch-out-for-6}

- Les paramètres de rétention d'images (`max_images_to_retain`, `delete_untagged_images`, `image_retention_days`) ne peuvent pas purger le registre partagé que `Services_GCP` possède.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est activé.

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

La réversion supprime l'équilibreur de charge, la politique, le certificat et l'IP, et restaure `ingress_settings`.
Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** placer le cache de messages de ntfy sur le partage NFS partagé et prouver qu'un message survit à une nouvelle révision ; ajouter un bucket et un point de montage GCS Fuse.

**Vous allez :** activer le NFS sur `/var/cache/ntfy` · publier, forcer une nouvelle révision, sonder · ajouter un bucket et le monter.
**Durée :** 25–30 min · **Coût :** faible (bucket) · **Prérequis / configuration externe :** `TOPIC` de la tâche 2.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Indique si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Liste des buckets GCS à provisionner en même temps que le déploiement Ntfy. Ntfy ne nécessite pas de stockage de fichiers ; conservez la valeur par défaut sauf si vous avez besoin de buckets supplémentaires. |
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/var/cache/ntfy"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Par défaut '/var/cache/ntfy', le répertoire contenant NTFY_CACHE_FILE (cache.db) -- et NON un '/mnt/nfs' générique. ntfy conserve l'historique de ses messages dans ce fichier SQLite, donc le montage du partage ailleurs laisse le cache sur la couche éphémère du conteneur et enable_nfs n'a aucun effet : vérifié en suivant les propres conseils de durabilité du module avec l'ancienne valeur par défaut, qui montait un partage VIDE sur /mnt/nfs tandis que cache.db restait sur la couche éphémère. NFS (contrairement à gcsfuse) fournit le verrouillage POSIX dont SQLite a besoin, et les deux variantes fixent min=max=1, garantissant un écrivain unique. Utilisé uniquement lorsque enable_nfs est à true. (ex. : '/var/cache/ntfy') |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers à l'intérieur du conteneur à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini à true, crée un trousseau de clés KMS CMEK et accorde au compte de service GCS le rôle de chiffreur/déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini à true, crée une clé KMS pour Artifact Registry et active le chiffrement au repos des images de conteneur avec une clé gérée par le client. |

`nfs_mount_path` a pour valeur par défaut `/var/cache/ntfy`, le répertoire de `NTFY_CACHE_FILE`, de sorte que l'activation de NFS constitue toute la modification. NFS nécessite l'environnement d'exécution gen2, qui est celui par défaut. NFS fournit à SQLite le verrouillage de fichiers dont il a besoin ; un bucket GCS Fuse ne le fait pas, ne placez donc jamais le cache sur un bucket.
Le module n'a pas de points de montage propres, de sorte qu'une liste `gcs_volumes` n'a pas besoin de reformuler quoi que ce soit.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_nfs      = true
nfs_mount_path  = "/var/cache/ntfy"     # the default — NTFY_CACHE_FILE's directory
storage_buckets = [{ name_suffix = "files" }]          # -> gs://gcs-<SERVICE>-files
gcs_volumes     = [{ name = "files", bucket_name = "", mount_path = "/mnt/files", readonly = false }]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Update** (attention : `enable_nfs` et `storage_buckets` ne sont pas update-safe). Crée le bucket et une nouvelle révision avec les volumes NFS et Fuse. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "nfs:|server:|path:|bucket:|bucketName|mountPath"
# an nfs volume (server <nfs-ip>, path /share/<SERVICE>) at /var/cache/ntfy; gcs-<SERVICE>-files at /mnt/files

# Persistence across a new revision
curl -s -o /dev/null -d "before-restart" "$SERVICE_URL/$TOPIC"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
curl -s "$SERVICE_URL/$TOPIC/json?poll=1" | grep before-restart          # still there
```

*La même correction de chemin de montage a été appliquée à cette variante dans l'enregistrement de test du 10-09-2026 ; le test de publication, redémarrage et sondage qui l'a prouvé a été mesuré sur Ntfy_GKE. Sur Cloud Run, il s'agit* uniquement de code. *Le bucket et le point de montage Fuse sont vérifiés sur `Odoo_CloudRun`.* (La **Update** suivante supprime à nouveau la variable `LAB_RESTART` ; cela est sans conséquence.)

#### Pour aller plus loin {#explore-further-6}

- Sans NFS, exécutez les trois mêmes commandes : le message a disparu après la nouvelle révision.
- Lors d'un déploiement progressif (rollout), Cloud Run exécute brièvement l'ancienne et la nouvelle révision ensemble, toutes deux ouvrant le même fichier SQLite sur NFS. SQLite verrouille au niveau de la transaction, c'est donc sans danger ; conservez `max_instance_count = 1` pour que cela reste bref.

#### Points de vigilance {#watch-out-for-7}

- Montez le partage là où l'application **écrit réellement** : un `nfs_mount_path` différent donne un partage sain et vide tandis que le cache reste en mémoire.
- La description de `enable_nfs` mentionne « Cloud Filestore » ; le partage se trouve sur la VM NFS `Services_GCP`.
- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu.

#### Rétablir {#revert-9}

```hcl
enable_nfs      = false
storage_buckets = []
gcs_volumes     = []
```

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** confirmer depuis le service en cours d'exécution que ntfy n'a pas de base de données, voir le plan refuser la rotation des mots de passe, et injecter l'URL du service sous la propre variable de ntfy.

**Vous allez :** lire les variables de base de données et les volumes de la révision · soumettre la rotation du mot de passe et lire l'erreur du plan · définir `service_url_env_var_name = "NTFY_BASE_URL"` et la relire.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **Non** | Moteur de base de données. Ntfy n'a pas de base de données externe (le cache des messages est un fichier SQLite local), cette valeur est donc par défaut sur NONE. (ex. : 'NONE') |
| `application_database_name` | `"ntfy"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. (ex. : 'ntfy') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles dérivent le nom réel de la base de données du NOM DU SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservée pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"ntfy"` | Oui | Nom d'utilisateur de l'utilisateur de base de données créé pour l'application Ntfy. (ex. : 'ntfy') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles dérivent l'utilisateur réel du NOM DU SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservée pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation de mot de passe de base de données avant de redémarrer le service Cloud Run. (ex. : 90) |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline) créée lorsqu'aucune instance existante n'est trouvée. L'ID de déploiement est ajouté pour garantir l'unicité. (ex. : 'app-sql') |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer le secret du mot de passe de la base de données en plus du standard DB_PASSWORD. Laissez vide pour n'utiliser que DB_PASSWORD. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'hôte de la base de données en plus du standard DB_HOST. Laissez vide pour n'utiliser que DB_HOST. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'utilisateur de la base de données en plus du standard DB_USER. Laissez vide pour n'utiliser que DB_USER. |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer le nom de la base de données en plus du standard DB_NAME. Laissez vide pour n'utiliser que DB_NAME. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer le port de la base de données en plus du standard DB_PORT. Laissez vide pour n'utiliser que DB_PORT. |
| `service_url_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'URL du service Cloud Run en plus du standard CLOUDRUN_SERVICE_URL. Laissez vide pour n'utiliser que CLOUDRUN_SERVICE_URL. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation des extensions PostgreSQL listées dans postgres_extensions après le provisionnement de la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste d'extensions de base de données. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_postgres_extensions = true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste d'extensions de base de données. |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation des plugins MySQL. Non applicable à Ntfy (PostgreSQL uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste de plugins de base de données. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. Non applicable à Ntfy (PostgreSQL uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste de plugins de base de données. |

Ce qui est actif ici : seul `service_url_env_var_name`. Avec `database_type = "NONE"`, le socle ne crée aucune instance, base de données, utilisateur ou mot de passe ; `application_database_name`/`user`, `database_password_length`, `sql_instance_*`, les alias `db_*_env_var_name` et les listes d'extensions/plugins n'ont aucun effet.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
service_url_env_var_name      = "NTFY_BASE_URL"   # ntfy's public-URL setting
enable_auto_password_rotation = true              # will be refused at plan
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Le plan échoue avec `enable_auto_password_rotation = true requires database_type to
be set to a valid database engine (not "NONE")`. Définissez `enable_auto_password_rotation = false`, conservez le paramètre d'URL, et appliquez à nouveau (~3 min, une nouvelle révision).

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env,spec.template.spec.volumes)" \
  | grep -E -A1 "NTFY_BASE_URL|CLOUDRUN_SERVICE_URL|DB_|cloudsql"
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50 | grep BaseURL
```

Attendu : `NTFY_BASE_URL` égal à `CLOUDRUN_SERVICE_URL`, aucun volume Cloud SQL, aucune valeur `DB_*`, et le script de démarrage consigne désormais `BaseURL: https://…`. *Vérifié sur `App_CloudRun` ; non réexécuté sur ntfy.*

#### Pour aller plus loin {#explore-further-7}

- ntfy utilise son URL de base pour les liens de pièces jointes et le push web. Aucun des deux n'est configuré par le module, le comportement de base fonctionne donc sans (enregistré comme latent dans le comportement de base) ; définissez-la avant de les configurer.

#### Rétablir {#revert-10}

```hcl
service_url_env_var_name      = ""
enable_auto_password_rotation = false
```

---

### Lab 13 — Tâches cron, services additionnels et sidecars (Groupe 13) {#lab-13--cron-jobs-additional-services--sidecars-group-13}

> **Objectif :** ajouter vos propres jobs Cloud Run ponctuels et récurrents aux côtés de ntfy — dont un qui publie sur un topic selon un calendrier — et un service compagnon (sibling).

**Vous allez :** ajouter une paire enchaînée de jobs d'initialisation · ajouter un job planifié qui publie un message et l'exécuter à la demande · ajouter un compagnon `nginx` et lire son URL injectée.
**Durée :** 25–30 min · **Coût :** faible (un service supplémentaire) · **Prérequis :** `TOPIC` de la Tâche 2.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois pendant le déploiement pour initialiser l'application. Ntfy initialise son schéma automatiquement au démarrage ; cette liste est utilisée pour le job db-init qui pré-crée la base de données et l'utilisateur. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. |
| `additional_services` | `[]` | Oui | Liste des services Cloud Run additionnels déployés aux côtés de l'application principale. |

ntfy ne fournit **aucun** job d'initialisation propre, de sorte que tout ce que vous listez constitue l'ensemble complet. La configuration de ntfy transmet les champs de chaque job via une liste fixe (nom, image, commande, arguments, variables d'environnement et variables d'environnement secrètes, processeur et mémoire, délai d'expiration, tentatives, `mount_nfs`, `mount_gcs_volumes`, `depends_on_jobs`, `execute_on_apply`, `script_path`).

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { name = "lab-first", image = "alpine:3.19", execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab-first ran'; date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi" },     # Cloud Run Jobs floor: 1 vCPU / 512Mi
  { name = "lab-second", image = "alpine:3.19", execute_on_apply = true, depends_on_jobs = ["lab-first"]
    command = ["/bin/sh", "-c"], args = ["echo 'lab-second ran after lab-first'"]
    cpu_limit = "1000m", memory_limit = "512Mi" },
]
cron_jobs = [{
  name = "daily-ping", schedule = "0 8 * * *", image = "curlimages/curl:8.11.1"
  command = ["sh", "-c"], args = ["curl -s -d 'scheduled ping' <your-SERVICE_URL>/<your-TOPIC>"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
additional_services = [{
  name = "nginx", image = "nginx:alpine", port = 80       # service $SERVICE-nginx, URL injected as NGINX_URL
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée les deux jobs (exécutés dans l'ordre), le job planifié et son déclencheur, le service compagnon et une nouvelle révision de ntfy transportant `NGINX_URL`. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs run "$SERVICE-daily-ping-trigger" --location="$REGION" --project="$PROJECT"
sleep 60; curl -s "$SERVICE_URL/$TOPIC/json?poll=1" | grep "scheduled ping"
gcloud run services list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-nginx" --format="value(metadata.name)"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 NGINX_URL
```

L'enchaînement de jobs, la planification cron et les services compagnons sont vérifiés sur `Odoo_CloudRun` et `App_CloudRun` ; le job cron de publication est *du code uniquement*.

#### Points de vigilance {#watch-out-for-8}

- Les compagnons sont strictement internes, tandis que leur URL injectée est une adresse `run.app` publique : pour en appeler un depuis le côté de ntfy, vous auriez besoin de `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 5). ntfy lui-même ne l'appelle jamais ; le compagnon sert uniquement à démontrer le câblage.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512 Mo ; les valeurs inférieures sont rejetées.
- Un job doté de `mount_nfs = true` voit le partage NFS, y compris le cache de ntfy lorsque le Lab 11 est actif — veillez à ce que ces jobs restent en lecture seule.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajuster les sondes de ntfy, configurer un test de disponibilité (uptime check) qui vous alerte et ajouter votre propre alerte sur métrique.

**Vous allez :** ajuster la sonde de vivacité en direct · créer un test de disponibilité sur `/v1/health` · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité) · **Prérequis :** `support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage de Cloud Run. Ntfy expose /v1/health pour les contrôles de santé. Exemple : &#123; enabled = true, type = "HTTP", path = "/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité de Cloud Run. Exemple : &#123; enabled = true, type = "HTTP", path = "/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring. Exemple : &#123; enabled = true, path = "/v1/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage de Cloud Run transmise à Ntfy_Common. Exemple : &#123; enabled = true, type = "HTTP", path = "/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité de Cloud Run transmise à Ntfy_Common. Exemple : &#123; enabled = true, type = "HTTP", path = "/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |

`startup_probe` et `liveness_probe` sont les variables propres de ce module et correspondent aux valeurs actives : la
configuration de ntfy les transmet au socle, qui génère les sondes de la révision à partir de celles-ci.
`startup_probe_config` et `health_check_config` ne sont pas lues sur ce chemin.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
uptime_check_config = { enabled = true, path = "/v1/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/v1/health"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 60, failure_threshold = 3
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité (le service conserve une instance, il est donc autorisé), son alerte d'échec
(quand `support_users` est défini) et votre règle d'alerte, et déploie une nouvelle révision suite à la modification
de la sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|path:|periodSeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de vivacité affiche `periodSeconds: 60` ; un test de disponibilité sur `/v1/health` ; une
règle `$SERVICE-request-volume`. *Vérifié sur `App_CloudRun` ; non rejoué sur ntfy.*

#### Points de vigilance {#watch-out-for-9}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin.
- `min_instance_count = 0` supprime le test de disponibilité : un test ciblant un service à mise à l'échelle à zéro
  signalera soit qu'il est arrêté pendant qu'il dort, soit le maintiendra actif.
- Les abonnés maintiennent des flux longue durée ; les alertes de latence des requêtes sur ntfy mesurent la durée des flux,
  pas un ralentissement.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/v1/health" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/v1/health"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3
}
```

---

### Lab 15 — Accès et réseau (Groupe 15) {#lab-15--access--networking-group-15}

> **Objectif :** contrôler qui peut accéder au service et comment il communique vers l'extérieur, et interpréter correctement les erreurs 404 de Cloud Run.

**Vous allez :** épingler le réseau par son nom · restreindre le trafic entrant (ingress) à l'interne et observer l'erreur 404 associée · acheminer tout le trafic sortant (egress) via le VPC · comprendre les trois formes d'erreurs 404.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `network_name` | `""` | Oui | VPC à rattacher ; vide = découvrir le réseau `Services_GCP`. |

#### Étape 1 — Configurer {#step-1--configure-13}

Recherchez le réseau utilisé actuellement par le service, puis épinglez-le explicitement et restreignez le trafic entrant :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -A3 network-interfaces
```

```hcl
network_name       = "<services-gcp-network>"    # the network shown above, e.g. vpc-network-<tenant-prefix>
ingress_settings   = "internal"                  # Group 5: no direct internet access
vpc_egress_setting = "ALL_TRAFFIC"               # Group 5: all outbound traffic through the VPC
```

Sur le formulaire de ntfy, seule `network_name` appartient à ce groupe ; les champs d'entrée et de sortie font partie du Groupe 5
(Lab 5).

#### Étape 2 — Appliquer {#step-2--apply-13}

**Apply**. Met à jour le trafic entrant du service et crée une nouvelle révision pour la modification du trafic sortant et du réseau (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "ingress|vpc-access-egress|network-interfaces" -A2
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/v1/health"     # expect 404
curl -s "$SERVICE_URL/v1/health" | grep -o "<title>[^<]*</title>"     # expect <title>404 Page not found</title>
```

Trois erreurs 404 différentes se présentent comme une « 404 sans logs de conteneur » — leur titre permet de les distinguer :

| Titre | Signification | Correctif |
|---|---|---|
| `404 Not Found` (la page de l'application) | Le chemin n'existe pas dans l'application | Utilisez un chemin valide |
| `Error 404 (Not Found)!!1` (la page de Google) | Absence de `run.invoker` pour l'appelant, ou chemin géré par le frontal (`/healthz`) | Vérifiez `gcloud run services get-iam-policy` ; évitez `/healthz` depuis l'extérieur |
| `404 Page not found` | Le trafic entrant a rejeté la requête (interne uniquement) | Effectuez l'appel depuis l'intérieur du VPC ou assouplissez `ingress_settings` |

*Vérifié sur `App_CloudRun` ; non rejoué sur ntfy.*

#### Pour aller plus loin {#explore-further-8}

- Avec le trafic entrant `internal`, un job cron du Lab 13 publiant vers `$SERVICE_URL/$TOPIC` ne réussit que depuis l'intérieur du VPC avec le trafic sortant `ALL_TRAFFIC` ; votre poste de travail recevra une erreur 404.
- Le trafic sortant n'affecte que les appels sortants de ntfy (web push, transfert amont) ; les clients distants ne voient aucune différence.

#### Points de vigilance {#watch-out-for-10}

- `PRIVATE_RANGES_ONLY` envoie les appels vers des adresses *publiques* — y compris l'URL `run.app` d'un autre service — directement sur internet, en dehors du VPC. Les cibles internes uniquement les rejettent alors (Lab 7).
- `ALL_TRAFFIC` modifie l'adresse IP sortante de l'application pour utiliser l'adresse Cloud NAT du VPC.
- Épingler `network_name` sur un réseau autre que `Services_GCP` désactive la découverte du serveur NFS partagé, ce qui importe une fois que le cache est sur NFS (Lab 11).

#### Rétablir {#revert-13}

```hcl
ingress_settings   = "all"
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
network_name       = ""
```

---


---

### Lab 16 — Cache Redis (Groupe 16) {#lab-16--redis-cache-group-16}

> **Objectif :** identifier exactement quelles variables Redis le module injecterait, et constater que ntfy ne les utilise pas.

**Vous allez :** activer Redis et lire les variables injectées · le désactiver à nouveau.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active la configuration de Redis pour l'application en injectant les variables d'environnement REDIS_HOST et REDIS_PORT dans le service Cloud Run. Ntfy ne requiert pas Redis ; laissez à false sauf si vous intégrez une instance Redis externe. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis injecté en tant que variable d'environnement REDIS_HOST. Utilisé uniquement lorsque enable_redis est à true. (ex. : '10.0.0.5') |
| `redis_port` | `"6379"` | Oui | Injecté en tant que `REDIS_PORT`. |

ntfy ne prend pas en charge Redis : son cache repose sur le fichier SQLite. Le module injecte uniquement des variables d'environnement `REDIS_*`
que rien ne lit dans ntfy. `redis_auth` est déclaré dans ce module mais
masqué (Groupe 0) et n'est pas transmis au socle, de sorte que la variante avec mot de passe ne peut pas être testée
ici.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_redis = true
redis_port   = "6379"
```

Si `redis_host` est vide, le socle utilise le serveur NFS partagé comme hôte Redis. Dans un projet
ne disposant d'aucun serveur NFS détectable et avec `enable_nfs = false`, l'apply échoue car il n'y a aucun hôte
de repli.

#### Étape 2 — Appliquer {#step-2--apply-14}

**Apply**. Une nouvelle révision contenant les variables (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "REDIS|NFS_SERVER"
# REDIS_HOST (= NFS_SERVER_IP when redis_host is empty), REDIS_PORT 6379, REDIS_URL redis://…:6379
```

*Vérifié sur `App_CloudRun` ; non rejoué sur ntfy.*

#### Points de vigilance {#watch-out-for-11}

- Activer Redis pour une application qui ne l'utilise pas n'a pas de coût direct mais ajoute une dépendance envers le
  serveur NFS ; laissez-le désactivé sur ntfy.

#### Rétablir {#revert-14}

```hcl
enable_redis = false
```

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit détaillés et demander un périmètre VPC-SC tout en vérifiant honnêtement s'il a bien été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume de Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Yes | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement lorsqu'elles sont vides (ex. : ['10.0.0.0/16']). |
| `vpc_sc_dry_run` | `true` | Yes | Si défini sur true, les violations VPC-SC sont journalisées mais pas bloquées — recommandé pour un déploiement initial. |
| `organization_id` | `""` | Yes | ID de l'organisation GCP pour la stratégie Access Context Manager VPC-SC. Découvert automatiquement depuis le projet lorsqu'il est vide. |
| `enable_audit_logging` | `false` | **No** | Active les Cloud Audit Logs détaillés pour tous les services GCP pris en charge dans le projet. |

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

**Update** (~3 à 5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **bien que vous ayez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement passé, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, pas à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

*Vérifié le `App_CloudRun` ; non réexécuté sur ntfy.*

#### Pour aller plus loin {#explore-further-9}

- Lisez un secret (par exemple le `gcloud secrets versions access latest --secret=lab-api-key --project="$PROJECT"` du Lab 6) et recherchez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-12}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Avec un `admin_ip_ranges` vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-15}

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

2. **Mise à l'échelle (Scale)** — pour ntfy, ne le faites pas : conservez `min_instance_count = max_instance_count = 1` (Lab 4). Le module gère la spécification du service, toute modification de mise à l'échelle s'effectue donc via **Update**, et non par une modification manuelle `gcloud`.

3. **Mettez à jour la version de l'application** avec **Update** (Lab 3). Les tags ntfy commencent par `v` ; `latest` est épinglé à `v2.39.0`. Une nouvelle révision démarre avec un cache vide, sauf si NFS est activé (Lab 11).

4. **Activez le contrôle d'accès** avant une utilisation réelle : ntfy lit sa base de données d'utilisateurs depuis `NTFY_AUTH_FILE` et l'autorisation par défaut depuis `NTFY_AUTH_DEFAULT_ACCESS` (`deny-all` pour un serveur privé). Le fichier d'authentification doit se trouver sur un stockage persistant — sur Cloud Run, cela signifie le partage NFS (Lab 11), par exemple `NTFY_AUTH_FILE = "/var/cache/ntfy/user.db"` (Lab 6). Cloud Run ne disposant pas de terminal interactif (shell) dans l'instance, créez les utilisateurs à l'aide d'un job Cloud Run unique (one-off) qui exécute l'image ntfy avec `mount_nfs = true` et `ntfy user add` (Lab 13). *Comportement propre au produit ntfy, non testé ici.*

5. **Attention aux quotas régionaux.** Ce service héberge une instance et un vCPU complet 24h/24 et 7j/7 par conception. N'utilisez jamais `gcloud run services update --scaling=0`, qui épingle définitivement le service à zéro instance tout en continuant à rapporter `Ready` ; utilisez `min_instance_count = 0` via **Update** si vous devez l'immobiliser (Lab 4).

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — le script de démarrage affiche `Listen`, `Cache` et (lorsqu'il est défini) `BaseURL`, puis le journal propre de ntfy :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux : `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, le nombre d'instances ainsi que l'utilisation du processeur et de la mémoire. La mémoire est cruciale pour ntfy : le cache éphémère réside dans le système de fichiers en mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité) ; un test de disponibilité n'existe que si vous l'avez activé (Lab 14).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

- **Révision non saine / le service ne répond pas :** lisez les journaux de la dernière révision. Un `container_port` erroné, un `NTFY_LISTEN_HTTP` surchargé ou un chemin de sonde autre que `/v1/health` empêchent la révision de devenir prête (ready) tandis que le trafic reste sur la précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreur 404 sans journaux de conteneur :** lisez le titre de la page (Lab 15) — erreur 404 de ntfy, erreur 404 de Google (absence de `run.invoker` ou chemin géré par le frontal comme `/healthz`), ou erreur 404 d'entrée (ingress) (`404 Page not
  found`). Vérifiez d'abord `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers`.
- **Les messages disparaissent après un déploiement ou une période d'inactivité :** le cache est éphémère (comportement par défaut) ou l'instance a été supprimée (reaped) (`min_instance_count = 0`). Placez-le sur NFS (Lab 11).
- **Un abonné manque des messages :** plusieurs instances ou révisions sont en cours de service (Lab 4). Vérifiez `maxScale` et `traffic_split`.
- **Le journal de démarrage indique `WARN: cache dir … is not writable … falling back to /tmp/ntfy` :** le montage NFS n'a pas les droits d'écriture ; le cache a basculé vers l'emplacement éphémère `/tmp`. Vérifiez le volume et le chemin de montage.
- **Erreur 429 Too Many Requests provenant de ntfy avec peu de trafic :** chaque client peut compter comme un visiteur unique (Lab 6, *Watch out for*).
- **Les scripts ou les téléphones reçoivent une erreur 403 / une page de connexion Google :** IAP est activé (Lab 5).
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes après l'apply (Lab 10).
- **Le plan échoue sur IAP, la barrière (fence), l'importation d'une sauvegarde, une base SQL personnalisée, la rotation ou le proxy Cloud SQL :** lisez le message — ces protections se déclenchent avant toute modification (Labs 2, 4, 5, 7, 9, 12).
- **Échec du build de l'image :** consultez **Cloud Build → History** ; le service conserve son image précédente.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid :** le quota de processeur Cloud Run régional est saturé par les services permanents ; réduisez la taille des autres et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : le service Cloud Run,
les secrets créés par les labs via le module, les buckets GCS, les jobs Cloud Run, l'équilibreur de charge
du Lab 10, le dossier du déploiement sur le partage NFS (avec le cache, si le Lab 11 est
activé) et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser des éléments que le module ne possède pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 6 | Secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 5 | La marque OAuth / écran de consentement | ne peut pas être supprimé ; sans effet |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | Attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou supprimer intentionnellement |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartenant à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP libère encore les réservations IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete** (Supprimer).

---

### Remarques spécifiques à ntfy pour les tâches 3 à 6 {#ntfy-specific-notes-for-tasks-36}

- **Le cache est la donnée.** Chaque message géré par ntfy se trouve dans `/var/cache/ntfy/cache.db` : en mémoire
  sur le socle, sur le partage NFS avec le Lab 11.
- **ntfy est ouvert par défaut.** Toute personne disposant de l'URL et d'un nom de topic peut publier et s'abonner
  jusqu'à ce que vous configuriez le contrôle d'accès (Tâche 3, étape 4).
- **Une seule instance** (Lab 4).
- **Chemin de santé.** `/v1/health` répond à `{"healthy":true}` sans identifiants ; utilisez-le pour les sondes
  et les tests de disponibilité, jamais `/healthz`.
- **La région est fixe.** `region` ne peut pas être mis à jour en toute sécurité ; le modifier remplace le service.

## Annexe — Variables de câblage de plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Sécurité de mise à jour | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'UI. Ne pas modifier sauf si vous personnalisez le module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. Affichée dans l'UI de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Répertorie les autres modules de plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Carte explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette carte (et non module_services, qui est une liste lisible par l'homme pour l'UI de confirmation de déploiement) pour décider quels basculeurs create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent fidèlement (1:1) les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester false pour le chemin de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Répertorie les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | voir `40` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. |
| `require_credit_purchases` | voir `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si true, les utilisateurs doivent disposer de crédits suffisants pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur true pour qu'il soit répertorié publiquement dans le catalogue ; false le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources préalables intégrées. |
| `shared_users` | voir `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | voir `[]` | **Non** | Liste des utilisateurs chargés de fournir un support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | voir `""` | Oui | E-mail du compte de service à emprunter lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par exemple, 'deployer@my-project.iam.gserviceaccount.com') |
| `max_revisions_to_retain` | voir `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Définissez sur 0 pour désactiver le nettoyage. Non référencé — la configuration de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | voir `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Non référencé — la configuration de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `additional_containers` | voir `[]` | Oui | Conteneurs SIDECAR dans le pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service de Cloud Run ne peut pas transporter, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (d'entrée) démarre après chaque sidecar dont le paramètre startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `container_resources` | voir `variables.tf` | Oui | Limites de processeur/mémoire (optionnel `cpu_request`, `mem_request`). |
| `job_execution_wait_timeout` | voir `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'abandonner. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se bloquer jusqu'au délai d'expiration externe du build. Définissez-le au moins sur le produit des temps d'attente de la tâche du job (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | voir `{}` | Oui | ID de secret Secret Manager auxquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks post-installation écrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `prereq_subnet_cidr_override` | voir `""` | **Non** | CIDR de sous-réseau principal du VPC **intégré** (en mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, donc ce lab ne le modifie pas. |
| `redis_auth` | voir `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec AUTH activé, définissez ceci sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à l'état. La définition d'une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des labels de coût, et exécuter ntfy sous son propre compte de service au lieu de celui partagé par le locataire |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision qu'elle produit |
| Lab 4 — Exécution et passage à l'échelle | Dimensionner le CPU et la mémoire, comprendre pourquoi ntfy conserve une révision toujours active (always-on) et quel est l'effet du fractionnement du trafic sur son cache |
| Lab 5 — Ingress, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app`, placer l'authentification Google en amont de ntfy et accorder des rôles supplémentaires au compte de service |
| Lab 6 — Variables d'environnement et secrets | Configurer ntfy à l'aide de variables d'environnement et de Secret Manager, et observer le déplacement d'une valeur en clair nommée comme un identifiant vers un secret |
| Lab 7 — Sauvegarde et maintenance | Constater pourquoi la sauvegarde de base de données n'a rien à sauvegarder, observer le plan refuser une importation et copier à la place le cache de ntfy |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la politique associée ; parcourir le déclencheur GitHub et le pipeline Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Voir le plan refuser du SQL personnalisé sur une application sans base de données, et comprendre les paramètres de découverte NFS dans ce groupe |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer un équilibreur de charge HTTPS global, un WAF et un domaine nip.io ou personnalisé en amont de ntfy |
| Lab 11 — Cloud Storage et NFS | Placer le cache de messages de ntfy sur le partage NFS mutualisé, ajouter un bucket et un point de montage GCS Fuse |
| Lab 12 — Backend de base de données | Confirmer que ntfy n'a pas de base de données, voir le plan refuser la rotation et injecter l'URL du service sous la propre variable de ntfy |
| Lab 13 — Jobs Cron, services additionnels et sidecars | Ajouter des jobs d'initialisation ordonnés, un job planifié qui publie sur un topic et un service compagnon |
| Lab 14 — Observabilité et santé | Ajuster les sondes de vivacité de ntfy, créer un test de disponibilité et une alerte personnalisée |
| Lab 15 — Accès et réseau | Épingler le réseau VPC par nom, restreindre l'ingress et différencier les trois erreurs 404 de Cloud Run |
| Lab 16 — Cache Redis | Lire exactement quelles variables Redis le module injecterait et pourquoi ntfy ne les utilise pas |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé |
