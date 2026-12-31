---
title: "Shlink sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Shlink sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Shlink_CloudRun.md @ ce7fdd13 sha256:4d6475bdd463 -->

# Shlink sur Cloud Run — Guide de lab {#shlink-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Shlink_CloudRun)**

## Vue d'ensemble {#overview}


**Temps estimé :** parcours principal (tâches 1 à 2) environ 30 à 40 minutes, la majeure partie étant consacrée à l'attente du premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 7 à 8 heures.

Shlink est un réducteur d'URL auto-hébergé doté d'une API REST et de statistiques de visites : vous lui fournissez une URL longue, il vous renvoie une URL courte et enregistre chaque visite. Il ne dispose pas d'interface web intégrée — vous le pilotez via l'API REST à l'aide d'une clé API (le client web séparé de Shlink ne fait pas partie de ce module).
Le module **Shlink sur Cloud Run** le déploie sous la forme d'un service unique Cloud Run v2 (gen2) sur le port 8080, adossé à Cloud SQL pour PostgreSQL 15 via la socket Cloud SQL.

Ce que le module ajoute autour de l'image officielle, lu depuis `Shlink_Common` :

- **Un build personnalisé léger.** Cloud Build compile `FROM shlinkio/shlink:<application_version>` (par défaut
  `stable`) avec un petit wrapper de point d'entrée, puis transmet le contrôle au propre
  script `docker-entrypoint.sh` de l'image. Ce script exécute l'installateur de Shlink — qui **crée le schéma de base de données et la première clé API** — avant de démarrer le serveur.
- **Hôte et schéma d'URL courte.** Shlink compose chaque URL courte à partir de `DEFAULT_DOMAIN` et
  `IS_HTTPS_ENABLED` plutôt qu'à partir de la requête. Le wrapper déduit ces deux éléments au démarrage à partir de l'URL du service injectée par la plateforme (`CLOUDRUN_SERVICE_URL`), sauf si vous définissez vous-même `DEFAULT_DOMAIN`.
- **Une clé API dans Secret Manager.** Une clé générée de 32 caractères est stockée en tant que secret
  `…-shlink-initial-api-key` et injectée sous la forme `INITIAL_API_KEY` ; Shlink l'enregistre lors de son premier
  démarrage face à une base de données vide.
- **Un job `db-init`** qui crée l'utilisateur de base de données et la base de données (de manière idempotente) avant le démarrage du service.

Shlink conserve l'ensemble des données — URL courtes, visites, clés API — dans PostgreSQL, ce qui rend le conteneur stateless et permet une mise à l'échelle à zéro (`min = 0`, `max = 3`). Tout le reste — réseau, identité, sécurité et surveillance — provient du socle App_CloudRun.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de gestion de liens de Shlink. Il regroupe plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, notamment en créant une URL courte et en la suivant. Cette étape est réalisée par tout le monde.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Shlink avec les valeurs par défaut, lire sa clé API dans Secret Manager, créer une URL courte et la suivre | 30–40 min | De base (passage à zéro) | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Shlink sous son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Barrière uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage et la description de l'app, reconstruire l'image via `application_version`, et voir ce que cela modifie ou non | 15–20 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur/la mémoire et la plage d'instances, supprimer le démarrage à froid sur la première redirection, et répartir le trafic entre les révisions | 30–40 min | Oui, si vous maintenez une instance chaude | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app`, et comprendre pourquoi une connexion Google en amont d'un réducteur d'URL rompt ses liens courts | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Transmettre les paramètres de Shlink via des variables d'environnement, épingler le domaine d'URL courte et observer le déplacement d'une variable nommée d'après un secret vers Secret Manager | 20 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir quel fichier une restauration lit | 20–30 min | Faible | Un dump de votre choix à restaurer (optionnel) |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de Shlink | 20–30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer Shlink derrière un équilibreur de charge HTTPS global, un WAF et un CDN, et faire en sorte que ses URL courtes utilisent le nouveau nom d'hôte | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un bucket et un point de montage GCS Fuse à une application sans état, et voir pourquoi Shlink n'a besoin ni de l'un ni de l'autre | 20 min | Petit | Options CMEK : un anneau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de Shlink, voir quels paramètres les nomment réellement et exécuter une rotation automatique de mot de passe de bout en bout | 30–40 min | Faible | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Chaîner votre propre job d'initialisation après le job `db-init` du module, et ajouter un job planifié qui appelle l'API de Shlink | 25 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes de Shlink, créer un test de disponibilité (et comprendre pourquoi il nécessite une instance chaude) et ajouter une règle d'alerte personnalisée | 20 min | Petit | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir ce que `enable_redis` injecte, et pourquoi Shlink ne le lit pas | 10 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}


À la fin de ce lab, vous saurez :

- Déployer Shlink depuis la plateforme RAD, récupérer sa clé API et prouver que les URL courtes renvoyées comportent un hôte réel et redirigent correctement.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Expliquer d'où provient le domaine d'URL courte de Shlink et ce qui le modifie.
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
- `curl` et `python3` sur votre station de travail, pour appeler l'API REST de Shlink.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

Le module nomme le service `<application_name><tenant_id><8-character hash>` (par exemple
`shlinkdemo1a2b3c4d`). La tâche 1 définit `SERVICE`, `SERVICE_URL`, `DB_SECRET` et `API_KEY`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérification par relecture de l'objet déployé.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}


1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Shlink (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme build l'image Shlink avec Cloud Build, crée le secret pour l'utilisateur et le mot de passe de la base de données, exécute le job `db-init`, génère le secret de la clé API et démarre le service. Lors de son tout premier démarrage, le programme d'installation de Shlink crée le schéma et enregistre la clé API. Les premiers déploiements prennent environ **15 à 30 minutes**, principalement en raison de Cloud SQL lorsque `Services_GCP` doit le fournir.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~shlink" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   KEY_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~shlink-initial-api-key" --format="value(name.basename())" --limit=1)
   API_KEY=$(gcloud secrets versions access latest --secret="$KEY_SECRET" --project="$PROJECT")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"; echo "Key secret: $KEY_SECRET"
   ```

La configuration de base avec les valeurs par défaut : 1 vCPU / 512 MiB, **passage à zéro** (`min = 0`, `max = 3`), processeur basé sur les requêtes, gen2, trafic public entrant, PostgreSQL 15 via la socket Cloud SQL, aucun bucket monté, pas de NFS, pas de Redis, et un job d'initialisation, `$SERVICE-db-init`.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}


1. Confirmez que le service répond (le premier appel après une période d'inactivité inclut un démarrage à froid) :

   ```bash
   curl -s "$SERVICE_URL/rest/health"; echo        # {"status":"pass","version":"…"}
   ```

2. **Prouvez que le programme d'installation s'est exécuté.** `/rest/health` renvoie 200 même face à une base de données vide, vérifiez donc les journaux du programme d'installation :

   ```bash
   gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" \
     AND (textPayload:\"first API key\" OR textPayload:\"shlink-entrypoint\")" \
     --project="$PROJECT" --limit=10 --format="value(textPayload)"
   ```

   Attendez-vous à voir `shlink-entrypoint: DEFAULT_DOMAIN=<service host> IS_HTTPS_ENABLED=true` et, au tout premier démarrage, `Creating first API key... Success!`.

3. **Premier run : créer une URL courte et la suivre.** Shlink ne possède pas de page de connexion ; la clé API tient lieu d'identifiant.

   ```bash
   curl -s -X POST "$SERVICE_URL/rest/v3/short-urls" \
     -H "X-Api-Key: $API_KEY" -H "Content-Type: application/json" \
     -d '{"longUrl":"https://example.com/","customSlug":"lab1"}' \
     | python3 -c "import json,sys; print(json.load(sys.stdin)['shortUrl'])"
   curl -s -o /dev/null -w "%{http_code} -> %{redirect_url}\n" "$SERVICE_URL/lab1"
   ```

   Attendu : un `shortUrl` de la forme `https://<service>-<project-number>.<region>.run.app/lab1` —
   un hôte réel, et non `https:/lab1` — ainsi qu'une redirection **302** vers `https://example.com/`. L'hôte est l'URL du service injectée par le socle ; sa forme peut différer de `$SERVICE_URL` (Cloud Run attribue à un service deux adresses équivalentes). Les deux permettent d'accéder au même service.

4. **Relisez la visite** — cela prouve que les écritures atteignent PostgreSQL :

   ```bash
   curl -s "$SERVICE_URL/rest/v3/short-urls/lab1/visits" -H "X-Api-Key: $API_KEY" \
     | python3 -c "import json,sys; print(json.load(sys.stdin)['visits']['pagination'])"
   ```

   Attendez-vous à un `totalItems` d'au moins 1. Ces vérifications répètent ce qu'un test précédent a enregistré sur une base de données fraîche (ligne d'installeur, `shortUrl` hébergé, 302) ; la relecture des visites ne faisait pas partie de cet enregistrement.

5. **Traitez `API_KEY` comme un mot de passe.** Toute personne le détenant peut créer, modifier et supprimer l'ensemble des URL courtes.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Shlink sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs autorisés à accéder au projet et ajoutés comme destinataires des alertes. |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice-versa. À utiliser pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut casser une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM (deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est actif : quiconque déploie l'application et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "links" } # lowercase keys/values
dedicated_service_account_id = "shlink-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: shlink-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~shlink-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Shlink still works under the new identity (DB and API-key secrets, Cloud SQL reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/rest/health"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$KEY_SECRET" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte chaque job et le service ; effectuez cette opération pendant une période creuse. Le vider remet Shlink sur le compte partagé.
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

> **Objectif :** modifier le nom de Shlink dans la plateforme, reconstruire son image via `application_version` et voir exactement ce que cela contrôle.

**Vous allez :** définir le nom d'affichage et la description · modifier `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · consulter la version de Shlink réellement exécutée.
**Durée :** 15 à 20 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"shlink"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit être en minuscules et sans espaces (par ex. « shlink »). |
| `display_name` | `"Shlink"` | Oui | Nom lisible de l'application affiché dans l'interface de la plateforme (par ex. « Shlink »). |
| `description` | voir `variables.tf` | Oui | Brève description de l'application (par ex. « Raccourcisseur d'URL auto-hébergé Shlink »). |
| `application_version` | `"stable"` | Oui | Tag de version appliqué à l'image conteneur. À incrémenter pour déclencher la construction d'une nouvelle image (par ex. « stable », « 4.4.0 »). |
| `admin_username` | `"shlink"` | Oui | Non utilisé par Shlink (Shlink utilise des clés d'API et non des comptes d'utilisateurs administrateurs). Conservé pour assurer la parité de l'interface du wrapper. |

Ce que le code fait avec chacun :

- `display_name` et `description` atteignent le socle par le biais de la configuration partagée : la description est inscrite sur le service Cloud Run et le nom d'affichage étiquette le tableau de bord de surveillance.
- `application_version` **choisit la version de Shlink**. C'est le tag de l'image `shlinkio/shlink`
  dont part le build, ainsi que le tag de l'image construite ; le modifier déclenche un nouveau Cloud
  Build. Un tag qui n'existe pas fait échouer le build, et le site en cours d'exécution reste tel quel.
  Le passage à une version plus récente peut mettre à niveau la base de données, ce qui est irréversible sans sauvegarde. La valeur
  par défaut, `stable`, est un tag mobile : un nouveau build sur ce tag peut apporter une version plus récente.
- `admin_username` est transmis à la configuration partagée et n'est utilisé nulle part ; Shlink n'a pas de compte administrateur. Il est inerte.

Ce lab utilise `5.2.1`, un tag fixe qui correspondait à la même image que `stable` au moment de la rédaction de ce guide. `stable` évolue, vérifiez donc ce que vous exécutez actuellement (`curl -s "$SERVICE_URL/rest/health"`). S'il est plus récent que 5.2.1, utilisez ce numéro à la place : ne passez pas à une version plus ancienne. Effectuez d'abord une sauvegarde (Lab 7).

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "Shlink (lab)"
description         = "Shlink URL shortener — lab walkthrough"
application_version = "5.2.1"     # was "stable" — forces a rebuild
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. Le changement de version exécute Cloud Build (~3–5 min) et crée une nouvelle révision ; les champs de nom mettent à jour le service sur place. Rien n'est détruit et vos URL courtes ne sont pas touchées — elles résident dans PostgreSQL.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # …/shlink:5.2.1 (or its digest)
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description
curl -s "$SERVICE_URL/rest/health"; echo        # the Shlink version actually running
```

Attendu : le tag de l'image est `5.2.1`, une nouvelle révision dessert 100 % du trafic, la description est la vôtre et `/rest/health` indique la version `5.2.1`. Les builds personnalisés et les révisions déclenchées par une version sont vérifiés sur App_CloudRun et ne sont pas réexécutés sur ce module.

#### Pour aller plus loin {#explore-further-1}

- Un test précédent a enregistré qu'une reconstruction sous un tag **inchangé** n'atteignait pas d'elle-même le service en cours d'exécution (Terraform signalait un succès tandis que l'ancienne révision continuait de servir). Après une reconstruction, confirmez toujours qu'une nouvelle révision existe, comme ci-dessus.

#### Points de vigilance {#watch-out-for-1}

- **Une version plus récente peut mettre à niveau votre base de données.** Shlink exécute ses migrations au démarrage. Une mise à niveau ne peut pas être annulée sans sauvegarde.
- **`stable` évolue.** Une reconstruction sur ce tag peut apporter une version plus récente. Définissez un tag fixe pour rester sur une version spécifique.
- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans chaque nom de ressource ; une modification crée un service, une base de données et des secrets flambant neufs, et laisse les anciens orphelins ou les détruit. Le secret de la clé d'API porte également le nom de `application_name`.

#### Rétablir {#revert-1}

Restaurez `display_name = "Shlink"`, la description par défaut et `application_version = "stable"` (un autre build ; si `stable` a évolué, cela apporte la version la plus récente).

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner Shlink, déterminer si sa première redirection après une période d'inactivité risque d'être lente, et déployer en toute sécurité grâce au découpage du trafic.

**Vous allez :** redimensionner le processeur/la mémoire et la plage d'instances · maintenir une instance active pour observer l'impact sur les coûts · étiqueter et répartir le trafic entre les révisions.
**Durée :** 30 à 40 min · **Coût :** aucun avec les valeurs par défaut ; une instance maintenue active en permanence est facturée en continu · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer le conteneur Shlink. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur en millicores. (par ex. « 1000m », « 2000m ») |
| `memory_limit` | `"512Mi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur (par ex. « 512Mi », « 1Gi »). |
| `min_instance_count` | `0` | Yes | Nombre minimal d'instances de conteneur Cloud Run à maintenir en éveil à tout moment. Valeur par défaut à 0 (scale-to-zero) : Shlink est sans état (requête/réponse, redirections de liens courts + API REST), il ne coûte donc rien lorsqu'il est inactif ; le compromis est un démarrage à froid d'environ 5 à 15 s lors de la première redirection ou du premier appel d'API après une période d'inactivité. Définissez-le à 1 pour éliminer ce démarrage à froid pour les liens sensibles à la latence. (ex. : 0) |
| `cpu_always_allocated` | `false` | Oui | Conserver le processeur entre les requêtes (facturation basée sur les instances). Nécessaire pour le travail effectué par l'application sans requête : planificateurs, workers de file d'attente, jobs programmés. Valeur par défaut `false` : processeur uniquement pendant le traitement d'une requête, ce qui coûte moins cher. |
| `max_instance_count` | `3` | Yes | Nombre maximal d'instances de conteneur Cloud Run. (ex. : 3) |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez « gen2 » (recommandé). |
| `timeout_seconds` | `300` | Oui | Durée maximale d'une requête en secondes avant que Cloud Run ne renvoie une erreur 504. Plage valide : 0 à 3600. (par ex. 300) |
| `enable_cloudsql_volume` | `true` | Oui | Intègre un proxy d'authentification Cloud SQL sous forme de sidecar pour des connexions sécurisées par socket Unix à Cloud SQL PostgreSQL. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées à la ressource de service Cloud Run. |
| `container_port` | `8080` | Yes | Port TCP sur lequel le conteneur Shlink écoute. Shlink utilise par défaut le port 8080. (ex. : 8080) |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin à l'intérieur du conteneur où le socket Unix du proxy d'authentification Cloud SQL est monté. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par Cloud Run. Utilisez « http1 » ou « h2c ». |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `traffic_split` | `[]` | Oui | Répartition du trafic entre les révisions Cloud Run pour les déploiements canary ou bleu-vert. La somme de toutes les entrées doit être égale à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. |

Le raisonnement propre au module, issu de la description `min_instance_count` : Shlink n'effectue des tâches qu'au sein des requêtes (redirections et appels d'API), il se met donc à l'échelle zéro et ne coûte rien lorsqu'il est inactif ; le prix à payer est un démarrage à froid de plusieurs secondes lors de la première redirection après une période d'accalmie. Ce wrapper ne propose pas de `cpu_always_allocated`, et Shlink ne possède pas de boucle en arrière-plan qui en aurait besoin.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "1Gi"
min_instance_count  = 1        # no cold start on the first redirect
max_instance_count  = 3
service_labels      = { tier = "links" }
service_annotations = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et à **une nouvelle révision**. Environ 2 à 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|tier:|lab/owner"
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/lab1"    # 302, no cold start
```

Attendu : `memory: 1Gi`, `minScale: '1'`, `maxScale: '3'`, votre libellé et annotation, ainsi qu'un code 302 rapide même après une période d'inactivité du service. Les paramètres de redimensionnement et de mise à l'échelle sont vérifiés sur Odoo_CloudRun ; la latence n'a pas été mesurée sur Shlink.

#### Pour aller plus loin {#explore-further-2}

- **Fractionnement du trafic / canary.** Listez les révisions, puis envoyez 10 % du trafic vers la plus récente et conservez 90 % sur la précédente :

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"`. Les deux révisions partagent la base de données, de sorte que les liens courts créés via l'une ou l'autre sont visibles par les deux.
- Essayez `min_instance_count = 4` avec `max_instance_count = 3` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- La documentation de Shlink recommande un service Redis partagé pour les verrous et la mise en cache lorsque plusieurs instances s'exécutent ; ce module n'en intègre pas (Lab 21). À `max_instance_count = 3`, cela n'a pas posé de problème, mais le système n'a pas non plus fait l'objet de tests de charge.
- `min_instance_count = 1` est la condition préalable à un test de disponibilité (Lab 14) — et cela coûte une instance toujours active.

#### Rétablir {#revert-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "512Mi"
min_instance_count  = 0
max_instance_count  = 3
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` de Shlink, et comprendre l'impact de l'intégration de la connexion Google en amont d'un réducteur de liens sur ses liens.

**Vous allez :** restreindre les entrées (ingress) et observer la réponse 404 distincte · lire (ou appliquer) IAP et découvrir les garde-fous au moment du plan.
**Temps :** 15 min (entrées) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic peuvent atteindre le service Cloud Run. Utilisez 'all', 'internal' ou 'internal-and-cloud-load-balancing'. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est routé via le réseau VPC. Utilisez 'ALL_TRAFFIC' ou 'PRIVATE_RANGES_ONLY'. |
| `enable_iap` | `false` | **Non** | Active l'Identity-Aware Proxy pour exiger une authentification par identité Google. Lorsqu'il est activé, configurez iap_authorized_users et iap_authorized_groups. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs autorisés à accéder via IAP. Utilisez le format 'user:email@example.com'. |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder via IAP. Utilisez le format 'group:name@example.com'. |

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
curl -s "$SERVICE_URL/rest/health" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/rest/health` renvoie un code 200. Le comportement des entrées (ingress) et d'IAP est vérifié sur Odoo_CloudRun.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/lab1"` renvoie désormais un code **403** au lieu d'un 302. Seuls les utilisateurs connectés et autorisés peuvent suivre un lien court — ce qui convient pour un service de liens internes, mais est inutile pour des liens publics. Les clients de l'API utilisant `X-Api-Key` sont également bloqués, car IAP se place en amont de la vérification de clé propre à Shlink.
- **Garde-fous, sans marque :** configurez `enable_iap = true` sans utilisateurs, ou dans un projet sans écran de consentement. Le plan échoue avant toute modification.

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais ont des significations différentes : `404 Page not found` = entrée (ingress) interne ; la page `Error 404 (Not Found)!!1` de Google = autorisation d'appel manquante ; le JSON 404 de Shlink = un slug ou un chemin inconnu.
- Avec les entrées internes (internal ingress), les liens courts cessent de fonctionner pour toutes les personnes situées en dehors du VPC.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.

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

> **Objectif :** configurer Shlink via des variables d'environnement, fixer le domaine utilisé par ses liens courts, et observer le module empêcher que des valeurs ressemblant à des identifiants n'apparaissent en texte clair.

**Vous allez :** définir des options Shlink sous forme de variables d'environnement · référencer un secret Secret Manager existant · observer la conversion automatique d'une variable au nom d'identifiant en secret.
**Temps :** 20 min · **Coût :** négligeable (un ou deux secrets) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement en texte clair injectées dans la révision Cloud Run. À utiliser pour la configuration Shlink non sensible (par ex. DEFAULT_DOMAIN, GEOLITE_LICENSE_KEY). Pour les valeurs sensibles, utilisez secret_environment_variables à la place. |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association du nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création d'un secret avant de continuer. Permet à la réplication Secret Manager de se terminer. (ex. : 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager. Définissez à null pour désactiver. (ex. : '2592000s' pour 30 jours) |

`environment_variables` est fusionné par-dessus les configurations `DB_DRIVER = postgres` et `DB_PORT = 5432` propres au module. Deux variables Shlink importent particulièrement ici :

- `DEFAULT_DOMAIN` — si vous la définissez, le wrapper du point d'entrée la laisse intacte et tous les liens courts l'utilisent. Si vous la laissez vide, le wrapper utilise l'hôte `run.app` du service.
- `IS_HTTPS_ENABLED` — dérivé du schéma de l'URL du service sauf si vous le définissez ; `true` sur Cloud Run.

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que vous allez référencer (épinglé à votre région, ce qui est requis pour les projets gérés par RAD) :

```bash
printf 'lab-secret-value' | gcloud secrets create shlink-lab-marker --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  TIMEZONE          = "UTC"
  SMTP_PASSWORD     = "not-a-real-password"   # credential-named: will be moved to Secret Manager
}
secret_environment_variables            = { SHLINK_LAB_SECRET = "shlink-lab-marker" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Attendez-vous à la création d'un nouveau secret (pour `SMTP_PASSWORD`), à l'attribution de rôles IAM sur les secrets et à une nouvelle révision. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (TIMEZONE|DB_DRIVER|SHLINK_LAB_SECRET|SMTP_PASSWORD|INITIAL_API_KEY)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-smtp-password"
```

Attendu : `TIMEZONE` et `DB_DRIVER` affichent des lignes `value:` en clair ; `SHLINK_LAB_SECRET`, `SMTP_PASSWORD` et `INITIAL_API_KEY` comportent des blocs `secretKeyRef` (pas de texte en clair) ; un secret pour `SMTP_PASSWORD` existe. Vérifié sur App_CloudRun et Odoo_CloudRun.

#### Pour aller plus loin {#explore-further-4}

- **Fixer le domaine des liens courts.** Si l'un de vos domaines pointe déjà vers ce service (Lab 10), définissez `DEFAULT_DOMAIN = "s.<your-domain>"` ici et relancez un apply ; la ligne de journal de démarrage `shlink-entrypoint: DEFAULT_DOMAIN=…` affiche votre valeur, et les liens courts (nouveaux et existants) sont renvoyés avec celle-ci (Shlink compose l'URL au moment de sa lecture). Non mesuré sur ce module.
- **Géolocalisation des visites.** Shlink résout l'emplacement des visiteurs à l'aide d'une base de données GeoLite lorsqu'on lui fournit une `GEOLITE_LICENSE_KEY` ; placez cette clé dans `secret_environment_variables` et non dans les variables d'environnement en clair. Non exercé ici.

#### Points de vigilance {#watch-out-for-4}

- Les secrets sont lus au démarrage d'une instance. Une nouvelle version d'un secret référencé n'est prise en compte par Shlink qu'au niveau de l'instance ou de la révision suivante.
- `INITIAL_API_KEY` n'est utilisé que sur une base de données vide. Effectuer une rotation de son secret ultérieurement ne modifie pas la clé déjà enregistrée par Shlink ; créez et révoquez plutôt les clés via Shlink.
- Dans un projet géré par RAD, les secrets doivent être épinglés à la région de déploiement ; un secret avec réplication automatique (globale) est refusé par la politique d'emplacement.

#### Rétablir {#revert-4}

```hcl
environment_variables                   = {}
secret_environment_variables            = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

Supprimez ensuite le secret que vous avez créé : `gcloud secrets delete shlink-lab-marker --project="$PROJECT" --quiet`.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes de base de données, en effectuer une à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier le planning et la durée de rétention des sauvegardes · exécuter une sauvegarde à la demande et trouver le fichier · voir quel fichier une restauration lit réellement.
**Durée :** 20 à 30 min · **Coût :** faible (stockage Cloud Storage) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour la sauvegarde automatisée de la base de données. Laisser vide pour désactiver (ex. '0 2 * * *'). |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket GCS de sauvegarde (ex. 7). |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de base de données unique lors du déploiement. Configurez backup_source, backup_file et backup_format avant d'activer. |
| `backup_source` | `"gcs"` | **Non** | Source de l'import de sauvegarde. Utilisez 'gcs' ou 'gdrive'. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde (ex. 'sql', 'gz', 'tar'). |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'import. Utilisé uniquement lorsque enable_backup_import est à true (ex. : 'backup.sql', '2024-01-15-dump.sql.gz'). |

L'importation du socle lit `backup_file`, un nom de fichier simple situé dans le bucket de sauvegardes du module. Rien n'y prépare de fichier pour Shlink, vous devez donc d'abord importer votre dump sous ce nom. Pour Shlink, la base de données représente l'intégralité des données : URLs courtes, visites, clés API.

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
- **Restauration (lue à partir du code, non exécutée sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site contenant des données, l'importation s'arrête et ne modifie rien. Par conséquent, effectuez un second déploiement avec d'autres `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom de fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis configurez `enable_backup_import = false`. Shlink applique toutes les migrations plus récentes lors de son prochain démarrage.

#### Points de vigilance {#watch-out-for-5}

- Une base de données restaurée apporte ses propres clés API avec elle ; la clé présente dans le secret de ce déploiement ne fonctionne que si elle en fait partie.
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
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build qui lance automatiquement un build lors d'un push sur GitHub. Nécessite github_repository_url et le token. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub pour la CI/CD (ex. 'https://github.com/my-org/my-repo'). |
| `github_token` | `""` | Oui | Personal Access Token GitHub pour l'authentification Cloud Build. Requis lorsque enable_cicd_trigger est défini sur true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build, en alternative à un PAT. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule la CI/CD vers un pipeline Cloud Deploy géré avec des étapes de promotion. Nécessite enable_cicd_trigger = true. |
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

- **Barrière de sécurité.** Soumettez `enable_cloud_deploy = true` sans `enable_cicd_trigger` : le plan échoue avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, configurez `enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services d'étape `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière (rollbacks) compris.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs, de sorte que le Shlink de chaque étape dispose de ses propres URLs courtes et de sa propre URL d'étape en tant que `DEFAULT_DOMAIN`.
- Vérifié sur App_CloudRun (relecture de Binary Authorization et règle de sécurité Cloud Deploy au moment du plan) ; les chemins GitHub et Cloud Deploy nécessitent une configuration externe et relèvent du *code uniquement* pour ce module.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false` et `enable_cloud_deploy = false` si vous les avez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objective:** run your own ordered SQL scripts against Shlink's database as part of a
> deployment.

**Vous ferez :** la mise en scène de deux scripts interdépendants dans un bucket · leur exécution via le job du module · la preuve de leur exécution dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket pour vos fichiers `.sql` ; ce lab utilise le bucket de sauvegardes du module, `gcs-$SERVICE-backups`.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL. Requis lorsque enable_custom_sql_scripts a la valeur true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL en tant qu'utilisateur racine de la base de données. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une VM GCE NFS intégrée (inline) lorsqu'aucun serveur existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

`nfs_instance_name` et `nfs_instance_base_name` appartiennent à ce groupe mais ne concernent pas SQL : ils déterminent quel serveur NFS partagé le module doit monter, et n'interviennent qu'avec `enable_nfs = true` (Lab 11). Laissez-les vides.

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, de sorte qu'un ordre erroné entraîne un échec manifeste. Utilisez un nom de table qui n'appartient pas à Shlink :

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

- **Ne modifiez pas les tables internes de Shlink** avec du SQL personnalisé ; Shlink migre son schéma au démarrage, et une modification manuelle peut compromettre la migration suivante.
- Chaque `.sql` situé sous le préfixe s'exécute à chaque apply où le job est exécuté — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec les privilèges globaux de l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; effectuez l'apply. Supprimez les fichiers préparés : `gcloud storage rm "gs://gcs-$SERVICE-backups/sqlscripts/**"`. Supprimez `lab_order` dans Cloud SQL Studio si vous le souhaitez.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Shlink derrière un équilibreur de charge HTTPS mondial doté d'un pare-feu d'application Web, d'un CDN optionnel et d'un nom d'hôte avec un certificat géré — tout en maintenant ses URLs courtes pointant vers un emplacement opérationnel.

**Vous allez :** activer Cloud Armor (qui crée le load balancer et bascule le trafic entrant) · atteindre
Shlink sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · pointer
le domaine d'URL courte de Shlink vers le nouveau nom d'hôte.
**Durée :** 30–45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert
globale, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration
externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_domains` | `[]` | Oui | Noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Le DNS doit pointer vers l'IP de l'équilibreur de charge avant que les certificats ne puissent être provisionnés. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définissez sur 0 pour désactiver la suppression basée sur l'âge. (ex. : 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `enable_cloud_armor` | `false` | **Non** | Active le WAF Cloud Armor placé devant un équilibreur de charge HTTPS mondial. Lorsqu'il est activé, configurez application_domains. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR IP autorisées pour l'accès administratif. |

Les trois paramètres de rétention des images sont décrits comme nettoyant les anciennes images ; ils ne peuvent pas purger le
dépôt Artifact Registry **partagé** que possède `Services_GCP`.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = false                 # see Watch out for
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

# Shlink through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/rest/health"                                  # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/lab1"                                         # 302
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/rest/health?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/rest/health"                                     # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, les règles incluent votre plage d'administration,
les règles WAF préconfigurées et un bannissement basé sur le débit, et l'URL de sonde renvoie **403**. Le load
balancer, le WAF et le certificat nip.io sont vérifiés sur Odoo_CloudRun ; rien ici n'a été mesuré
sur Shlink.

**Regardez maintenant une URL courte.** Créez-en une via le load balancer et lisez son `shortUrl` :

```bash
curl -s -X POST "https://$LB_HOST/rest/v3/short-urls" -H "X-Api-Key: $API_KEY" \
  -H "Content-Type: application/json" -d '{"longUrl":"https://example.com/","customSlug":"lab2"}' \
  | python3 -c "import json,sys; print(json.load(sys.stdin)['shortUrl'])"
```

Depuis le code, elle transporte toujours l'**hôte `run.app`** : le wrapper déduit `DEFAULT_DOMAIN` de
`CLOUDRUN_SERVICE_URL`, qui est toujours l'adresse `run.app` — et cette adresse renvoie désormais une 404.
Corrigez cela en configurant vous-même le domaine (Lab 6), puis en relançant un apply :

```hcl
environment_variables = { DEFAULT_DOMAIN = "<LB_HOST value>" }   # or your custom domain
```

Les URLs courtes nouvelles et existantes sont alors renvoyées sur l'hôte du load-balancer. Non mesuré sur ce
module.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `s.<your-domain>` pointant vers `LB_IP`, définissez
  `application_domains = ["s.<your-domain>"]` et `DEFAULT_DOMAIN = "s.<your-domain>"`. Surveillez le
  certificat jusqu'à ce qu'il soit `ACTIVE`.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200 d'ici
  là.
- **Ne mettez pas en cache les redirections.** Avec `enable_cdn = true`, l'edge peut mettre en cache une redirection 302, de sorte que les modifications apportées à la cible
  d'une URL courte et aux compteurs de visites peuvent cesser de refléter la réalité. Vérifiez les en-têtes de cache de Shlink avant
  d'activer le CDN.
- Le WAF inspecte également les corps de requêtes. Les URL longues contenant des chaînes de requête qui ressemblent à du SQL ou
  à du script peuvent être refusées avec une 403 lorsque vous les créez ; lisez les journaux de la politique avant d'assouplir une
  règle.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor    = false
enable_cdn            = false
admin_ip_ranges       = []
application_domains   = []
environment_variables = {}      # drop the pinned DEFAULT_DOMAIN
```

Le retour arrière (rollback) supprime le load balancer, la politique, le certificat et l'IP, et remet le trafic entrant sur `all` ;
les URLs courtes retournent sur l'hôte `run.app`. Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter un bucket et un point de montage GCS Fuse à une application sans état (stateless), et voir ce qu'un changement
> de révision conserve et perd.

**Vous allez :** créer un bucket et le monter · écrire un fichier via le point de montage et le lire depuis
Cloud Storage · confirmer que Shlink lui-même n'a besoin de ni l'un ni l'autre.
**Durée :** 20 min · **Coût :** faible · **Prérequis / configuration externe :** les options CMEK créent un trousseau de clés
et des clés KMS ; elles ne sont pas exercées ici.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Liste des buckets GCS à provisionner. Utilisé uniquement lorsque create_cloud_storage est défini sur true. |
| `enable_nfs` | `false` | **Non** | Monte le partage NFS partagé (desservi par la machine virtuelle NFS `Services_GCP`) sur `nfs_mount_path`. Shlink ne l'utilise pas. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs est défini sur true. |
| `gcs_volumes` | `[]` | **Non** | Buckets GCS à monter en tant que volumes de système de fichiers à l'aide de GCS Fuse. Shlink stocke toutes ses données dans PostgreSQL et n'a pas besoin de système de fichiers persistant, ce champ est donc vide par défaut. Nécessite l'environnement d'exécution de 2e génération (gen2). |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée une clé KMS CMEK pour le chiffrement du stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK sur Artifact Registry. |

Shlink conserve toutes ses données dans PostgreSQL. La configuration partagée ne crée aucun bucket et ne monte aucun
volume, `storage_buckets` est vide et `enable_nfs` est désactivé. Tout ce que vous ajoutez ici est pour votre propre
usage ; Shlink n'écrira pas dedans.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [{ name_suffix = "exports" }]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry with the same name
  { name = "exports", bucket_name = "", mount_path = "/mnt/exports", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-exports` et déploie une nouvelle révision avec le point de montage. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"           # gcs-$SERVICE-exports at /mnt/exports, plus /cloudsql
echo "hello from the lab" > lab.txt && gcloud storage cp lab.txt "gs://gcs-$SERVICE-exports/"
```

Attendu : le bucket existe et est monté sur `/mnt/exports` ; n'importe quelle instance y voit `lab.txt`.
Cloud Run ne dispose pas de terminal (shell) d'accès à une instance en cours d'exécution, lisez donc les fichiers via le bucket et non via le
conteneur. Les points de montage GCS Fuse sont vérifiés sur Odoo_CloudRun.

#### Pour aller plus loin {#explore-further-9}

- `enable_nfs = true` monterait le partage NFS partagé sur `nfs_mount_path` (`/mnt/nfs`). Shlink ne
  l'utilise pas ; ce n'est pas compatible avec les mises à jour, et le plan refuse `execution_environment = "gen1"` avec cette option.
- `manage_storage_kms_iam = true` chiffre les buckets du module avec une clé gérée par le client ; vérifiez
  avec `gcloud storage buckets describe "gs://gcs-$SERVICE-exports" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy`
  vaut true par défaut).

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-exports` et son contenu.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver l'identité de la base de données de Shlink et ses identifiants, et faire pivoter le mot de passe
> automatiquement sans perturber Shlink.

**Vous allez :** confirmer quelles variables nomment réellement la base de données · lire la connexion injectée ·
activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) ·
**Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `db_name` | `"shlink"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL PostgreSQL (par ex. 'shlink'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"shlink"` | Oui | Nom de l'utilisateur de base de données créé pour l'application Shlink (par ex. 'shlink'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Shlink prend en charge PostgreSQL. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16–64 (par exemple, 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours l'ancienne, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de la longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `db_password_env_var_name` | `"DB_PASSWORD"` | Oui | Nom de la variable d'environnement sous laquelle le mot de passe de la base de données est injecté dans le conteneur. Shlink lit directement DB_PASSWORD, cette valeur est donc préconfigurée avec ce nom. Ne la remplacez que si vous devez le modifier. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après la rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run (par exemple, 90). |

Ce qui est actif ici, lu depuis le code :

- `db_name` et `db_user` sont transmis à la configuration partagée, mais **ne nomment rien** : le module socle nomme toujours la base de données et l'utilisateur d'après le service et les injecte sous les noms `DB_NAME` et `DB_USER`, ce qui correspond à ce qu'utilisent Shlink et le job `db-init`.
- `db_password_env_var_name = "DB_PASSWORD"` nomme la variable qui contient déjà le mot de passe, elle n'apporte donc rien.
- `database_type` propose `POSTGRES_15` et `NONE`. Shlink a besoin d'une base de données ; `NONE` ne constitue pas une configuration opérationnelle pour ce service.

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
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/lab1"      # still 302
```

Attendez-vous à `DB_DRIVER = postgres`, `DB_HOST`, au répertoire de sockets `/cloudsql/<project>:<region>:<instance>`, aux éléments préfixés par le client `DB_NAME`/`DB_USER` (et non `shlink`), ainsi qu'à `DB_PASSWORD` en tant que référence secrète ; puis à `=== Rotation complete. … ===`, une nouvelle version `ENABLED` avec la précédente `DISABLED`, le lien court continuant de rediriger. La rotation est vérifiée sur App_CloudRun et Odoo_CloudRun ; elle n'est pas réexécutée sur Shlink. La vérification de la redirection est une lecture en base de données, que `/rest/health` ne suffirait pas à prouver à lui seul.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt les connexions s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager alors que la base de données conserve l'ancien. Pour rétablir la situation, réexécutez le job idempotent `db-init` du module, qui réinitialise le mot de passe de l'utilisateur à partir du secret : `gcloud run jobs execute "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --wait`.
  Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.

#### Rétablir {#revert-10}

```hcl
enable_auto_password_rotation  = false
rotation_propagation_delay_sec = 90
```

Le job de rotation, le répartiteur, le déclencheur et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et périodiques autour de Shlink sans perdre le job `db-init` du module.

**Vous allez :** enchaîner votre propre job après le job intégré `db-init` · ajouter un job nocturne qui appelle l'API de Shlink avec sa clé · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Cloud Run exécutés une seule fois lors du déploiement pour initialiser l'application. Le job db-init par défaut crée la base de données PostgreSQL et l'utilisateur ; Shlink exécute ses migrations de schéma automatiquement au démarrage. |
| `cron_jobs` | `[]` | Yes | Tâches récurrentes planifiées déployées en tant que Cloud Run jobs déclenchés par Cloud Scheduler. |

Le module intègre un job d'initialisation, `db-init` (`postgres:15-alpine` exécutant le `db-init.sh` de `Shlink_Common`), qui crée ou met à jour l'utilisateur et la base de données. Vos propres jobs s'exécutent en parallèle.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # your job, chained after db-init
    name = "lab-marker", description = "Runs after db-init"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab init job ran'; date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "link-count", schedule = "17 3 * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -s -H \"X-Api-Key: $LAB_API_KEY\" \"$CLOUDRUN_SERVICE_URL/rest/v3/short-urls?itemsPerPage=1\""]
  secret_env_vars = { LAB_API_KEY = "<the KEY_SECRET name from Task 1>" }
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

Les jobs Cron reçoivent l'environnement du module socle, qui inclut `CLOUDRUN_SERVICE_URL`.

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-link-count` ainsi que le déclencheur du planificateur, et exécute la chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-link-count-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-link-count-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-link-count\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"          # JSON with pagination.totalItems
```

Résultat attendu : les deux jobs d'initialisation ont réussi, `lab-marker` après `db-init` ; le planificateur est `ENABLED` avec votre cron ; l'exécution manuelle renvoie les logs de la réponse JSON de Shlink. Le chaînage des jobs et la planification par cron sont vérifiés sur Odoo_CloudRun ; ils ne sont pas réexécutés sur Shlink.

#### Pour aller plus loin {#explore-further-10}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- Le script `db-init` enregistre son gestionnaire d'arrêt pour le proxy Cloud SQL avant sa première sortie, afin de s'exécuter proprement dans tous les cas de figure.

#### Points de vigilance {#watch-out-for-11}

- Vos propres jobs s'exécutent aux côtés du job intégré `db-init` ; il n'est pas nécessaire de le répéter. Seul un job nommé explicitement `db-init` remplace le job intégré.
- `script_path` est relatif au répertoire du module, tel qu'indiqué.
- Les jobs d'initialisation exécutent des conteneurs standard avec votre commande ; ils n'exécutent pas le programme d'installation de Shlink.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Le `db-init` du module réapparaît ; vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire les sondes de Shlink, créer un test de disponibilité pertinent et ajouter votre propre règle d'alerte sur métrique.

**Vous allez :** lire les sondes en direct · maintenir une instance active et ajouter un test de disponibilité · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité, plus une instance active en permanence) · **Prérequis :** `support_users` (Lab 2) si vous souhaitez recevoir des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup). Shlink expose /rest/health (sans authentification, HTTP 200). |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité. Utilise /rest/health pour vérifier que Shlink fonctionne. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration d'un test de disponibilité Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

Les deux sondes ciblent `/rest/health`, l'URL de santé non authentifiée de Shlink, et sont actives : elles sont transmises à la révision via la configuration partagée. La sonde de démarrage alloue environ cinq minutes pour un premier démarrage, qui inclut l'installateur de Shlink et les migrations.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1          # Lab 4; an uptime check is created only with a warm instance
uptime_check_config = { enabled = true, path = "/rest/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "shlink-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 1000
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte en cas d'échec (lorsque `support_users` est défini) et votre politique d'alerte. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|path:|periodSeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Résultat attendu : les deux sondes sur `/rest/health` ; un test de disponibilité `$SERVICE-uptime-check` sur `/rest/health` ; une règle `$SERVICE-shlink-request-volume`. Les sondes, les tests de disponibilité et les règles d'alerte sont vérifiés sur Odoo_CloudRun.

#### Pour aller plus loin {#explore-further-11}

- Laissez `min_instance_count = 0` et activez le test de disponibilité : aucun test n'est créé. C'est un choix délibéré — un test sur un service à mise à l'échelle à zéro (scale-to-zero) le déclarera soit indisponible pendant qu'il dort, soit le maintiendra actif en le facturant silencieusement comme une instance en permanence allumée.
- `/rest/health` a renvoyé 200 alors que la base de données de Shlink était vide. Pour un test plus probant, suivez un lien court que vous avez créé à titre de témoin (canary) — `/lab1` renvoie un code 302, et un test de disponibilité s'attend par défaut à un code 2xx, ce qui vous obligera à le configurer en conséquence.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin.
- Chaque requête effectuée par un test sur un lien court est enregistrée comme une visite.

#### Rétablir {#revert-12}

```hcl
min_instance_count  = 0
uptime_check_config = { enabled = false, path = "/rest/health" }
alert_policies      = []
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** découvrir ce que `enable_redis` injecte et pourquoi Shlink ne l'utilise pas dans sa configuration actuelle.

**Vous allez :** lire les paramètres Redis · (éventuellement) activer Redis et lire les variables injectées.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** un point de terminaison Redis, ou la machine virtuelle NFS partagée (qui héberge également Redis) via `enable_nfs = true`.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active Redis. Shlink peut éventuellement utiliser Redis pour la mise en cache et le verrouillage dans les configurations multi-instances ; désactivé par défaut. |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification Redis. Laissez vide si Redis ne nécessite pas d'authentification. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc la construire lui-même en y intégrant le mot de passe. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Requis lorsque enable_redis est à true. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis (par ex. '6379'). |

La description de `enable_redis` indique que Shlink peut utiliser Redis pour la mise en cache et le verrouillage. Shlink lit sa connexion Redis depuis `REDIS_SERVERS` ; le module socle injecte `REDIS_HOST`, `REDIS_PORT` et `REDIS_URL`, mais le module ne mappe aucun d'eux vers `REDIS_SERVERS`. Par conséquent, activer `enable_redis` ajoute des variables que Shlink ignore.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_host   = "<redis-ip>"      # or leave empty with enable_nfs = true to use the NFS VM's Redis
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour** (non sécurisée pour les mises à jour : le formulaire prévient). Une nouvelle révision, environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 REDIS
```

Attendu : `REDIS_HOST`, `REDIS_PORT` et `REDIS_URL`, et aucun `REDIS_SERVERS`. L'injection
Redis du socle est vérifiée sur App_CloudRun.

#### Pour aller plus loin {#explore-further-12}

- Pour donner réellement Redis à Shlink, définissez vous-même `REDIS_SERVERS` dans `environment_variables` (lab 6), selon
  le format indiqué dans la documentation de Shlink. Non exercé sur ce module.

#### Points de vigilance {#watch-out-for-13}

- Avec `enable_redis = true` et sans `redis_host`, l'hôte injecté dépend de la VM NFS ; ce
  wrapper ne dispose d'aucune vérification au plan de configuration pour cette combinaison.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_host   = ""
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
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès au réseau VPC-SC. Découverte automatique si vide. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la stratégie Access Context Manager de VPC-SC. Découverte automatique si vide. |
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

#### Pour aller plus loin {#explore-further-13}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et trouvez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-14}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.
- Un périmètre régit les appels aux API Google, et non les redirections publiques servies par Shlink.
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

2. **Mettez à l'échelle** en modifiant les entrées CPU/mémoire et d'instances et en cliquant sur **Update** — le module
   gère la spécification du service (lab 4).

3. **Mettez à jour Shlink** en configurant une version plus récente dans `application_version` via **Update** ; le
   build démarre à partir de ce tag `shlinkio/shlink`, et Shlink migre sa base de données au démarrage (lab 3).
   Effectuez d'abord une sauvegarde et confirmez qu'une nouvelle révision a été créée.

4. **Gérez les clés d'API.** La clé présente dans le secret `…-shlink-initial-api-key` est la première clé de Shlink. Créez
   et révoquez d'autres clés à l'aide des outils ou de l'API propres à Shlink ; le module ne les gère pas.

5. **Relancez le job de base de données** lorsque les identifiants et la base de données divergent :
   `gcloud run jobs execute "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --wait`.

6. **Effectuez une sauvegarde avant toute modification risquée :**
   `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait`.

7. **N'utilisez jamais `gcloud run services update --scaling=0`** pour réduire les coûts : cette commande fige le service à zéro
   instance de façon permanente alors qu'il s'affiche toujours `Ready`, et tous les liens courts cessent de fonctionner. La
   valeur par défaut `min_instance_count = 0` réduit déjà le nombre d'instances à zéro.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}


1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'Explorateur de logs :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`. La
   ligne `shlink-entrypoint:` à chaque démarrage affiche le domaine des URL courtes utilisé.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et consultez le nombre de requêtes (chaque
   redirection correspond à une requête), la latence (les démarrages à froid apparaissent sous forme de pics après une inactivité), le nombre d'instances et
   l'utilisation du CPU et de la mémoire. Le module crée des règles d'alerte CPU et mémoire lorsque la surveillance est
   configurée (`support_users`, `alert_policies` ou un test de disponibilité).

3. **Les analyses de visites** se trouvent dans Shlink, et non dans Cloud Monitoring : consultez-les avec
   `GET /rest/v3/short-urls/<slug>/visits` (tâche 2).

4. **Piste d'audit** — avec `enable_audit_logging = true` (lab 22), les entrées d'accès aux données pour la clé d'API
   et les secrets de base de données apparaissent sous **Logging → Logs Explorer** avec
   `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}


Des techniques durables pour les modes de défaillance que vous rencontrerez le plus probablement.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses logs.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **`/rest/health` renvoie 200 mais les appels d'API échouent avec `relation "api_keys" does not exist` :** le schéma
  n'a jamais été créé — l'installeur ne s'est pas exécuté. Recherchez `Creating first API key` dans les logs
  (tâche 2) ; un test précédent a rencontré exactement ce cas lorsqu'un point d'entrée a ignoré l'installeur.
- **`shortUrl` n'a pas d'hôte (`https:/<slug>`) ou a un mauvais hôte :** lisez la ligne de log `shlink-entrypoint:`.
  Un mauvais hôte signifie généralement que le service se trouve derrière un équilibreur de charge et que `DEFAULT_DOMAIN` n'a
  pas été épinglé (lab 10).
- **401 / `Invalid API key` :** relisez la clé depuis Secret Manager (tâche 1). Une base de données restaurée à partir
  d'un autre emplacement possède ses propres clés (lab 7).
- **`password authentication failed` :** le secret du mot de passe et la base de données ont divergé — relancez
  `$SERVICE-db-init` (tâche 3).
- **404 sans logs de conteneur :** lisez le titre de la page — une erreur 404 de Google signifie que l'liaison
  d'appel `allUsers` est manquante (`gcloud run services get-iam-policy "$SERVICE" …`) ; `404 Page not found` correspond
  au rejet par l'entrée interne (lab 5). L'erreur 404 renvoyée par Shlink pour un slug inconnu est au format JSON.
- **Échec du build :** consultez l'historique de Cloud Build pour voir le log du build en échec.
- **`Quota exceeded` / 503 sans logs lors d'un démarrage à froid :** le quota CPU Cloud Run pour la région est épuisé ;
  réduisez l'échelle des autres services et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour les pièges
propres à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}


Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la **corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD oublie ainsi le déploiement). La suppression retire le service Cloud Run, la base de données et l'utilisateur Shlink — **ainsi que chaque lien court et chaque visite** —, les secrets du mot de passe et de la clé d'API, les jobs et l'image compilée. Chaque lien court que vous avez partagé cesse de fonctionner. Les ressources appartenant à **Services_GCP** (le VPC, l'instance Cloud SQL partagée, le registre et la VM NFS) sont gérées séparément et ne sont pas supprimées ici. Effectuez d'abord une sauvegarde (lab 7) si vous souhaitez conserver certains éléments.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Secret `shlink-lab-marker` que vous avez créé | `gcloud secrets delete shlink-lab-marker --project="$PROJECT"` |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` | supprimer localement |
| Lab 11 | Fichier local `lab.txt` | supprimer localement |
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
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affiché dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `75` | **Non** | Nombre de crédits de plateforme consommés lorsque ce module est déployé. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde des crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. (par ex., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Modifier cette valeur ne change rien ; elle est conservée pour que les configurations existantes puissent toujours être analysées. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé — n'a aucun effet dans ce module. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Définissez sur 0 pour désactiver le nettoyage. Non référencé — n'a aucun effet dans ce module. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod), ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des services additionnels (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service de Cloud Run ne peut pas transporter, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à l'emplacement nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous la forme `<NAME>_URL` (ou `output_env_var_name`). L'entrée par défaut est interne uniquement. |
| `application_database_name` | `"crappdb"` | Yes | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Yes | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Nom lisible par l'humain pour l'UI de la plateforme et les tableaux de bord. |
| `container_build_config` | see `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, référentiel cible, `base_image` pour le build personnalisé. |
| `container_image` | `""` | Oui | URI de l'image pour `prebuilt` (requis alors — vérification au moment du plan), ou source de mise en miroir. |
| `container_image_source` | `"custom"` | Oui | `custom` compile l'application d'exemple avec Cloud Build ; `prebuilt` déploie `container_image` tel quel. |
| `container_resources` | voir `variables.tf` | Yes | Limites de CPU/mémoire (`cpu_request`, `mem_request` optionnels). |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `health_check_config` | voir `variables.tf` | Yes | Sonde de vivacité ; redémarre le conteneur après `failure_threshold` (3) échecs toutes les `period_seconds` (30) secondes. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend l'exécution d'un job d'initialisation ou de configuration de base de données avant d'abandonner. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai maximal externe du build. Définissez cette valeur au moins sur les durées de timeout du job multipliées par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Définis par les modules d'application dont les hooks de post-installation réécrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lors d'un appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lors d'un appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |
| `startup_probe_config` | voir `variables.tf` | Yes | Porte d'accès avant qu'une instance ne reçoive du trafic. Champs : `type` (HTTP/TCP), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (10). |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajoutez des destinataires d'alertes et des étiquettes de coût, et exécutez Shlink avec son propre compte de service au lieu de celui partagé par le locataire |
| Lab 3 — Identité de l'application | Renommez le nom d'affichage et la description de l'application, reconstruisez l'image via `application_version`, et observez l'impact réel de cette modification |
| Lab 4 — Exécution et mise à échelle | Dimensionnez le processeur, la mémoire et la plage d'instances, supprimez le démarrage à froid sur la première redirection et répartissez le trafic entre les révisions |
| Lab 5 — Ingress, VPC & IAP | Contrôlez qui peut accéder à l'URL `run.app` et découvrez pourquoi une connexion Google placée devant un réducteur d'URL casse ses liens courts |
| Lab 6 — Environment Variables & Secrets | Transmettez les paramètres de Shlink via des variables d'environnement, épinglez le domaine des URL courtes et observez une variable nommée d'après un secret être déplacée vers Secret Manager |
| Lab 7 — Backup & Maintenance | Reprogrammez la sauvegarde de la base de données, lancez-en une à la demande et identifiez le fichier lu par une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Custom Initialisation & SQL | Stockez par étapes des scripts SQL ordonnés dans un bucket et demandez au module de les exécuter sur la base de données de Shlink |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Placez un équilibreur de charge HTTPS global, un WAF et un CDN devant Shlink, et faites en sorte que ses URL courtes utilisent le nouveau nom d'hôte |
| Lab 11 — Cloud Storage & NFS | Ajoutez un bucket et un point de montage GCS Fuse à une application sans état, et comprenez pourquoi Shlink n'a besoin ni de l'un ni de l'autre |
| Lab 12 — Database Backend | Retrouvez la base de données et les identifiants de Shlink, identifiez les paramètres qui les nomment réellement et exécutez une rotation automatique de mot de passe de bout en bout |
| Lab 13 — Jobs & Scheduled Tasks | Enchaînez votre propre job d'initialisation après le `db-init` du module, et ajoutez un job planifié qui appelle l'API de Shlink |
| Lab 14 — Observability & Health | Lisez les sondes de Shlink, créez un test de disponibilité (et apprenez pourquoi il nécessite une instance chaude) et ajoutez une règle d'alerte personnalisée |
| Lab 21 — Redis Cache | Découvrez ce que `enable_redis` injecte et pourquoi Shlink ne le lit pas |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
