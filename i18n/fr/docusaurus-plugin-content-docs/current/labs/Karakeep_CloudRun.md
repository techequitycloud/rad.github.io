---
title: "Karakeep sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Karakeep sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Karakeep_CloudRun.md @ ce7fdd13 sha256:791da822346c -->

# Karakeep sur Cloud Run — Guide de lab {#karakeep-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Karakeep_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (Tâches 1–2) environ 25–35 minutes, dont la majeure partie passée à attendre le premier déploiement ; chaque lab de fonctionnalité 5–40 minutes ; l'ensemble des labs de bout en bout environ 6–7 heures.

Karakeep (anciennement Hoarder) est un gestionnaire de signets auto-hébergé et open source : vous enregistrez des liens, des notes et des images, et il récupère la page, en stocke une copie et rend le tout interrogeable. Le module **Karakeep on Cloud Run** déploie l'image amont pré-construite (`ghcr.io/karakeep-app/karakeep`, mise en miroir dans l'Artifact Registry du projet ; la valeur par défaut `application_version = "latest"` pointe vers la version testée de Karakeep `0.36.0`) en tant que service Cloud Run v2 (gen2, 1 vCPU / 512 MiB, **CPU toujours alloué**) écoutant sur le port **3000**, avec une mise à l'échelle entre zéro et une instance. Il n'y a **pas de base de données Cloud SQL** (`database_type = "NONE"`) : Karakeep conserve son état dans des fichiers **SQLite** (`db.db`, `queue.db`) et ses actifs stockés dans un répertoire de données, et le module monte le partage **NFS** partagé sur `/data` et définit `DATA_DIR = /data` afin que l'état survive à l'instance.

À côté de cela, le module déploie un deuxième service Cloud Run, **`$SERVICE-meilisearch`** (`getmeili/meilisearch:v1.41.0`, trafic entrant interne uniquement), qui fournit la recherche en texte intégral. Son adresse atteint Karakeep en tant que `MEILI_ADDR`, et les deux services lisent une clé générée, `MEILI_MASTER_KEY`. Le module génère également `NEXTAUTH_SECRET` (signature de session) et injecte l'URL du service elle-même sous le nom `NEXTAUTH_URL`. Les deux secrets sont créés dans Secret Manager par la configuration partagée de l'application Karakeep ; tout le reste — réseau, NFS, jobs, sécurité et surveillance — provient du socle App_CloudRun.

> **Deux choses à savoir avant de commencer.**
> - **La recherche peut ne pas fonctionner avec les valeurs par défaut.** Meilisearch n'accepte que le trafic interne, tandis que le trafic sortant de Karakeep vers une adresse `run.app` transite par Internet par défaut (`vpc_egress_setting = "PRIVATE_RANGES_ONLY"`). Le Lab 5 montre la correction (`vpc_egress_setting = "ALL_TRAFFIC"`).
> - **L'index de recherche n'est pas persistant.** Meilisearch n'a pas de volume et passe à zéro instance, son index est donc reconstruit à partir de zéro chaque fois que son instance est remplacée. Vos signets sont en sécurité sur le NFS ; seuls les résultats de recherche sont affectés.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de gestion de favoris de Karakeep. C'est un lab regroupant plusieurs exercices : tout le monde déploie et vérifie une base, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1 à 2).** Déployer un socle de base avec les valeurs par défaut et le vérifier, y compris la connexion. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers le cycle configuration → apply → vérification → exploration → retour arrière. Deux groupes (SQL personnalisé, base de données) n'ont aucune action à effectuer car il n'y a pas de base de données Cloud SQL ; leurs labs expliquent pourquoi et montrent les protections. Le groupe de sauvegarde sauvegarde les fichiers de Karakeep sur le partage NFS au lieu d'une base de données.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

---

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Karakeep avec les valeurs par défaut, se connecter et identifier toutes les ressources créées | 25–35 min | Base | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Karakeep sous son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Cloisonnement uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage et la description de l'application, épingler `application_version` à une version exacte de Karakeep et tracer la nouvelle image et la nouvelle révision | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur et la mémoire, comprendre pourquoi Karakeep a besoin d'une révision active (warm instance) pour ses tâches de fond, et pourquoi une seule révision est la limite maximale | 25–35 min | Faible (uniquement tant qu'une révision est maintenue active) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Rendre la recherche accessible avec un trafic sortant `ALL_TRAFFIC`, contrôler qui peut accéder à l'URL `run.app` et ajouter la connexion Google en amont de Karakeep | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Transmettre à Karakeep ses propres paramètres (tels que son niveau de journalisation), injecter une variable Secret Manager et observer le déplacement d'une variable nommée comme un secret vers Secret Manager | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Découvrir ce que la sauvegarde planifiée archive lorsqu'il n'y a pas de base de données, et apprendre à copier vous-même les données NFS de Karakeep | 15 min | Non | Aucun |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et consulter la politique sur les deux services ; parcourir le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur Karakeep et à quoi servent les champs de nommage NFS | 5 min | Non | Aucun |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS mondial, un WAF et un CDN en amont de Karakeep, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Prouver que les fichiers SQLite de Karakeep résident sur le partage NFS et survivent à une nouvelle révision, et ajouter le montage d'un bucket GCS | 25 min | Faible | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Comprendre la configuration « sans base de données » de Karakeep, relire le seul champ actif (`NEXTAUTH_URL`) et les protections au moment du plan | 10 min | Non | Aucun |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Ajouter des jobs d'initialisation chaînés, un job planifié qui lit le partage NFS et un service compagnon aux côtés du service Meilisearch intégré | 30–40 min | Faible | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes de Karakeep, identifier les variables de sonde actives, et ajouter un test de disponibilité et une alerte personnalisée | 20 min | Faible (nécessite une révision active) | Aucun |
| [Lab 15](#lab-15--access--networking-group-15) | 15 | Épinglage du réseau VPC par son nom au lieu de s'en remettre à la découverte | 10 min | Non | Aucun |
| [Lab 16](#lab-16--redis-cache-group-16) | 16 | Observation de ce que le module injecte lorsque Redis est activé — sur une application qui ne l'utilise pas | 10 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |
| [Lab 99](#lab-99--module-settings-group-99) | 99 | Accorder au compte de service d'exécution un rôle de projet supplémentaire et constater qu'il s'applique à l'ensemble du compte | 10 min | Non | Aucun |

---

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Karakeep depuis la plateforme RAD, se connecter et localiser chaque ressource qu'il provisionne, y compris le service Meilisearch et les deux secrets générés.
- Expliquer où Karakeep conserve son état sur Cloud Run (SQLite sur le partage NFS), pourquoi il doit s'exécuter sous la forme d'une révision unique et ce qu'il advient de son index de recherche.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

---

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
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL` et `PREFIX`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérification par relecture de l'objet déployé.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Karakeep (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme met en miroir l'image de Karakeep dans le registre du projet (aucun build n'est effectué), crée les deux secrets, attache le service au partage NFS partagé et démarre deux services Cloud Run : Karakeep et `…-meilisearch`. Il n'y a pas de base de données ni de job d'initialisation. Les premiers déploiements prennent environ **10 à 20 minutes**. Le serveur NFS doit être en cours d'exécution pour que le montage réussisse ; dans un projet sans Services_GCP, le module socle crée d'abord sa propre machine virtuelle NFS.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~^karakeep AND NOT metadata.name~meilisearch" \
     --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   export PREFIX="${SERVICE#karakeep}"      # tenant prefix, used in the secret names
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "Search: $SERVICE-meilisearch"
   ```

La configuration de base par défaut : 1 vCPU / 512 Mo, **CPU toujours alloué**, `min_instance_count = 1` (un conteneur toujours actif) et `max_instance_count = 1`, v2 (gen2), trafic entrant public, pas de Cloud SQL (`database_type = "NONE"`), le partage NFS monté sur `/data`, pas de Redis, le module complémentaire Meilisearch (trafic entrant interne, 1 vCPU / 512 Mo, mise à l'échelle de 0 à 1), deux secrets Secret Manager (`secret-$PREFIX-karakeep-nextauth-secret`, `secret-$PREFIX-karakeep-meili-master-key`) et un bucket, `gcs-$SERVICE-backups`, que le socle crée systématiquement.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |

---

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Vérifiez que Karakeep répond. Il dispose d'un point de terminaison de santé public, et le chemin racine redirige vers la page de connexion :

   ```bash
   curl -s -w "\n%{http_code}\n" "$SERVICE_URL/api/health"                       # {"status":"ok",...} then 200
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$SERVICE_URL/"      # 307 …/signin
   ```

   *Ces deux réponses ont été mesurées sur la même image de la variante GKE (un test antérieur, le 12/09/2026) ; le test Cloud Run du 15/08/2026 indique que le service est sain sur ses sondes par défaut.* Le service passe à zéro, de sorte que la première requête après une période d'inactivité attend un démarrage à froid.

2. Vérifiez le câblage requis par Karakeep — répertoire de données, URL publique, adresse de recherche et les deux secrets — ainsi que le montage NFS :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.spec.containers[0].env)" \
     | grep -A3 -E "name: (DATA_DIR|NEXTAUTH_URL|MEILI_ADDR|MEILI_MASTER_KEY|NEXTAUTH_SECRET)$"
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']['spec']; \
   print([(m['name'], m['mountPath']) for m in s['containers'][0].get('volumeMounts', [])]); \
   print([v['name'] for v in s.get('volumes', []) if 'nfs' in v])"
   ```

   Attendu : `DATA_DIR = /data` ; `NEXTAUTH_URL` = la propre URL `https://…run.app` du service ; `MEILI_ADDR` = l'URL `https://…run.app` du service Meilisearch ; `MEILI_MASTER_KEY` et `NEXTAUTH_SECRET` en tant que `secretKeyRef`s (aucune valeur dans la description — c'est correct, il ne s'agit pas d'un oubli) ; et un volume NFS monté sur `/data`. *Déduit du code ; ne fait pas partie du rapport de test.*

3. Vérifiez le service de recherche :

   ```bash
   gcloud run services describe "$SERVICE-meilisearch" --project="$PROJECT" --region="$REGION" \
     --format="value(metadata.annotations['run.googleapis.com/ingress'],status.url)"   # internal  https://…
   ```

   Depuis votre ordinateur portable, son URL répond avec l'élément `404 Page not found` à trafic entrant interne (internal-ingress), ce qui est correct. La capacité de Karakeep à l'atteindre dépend du paramètre de trafic sortant (Lab 5).

4. Ouvrez `$SERVICE_URL` dans un navigateur et **connectez-vous** avec l'adresse `admin@example.com` (la saisie `admin_email`) et le mot de passe généré, puis modifiez-le :

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~karakeep.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Les personnes non identifiées ne peuvent pas créer de compte. L'administrateur ajoute des utilisateurs depuis la page d'administration. Enregistrez un signet et patientez une minute pour que Karakeep le récupère.

5. Confirmez que l'état réside sur le partage et non dans le conteneur : les fichiers sont écrits sous `/data` sur NFS, ce qui leur permet de survivre à l'instance. Cloud Run ne permet pas d'ouvrir de shell dans le conteneur ; le Lab 11 lit le partage depuis un job et prouve que les données survivent à une nouvelle révision. *La persistance sur Cloud Run ne faisait pas partie du rapport de test ; sur la variante GKE, `db.db` et `queue.db` sur le partage NFS ont survécu au remplacement d'un pod de dimensions identiques.*

Ce que la configuration de référence a provisionné, en un coup d'œil :

```bash
gcloud run services list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # karakeep… and …-meilisearch
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"       # …-files-export
gcloud secrets list --project="$PROJECT" --filter="name~${PREFIX}-karakeep" --format="value(name.basename())"                          # the two secrets
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"                                      # gcs-…-backups
```

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Karakeep avec son propre compte de service bénéficiant du moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant que destinataires des alertes de surveillance. (par ex., ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. (par exemple, &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice-versa. À utiliser pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut casser une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM (deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est actif : quiconque déploie l'application et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "bookmarks" } # lowercase keys/values
dedicated_service_account_id = "karakeep-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: karakeep-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~karakeep-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Karakeep still starts under the new identity and can read its two secrets
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"   # 200
gcloud secrets get-iam-policy "secret-$PREFIX-karakeep-nextauth-secret" --project="$PROJECT" \
  --format="value(bindings.members)" | tr ';' '\n' | grep karakeep-lab-sa
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du bucket de sauvegardes pour voir l'attribution par bucket :
  `gcloud storage buckets get-iam-policy "gs://gcs-$SERVICE-backups"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne chaque job et le service ; effectuez cette opération pendant une période creuse. Effacer cette valeur ramène Karakeep sur le compte partagé. La nouvelle identité doit être en mesure de lire `NEXTAUTH_SECRET` et `MEILI_MASTER_KEY` ; si ce n'est pas le cas, le démarrage de la révision échoue et le trafic reste sur la précédente. Le partage NFS est monté par la plateforme et non par l'identité, il n'est donc pas affecté.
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

*Compte de service dédié vérifié sur `Odoo_CloudRun` ; la barrière (fence) n'a pas non plus été testée à cet endroit (elle nécessite des rôles au niveau de l'organisation) ; non relancé sur Karakeep.*

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom de l'application et l'associer à une version (release) précise de Karakeep de votre choix.

**Vous allez :** définir un nom d'affichage et une description · épingler `application_version` et suivre la nouvelle image et révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"karakeep"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le référentiel Artifact Registry et les secrets Secret Manager (par exemple, « karakeep », « status »). |
| `application_display_name` | `"Karakeep"` | Oui | Nom explicite de l'application. Affiché dans l'interface utilisateur de la plateforme et la console Cloud Run (par exemple, « Karakeep »). |
| `application_description` | `"Karakeep bookmark manager on Cloud Run"` | Oui | Brève description de l'objectif de l'application (par exemple, « Karakeep sur Cloud Run »). |
| `application_version` | `"latest"` | Oui | Version (release) de Karakeep à exécuter, sous la forme d'un tag exact de son image. « latest » correspond à la version testée « 0.36.0 », garantissant qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez les modifications. Un tag mobile tel que « release » suit chaque nouvelle version sans test préalable et n'est pas recommandé. |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Karakeep (lab)"                # free text
application_description  = "Karakeep bookmarks - lab"      # becomes the Cloud Run service description
application_version      = "<an exact Karakeep release tag, e.g. 0.36.0>"
```

**Rôle des champs Karakeep dans ce groupe :**

- `application_display_name` est le nom affiché sur la plateforme et sur le tableau de bord de surveillance.
- `application_description` est transmis à la configuration de l'application Karakeep, et le socle utilise cette valeur comme description du service Cloud Run.
- `application_version` est le tag de `ghcr.io/karakeep-app/karakeep` à déployer. La valeur `latest` est convertie vers la version testée `0.36.0` ; toute autre valeur est utilisée telle quelle (les tags de Karakeep ne comportent **aucun** préfixe `v`). Il n'y a pas de build : l'image est mise en miroir dans le registre du projet sous ce tag. L'image Meilisearch est épinglée séparément dans le module (`v1.41.0`) et ne suit pas ce champ.
- `application_name` (`karakeep`) constitue la base de chaque nom de ressource — voir la section *Attention*.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. Un changement de version met en miroir la nouvelle image et crée un nouveau révision ; la description met à jour le service sur place. Les données de Karakeep se trouvent sur le partage NFS, et non dans le conteneur, de sorte qu'un nouveau révision les conserve — et Karakeep migre son schéma SQLite au démarrage.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(description,spec.template.spec.containers[0].image)"
# Karakeep bookmarks - lab   …/karakeep:<your tag> (or its digest)
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
```

Connectez-vous ensuite à nouveau : votre compte et vos favoris sont toujours là. *Changement de version et nouveau révision vérifiés le `App_CloudRun` ; le groupe 3 a également été appliqué sur Karakeep dans le rapport de test du 2026-08-15 et a réussi ; non relancé pour ce guide.*

#### Pour aller plus loin {#explore-further-1}

- Les paramètres d'administration de Karakeep affichent la version du serveur en cours d'exécution ; comparez-la avec le tag que vous avez défini.

#### Points de vigilance {#watch-out-for-1}

- **`latest` désigne la version testée `0.36.0`.** Une nouvelle mise en miroir ultérieure (toute mise à jour qui résout à nouveau l'image) n'apporte pas de version plus récente de Karakeep. Pour passer à une version plus récente, copiez d'abord les données (Lab 7) et définissez le tag exact de cette version.
- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'émet aucun avertissement. Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un service, des secrets et un répertoire NFS flambant neufs, et rend orphelins ou détruit les anciens — vos favoris restent dans l'ancien répertoire.
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.
- Un tag qui n'existe pas provoque l'échec de la mise en miroir de l'image ; le service conserve son révision précédent.
- Le retour à un `application_version` plus ancien après une mise à niveau n'a pas été testé : le schéma SQLite a peut-être déjà été migré vers l'avant. Copiez d'abord les données (Lab 7).

#### Rétablir {#revert-1}

```hcl
application_display_name = "Karakeep"
application_description  = "Karakeep bookmark manager on Cloud Run"
application_version      = "latest"
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner le conteneur de Karakeep, comprendre pourquoi son travail en arrière-plan a besoin d'une instance chaude et pourquoi une seule instance constitue la limite.

**Vous allez :** augmenter le CPU et la mémoire et maintenir une instance chaude · étiqueter et annoter le service · lire la commutation de source d'image · comprendre pourquoi la mise à l'échelle (scaling out) n'est pas sûre.
**Durée :** 25–35 min · **Coût :** faible (uniquement lorsqu'une instance est maintenue chaude) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support sans déployer le conteneur Karakeep. |
| `container_image_source` | `"custom"` | **Non** | `custom` ajoute le script de démarrage qui crée le premier compte d'un nouveau site. `prebuilt` exécute l'image officielle sans ce script : n'importe qui peut alors s'inscrire. |
| `container_image` | `""` | Yes | URI complète de l'image de conteneur à déployer. Laissez vide pour utiliser la valeur par défaut du module (ghcr.io/karakeep-app/karakeep). Remplacez pour utiliser une image personnalisée ou une copie mise en miroir (par ex., 'us-docker.pkg.dev/my-project/my-repo/karakeep:latest'). |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build pour Cloud Build lorsque container_image_source vaut 'custom'. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = "" }. |
| `enable_image_mirroring` | `true` | Yes | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de GitHub Container Registry en production. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur (par exemple, « 1000m », « 2000m »). |
| `memory_limit` | `"512Mi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur. (p. ex., '512Mi', '1Gi', '2Gi') |
| `min_instance_count` | `1` | Yes | Nombre minimal d'instances de conteneur Cloud Run. La valeur par défaut 1 maintient un conteneur actif, de sorte que le site répond immédiatement et que le travail en arrière-plan (récupération de liens, étiquetage) se poursuit. Définissez sur 0 pour activer la mise à l'échelle à zéro (scale-to-zero) : moins cher, mais la première visite après une pause entraîne un temps d'attente pour le démarrage. Plage valide : 0–1000. |
| `max_instance_count` | `1` | Yes | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Plage valide : 1–1000. Au maximum un conteneur s'exécute, même avec une valeur plus élevée. |
| `container_port` | `3000` | Yes | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. Karakeep utilise 3000 par défaut. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour HTTP/1.1 standard ou 'h2c' pour HTTP/2 en clair (cleartext). |
| `execution_environment` | `"gen2"` | Yes | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour un démarrage plus rapide et une mise en réseau améliorée. |
| `timeout_seconds` | `300` | Yes | Durée maximale en secondes que Cloud Run autorise pour une seule requête. Plage valide : 0–3600. (p. ex., 300) |
| `cpu_always_allocated` | `true` | Yes | Lorsque cette valeur est vraie (par défaut), le conteneur Cloud Run se voit allouer du CPU à tout moment, et pas seulement lors du traitement des requêtes. Définissez sur false pour les charges de travail à faible trafic où la limitation du CPU entre les requêtes est acceptable. |
| `enable_cloudsql_volume` | `false` | Yes | Monte l'instance Cloud SQL sur le service Cloud Run en tant que volume exposant un socket de domaine Unix. Karakeep utilise SQLite intégré et ne nécessite pas Cloud SQL ; laissez désactivé. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix du proxy d'authentification Cloud SQL est monté. (p. ex., '/cloudsql') |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les réplicas Cloud Run pour les déploiements canary ou blue-green. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers le dernier réplica. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Yes | Libellés personnalisés appliqués spécifiquement à la ressource du service Cloud Run. |

**Pourquoi les valeurs par défaut sont ce qu'elles sont, et où elles divergent.** `max_instance_count = 1` est épinglé intentionnellement (`Karakeep_CloudRun/variables.tf:312`) : les fichiers SQLite de Karakeep résident sur le partage NFS, et deux instances écrivant dans un même fichier SQLite via NFS risquent de le corrompre. `cpu_always_allocated = true` (`variables.tf:373`) maintient le CPU alloué entre les requêtes, car Karakeep fait plus que répondre aux requêtes : il récupère les pages que vous mettez en favori, télécharge des ressources et interroge des flux RSS à partir de **workers en arrière-plan situés dans le même conteneur**, pilotés par la file d'attente dans `queue.db`. Pour la même raison, `min_instance_count` est configuré par défaut à 1 (`variables.tf:301`) : une instance est toujours active et est facturée en continu. Avec `min_instance_count = 0`, Cloud Run supprime l'instance environ 15 minutes après la dernière requête — et une instance qui n'existe pas n'exécute aucun worker, bien que son CPU soit facturé. Un favori enregistré juste avant de fermer l'onglet peut alors ne pas être récupéré avant votre prochaine visite, les flux ne sont pas interrogés tant que personne n'utilise Karakeep, et la première visite après une pause attend le démarrage (voir la limite connue dans le guide App_CloudRun). *Cela découle du comportement de mise à l'échelle de la plateforme ; cela n'a pas été mesuré sur Karakeep.* Un site installé avec l'ancienne valeur par défaut 0 et n'ayant jamais défini la valeur se voit attribuer une instance lors de sa prochaine mise à jour.

**Les champs d'image de ce groupe.**

- `container_image_source = "custom"` — un petit Dockerfile ajoute le script de démarrage à l'image officielle. Avec `prebuilt`, le script est absent et n'importe qui peut s'inscrire. registre du projet (`enable_image_mirroring`). `"custom"` essaierait de builder à partir d'un Dockerfile — le module n'en fournit aucun, le plan échoue donc à moins que vous n'en fournissiez un via `container_build_config`.
- `container_image` remplace l'image ; laissez-le vide pour utiliser `ghcr.io/karakeep-app/karakeep`.
- `container_build_config` est lu uniquement par un build personnalisé.
- `deploy_application = false` provisionne tout, à l'exception des services Cloud Run.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "1Gi"                     # headroom for fetching large pages
min_instance_count  = 1                         # background work keeps running; bills one instance continuously
timeout_seconds     = 600
service_labels      = { tier = "bookmarks" }
service_annotations = { "lab/owner" = "<your-name>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Un nouveau révision est créé (les ressources, la mise à l'échelle, les étiquettes et les annotations font partie du modèle). Les données NFS ne sont pas modifiées ; l'ancien révision s'arrête une fois que le nouveau est prêt. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier|lab/owner|execution-environment"
```

Attendu : `memory: 1Gi`, `minScale: '1'`, `maxScale: '1'`, `cpu-throttling: 'false'` (processeur toujours
alloué), `execution-environment: gen2`, `timeoutSeconds: 600`, ainsi que votre libellé et votre annotation.
*Vérifié sur `App_CloudRun` ; non re-exécuté sur
Karakeep.*

#### Pour aller plus loin {#explore-further-2}

- Surveillez le nombre d'instances avec Monitoring → Metrics Explorer (explorateur de métriques),
  `run.googleapis.com/container/instance_count` pour le service : avec `min_instance_count = 0`,
  il chute à 0 environ 15 minutes après votre dernière visite ; avec 1, il reste à 1.
- Essayez `min_instance_count = 2` avec `max_instance_count = 1` pour voir la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- **N'augmentez pas `max_instance_count` et n'utilisez pas `traffic_split`** — les deux placent deux processus Karakeep
  sur les mêmes fichiers SQLite. Même à 1, Cloud Run démarre une nouvelle révision **avant** que l'ancienne ne
  s'arrête, si bien que lors de chaque déploiement, deux instances partagent brièvement les fichiers. Karakeep utilise le journal
  de retour arrière par défaut de SQLite (pas de WAL), qui repose sur le verrouillage de fichiers via NFS ; maintenez les mises à jour
  rares et effectuez-les lorsque personne n'enregistre de signets. *Non mesuré sur ce module.*
- `container_port` doit rester `3000` ; Karakeep y écoute et les deux sondes le suivent.
- `execution_environment = "gen1"` ne prend pas en charge les volumes NFS ; conservez `gen2`.
- `enable_cloudsql_volume = true` est refusé lors du plan (il nécessite une base de données), et
  `cloudsql_volume_mount_path` ainsi que `container_protocol` n'ont rien à cibler ici.
- `cpu_always_allocated` est hérité par le service Meilisearch associé (ainsi que par tout service ajouté au
  lab 13), qui ne dispose pas de son propre mode de facturation.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "1000m"
memory_limit         = "512Mi"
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

> **Objectif :** permettre à Karakeep d'atteindre son service de recherche, contrôler quels réseaux peuvent atteindre l'URL
> `run.app`, et exiger une connexion Google avant quiconque n'accède à Karakeep.

**Vous allez :** basculer le trafic sortant vers `ALL_TRAFFIC` pour que la recherche fonctionne · restreindre le trafic entrant et observer
la réponse 404 distincte · lire (ou apply) IAP et voir les garde-fous au moment du plan.
**Durée :** 15 min (trafic entrant/sortant) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :**
l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la
console Cloud (APIs & Services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux
projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Contrôle quelles sources de trafic sont autorisées à atteindre le service Cloud Run. (p. ex., 'all', 'internal', 'internal-and-cloud-load-balancing') |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Contrôle quel trafic sortant est acheminé via le réseau VPC. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à Karakeep. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Google Groups autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['group:engineering@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

**Tout d'abord, rendez la recherche accessible.** `MEILI_ADDR` est le nom d'hôte `run.app`
public du service Meilisearch, et ce service n'accepte que le trafic interne. Avec le paramètre
`vpc_egress_setting = "PRIVATE_RANGES_ONLY"` par défaut, un appel vers une adresse `run.app` n'entre pas dans
le VPC, il arrive donc en tant que trafic externe et est rejeté. Acheminez plutôt tout le trafic sortant de Karakeep
à travers le VPC :

```hcl
vpc_egress_setting = "ALL_TRAFFIC"
```

**Update** (une nouvelle révision, environ 2 minutes), puis ajoutez un signet et recherchez un mot de sa
page : les résultats apparaissent une fois que Karakeep l'a indexé. Les récupérations sortantes des pages que vous
mettez en signet quittent désormais Karakeep via Cloud NAT. *Le rejet et la correction ont été mesurés sur `App_CloudRun`
(un test antérieur : un appel associé a renvoyé 404 sous `PRIVATE_RANGES_ONLY` et 200 sous `ALL_TRAFFIC`) ;
non mesuré sur Karakeep, dont la référence du 2026-08-15 n'a pas testé la recherche.* **Conservez ce paramètre pour
le reste des labs** si vous voulez la recherche ; n'ouvrez pas à la place Meilisearch à l'internet.

Essayez ensuite le trafic entrant (aucune configuration externe) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise sur place (in-place), environ 2 minutes. Aucun changement de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.metadata.annotations['run.googleapis.com/vpc-access-egress'])"   # all-traffic
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/api/health` répond à nouveau à `200`. *Vérifié sur `App_CloudRun` ; non re-exécuté sur Karakeep.*

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifier : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la propre
  page de connexion de Karakeep (l'IAP se trouve devant la connexion de Karakeep ; il ne la remplace pas).
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoker et l'absence de `allUsers`.
- **Garde-fous, sans marque :** définir `enable_iap = true` sans aucun utilisateur, ou dans un projet sans
  écran de consentement. Le plan échoue avant que la moindre modification ne soit effectuée. C'est intentionnel : activer l'IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait l'application
  inaccessible à tout le monde.
- L'extension de navigateur et les applications mobiles de Karakeep appellent la même URL avec une clé d'api ; derrière l'IAP,
  elles reçoivent à la place une redirection de connexion Google. *Non testé.*

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic entrant interne ;
  page `Error 404 (Not Found)!!1` de Google = autorisation d'appel (invoker) manquante ; réponse propre de Karakeep =
  chemin incorrect.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- `ALL_TRAFFIC` modifie l'adresse sortante des récupérations de pages de Karakeep en l'adresse Cloud NAT
  du projet ; un site qui bloque les adresses cloud inconnues peut les refuser dans les deux cas.
- L'IAP ajoute une connexion Google devant Karakeep ; Karakeep demande toujours sa propre connexion derrière.
  Cela convient à un Karakeep privé réservé à une équipe ; cela ne convient pas à une utilisation depuis les applications mobiles.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"   # or keep ALL_TRAFFIC if you want search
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
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour la configuration non sensible de Karakeep. |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager (par exemple, &#123; APP_SECRET = "karakeep-app-secret" }). |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Yes | Temps en secondes à attendre après la création d'un secret avant de continuer. Plage valide : 0–300. (par ex., 30) |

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

**Update**. Crée un nouveau secret pour `LAB_PASSWORD`, des attributions IAM sur les deux secrets, et une nouvelle révision (~3 min). Les variables propres du module (`DATA_DIR`, `NEXTAUTH_URL`, `MEILI_ADDR` et les deux secrets) sont conservées aux côtés des vôtres.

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`. *Vérifié sur `App_CloudRun` ; non re-exécuté sur Karakeep.*

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` par `"604800s"` (7 jours) et vérifiez le secret créé par le module pour `LAB_PASSWORD` : `gcloud secrets describe "$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())" --limit=1)" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour voir la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.
- **Le premier compte est créé avant que le site ne soit public.** Sur un site ne comportant aucun compte, le script de démarrage crée l'administrateur (`admin_email`, par défaut `admin@example.com`) avec le mot de passe généré issu du secret Secret Manager se terminant par `-admin-password`. Les comptes existants ne sont jamais modifiés ; s'ils ne peuvent pas être lus, le serveur web ne démarre pas. L'inscription est fermée sur un nouveau site ; un site existant conserve son paramètre. L'entrée `registration` détermine : `auto`, `open` ou `closed`. L'administrateur ajoute des utilisateurs depuis la page d'administration.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` programme uniquement une notification ; rien n'est mis en rotation. N'ajoutez pas manuellement une nouvelle
  version de `NEXTAUTH_SECRET` : chaque utilisateur connecté serait déconnecté, et une nouvelle
  version de `MEILI_MASTER_KEY` ne parviendrait à Karakeep et Meilisearch qu'au redémarrage de chacun d'eux.
- Ne définissez pas `DATA_DIR`, `NEXTAUTH_URL`, `MEILI_ADDR` ou `NEXTAUTH_SECRET` ici ; le module les
  configure (labs 11 à 13).
- **Ne définissez jamais `PORT`.** Cloud Run le définit à partir de `container_port` et rejette une révision qui le définit.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** voir ce que la sauvegarde planifiée du socle archive sur un module sans
> base de données, et comment effectuer vous-même une copie des données de Karakeep.

**Vous allez :** trouver le job de sauvegarde des fichiers et sa planification · voir ce que `backup_retention_days`
fait ici · apprendre ce qu'un import fait ici · copier le répertoire de données NFS dans le bucket de sauvegardes avec
un job.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression Cron définissant le moment où s'exécute le job de sauvegarde automatisée de la base de données. Laissez vide pour désactiver les sauvegardes planifiées. (par ex., '0 2 * * *' pour tous les jours à 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex., 7, 30) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de base de données unique lors du déploiement. Configurez backup_source, backup_file et backup_format avant d'activer. |
| `backup_source` | `"gcs"` | **No** | Système source à partir duquel le fichier de sauvegarde est récupéré. Utilisez 'gcs' ou 'gdrive'. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_file` | `"backup.sql"` | **No** | Nom du fichier de sauvegarde à importer. Utilisé uniquement lorsque enable_backup_import est à true. (par ex., 'backup.sql') |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde à importer. (par ex., 'sql', 'gz', 'tar', 'auto') |

**Ce qui s'applique ici.** Avec `database_type = "NONE"`, le socle ne trouve aucune instance Cloud SQL et
ne crée donc aucun job `db-export`. Étant donné que ce site possède un dossier sur le partage NFS, il crée à la place le job
`$SERVICE-files-export`, et le planificateur `$SERVICE-backup-schedule` le lance à
`backup_schedule` (par défaut `"0 2 * * *"`). Le job écrit `backups/backup-<time>.tar.gz` dans le
bucket de sauvegardes `gcs-$SERVICE-backups`. L'archive contient `nfs_files/` (chaque fichier du répertoire
de données, lu pendant que Karakeep s'exécute : comme après une coupure de courant) et `sqlite_copies/` (une copie de chaque
fichier SQLite que le job a ouvert et vérifié). `backup_retention_days` correspond à la durée pendant laquelle le job conserve
ses archives : une fois qu'une nouvelle archive est complète, il supprime celles qui sont plus anciennes que ce nombre de jours, tout en conservant
toujours les trois plus récentes. `enable_backup_import = true` n'est plus refusé au moment du plan ; la fin de
l'étape 3 indique ce qu'il fait ici. `backup_source` et `backup_format` ne sont lus que par un import, tout
comme `backup_file`.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Seul le paramètre de rétention du job de sauvegarde change ; le service n'est pas touché. Environ 1 minute.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-files-export"   # one job
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep "$SERVICE"                       # $SERVICE-backup-schedule
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle            # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Ne soumettez pas `enable_backup_import = true` sur ce site en cours d'exécution. Avant que la sauvegarde des
fichiers n'existe, le plan refusait cette configuration (*"enable_backup_import = true requires database_type to be set to a
valid database engine (not "NONE")."*). Désormais, la mise à jour crée le job `$SERVICE-files-import`
et l'exécute. Le job restaure une archive uniquement dans un nouveau site dont le dossier sur le partage NFS
ne contient aucun fichier ; par conséquent, sur ce site en cours d'exécution, il s'arrête avec une erreur et ne modifie rien, et la
mise à jour échoue. Pour restaurer, déployez un nouveau site et suivez le
[guide App_CloudRun](../modules/App_CloudRun.md).
*Lu à partir du code du socle (`App_CloudRun/files_backup.tf` et ses deux scripts) ; non exécuté sur
Karakeep. La configuration « sans base de données » est validée sur `App_CloudRun`.*

**Protection de vos données.** Tout ce que Karakeep conserve se trouve dans son répertoire de données sur le partage NFS :
`db.db` (comptes, signets, listes, étiquettes), `queue.db` (travail en arrière-plan en attente) et les
ressources stockées. Le job planifié l'archive chaque nuit. Pour obtenir une copie au moment de votre choix : Cloud Run
ne dispose pas d'interpréteur de commandes (shell) dans le service, copiez-le donc avec un job ponctuel qui monte le
partage (`mount_nfs`, lab 13) et écrit dans le bucket de sauvegardes :

```hcl
initialization_jobs = [{
  name = "data-copy", description = "Copy Karakeep's data directory to the backups bucket"
  image = "gcr.io/google.com/cloudsdktool/google-cloud-cli:slim", execute_on_apply = true
  command = ["/bin/sh", "-c"]
  args = ["tar -czf /tmp/karakeep-data.tgz -C /data . && gcloud storage cp /tmp/karakeep-data.tgz gs://gcs-<SERVICE>-backups/manual-$(date +%Y%m%d)/"]
  mount_nfs = true                                     # the share at nfs_mount_path (/data)
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

Exécutez-le lorsque personne n'utilise Karakeep (l'instance est alors généralement ramenée à zéro), afin que
les fichiers SQLite ne soient pas en cours d'écriture. Supprimez à nouveau l'entrée par la suite. Pour restaurer, le job inverse
extrait l'archive dans `/data` pendant que le service est ramené à zéro. *Code uniquement ; non testé
ici. Le job s'exécute avec le compte du service, auquel le socle accorde l'accès aux propres buckets de l'application.*

#### Points de vigilance {#watch-out-for-5}

- `backup_retention_days` ne s'applique qu'aux archives du job de sauvegarde dans `backups/` : une copie que vous placez vous-même dans le bucket de sauvegardes n'est jamais supprimée par lui. Copiez ailleurs pour une conservation à long terme.
- Le bucket de sauvegardes est supprimé avec le déploiement (`force_destroy`). Téléchargez une copie avant de
  tout supprimer.
- L'archive contient les signets de chaque utilisateur et les hachages de mots de passe ; traitez-la comme des données sensibles.
- L'index Meilisearch ne figure pas dans l'archive et n'a pas besoin d'y être : Karakeep peut le reconstruire
  à partir de `db.db`.

#### Rétablir {#revert-5}

```hcl
backup_retention_days = 7
enable_backup_import  = false
initialization_jobs   = []      # if you added the copy job
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses dépendances associées · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build lors d'un push · *(externe)* promouvoir une release à travers dev → staging → prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit une installation de l'application Cloud Build GitHub. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur Cloud Build qui compile et déploie automatiquement l'application lorsque du code est poussé vers le dépôt GitHub configuré. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub (PAT) utilisé pour authentifier Cloud Build auprès du dépôt GitHub. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. Préféré pour les dépôts au niveau de l'organisation. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration avancée pour le déclencheur Cloud Build. Utilisé uniquement lorsque enable_cicd_trigger est à true. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule le pipeline CI/CD vers un pipeline managé Google Cloud Deploy. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Utilisé uniquement lorsque enable_cloud_deploy est à true. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `cicd_enable_cloud_deploy` | `false` | Yes | Détermine si le déclencheur CI/CD Cloud Build crée des versions Google Cloud Deploy (true) ou met directement à jour le service Cloud Run (false). |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (pas de configuration externe) :

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est déclaré sur ce module (groupe 0) mais **n'est pas transmis** par
`Karakeep_CloudRun/main.tf`, de sorte que la valeur par défaut du socle (`ALWAYS_ALLOW`) s'applique quel que soit votre
paramétrage ; l'autorisation binaire (Binary Authorization) est enregistrée sur le service mais rien n'est bloqué.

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

Attendez-vous à un trigger dont le nom contient votre tenant et le nom de votre application, ainsi qu'un nouveau build (et une nouvelle révision) pour chaque push sur la branche. *Binary Authorization vérifié sur `App_CloudRun` ; le pipeline GitHub constitue une configuration externe et ne fait pas partie de cet enregistrement.*

Le déclencheur CI/CD build une image à partir du Dockerfile de **votre** dépôt. Karakeep est déployé
à partir d'une image amont préconstruite et ce module ne fournit aucun Dockerfile ; par conséquent, le pipeline n'a de sens que si vous maintenez votre propre image Karakeep.

L'autorisation binaire (Binary Authorization) s'applique également au service Meilisearch : le socle définit la politique sur
chaque service frère (sibling) `additional_services`, et pas seulement sur le service principal. Vérifiez avec
`gcloud run services describe "$SERVICE-meilisearch" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i binary-authorization`.

#### Pour aller plus loin {#explore-further-5}

- **Garde-fous.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur spécifié dans la politique, y compris lors des retours arrière.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service et ses propres jobs. Le fait de savoir si chaque étape bénéficie de son propre service frère Meilisearch et de son propre répertoire NFS sur Karakeep n'a pas été testé ; deux étapes sur un même répertoire SQLite constitueraient deux rédacteurs (writers). Vérifiez les volumes des services de l'étape et `DATA_DIR` avant de configurer une étape.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** comprendre que les scripts SQL personnalisés nécessitent une base de données et que le module les refuse au lieu de ne rien faire silencieusement.

**Vous allez :** soumettre la fonctionnalité et lire le refus au moment du plan · découvrir le rôle des deux champs NFS renseignés dans ce groupe.
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket GCS contenant les scripts SQL à exécuter. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin au sein du bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL personnalisés en tant qu'utilisateur racine de la base de données. Utilisé uniquement lorsque enable_custom_sql_scripts est à true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Nom du volume Cloud Run utilisé pour le montage NFS. (par ex., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour en découvrir une automatiquement ou en créer une. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (inline). L'ID de déploiement est ajouté pour garantir l'unicité. (par ex., 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est recherché ou créé par la plateforme. |

Des scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. Karakeep n'en a pas — ses données résident
dans des fichiers SQLite sur le partage NFS.

Les trois champs NFS de ce groupe sont associés au lab 11, et **ils sont actifs ici**, car
Karakeep s'exécute avec `enable_nfs = true` : `nfs_instance_name` cible une machine virtuelle (VM) NFS spécifique
au lieu de découvrir automatiquement celle de Services_GCP, `nfs_instance_base_name` nomme une VM NFS
intégrée (inline) dans un déploiement autonome, et `nfs_volume_name` est le nom du volume dans la révision. Ces
trois éléments sont transmis au socle (`Karakeep_CloudRun/main.tf:104-106`). Pointer
`nfs_instance_name` vers un serveur différent déplace Karakeep sur un partage vide — ses données restent sur
l'ancien. Laissez-les sur leurs valeurs par défaut.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Le plan échoue : *"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not "NONE")."* Rien n'est modifié. `custom_sql_scripts_use_root` est lu uniquement par ce job.

#### Étape 3 — Vérifier {#step-3--verify-7}

La dernière opération du déploiement affiche l'échec du plan et le service continue de servir sa révision actuelle
(`curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"` → `200`). *La protection est assurée par la
validation du socle ; la configuration « sans base de données » est validée sur `App_CloudRun`.*

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Karakeep derrière un équilibreur de charge HTTPS mondial avec un pare-feu
> d'applications Web, un CDN optionnel et un nom d'hôte doté d'un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · atteindre Karakeep sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · activer le CDN.
**Durée :** 30–45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert globale, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une politique de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global (Global HTTPS Load Balancer). |
| `admin_ip_ranges` | `[]` | Yes | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Uniquement utilisé lorsque enable_cloud_armor est à true. (ex. : ['analytics.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définir à 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Yes | Lorsque cette valeur est à true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP, soit 30. |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définir à 0 pour désactiver la suppression basée sur l'âge. (ex. : 30)  REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP, soit 30. |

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

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Karakeep through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/health"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/health?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/health?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` vaut `True`, les règles incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un banniérage basé sur le taux, et les deux URLs de sonde renvoient **403**. *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Karakeep.*

#### Pour aller plus loin {#explore-further-6}

- **Domaine personnalisé :** créez un enregistrement `A` pour `bookmarks.<your-domain>` pointant vers `LB_IP`, puis configurez `application_domains = ["bookmarks.<your-domain>"]`. Surveillez le certificat avec `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le protocole HTTP sur le port 80 redirige vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès au CDN avec `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` lors de requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-7}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Pointez votre navigateur sur le nom d'hôte de l'équilibreur de charge une fois Cloud Armor activé ; l'URL `run.app` est fermée. `NEXTAUTH_URL` nomme toujours l'URL `run.app`, de sorte que les redirections de connexion peuvent aboutir sur l'adresse fermée — voir le Lab 12 pour le contournement. *Non testé.*
- Les règles OWASP inspectent les corps de requêtes. L'enregistrement d'un signet ou d'une note dont l'URL ou le texte ressemble à du script ou à du SQL peut les déclencher et renvoyer 403 ; consultez le journal des requêtes de l'équilibreur de charge pour identifier la règle qui s'est déclenchée. *Non testé sur Karakeep.*
- Le module ne définit aucune politique de cache CDN propre ; les valeurs par défaut de Cloud CDN déterminent donc ce qui est mis en cache. Karakeep dessert des pages connectées et propres à chaque utilisateur, le CDN n'apporte donc que peu de gains ici ; vérifiez les en-têtes ci-dessus avant de vous y fier.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- `image_retention_days`, `max_images_to_retain` et `delete_untagged_images` ne peuvent pas nettoyer
  l'Artifact Registry partagé que Services_GCP possède (voir le tableau).
- Ne combinez pas le CDN avec IAP (Lab 5).
- Le service Meilisearch n'est pas placé derrière l'équilibreur de charge ; il reste interne.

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

> **Objectif :** prouver que l'état de Karakeep réside sur le partage NFS et survit à une nouvelle révision, et ajouter le montage d'un bucket GCS sans perturber l'existant.

**Vous allez :** lire le montage NFS et `DATA_DIR` depuis la révision · lire le partage à partir d'un job · effectuer une modification → nouvelle révision → relecture · ajouter un bucket et un montage GCS Fuse.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un anneau de clés KMS et des clés ; elles n'ont pas été exercées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Liste des buckets GCS à provisionner en même temps que le déploiement de Karakeep. Karakeep ne nécessite pas de buckets supplémentaires ; laissez la valeur par défaut. |
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run pour assurer la persistance de l'état. Requis pour Karakeep afin que la base de données SQLite embarquée et les fichiers importés sous /data survivent aux redémarrages et au mise à l'échelle. Nécessite l'environnement d'exécution de 2e génération (gen2). |
| `nfs_mount_path` | `"/data"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Pour Karakeep, il doit s'agir de /data (la valeur par défaut de DATA_DIR) — le répertoire de données inscriptible qui abrite la base de données SQLite et les fichiers importés. |
| `gcs_volumes` | `[]` | **No** | Liste de buckets GCS à monter en tant que volumes du système de fichiers à l'intérieur du conteneur à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **No** | Lorsque cette valeur est à true, crée un trousseau de clés KMS CMEK et accorde au compte de service GCS le rôle de chiffreur/déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **No** | Lorsque cette valeur est à true, crée une clé KMS Artifact Registry et active le chiffrement au repos des images de conteneur avec une clé gérée par le client. |

**Comment Karakeep utilise ce groupe.** `enable_nfs = true` monte le partage NFS partagé (le serveur NFS Services_GCP, ou celui créé par le socle) sur `nfs_mount_path`, `/data`. Le module définit également `DATA_DIR` sur la **même variable** (`karakeep.tf`, `module_env_vars`), de sorte que Karakeep écrit ses fichiers SQLite et ses ressources sur le partage quel que soit l'endroit où vous déplacez le point de montage. Karakeep n'ajoute aucun bucket propre (`storage_buckets` reste vide), par conséquent `gcs_volumes` ne sert qu'à ajouter des montages ici.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "lab-files", versioning_enabled = true },   # a new bucket
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "lab-files"
  { name = "lab-files", bucket_name = "", mount_path = "/mnt/lab-files", readonly = true },
]
cron_jobs = [{
  name = "data-check", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["ls -la /data && df -h /data"]
  mount_nfs = true
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

Le job cron (un champ du Groupe 13) est l'outil de relecture : Cloud Run ne propose pas de shell pour accéder au service, mais un job qui monte le même partage peut en lister le contenu.

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-lab-files`, le job ainsi que son déclencheur Scheduler, et une nouvelle révision dotée du montage supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E -A3 "nfs:|bucketName|mountPath"
# expect the NFS volume at /data and the lab-files bucket at /mnt/lab-files
gcloud scheduler jobs run "$SERVICE-data-check-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-data-check\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)"
```

Attendu : le listing affiche `db.db`, `queue.db` et un répertoire `assets`, et `df` indique un système de fichiers NFS. *Le montage NFS et les jobs `mount_nfs` ont été vérifiés sur `App_CloudRun` ; le compte rendu de test du 2025-08-15 a appliqué le groupe 11 sur Karakeep avec succès, sans toutefois lister le partage.*

**Modification → nouvelle révision → relecture.** Enregistrez un signet dans Karakeep. Forcez ensuite une nouvelle révision :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Reconnectez-vous : votre compte et le signet sont toujours là, et la prochaine exécution de `data-check` affiche `db.db` avec une heure de modification plus récente. (Le **Update** suivant supprime à nouveau la variable `LAB_RESTART` ; cela est sans conséquence.) *Non exécuté sur Cloud Run pour ce guide ; le test équivalent de remplacement de pod a réussi sur la variante GKE lors d'un test précédent.*

#### Pour aller plus loin {#explore-further-7}

- `manage_storage_kms_iam = true` chiffre les buckets du module à l'aide d'une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-lab-files" --format="value(default_kms_key)"`. Cela ne chiffre pas le partage NFS.

#### Points de vigilance {#watch-out-for-8}

- **`enable_nfs = false` entraîne une perte de données silencieuse.** `DATA_DIR` est toujours défini sur `nfs_mount_path`, mais rien n'y est monté ; par conséquent, Karakeep écrit sa base de données sur le disque en mémoire de l'instance et démarre à vide à chaque nouvelle instance. L'apply réussit et le service est sain. Vos anciennes données sont toujours sur le partage ; réactiver NFS les restitue.
- **SQLite sur NFS nécessite un rédacteur unique.** C'est pourquoi `max_instance_count` est figé à 1 (Lab 4). Maintenez cette valeur et évitez les mises à jour rapides et consécutives, car chaque déploiement (rollout) fait se chevaucher brièvement deux révisions.
- **N'utilisez pas de montage GCS Fuse pour `/data`.** Le stockage d'objets ne propose aucun verrouillage de fichier, dont SQLite a pourtant besoin.
- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy`
  vaut true par défaut).
- Modifier `nfs_mount_path` déplace **à la fois** le montage et `DATA_DIR`, si bien que Karakeep suit le mouvement — mais le répertoire sur le partage reste le même, aucune donnée n'est donc perdue.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []     # DELETES gs://gcs-<SERVICE>-lab-files and its objects
gcs_volumes     = []
cron_jobs       = []
```

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** comprendre la configuration « sans base de données » du module, relire le champ actif unique et observer les sécurités qui garantissent la cohérence du reste.

**Vous allez :** confirmer qu'il n'y a ni base de données Cloud SQL ni proxy · lire `NEXTAUTH_URL` · voir le
plan refuser la rotation et les extensions · apprendre quels champs de ce groupe n'ont aucun effet sur ce module.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Karakeep utilise une base de données SQLite intégrée et ne nécessite pas Cloud SQL — laissez sur NONE. |
| `application_database_name` | `"karakeep"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. Inutilisé — Karakeep utilise SQLite intégré. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles déduisent le nom réel de la base de données à partir du seul NOM DE SERVICE (database_name_full, les tirets étant remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"karakeep"` | Oui | Nom de l'utilisateur de base de données créé pour l'application. Inutilisé — Karakeep utilise SQLite intégré. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles déduisent l'utilisateur réel à partir du seul NOM DE SERVICE (database_user_full, les tirets étant remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **No** | Longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation de mot de passe de base de données avant de redémarrer le service Cloud Run (ex. 90). |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline) créée lorsqu'aucun instance existante n'est trouvée. L'ID de déploiement est ajouté pour garantir l'unicité (ex. 'app-sql'). |
| `db_password_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer le secret du mot de passe de la base de données aux côtés de la variable standard DB_PASSWORD. Laissez vide pour n'utiliser que DB_PASSWORD. |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer l'hôte de la base de données aux côtés de la variable standard DB_HOST. Laissez vide pour n'utiliser que DB_HOST. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer l'utilisateur de la base de données aux côtés de la variable standard DB_USER. Laissez vide pour n'utiliser que DB_USER. |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer le nom de la base de données aux côtés de la variable standard DB_NAME. Laissez vide pour n'utiliser que DB_NAME. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer le port de la base de données aux côtés de la variable standard DB_PORT. Laissez vide pour n'utiliser que DB_PORT. |
| `service_url_env_var_name` | `"NEXTAUTH_URL"` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'URL du service Cloud Run parallèlement au standard CLOUDRUN_SERVICE_URL. Karakeep lit sa propre URL publique depuis NEXTAUTH_URL (utilisé pour les redirections d'authentification ; l'application fonctionne toujours sans). |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation des extensions PostgreSQL listées dans postgres_extensions après le provisionnement de la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste d'extensions de base de données. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_postgres_extensions = true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste d'extensions de base de données. |
| `enable_mysql_plugins` | `false` | Oui | Permet l'installation de plugins MySQL. Non applicable à Karakeep (pas de base de données externe). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste de plugins de base de données. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. Non applicable à Karakeep (pas de base de données externe). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste de plugins de base de données. |

**Ce qui s'applique ici.** La configuration de Karakeep fixe `database_type = "NONE"`, et le
socle prend le type de base de données de la configuration de l'application, et non du formulaire. Par conséquent,
modifier `database_type` dans le formulaire ne provisionne rien. En l'absence de base de données, le socle ne crée
aucune base de données, aucun utilisateur, aucun secret de mot de passe ni aucun job de base de données. Par conséquent, dans ce groupe :

- `application_database_name` et `application_database_user` sont transmis à la configuration
  de l'application, qui les ignore — ils ne modifient rien.
- `database_password_length`, `enable_auto_password_rotation` et
  `rotation_propagation_delay_sec` agissent sur un mot de passe qui n'existe pas.
- `sql_instance_name` et `sql_instance_base_name` nomment une instance Cloud SQL à utiliser ou à créer ;
  aucune n'est utilisée.
- Les champs `db_*_env_var_name` ajoutent des alias qui ne feraient que répéter les valeurs fictives `DB_*`.
- `enable_postgres_extensions` et `enable_mysql_plugins` sont refusés au moment du plan ici.
- **`service_url_env_var_name` est actif, et Karakeep le lit.** Sa valeur par défaut, `NEXTAUTH_URL`,
  injecte la propre URL `https://…run.app` du service sous le nom que Karakeep utilise pour les
  redirections de connexion. Laissez-la telle quelle.

#### Étape 1 — Configurer {#step-1--configure-10}

Rien à modifier pour le champ actif — relisez-le à l'étape 3. Ensuite, séparément, soumettez chacun de
ceux-ci et lisez l'erreur du plan (rien n'est modifié) :

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
enable_postgres_extensions    = true     # refused: needs a PostgreSQL engine
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Les deux échouent au plan avec les messages *"enable_auto_password_rotation = true requires database_type to be set to a valid database engine (not "NONE")"* et *"enable_postgres_extensions = true requires database_type to be a PostgreSQL variant …"*.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "NEXTAUTH_URL|CLOUDRUN_SERVICE_URL"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -c -E "cloudsql|DB_PASSWORD"                                                            # 0
```

Attendu : `NEXTAUTH_URL` et `CLOUDRUN_SERVICE_URL` définis tous deux sur l'URL `https://…run.app`
du service, et aucun volume Cloud SQL ni mot de passe. *`database_type = "NONE"` avec
`enable_cloudsql_volume = false` est prouvé sur `App_CloudRun` ; le groupe 12 a également été appliqué sur Karakeep dans
l'enregistrement de test du 15-08-2026 et a réussi.*

#### Points de vigilance {#watch-out-for-9}

- **`NEXTAUTH_URL` est toujours l'adresse `run.app`.** Avec Cloud Armor activé (Lab 10), l'URL `run.app`
  est fermée et les utilisateurs arrivent via le nom d'hôte de l'équilibreur de charge, mais `NEXTAUTH_URL` ne
  suit pas. Si les redirections de connexion atterrissent alors sur l'adresse fermée, définissez
  `service_url_env_var_name = ""` et passez `NEXTAUTH_URL = "https://<lb-host>"` via
  `environment_variables` (Lab 6). *Dérivé du code ; non testé.*
- Les règles de validation au moment du plan lisent la variable `database_type` du formulaire. La définir sur un moteur laisserait passer ces
  fonctionnalités au-delà de leurs contrôles alors que le socle ne provisionne toujours aucune base de données ; laissez-la sur
  `NONE`.

#### Rétablir {#revert-10}

```hcl
enable_auto_password_rotation = false
enable_postgres_extensions    = false
```

---

### Lab 13 — Tâches cron, services additionnels et sidecars (Groupe 13) {#lab-13--cron-jobs-additional-services--sidecars-group-13}

> **Objectif :** exécuter votre propre travail aux côtés de Karakeep — des jobs ponctuels, un job planifié et un
> service frère supplémentaire — et voir comment l'URL d'un service frère atteint le conteneur principal, en utilisant le
> Meilisearch intégré comme exemple pratique.

**Vous allez :** découvrir comment le module ajoute Meilisearch · ajouter une paire enchaînée de jobs d'initialisation ·
ajouter un job nocturne qui lit le partage NFS · ajouter votre propre service frère et voir son URL injectée.
**Temps :** 30–40 min · **Coût :** faible (un service supplémentaire, passage à l'échelle à zéro) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois lors du déploiement pour initialiser l'application. Karakeep crée son schéma SQLite intégré automatiquement au premier démarrage ; aucun job d'initialisation n'est requis. |
| `cron_jobs` | `[]` | Yes | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. |
| `additional_services` | `[]` | Yes | Liste de services Cloud Run supplémentaires déployés aux côtés de l'application principale. |

**Meilisearch est une entrée `additional_services` que le module ajoute pour vous.** `karakeep.tf` le
construit (`getmeili/meilisearch:v1.41.0`, port 7700, trafic entrant interne, échelle 0–1, `MEILI_MASTER_KEY`
provenant du secret du module, `output_env_var_name = "MEILI_ADDR"`) et **l'ajoute au début** de tout ce
que vous mettez dans `additional_services` — de sorte que vos entrées sont ajoutées, jamais remplacées. Il n'a pas de
volume et pas de sondes propres en dehors de celle par défaut.

Karakeep n'a **pas de job d'initialisation par défaut** — il crée son schéma SQLite au premier démarrage — donc
`initialization_jobs` vous appartient entièrement. La configuration de Karakeep recopie chaque entrée en
remplissant les valeurs par défaut pour tout ce que vous omettez (1 vCPU / 512 Mo, délai d'attente de 1 200 s, une nouvelle tentative,
`execute_on_apply = false`). Les jobs peuvent monter le partage NFS avec `mount_nfs = true`, mais ne doivent
le lire que pendant que le service est en cours d'exécution.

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
  name = "data-check", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["ls -la /data"]
  mount_nfs = true                                        # the share, at nfs_mount_path
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
additional_services = [{
  name = "hello", image = "us-docker.pkg.dev/cloudrun/container/hello", port = 8080
  output_env_var_name = "LAB_HELLO_URL"                   # injected into Karakeep's container
}]
```

`execute_on_apply = true` est défini explicitement car la configuration de Karakeep lui attribue par défaut
`false` pour vos jobs.

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-data-check` avec son déclencheur
de planificateur, et `$SERVICE-hello`, puis exécute les deux jobs d'initialisation dans l'ordre. Meilisearch n'est pas touché. Le
service principal reçoit une nouvelle révision comportant `LAB_HELLO_URL`. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs run "$SERVICE-data-check-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-data-check\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                     # db.db, queue.db, assets
gcloud run services list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE" \
  --format="table(metadata.name,status.url)"                   # karakeep…, …-meilisearch, …-hello
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "MEILI_ADDR|LAB_HELLO_URL"
```

Attendu : les deux jobs d'initialisation ont réussi, `lab-second` après `lab-first` ; l'exécution manuelle de la tâche cron liste
les fichiers de Karakeep ; trois services ; et `MEILI_ADDR` et `LAB_HELLO_URL` contiennent tous deux
l'URL de leur homologue. *Ordre des jobs et planificateur vérifiés sur `Odoo_CloudRun` ; `additional_services` fourni par l'appelant
vérifié sur `App_CloudRun` ; homologue fourni par le module
exercé sur N8N_AI ; non réexécuté sur Karakeep.*

#### Pour aller plus loin {#explore-further-8}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- Les deux homologues utilisent par défaut l'accès interne (ingress), de sorte que `curl` depuis votre ordinateur portable obtient une erreur 404
  liée à l'accès interne. La capacité de Karakeep à les joindre dépend de sa sortie (egress) (Lab 5).

#### Points de vigilance {#watch-out-for-10}

- **L'index Meilisearch est perdu dès que son instance disparaît.** Il n'a pas de volume et
  `min_instance_count = 0`, donc après une période d'inactivité, il passe à l'échelle zéro et la recherche suivante démarre
  à partir d'un index vide. Les signets ne sont pas affectés ; les paramètres d'administration de Karakeep permettent de les réindexer.
  *Dérivé du code ; non mesuré.*
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.
- N'écrivez pas dans `/data` depuis un job pendant que le service est en cours d'exécution — les fichiers SQLite ont un
  seul auteur par conception.
- Une entrée `additional_services` hérite de `cpu_always_allocated` du service principal et fait l'objet d'une sonde HTTP sur `/` par défaut ; choisissez une image qui y répond.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []     # Meilisearch stays: the module adds it regardless
```

Vos jobs, le déclencheur et `$SERVICE-hello` sont supprimés ; le service principal reçoit une révision
sans `LAB_HELLO_URL`.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire les sondes de Karakeep, identifier quelles variables de sonde sont actives, puis ajouter un test de disponibilité
> et votre propre alerte.

**Vous allez :** lire les sondes actives · maintenir une instance active et ajouter un test de disponibilité sur
`/api/health` · ajouter une alerte de volume de requêtes · voir quels champs de sonde sont inerts.
**Temps :** 20 min · **Coût :** faible (une instance active et le test de disponibilité) · **Prérequis :**
`support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration pour la sonde de démarrage Cloud Run. Karakeep dessert / sur le port 3000 pour les vérifications de santé. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité Cloud Run. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration pour un test de disponibilité Google Cloud Monitoring. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de démarrage Cloud Run transmise à Karakeep_Common. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité Cloud Run transmise à Karakeep_Common. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |

**Sur Cloud Run, les sondes actives proviennent de `startup_probe` et `liveness_probe`**, que
`karakeep.tf` transmet à la configuration de Karakeep et que le socle utilise ensuite :

- `startup_probe` — **HTTP** `GET /`, délai initial de 30 s, expiration (timeout) de 10 s, toutes les 10 s, jusqu'à 30 échecs.
- `liveness_probe` — **HTTP** `GET /`, délai initial de 30 s, expiration (timeout) de 10 s, toutes les 30 s, 3 échecs.

`/` répond par une redirection `307` vers la page de connexion, que les sondes de Cloud Run acceptent — la
version de référence 2026-08-15 s'est avérée saine exactement sur ce point. `startup_probe_config` et
`health_check_config` sont déclarés et transmis, mais le socle utilise à la place les sondes de la
configuration de l'application, donc **les modifier n'a aucun effet sur la révision ; modifiez
`startup_probe` et `liveness_probe`**. (La variante GKE fonctionne dans l'autre sens :
là-bas, `health_check_config` est celle qui est active.)

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
liveness_probe = {                                   # the live liveness probe
  enabled = true, type = "HTTP", path = "/api/health",
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3
}
min_instance_count  = 1
uptime_check_config = { enabled = true, path = "/api/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "karakeep-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

**Pourquoi `/api/health` et non `/`.** Le test de disponibilité créé par le module ne définit aucun code d'état accepté, il ne considère donc que les codes 2xx comme actifs, or `/` répond par une redirection. `/api/health` est public et
renvoie `200` (mesuré sur la variante GKE), il convient donc à la fois à la sonde et au test.

**Conserver `min_instance_count = 1` (Lab 4).** C'est la valeur par défaut de Karakeep ; le socle
ne crée aucun test de disponibilité sur un service passant à l'échelle zéro. Avec 1, une instance est facturée en continu.

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour**. Une nouvelle révision (la sonde de vivacité fait partie du modèle), le test de disponibilité, son
alerte d'échec (lorsque `support_users` est défini) et votre politique d'alerte. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A8 -E "startupProbe|livenessProbe"        # startup on /, liveness on /api/health
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,httpCheck.path,period)"                                  # /api/health 60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~karakeep-request-volume" \
  --format="table(displayName,enabled)"
```

*Vérifié sur `App_CloudRun` ; non réexécuté sur Karakeep.*

#### Pour aller plus loin {#explore-further-9}

- Remplacez `health_check_config.path` par `/nope` et appliquez (apply) : la sonde de vivacité de la révision
  utilise toujours le chemin `liveness_probe`. C'est le champ inerte, ce qui est démontré.

#### Points de vigilance {#watch-out-for-11}

- Un test de disponibilité sur `/` indique que le service est arrêté indéfiniment, car il reçoit une redirection.
- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain.
- Remettre `min_instance_count` à 0 supprime le test de disponibilité lors du prochain apply — un test
  effectué contre un service passant à l'échelle zéro indique soit qu'il est arrêté pendant qu'il dort, soit le maintient actif.
- Les sondes et le test couvrent uniquement Karakeep. Meilisearch n'a pas d'autre sonde que celle par
  défaut, et sa santé n'apparaît pas sur les tableaux de bord de Karakeep.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
liveness_probe = {
  enabled = true, type = "HTTP", path = "/",
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3
}
min_instance_count  = 1
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 15 — Accès et mise en réseau (Groupe 15) {#lab-15--access--networking-group-15}

> **Objectif :** épingler le réseau VPC auquel le service se rattache, au lieu de s'en remettre à la découverte.

**Vous allez :** trouver le réseau qu'utilise la révision aujourd'hui · l'épingler par son nom · voir l'effet d'un nom inconnu.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |

`network_name` est le seul champ de ce groupe. Laissé vide, le socle découvre le réseau unique géré par Services_GCP dans le projet et y rattache la révision pour le trafic sortant (accès VPC direct / Direct VPC egress). Épinglez-le lorsque le projet contient plusieurs réseaux de ce type ; les modes d'entrée et de sortie sont abordés dans le lab 5.

#### Étape 1 — Configurer {#step-1--configure-13}

Trouvez le réseau qu'utilise le service aujourd'hui :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A3 network-interfaces
```

```hcl
network_name = "<the network shown above>"
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour (Update)**. Épingler le même réseau que celui qu'utilise déjà le service ne change rien sur la révision. Environ 1 à 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A3 network-interfaces           # the same network, now by name
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"     # 200
```

*Vérifié sur `App_CloudRun` ; non réexécuté sur
Karakeep.*

#### Pour aller plus loin {#explore-further-10}

- Soumettez un nom de réseau qui n'existe pas et lisez l'erreur du plan ; rien ne change.

#### Points de vigilance {#watch-out-for-12}

- Fixer un réseau qui n'est pas celui de Services_GCP désactive la découverte du serveur NFS partagé et
  d'autres ressources partagées. **Karakeep dépend de ce serveur NFS pour l'intégralité de ses données** : sur un autre
  réseau, il obtiendrait un serveur NFS différent (ou nouveau) et démarrerait à vide.

#### Rétablir {#revert-13}

```hcl
network_name = ""
```

---

### Lab 16 — Cache Redis (Groupe 16) {#lab-16--redis-cache-group-16}

> **Objectif :** voir exactement ce que le module indique à l'application concernant Redis — sur une application qui ne l'utilise pas.

**Vous allez :** activer Redis et lire les variables injectées · observer la protection au moment du plan lorsqu'aucun hôte Redis n'est présent · le désactiver à nouveau.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Active la configuration Redis pour l'application en injectant les variables d'environnement REDIS_HOST et REDIS_PORT dans le service Cloud Run. Karakeep ne nécessite pas Redis ; laissez à false. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis injecté en tant que variable d'environnement REDIS_HOST. Utilisé uniquement lorsque enable_redis est à true (vrai). (par ex., '10.0.0.5') |
| `redis_port` | `"6379"` | Oui | Injecté en tant que `REDIS_PORT`. |

Karakeep n'utilise pas Redis, et le texte du formulaire indique de laisser `enable_redis = false`. Les
trois champs sont transmis au socle, donc les activer injecte bien les variables ; le
conteneur les ignore tout simplement. `redis_auth` ne figure pas sur ce formulaire : le wrapper ne le transmet pas,
aucun mot de passe n'est donc jamais injecté.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_redis = true
redis_host   = ""          # empty: the foundation falls back to the shared NFS VM's IP
redis_port   = "6379"
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour (Update)**. `enable_redis` ne prend pas en compte les mises à jour sans recréation : attendez-vous à une nouvelle révision dotée des variables supplémentaires (environ 2 minutes).

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "REDIS|NFS_SERVER_IP"
```

Attendu : `REDIS_HOST` égal à `NFS_SERVER_IP` (l'IP de la VM NFS — Karakeep monte déjà ce
serveur, la valeur de repli le trouve donc toujours), `REDIS_PORT = 6379` et `REDIS_URL = redis://<ip>:6379`.
Le comportement de Karakeep est inchangé. *Vérifié sur `App_CloudRun` ; non réexécuté sur Karakeep.*

#### Pour aller plus loin {#explore-further-11}

- Karakeep conserve sa file d'attente de jobs dans SQLite (`queue.db`), et non dans Redis, il n'y a donc rien à basculer.
- Dans un projet sans serveur NFS détectable et avec `enable_nfs = false`, `enable_redis = true` avec un `redis_host` vide
  échoue lors du plan (plan) : *"enable_redis = true with an empty redis_host requires either an explicit
  redis_host, enable_nfs = true, or a discoverable NFS server …"*.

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

**Ce que vous allez faire :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement si le champ est vide. (par ex., ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Oui | Lorsque cette option est activée (true), les violations VPC-SC sont consignées dans les logs mais ne sont pas bloquées — recommandé pour un déploiement initial. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la règle Access Context Manager de VPC-SC. Découvert automatiquement à partir du projet si le champ est vide. |
| `enable_audit_logging` | `false` | **No** | Active Cloud Audit Logs de manière détaillée pour tous les services GCP pris en charge dans le projet. |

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

**Mise à jour (Update)** (~3–5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; le déploiement (apply) réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-15}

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

- Les deux secrets de Karakeep sont lus au démarrage de chaque instance. Si la journalisation d'audit est activée, recherchez les entrées `AccessSecretVersion` pour `secret-$PREFIX-karakeep-nextauth-secret` dans Logs Explorer après un démarrage à froid — les entrées d'accès aux données n'existent que lorsque la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-14}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

*Vérifié sur `App_CloudRun`, avec la journalisation d'audit et le chemin de contournement VPC-SC ; non réexécuté sur Karakeep.*

#### Rétablir {#revert-15}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

### Lab 99 — Paramètres du module (Groupe 99) {#lab-99--module-settings-group-99}

> **Objectif :** accorder au compte de service d'exécution un rôle IAM supplémentaire au niveau du projet, et vérifier que
> l'attribution s'applique à l'ensemble du compte.

**Vous allez :** ajouter un rôle · le relire sur le compte · le supprimer.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `additional_cloudrun_sa_roles` | `[]` | **No** | Rôles IAM supplémentaires à accorder au compte de service Cloud Run en plus de l'ensemble standard. |

**`additional_cloudrun_sa_roles`** ajoute des rôles IAM au niveau du projet au compte de service sous lequel
s'exécute la révision (celui partagé par les tenants, ou le compte dédié du Lab 2). Karakeep n'appelle aucune
API Google, il n'en a donc pas besoin ; ce champ existe pour les applications qui en ont l'utilité. Il est transmis au
socle (`Karakeep_CloudRun/main.tf:150`).

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
additional_cloudrun_sa_roles = ["roles/monitoring.viewer"]
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Update** (le formulaire prévient : non sécurisé pour une mise à jour). Une liaison IAM est ajoutée ; le service n'est pas
modifié. Environ 1 à 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
SA=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)")
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~$SA" --format="value(bindings.role)" | grep monitoring.viewer
```

*Code uniquement ; non testé dans le cadre d'un test enregistré.*

#### Points de vigilance {#watch-out-for-15}

- Le rôle est accordé à l'ensemble du compte. Avec le compte partagé par les tenants, chaque application du
  tenant l'obtient — préférez d'abord le compte dédié (Lab 2).

#### Rétablir {#revert-16}

```hcl
additional_cloudrun_sa_roles = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter les services et leurs révisions** (chaque déploiement crée une révision immuable ;
   le trafic bascule vers la révision saine la plus récente) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run services describe "$SERVICE-meilisearch" --project="$PROJECT" --region="$REGION" \
     --format="value(status.conditions[0].status,metadata.annotations['run.googleapis.com/ingress'])"
   ```

2. **Mettez à l'échelle (Scale)** en modifiant les saisies des instances min/max et en cliquant sur **Update** sur la page des détails du
   déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration et non une
   modification manuelle `gcloud` (une modification manuelle serait annulée lors du apply suivant). Conservez
   `max_instance_count = 1` (Lab 4) ; `min_instance_count = 1` maintient l'interrogation en arrière-plan et
   l'actualisation des flux actives au prix d'une instance toujours active.

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** sur la
   page des détails du déploiement ; la nouvelle image est mise en miroir et une nouvelle révision est déployée. Préférez un
   tag de version exact (Lab 3), et copiez les données au préalable (Lab 7).

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~${PREFIX}-karakeep" --format="value(name.basename())"   # nextauth-secret, meili-master-key
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"                   # …-files-export and your jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Copiez le répertoire de données avant toute modification risquée** (changement de version, changement de stockage,
   suppression) — le Lab 7 présente un job qui réalise cette opération. Il n'y a pas de job de base de données à relancer.

6. **Surveillez les quotas régionaux.** Un service permanent (always-on) monopolise le quota de processeur Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui fixe définitivement le service à zéro instance tout en continuant de consommer `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — Karakeep et Meilisearch écrivent leurs journaux en tant que services distincts :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   gcloud run services logs read "$SERVICE-meilisearch" --project="$PROJECT" --region="$REGION" --limit=20
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-data-check\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres pour Logs Explorer :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.
   Karakeep enregistre ses workers d'arrière-plan (exploration, flux, indexation pour la recherche) dans le même flux que
   les requêtes web ; les erreurs d'indexation de recherche sont les éléments à examiner lorsque la recherche ne renvoie rien.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et consultez le nombre de
   requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur
   / de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité (uptime check)** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; confirmez qu'il est vert sous Monitoring → Uptime checks, et examinez Alerting → Policies. Consultez également les panneaux du service `…-meilisearch` : son état de santé ne s'affiche pas sur celui de Karakeep.

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journaux → Explorateur de journaux (Logging → Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Des techniques durables pour les modes de défaillance que vous rencontrerez le plus probablement.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour y détecter des
  erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. Une valeur erronée pour `container_port` (elle doit être
  3000) ou une sonde de démarrage sur un chemin que l'application ne dessert pas empêche la révision de devenir
  prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Une révision ne parvient pas à démarrer car le volume NFS n'a pas pu être monté :** le serveur NFS
  n'est pas encore en cours d'exécution, ou est arrêté. Vérifiez-le sous **Compute Engine → VM instances** et relancez l'action
  **Update** une fois qu'il est `RUNNING`.
- **Votre compte et vos favoris ont disparu après une mise à jour, et seul le premier administrateur doté du
  mot de passe généré peut se connecter :** vérifiez que la
  révision monte toujours le partage NFS à l'emplacement indiqué par `DATA_DIR` (Tâche 2, étape 2). La cause habituelle est
  `enable_nfs = false` (Lab 11) ; les données sont toujours présentes sur le partage.
- **La recherche ne renvoie rien :** vérifiez, dans l'ordre — (1) l'accès sortant (egress) : avec
  `vpc_egress_setting = "PRIVATE_RANGES_ONLY"`, Karakeep ne peut pas joindre le service Meilisearch interne (Lab 5) ; (2) l'index : Meilisearch a été mis à l'échelle à zéro ou a redémarré et son
  index est vide (Lab 13) — réindexez depuis les paramètres d'administration de Karakeep ; (3) les journaux (logs) de Karakeep à la recherche d'erreurs d'indexation. *Issu du code ; non observé sur ce module.*
- **Erreurs SQLite (`database is locked`, `malformed`) dans les journaux :** confirmez
  `max_instance_count = 1` et l'absence de `traffic_split` ; évitez les mises à jour rapprochées (Lab 4).
- **404 sans logs de conteneur :** lisez le titre de la page (Lab 5) — la réponse de l'application, la 404 de Google (absence de `run.invoker` ou chemin géré par le front-end tel que `/healthz`), ou la 404 de l'ingress (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Les favoris restent « pending » (en attente) et les flux ne sont pas actualisés :** l'instance a été mise à l'échelle à zéro, de sorte que
  les workers d'arrière-plan ne s'exécutaient pas (Lab 4). La file d'attente est conservée dans `queue.db` et reprend
  quand une instance démarre ; conservez la valeur par défaut `min_instance_count = 1` si cela a de l'importance.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
- **Test de disponibilité (uptime check) en échec sur un service sain :** il sonde `/healthz` (répondu par le frontal) ou `/` (une redirection) ; utilisez `/api/health` (Lab 14). Aucun test de disponibilité : `min_instance_count` a été abaissé à 0 (Lab 4).
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes se déclenchent avant que quoi que ce soit ne soit modifié (Labs 2, 5, 10).
- **Échec de la mise en miroir de l'image :** consultez **Cloud Build → History**. Un tag `application_version` inexistant provoque un échec ici ; le service conserve sa révision précédente.
- **403 / Erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Si une barrière est active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services toujours actifs (always-on) ; réduisez l'échelle des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — les services Karakeep
et Meilisearch, les deux secrets Secret Manager, le bucket de sauvegardes (`force_destroy`),
les jobs Cloud Run, tout service connexe du Lab 13 et les images Artifact Registry. Les ressources détenues par
**Services_GCP** (le VPC, le serveur NFS, le registre partagé) sont gérées séparément et ne
sont pas supprimées ici. Copiez d'abord le répertoire de données de Karakeep (Lab 7) si vous souhaitez conserver vos
favoris, et téléchargez la copie hors du bucket de sauvegardes avant de supprimer.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

### Notes spécifiques à Karakeep pour les tâches 3 à 6 {#karakeep-specific-notes-for-tasks-36}

- **Vos données constituent un répertoire sur le partage NFS.** `db.db`, `queue.db` et les assets sous
  `/data` contiennent l'ensemble des données ; l'index de recherche est jetable.
- **Une seule instance, toujours.** Conservez `max_instance_count = 1` ; effectuez un scale-up (vertical), pas un scale-out (horizontal).
- **Mises à niveau.** Modifiez `application_version` (Lab 3) ; la nouvelle image est mise en miroir, non construite.

---

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit. Certaines ne sont déclarées que pour refléter le socle : `Karakeep_CloudRun/main.tf` ne les transmet pas, donc leur modification n'a aucun effet — ces lignes le mentionnent.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affiché dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre des déploiements. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | `40` | **No** (Non) | Nombre de crédits de la plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si le paramètre est défini sur vrai (true), les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai (true) pour qu'il soit répertorié publiquement dans le catalogue ; faux le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **No** (Non) | **Not forwarded by this wrapper — the foundation default applies.** (Non transmis par ce wrapper — la valeur par défaut du socle s'applique.) Impose que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est vraie (true), le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `max_revisions_to_retain` | `7` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Définissez à 0 pour désactiver le nettoyage. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Mode d'application pour la politique Binary Authorization. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `additional_containers` | `[]` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Conteneurs SIDECAR dans le pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distinct de additional_services (services séparés). À utiliser pour les sidecars que l'application doit joindre via un protocole non HTTP/loopback que le service inter-services Cloud Run ne peut pas acheminer, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (d'entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `container_resources` | see `variables.tf` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Limites de ressources CPU et mémoire pour le conteneur. cpu_limit accepte les millicores (par ex. '1000m' = 1 vCPU). memory_limit accepte les Mi ou Gi (par ex. '512Mi', '2Gi'). Les demandes (requests) sont facultatives et prennent par défaut les valeurs des limites. Exemple : &#123; cpu_limit = "1000m", memory_limit = "512Mi" }. |
| `job_execution_wait_timeout` | `900` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'avorter. Limite les provisioners qui exécutent des jobs via `gcloud run jobs execute --wait`, afin qu'un job bloqué fasse échouer rapidement l'apply au lieu de stagner jusqu'au timeout externe du build. Réglez cette valeur au moins sur le temps de timeout de la tâche du propre job multiplié par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** ID de secret Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks post-installation réécrivent des valeurs dans SM. Laissez vide en cas de déploiement autonome. |
| `prereq_subnet_cidr_override` | `""` | **No** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Surcharge pour le CIDR du sous-réseau primaire VPC intégré. Lorsqu'il est vide (par défaut), le socle dérive un /24 unique par déploiement à partir de l'identifiant de déploiement aléatoire. Définissez cette valeur sur la valeur précédemment appliquée (par ex. '10.200.0.0/24') sur les déploiements existants pour éviter le remplacement de ressources. |
| `redis_auth` | `""` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec l'authentification activée (AUTH), définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les logs, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à l'état. Définir une valeur MODIFIE également ce que le Socle injecte : tant que cette valeur est vide, le Socle injecte REDIS_URL (redis://hote:port) ; dès qu'elle est définie, le Socle injecte REDIS_AUTH sous forme de SECRET plutôt que de simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit par conséquent le construire lui-même en y intégrant le mot de passe. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Karakeep sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage/la description de l'application, épingler `application_version` à une version exacte de Karakeep et tracer la nouvelle image ainsi que la révision |
| Lab 4 — Runtime et passage à l'échelle | Dimensionner le CPU/la mémoire, comprendre pourquoi Karakeep a besoin d'une instance chaude pour son travail de fond et pourquoi une seule instance constitue la limite |
| Lab 5 — Ingress, VPC & IAP | Rendre la recherche accessible avec l'égresse `ALL_TRAFFIC`, contrôler qui peut accéder à l'URL `run.app` et ajouter la connexion Google devant Karakeep |
| Lab 6 — Environment Variables & Secrets | Transmettre à Karakeep ses propres paramètres (tels que son niveau de journalisation), injecter une variable Secret Manager et observer le déplacement d'une variable nommée selon un secret vers Secret Manager |
| Lab 7 — Backup & Maintenance | Voir ce que l'archive de sauvegarde planifiée enregistre lorsqu'il n'y a pas de base de données, et apprendre à copier soi-même les données NFS de Karakeep |
| Lab 8 — CI/CD & GitHub Integration | Activer Binary Authorization et relire la règle sur les deux services ; parcourir le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Custom Initialisation & SQL | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur Karakeep et à quoi servent les champs de nommage NFS |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Placer un équilibreur de charge HTTPS mondial, un WAF et un CDN devant Karakeep, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage & NFS | Prouver que les fichiers SQLite de Karakeep résident sur le partage NFS et survivent à une nouvelle révision, puis ajouter un montage de compartiment GCS |
| Lab 12 — Database Backend | Comprendre la configuration « sans base de données » de Karakeep, relire le champ unique actif (`NEXTAUTH_URL`) et les protections au moment du plan (plan-time guards) |
| Lab 13 — Cron Jobs, Additional Services & Sidecars | Ajouter des jobs d'initialisation chaînés, un job planifié qui lit le partage NFS et un service compagnon (sibling service) aux côtés du Meilisearch intégré |
| Lab 14 — Observability & Health | Lire les sondes de Karakeep, trouver quelles variables de sonde sont actives, et ajouter un test de disponibilité (uptime check) et une alerte personnalisée |
| Lab 15 — Access & Networking | Éinglez le réseau VPC par son nom au lieu de vous fier à la découverte |
| Lab 16 — Redis Cache | Découvrez ce que le module injecte lorsque Redis est activé — sur une application qui ne l'utilise pas |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
| Lab 99 — Module settings | Accorder au compte de service d'exécution un rôle de projet supplémentaire et constater qu'il s'applique à l'ensemble du compte |
