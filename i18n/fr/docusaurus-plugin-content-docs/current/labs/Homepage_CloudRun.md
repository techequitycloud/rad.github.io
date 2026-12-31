---
title: "Homepage sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Homepage sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Homepage_CloudRun.md @ ce7fdd13 sha256:851bc91cac0c -->

# Homepage sur Cloud Run — Guide de lab {#homepage-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Homepage_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (Tâches 1 à 2) environ 20 à 30 minutes, la plus grande partie consistant à attendre le premier apply ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 6 à 7 heures.

Homepage est un tableau de bord d'application auto-hébergé : une page de liens unique, des favoris et des widgets d'état en direct pour vos autres services, configurés entièrement par le biais de fichiers YAML. Le module **Homepage sur Cloud Run** déploie l'image en amont `ghcr.io/gethomepage/homepage` (tag par défaut `latest`) **telle quelle — il n'y a pas de build** : l'image est copiée dans l'Artifact Registry partagé et exécutée en tant que service Cloud Run v2 (gen2) sur le port 3000. Il n'y a **pas de base de données, pas de Redis et pas de secret**. L'état complet de Homepage réside dans le répertoire `/app/config` (`settings.yaml`, `services.yaml`, `bookmarks.yaml`, `widgets.yaml`, `docker.yaml` et ses logs), que le module monte à partir d'un bucket Cloud Storage, `gcs-<service>-storage`, via GCS Fuse. À chaque démarrage, le point d'entrée propre de l'image initialise tout fichier manquant à partir de ses valeurs par défaut intégrées, de sorte qu'un déploiement frais affiche immédiatement le tableau de bord par défaut de Homepage. Il s'agit d'un wrapper léger : les éléments spécifiques à Homepage (l'image, le port, le montage `/app/config`, `PUID`/`PGID = 1000` et `HOMEPAGE_ALLOWED_HOSTS`) proviennent de la configuration partagée de l'application Homepage, et tout le reste — réseau, stockage, jobs, sécurité et surveillance — provient du socle App_CloudRun.

> **Homepage n'a pas de système de connexion.** Quiconque peut atteindre l'URL voit le tableau de bord ainsi que l'ensemble des liens et widgets qui s'y trouvent. La valeur par défaut `ingress_settings = "all"` le rend public. Pour tout usage allant au-delà d'une démo, ajoutez une authentification Google en amont (Lab 5) avant d'y ajouter de vrais services.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non la conception de tableaux de bord. C'est un lab multiple en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 et 2).** Déployez une configuration de base avec les valeurs par défaut et vérifiez-la, y compris une modification de configuration effectuée directement dans le bucket. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers le processus configuration → apply → vérification → exploration → retour arrière. Deux groupes (SQL personnalisé, base de données) n'ont aucune action à réaliser car il n'y a pas de base de données ; leurs labs expliquent pourquoi et présentent les mécanismes de protection. Le groupe de sauvegarde sauvegarde le bucket de Homepage au lieu d'une base de données.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Homepage avec les valeurs par défaut, ouvrir le tableau de bord, le modifier en éditant un fichier YAML dans son bucket et identifier chaque ressource créée | 20 à 30 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des étiquettes de coût, et exécuter Homepage sous son propre compte de service au lieu de celui partagé par le locataire | 20 à 25 min | Non | Isolation seule : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'application, incrémenter `application_version` et tracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur/la mémoire, supprimer les démarrages à froid (cold starts), exécuter plusieurs instances, répartir le trafic entre les révisions et identifier la provenance de l'image | 30 à 40 min | Oui (instance always-on) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer une authentification Google en amont d'un tableau de bord dépourvu de connexion native | 15 à 30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et attribuer des libellés/annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Vérifier ce que la sauvegarde planifiée copie lorsqu'il n'y a pas de base de données, et sauvegarder vous-même le bucket de configuration de Homepage | 10 à 15 min | Non | Aucun |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur Homepage, qui ne possède pas de base de données | 5 min | Non | Aucun |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer Homepage derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé | 30 à 45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : un DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un bucket et un second montage GCS Fuse sans perdre le montage `/app/config`, et prouver que la configuration survit à une nouvelle révision | 25 min | Faible | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Comprendre la configuration « sans base de données » de Homepage et les garde-fous au moment du plan qui la maintiennent cohérente | 10 min | Non | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation qui écrit dans le bucket de configuration, et un job planifié qui vérifie le point de terminaison de santé | 25 min | Faible | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read Homepage's probes, add an uptime check on `/api/healthcheck`, and a custom alert | 20 min | Small | None |
| [Lab 23](#lab-23--vpc-service-controls--audit-logging-group-23) | 23 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20 à 30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Homepage depuis la plateforme RAD, ouvrir son tableau de bord et localiser chaque ressource qu'elle provisionne.
- Expliquer où Homepage conserve sa configuration et la modifier sans redéployer.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service
  partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même
  au préalable — la plateforme détecte automatiquement s'il existe déjà dans le
  projet cible et, sinon, le provisionne avant ce module (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL` et `BUCKET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérification par relecture de l'objet déployé.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Homepage (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'onglet **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page de statut du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme copie `ghcr.io/gethomepage/homepage:latest` dans l'Artifact Registry partagé
   (un `crane copy` Cloud Build, sans compilation), crée le bucket `storage` et démarre le service
   avec le bucket monté sur `/app/config`. Il n'y a pas de base de données, pas de secret et pas
   de job d'initialisation, un premier déploiement est donc rapide ; prévoyez environ **5 à 15 minutes** lorsque
   `Services_GCP` existe déjà (la plateforme le provisionne au préalable dans le cas contraire, ce qui prend plus de temps).
   *Non chronométré lors de l'exécution de référence.*

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~homepage" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   BUCKET="gcs-$SERVICE-storage"
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "Config bucket: $BUCKET"
   ```

La référence avec les valeurs par défaut : 1 vCPU / 512 MiB, passage à zéro (`min_instance_count = 0`), jusqu'à
trois réplicas (`max_instance_count = 3` — sans risque ici, car Homepage ne conserve aucun état à écriture unique), facturation du CPU basée sur les requêtes, gen2, pas de base de données (`database_type = "NONE"`,
`enable_cloudsql_volume = false`), pas de NFS, Redis désactivé et deux buckets : `gcs-$SERVICE-storage`
(monté sur `/app/config` avec `uid=1000,gid=1000`, mode de fichier `0664`) et `gcs-$SERVICE-backups`
(toujours créé par le socle ; la sauvegarde nocturne des fichiers y copie la configuration).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **No** | L'ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Vérifiez le point de terminaison de santé (health endpoint) et le tableau de bord :

   ```bash
   curl -s -w "\n%{http_code}\n" "$SERVICE_URL/api/healthcheck"     # the probe path
   curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "$SERVICE_URL/"
   ```

   Attendez-vous à `200` pour les deux ; `/` renvoie la page du tableau de bord. *`/` → 200 (une page de 50 Ko) et les deux
   sondes réussissant sur `/api/healthcheck` ont été mesurés sur ce module le 18/11/2026.* Un démarrage à froid après que le service soit
   redescendu à zéro ajoute quelques secondes à la première requête.

2. Ouvrez `$SERVICE_URL` dans un navigateur. **Il n'y a pas d'assistant d'installation ni de connexion** : Homepage affiche
   son tableau de bord par défaut directement à partir des fichiers que son point d'entrée a amorcés dans `/app/config`.

3. Découvrez où réside réellement la configuration — dans le bucket, et non dans le conteneur :

   ```bash
   gcloud storage ls "gs://$BUCKET/"
   gcloud storage cat "gs://$BUCKET/settings.yaml"
   ```

   Attendez-vous à voir les fichiers YAML répertoriés dans la Vue d'ensemble (ainsi qu'un dossier `logs/`).

4. Modifiez le tableau de bord sans redéployer. Téléchargez `services.yaml`, ajoutez un groupe et transférez-le
   à nouveau :

   ```bash
   gcloud storage cp "gs://$BUCKET/services.yaml" ./services.yaml
   cat >> ./services.yaml <<'EOF'
   - Lab:
       - Google Cloud Console:
           href: https://console.cloud.google.com/
           description: Added from the lab
   EOF
   gcloud storage cp ./services.yaml "gs://$BUCKET/services.yaml"
   ```

   Rechargez la page : un groupe **Lab** avec le nouveau lien apparaît. Homepage lit son YAML à chaque
   requête, mais le montage met en cache les métadonnées des fichiers pendant 60 secondes (`stat-cache-ttl=60s`), prévoyez donc jusqu'à
   une minute. Si le fichier auquel vous avez ajouté du contenu n'était pas une liste de groupes, la page affiche à la place une erreur YAML — corrigez le fichier et téléchargez-le à nouveau. *Comportement du produit et du montage issu du code ; non
   testé lors de l'exécution de référence.*

5. Vérifiez ce que le module a injecté :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('HOMEPAGE_ALLOWED_HOSTS','PUID','PGID','DB_HOST','DB_NAME','DB_PORT')})"
   ```

   Attendez-vous à `HOMEPAGE_ALLOWED_HOSTS = *`, `PUID = 1000`, `PGID = 1000`. Le socle injecte également
   `DB_NAME`, `DB_PORT = 0` et un `DB_HOST` vide même s'il n'y a pas de base de données ; Homepage
   les ignore (comportement connu, sans effet ici).

Ce que la configuration de référence a provisionné, en un coup d'œil :

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # $SERVICE-files-export (Lab 7)
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"                         # none
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"                             # storage + backups
```

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter
> Homepage avec son propre compte de service à moindre privilège au sein d'un projet partagé.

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
resource_labels              = { environment = "lab", team = "platform" } # lowercase keys/values
dedicated_service_account_id = "homepage-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: homepage-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~homepage-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Homepage still works under the new identity, including its config mount
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
gcloud storage ls "gs://$BUCKET/"                          # the YAML files are still there
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du bucket de configuration pour voir l'attribution par bucket reçue
  par le compte dédié : `gcloud storage buckets get-iam-policy "gs://$BUCKET"`. Homepage n'a pas de secrets propres,
  il n'y a donc aucune attribution par secret à examiner.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte tous les jobs et le service ; effectuez cette opération
  durant une période creuse. Le vider ramène Homepage sur le compte partagé.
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

*Vérifié sur `Odoo_CloudRun`, Groupe 2 — compte dédié, étiquettes et politiques d'alerte ; non réexécuté sur Homepage.* Le rôle `cloudsql.client` dans la liste attendue est accordé à chaque compte dédié, que l'application dispose ou non d'une base de données.

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, suivre la mise à niveau d'une version
> jusqu'à une image nouvellement mise en miroir et une révision, et restreindre la liste des hôtes autorisés de Homepage.

**Vous allez :** définir un nom d'affichage et une description · épingler `application_version` et observer la mise en miroir et le déploiement du nouveau
tag · restreindre `HOMEPAGE_ALLOWED_HOSTS` au vrai nom d'hôte ·
confirmer quel nom ne doit jamais changer.
**Temps :** 15 à 20 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"homepage"` | **No** | Identifiant interne pour le service Homepage. Utilisé comme nom de base pour le service Cloud Run, le référentiel Artifact Registry et les secrets Secret Manager. Doit commencer par une lettre, 1 à 20 caractères alphanumériques minuscules ou tirets (par exemple, 'homepage', 'homepage-prod'). |
| `application_display_name` | `"Homepage"` | Oui | Nom lisible par l'homme affiché dans l'UI de la plateforme et la console Cloud Run (par exemple, 'Homepage'). |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif du déploiement (par exemple, 'Homepage pour les applications d'IA'). |
| `application_version` | `"latest"` | Oui | Tag de version de l'image Docker de Homepage. Utilisez 'latest' pour la version la plus récente, ou épinglez une version spécifique (par exemple, 'latest', '6.5.5'). |
| `homepage_allowed_hosts` | `"*"` | Oui | Valeur de la variable d'environnement HOMEPAGE_ALLOWED_HOSTS : une liste autorisée (séparée par des virgules, sans espaces) de noms d'hôtes que Homepage acceptera dans l'en-tête Host pour ses appels de données de widgets /api/* (requis depuis la v1.0 ; une valeur non définie ou ne correspondant pas renvoie une erreur 400 pour chaque widget basé sur une API, tandis que le squelette de la page se charge toujours). Homepage ne dispose d'aucune authentification propre ; cette vérification ne constitue donc pas la véritable limite de contrôle d'accès de l'application — déployez de toute façon derrière IAP, un VPN ou un proxy inverse. Défini par défaut sur '*' (la porte de sortie documentée de l'éditeur) car la prédiction exacte du nom d'hôte n'est pas fiable sur ce catalogue ; restreignez au(x) vrai(s) nom(s) d'hôte une fois connu(s), par exemple 'myapp-xyz.run.app'. |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Homepage (lab)"           # free text, safe to change any time
description              = "Team dashboard (lab)"     # written to the Cloud Run service description
application_version      = "<an exact tag>"           # e.g. a v1.x.y tag from ghcr.io/gethomepage/homepage
homepage_allowed_hosts   = "<service>-<project-number>.<region>.run.app"   # your run.app host, no scheme
```

Choisissez un tag existant sur la page des releases `gethomepage/homepage` ; le tag par défaut `latest` change à chaque publication en amont, et l'épinglage permet de rendre les déploiements ultérieurs reproductibles. Pour `homepage_allowed_hosts`, prenez la partie hôte de `$SERVICE_URL` (`echo "${SERVICE_URL#https://}"`).
Cloud Run dessert également le même service sur un second hôte `run.app` basé sur un hachage ; si vous naviguez vers les deux, indiquez-les tous les deux, séparés par une virgule et sans espace.

**Ce que font les champs propres à Homepage dans ce groupe :**

- `description` transite par la configuration de Homepage vers le module socle, qui l'écrit dans le champ `description` du service Cloud Run. *Code uniquement.*
- `homepage_allowed_hosts` devient la variable d'environnement `HOMEPAGE_ALLOWED_HOSTS`. Homepage (v1.0 et versions ultérieures) vérifie l'en-tête `Host` de chaque appel `/api/*` effectué par ses widgets par rapport à cette liste ; un hôte absent de cette liste reçoit une erreur **400** tandis que le squelette de la page se charge tout de même, le symptôme étant donc des widgets qui ne se remplissent jamais. La valeur par défaut `*` accepte n'importe quel hôte. Il ne s'agit **pas** d'un contrôle d'accès — Homepage ne possède aucun mécanisme de connexion dans un cas comme dans l'autre —, restreignez donc cette valeur par mesure d'hygiène et utilisez le lab 5 pour une véritable protection.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update** (Mise à jour) avec le mode avancé. L'image est préconstruite, donc un changement de version **met en miroir** le nouveau tag dans Artifact Registry (un court build `crane copy` Cloud Build, sans compilation) et crée une nouvelle révision ; la modification de la liste des hôtes autorisés est une modification d'environnement qui crée également une révision. Rien n'est détruit, et la configuration dans le compartiment (bucket) reste intacte.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# The image the revision runs, and the tag behind it
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"   # …/homepage:<your tag> (or its digest)
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# The allowlist and the description
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; s=json.load(sys.stdin); print(s['metadata'].get('annotations',{}).get('run.googleapis.com/description')); \
print([x for x in s['spec']['template']['spec']['containers'][0]['env'] if x['name']=='HOMEPAGE_ALLOWED_HOSTS'])"
```

Rechargez le tableau de bord via `$SERVICE_URL` : les widgets se chargent toujours. *Mise à niveau de version et nouvelle révision vérifiées sur `App_CloudRun` ; le chemin de mise en miroir préconstruit lui-même a été mesuré sur ce module (`image.prebuilt`). Le comportement de la liste autorisée provient des commentaires de la configuration de Homepage et n'a pas été testé.*

#### Pour aller plus loin {#explore-further-1}

- Définissez `homepage_allowed_hosts = "example.invalid"`, appliquez et ouvrez le tableau de bord : la page s'affiche mais chaque widget reposant sur une API échoue, et l'onglet réseau du navigateur affiche `400` sur les appels `/api/…`. Rétablissez la valeur initiale ensuite.
- Laissez `application_version = "latest"` et appliquez à nouveau après une publication en amont : le tag est réutilisé, lisez donc plutôt le condensé (digest) (`gcloud run revisions describe <rev> --project="$PROJECT" --region="$REGION" --format="value(status.imageDigest)"`).

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier apply**, même si le formulaire n'affiche aucun avertissement. Ces deux éléments sont intégrés dans chaque nom de ressource ; une modification crée un tout nouveau service ainsi qu'un nouveau compartiment `storage` vide, et l'ancien compartiment contenant votre fichier YAML est détruit en même temps que l'ancien service.
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.
- Si vous ajoutez ultérieurement Cloud Armor (Lab 10) ou un domaine personnalisé, ajoutez également ce nom d'hôte à `homepage_allowed_hosts`, sous peine de voir ses widgets échouer.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Homepage"
homepage_allowed_hosts   = "*"
# keep application_version pinned (recommended) or set it back to "latest"
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner Homepage, supprimer les démarrages à froid, exécuter plusieurs instances, déployer en toute sécurité
> avec le fractionnement du trafic, et voir exactement d'où provient son image.

**Vous allez :** modifier le processeur (CPU) et la mémoire · conserver une instance active (warm) · tagger et répartir le trafic entre les révisions · relire le condensé (digest) de l'image mise en miroir.
**Durée :** 30 à 40 min · **Coût :** oui — `min_instance_count = 1` maintient une instance active en permanence · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer Homepage. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur (par exemple, « 1000m », « 2000m »). |
| `memory_limit` | `"512Mi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Homepage est un serveur autonome Next.js léger ; le plancher de gen2 à 512Mi est amplement suffisant (par exemple, '512Mi', '1Gi'). |
| `min_instance_count` | `0` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en exécutant. La configuration de Homepage est lue dynamiquement à partir du disque à chaque requête (pas de cache en mémoire) et son amorçage unique au premier démarrage est idempotent, de sorte que le passage à l'échelle zéro (scale-to-zero) est sans danger (par exemple, 0). |
| `cpu_always_allocated` | `false` | Oui | Conserver le processeur entre les requêtes (facturation basée sur les instances). Nécessaire pour le travail effectué par l'application sans requête : planificateurs, workers de file d'attente, jobs programmés. Valeur par défaut `false` : processeur uniquement pendant le traitement d'une requête, ce qui coûte moins cher. |
| `max_instance_count` | `3` | Oui | Nombre maximal d'instances de conteneur Cloud Run. Homepage ne comporte pas d'état à auteur unique (contrairement aux applications qui persistent dans un seul settings.json), de sorte que la présence de plusieurs instances simultanées est sans danger (par exemple, 3). |
| `container_port` | `3000` | Oui | Port TCP sur lequel le conteneur Homepage écoute. Cloud Run achemine le trafic HTTP entrant vers ce port. Défini par défaut sur 3000 (le serveur autonome Next.js de Homepage) (par exemple, 3000). |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez « gen2 » (recommandé) pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour une requête unique avant le renvoi d'une erreur 504 (timeout). Plage valide : 0 à 3600 (par exemple, 300). |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run (par exemple, &#123; "run.googleapis.com/ingress" = "internal" }). |
| `service_labels` | `{}` | Oui | Libellés (labels) personnalisés appliqués spécifiquement à la ressource de service Cloud Run (par exemple, &#123; category = "production", tier = "database" }). |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur Homepage dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les réplicas Cloud Run pour les déploiements canary ou blue-green. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers le dernier réplica. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Homepage est un serveur Next.js HTTP/1.1 standard sans exigence gRPC/h2c ; utilisez 'http1' (valeur par défaut) (par exemple, 'http1' ou 'h2c'). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage du socket Cloud SQL Auth Proxy. Non applicable — Homepage ne possède pas de base de données Cloud SQL. |
| `container_image` | `""` | Oui | URI de l'image pour `prebuilt` (requis alors — vérification au moment du plan), ou source de mise en miroir. |
| `container_image_source` | `"prebuilt"` | **Non** | Détermine la provenance de l'image conteneur. Utilisez 'prebuilt' pour déployer directement l'image officielle ghcr.io/gethomepage/homepage, ou 'custom' pour compiler l'image à partir du code source. Par défaut à 'prebuilt' — Homepage fournit une image réellement préconstruite ne nécessitant aucune personnalisation au moment du build. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit           = "1000m"    # Homepage is a light Next.js server; 1 vCPU is plenty
memory_limit        = "1Gi"      # gen2's floor is 512Mi; more only if you load many widgets
min_instance_count  = 1          # no cold starts
max_instance_count  = 3
timeout_seconds     = 120
service_labels      = { tier = "dashboard" }
service_annotations = { "lab/owner" = "<your-email>" }
```

**Ce que font les champs spécifiques à Homepage ici.** `cpu_limit`, `memory_limit`, `min_instance_count`
et `max_instance_count` sont transmis à la configuration de Homepage et deviennent les limites et
les seuils de mise à l'échelle de la révision. `container_port` est également fusionné dans cette configuration, il est donc actif — et il
doit rester **3000**, le port sur lequel écoute le serveur de Homepage. `container_image_source` reste
`prebuilt` : la configuration de Homepage n'a pas de Dockerfile, donc `custom` n'a rien à builder.
`container_image` remplace l'image que le module utiliserait autrement
(`ghcr.io/gethomepage/homepage`) ; laissez-le vide. `cloudsql_volume_mount_path` n'a aucun effet —
il n'y a pas de volume Cloud SQL. Contrairement à la plupart des applications de ce catalogue, plusieurs instances sont sans danger :
lisez le même YAML depuis le bucket et aucune n'écrit d'état partagé.

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et à **une nouvelle révision**. Environ 2 à 4 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|timeoutSeconds|tier:|lab/owner"

# Where the image came from: the shared repository, at the upstream amd64 digest
gcloud run revisions describe "$(gcloud run services describe "$SERVICE" --project="$PROJECT" \
  --region="$REGION" --format='value(status.latestReadyRevisionName)')" \
  --project="$PROJECT" --region="$REGION" --format="value(spec.containers[0].image,status.imageDigest)"
```

Attendu : `memory: 1Gi`, `minScale: '1'`, `maxScale: '3'`, `timeoutSeconds: 120`, votre label et
votre annotation ; le chemin de l'image se trouve dans `shared-repo-…/homepage`, et son empreinte (digest) est l'entrée `linux/amd64`
de l'image amont. *Champs d'exécution vérifiés sur `Odoo_CloudRun`, Groupe 4 ; le miroir et l'empreinte ont été
mesurés sur ce module.*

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

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"` ; chaque
  tag obtient sa propre URL (`https://canary---...run.app`). Les deux révisions desservent le **même**
  tableau de bord, car le YAML réside dans le bucket partagé, et non dans la révision. Les entrées dont la somme
  n'est pas égale à 100 font échouer le plan.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `container_port` doit rester 3000 ; toute autre valeur fait échouer la sonde de vivacité et la nouvelle révision
  ne reçoit jamais de trafic.
- `execution_environment = "gen1"` casserait le montage GCS Fuse de `/app/config`, qui nécessite
  gen2.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité du Lab 14 ; revenir à 0
  le supprime.

#### Rétablir {#revert-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "512Mi"
min_instance_count  = 0
max_instance_count  = 3
timeout_seconds     = 300
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Le retour arrière (rollback) crée une révision supplémentaire et arrête la facturation continue (always-on).

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` de Homepage et exiger une
> connexion Google avant que quiconque ne voie le tableau de bord — la seule authentification qu'il aura.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) l'IAP et voir les barrières de sécurité (guardrails) au moment du plan.
**Temps :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic sont autorisées à atteindre le service Cloud Run. Utilisez 'all' pour un accès public par Internet (Homepage est un tableau de bord destiné aux navigateurs, consulté directement), 'internal' pour un accès VPC uniquement, ou 'internal-and-cloud-load-balancing' lorsqu'il est placé derrière un équilibreur de charge (Load Balancer). |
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

Mise à jour sur place (in-place), environ 2 minutes. Pas de nouvelle base de données ni de modifications de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite de nouveau `ingress_settings = "all"` et confirmez que `/` renvoie 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé voit le tableau de bord.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` montre
  l'agent de service IAP comme invoqueur et aucun `allUsers`.
- **Filets de sécurité, sans marque :** configurez `enable_iap = true` sans utilisateur, ou dans un projet sans
  écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est délibéré : activer l'IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Homepage accessible par
  personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Homepage — les requêtes côté serveur
  que ses widgets effectuent vers les services que vous listez — via le VPC et Cloud NAT. Utilisez cette option lorsqu'un widget
  doit atteindre une ressource sur une adresse privée. Vérifiez que le service renvoie toujours 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic entrant interne ;
  page `Error 404 (Not Found)!!1` de Google = autorisation d'invocation manquante ; propre page 404 de Homepage =
  chemin erroné.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- L'IAP est la **seule** authentification dont dispose Homepage — il n'a pas de système de connexion propre. Avec l'IAP désactivé et
  `ingress_settings = "all"`, le tableau de bord et chaque lien qu'il contient sont publics.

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

*Vérifié sur `Odoo_CloudRun`, Groupe 5 — 404 de trafic entrant interne et gardes d'IAP au moment du plan ; non réexécuté sur Homepage.*

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant que vous auriez placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en clair nommée comme un identifiant en secret · ajouter une annotation de service personnalisée et des labels de service.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte brut injectées dans la révision Cloud Run. (ex. &#123; NODE_ENV = "production" }) |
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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence secrète y figure — pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`. Homepage ignore ces variables ; elles servent uniquement à démontrer la livraison. (Homepage peut lire des variables d'environnement dans son YAML via des espaces réservés `{{HOMEPAGE_VAR_…}}`, ce qui est la méthode pour passer la clé API d'un widget sans l'écrire dans le bucket — *comportement produit de Homepage, non testé ici*.) *Vérifié sur `App_CloudRun`, Groupe 6 ; non réexécuté sur Homepage.*

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "${SERVICE}-env-lab-password" --project="$PROJECT" --format="yaml(rotation,topics)"` (utilisez le nom affiché par la commande de liste ci-dessus). Essayez `"604800"` sans `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est soumis à rotation.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** découvrir ce que la sauvegarde planifiée du socle copie sur un module sans
> base de données, et récupérer votre propre copie de ce qui compte — le bucket de configuration.

**Vous allez :** trouver le job de sauvegarde des fichiers et son planning · voir ce que `backup_retention_days`
fait ici · apprendre ce qu'un import fait ici · copier le YAML de Homepage hors de son bucket et le restaurer.
**Temps :** 10–15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron pour les sauvegardes automatisées en UTC. Laissez vide pour désactiver (ex. : '0 2 * * *'). |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex. 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'import de sauvegarde lors du déploiement. Configurez backup_source, backup_file et backup_format avant l'activation. |
| `backup_source` | `"gcs"` | **Non** | Système source pour l'import de sauvegarde. Utilisez 'gcs' pour Cloud Storage ou 'gdrive' pour Google Drive (ex. : 'gcs'). |
| `backup_uri` | `""` | **Non** | Non utilisé. L'importation lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'identifiant de fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"tar"` | Oui | Format du fichier de sauvegarde (ex. : 'tar'). |

**Ce qui s'applique ici.** Avec `database_type = "NONE"`, le socle ne trouve aucune instance Cloud SQL et
ne crée donc aucun job `db-export`. Puisque ce site possède son propio bucket, il crée à la place le job
`$SERVICE-files-export`, et le planificateur `$SERVICE-backup-schedule` le lance à
`backup_schedule`. Le job copie les fichiers de `gcs-$SERVICE-storage` dans `files/storage/` du
bucket de sauvegardes `gcs-$SERVICE-backups` ; un site sans dossier sur le disque partagé n'obtient aucun
archive `backups/backup-<time>.tar.gz`, seulement cette copie. `backup_retention_days` n'a rien à
supprimer sur ce site : le job de sauvegarde supprime les archives plus anciennes que ce nombre de jours, et un site ne comportant que
des buckets n'en a pas ; la copie en cours d'exécution dans `files/` n'est jamais purgée. `enable_backup_import = true` n'est plus
refusé au moment du plan ; la fin de l'étape 3 indique son rôle ici. `backup_uri` n'est pas utilisé ;
l'import lit `backup_file`.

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

Ne soumettez pas `enable_backup_import = true` sur ce site en cours d'exécution. Avant l'existence de la sauvegarde des fichiers, le plan la refusait (*"enable_backup_import = true requires database_type to be set to a valid database engine (not "NONE")."*). Désormais, la mise à jour crée le job `$SERVICE-files-import` et l'exécute. Un site sans dossier sur le disque partagé n'a pas d'archive, donc `backup_file` peut rester tel quel : le job copie chaque bucket depuis `files/<bucket>/` du bucket de sauvegardes du site, et ce uniquement lorsqu'aucun des buckets du site ne contient de fichier. Sur ce site en cours d'exécution, dont le bucket contient des fichiers, il s'arrête avec l'erreur *"ERROR: bucket … already holds files. Files that are there are never replaced. Nothing has been changed."* (ou, tant qu'aucune sauvegarde n'a encore été exécutée, avec *"… holds no copy of a bucket of this site, so there is nothing to restore."*) et la mise à jour échoue. Pour restaurer, déployez un nouveau site avec `deploy_application = false`, copiez le dossier `files/` de l'ancien bucket de sauvegardes du site dans le nouveau (`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), puis mettez à jour avec `deploy_application = true` et `enable_backup_import = true` ; consultez *A site that has only buckets* dans le [guide App_CloudRun](../modules/App_CloudRun.md). *Lu à partir du code du socle (`App_CloudRun/files_backup.tf` et ses deux scripts) ; non exécuté sur Homepage. La configuration « sans base de données » est validée sur `App_CloudRun`.*

**Sauvegarder Homepage elle-même.** Tout son état réside dans le YAML de `gs://$BUCKET`. Copiez-le à l'extérieur, et recopiez-le pour restaurer :

```bash
mkdir -p ./homepage-config-backup
gcloud storage rsync "gs://$BUCKET/" ./homepage-config-backup/ --recursive
# restore later (overwrites the bucket's copies):
gcloud storage rsync ./homepage-config-backup/ "gs://$BUCKET/" --recursive
```

Ou conservez le YAML dans un dépôt Git et traitez le bucket comme une cible de déploiement. *Non testé ici.*

#### Points de vigilance {#watch-out-for-5}

- Le bucket `storage` est créé avec `force_destroy = true` : **la suppression du déploiement supprime votre configuration.** Copiez-la d'abord à l'extérieur.

#### Rétablir {#revert-5}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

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

Attendez-vous à un déclencheur (trigger) dont le nom contient votre tenant et le nom de votre application, ainsi qu'un nouveau build (et une nouvelle révision) pour chaque push sur la branche. *Vérifié sur `App_CloudRun`, Groupe 8 ; non réexécuté sur Homepage.* La vérification binaire (Binary Authorization) par rapport à une image **précédemment construite et mise en miroir** (le chemin du digest qu'emprunterait Homepage) n'a été testée sur aucun module — la plateforme de référence ayant la vérification binaire désactivée — considérez donc cette combinaison comme relevant du *code uniquement*. Homepage n'a pas de code source à compiler, un déclencheur CI/CD n'a donc de sens que si vous maintenez votre propre image Homepage.

#### Pour aller plus loin {#explore-further-5}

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

> **Objectif :** comprendre que les scripts SQL personnalisés nécessitent une base de données et que le module les refuse au lieu de ne rien faire silencieusement.

**Vous allez :** soumettre la fonctionnalité et lire le refus au moment du plan · voir ce que font les deux champs NFS de ce groupe.
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécuter des scripts SQL personnalisés depuis un bucket GCS. Non applicable à Homepage (pas de base de données SQL). |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant des scripts SQL. Non applicable à Homepage. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin pour les scripts SQL dans GCS. Non applicable à Homepage. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL en tant qu'utilisateur root. Non applicable à Homepage. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. Homepage n'en a pas.

`nfs_instance_name` et `nfs_instance_base_name` se trouvent dans ce groupe sur le formulaire mais appartiennent à NFS (Lab 11) : ils choisissent quel serveur NFS utiliser, ou nomment celui que le module créerait, et ne sont lus que lorsque `enable_nfs = true`. Homepage conserve sa configuration sur un bucket et non sur NFS, ne les touchez donc pas.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Le plan échoue : *"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not "NONE")."* Rien n'est modifié. `custom_sql_scripts_use_root` est lu uniquement par ce job.

#### Étape 3 — Vérifier {#step-3--verify-7}

La dernière opération du déploiement affiche l'échec du plan et le service continue de desservir sa révision actuelle (`curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` → 200). *La protection est assurée par la validation du socle ; l'absence de base de données (« no database ») est validée sur `App_CloudRun`.*

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Homepage derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application web (WAF), d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder à Homepage sur un nom d'hôte `nip.io` automatique · prouver que les sondes de XSS et d'injection SQL sont bloquées · activer le CDN.
**Durée :** 30–45 min (le provisionnement du certificat prend le plus clair du temps) · **Coût :** oui — une règle de forwarding global, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une politique de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global (Global HTTPS Load Balancer). |
| `admin_ip_ranges` | `[]` | Yes | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. ['203.0.113.0/24']) |
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor est à true. (par ex., ['homepage.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneurs sans tag d'Artifact Registry. (ex. : true) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage. Cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : définir 7 jours laisse la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. Définissez sur 0 pour désactiver. (ex. : 30) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage. Cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : définir 7 jours laisse la politique du dépôt à la valeur de 30 jours de Services_GCP. |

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

# Homepage through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                                # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                                    # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
comprennent votre plage administrative, les règles préconfigurées SQLi/XSS/LFI/RCE et un blocage basé sur le taux, et les deux URL de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-6}

- **Domaine personnalisé :** créez un enregistrement `A` pour `dashboard.<your-domain>` pointant vers `LB_IP`, puis configurez `application_domains = ["dashboard.<your-domain>"]`. Surveillez le certificat avec `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le protocole HTTP sur le port 80 redirige vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès au CDN sur un élément statique : trouvez-en un avec `curl -s "https://$LB_HOST/" | grep -o '/_next/static/[^"]*\.js' | head -1`, puis demandez-le deux fois avec `curl -sI` et recherchez l'en-tête `age`.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-7}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Naviguez via le nom d'hôte de l'équilibreur de charge une fois que Cloud Armor est actif ; l'URL `run.app` est fermée. Si vous avez durci `homepage_allowed_hosts` lors du Lab 3, ajoutez le nouveau nom d'hôte, sous peine de voir les widgets échouer avec une erreur 400.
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

*Vérifié sur `Odoo_CloudRun`, Groupe 10 — équilibreur de charge, certificat nip.io, politique WAF associée et code 403 sur les sondes ; non réexécuté sur Homepage.*

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter des buckets et des montages GCS Fuse **sans perdre le montage `/app/config`
> de Homepage**, et prouver que la configuration est pérenne.

**Vous allez :** ajouter un bucket et un second montage GCS Fuse à côté de celui du module ·
effectuer une séquence écriture-redémarrage-lecture sur la configuration · comprendre pourquoi NFS n'est pas nécessaire.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK
créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | `[]` | **Non** | Buckets GCS supplémentaires à provisionner. Le bucket de stockage de Homepage est créé automatiquement. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) monté dans le service Cloud Run. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (ex. : '/mnt/nfs') |
| `gcs_volumes` | `[]` | **Non** | Buckets GCS à monter en tant que volumes de système de fichiers via GCS Fuse. Le bucket de stockage de Homepage est ajouté automatiquement. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés (keyring) et une clé de chiffrement de stockage KMS CMEK. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK des images de conteneurs dans Artifact Registry. |

> **Vos entrées `gcs_volumes` sont ajoutées au propre montage du module**, mises en correspondance par `name`
> (`App_CloudRun/modules.tf`, `final_gcs_volumes_raw`). Seule une entrée nommée `storage` remplace le
> montage `/app/config` ; n'utilisez donc pas ce nom : avec un autre chemin, ou sans les options `uid`/`gid`,
> Homepage perd sa configuration enregistrée.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
storage_buckets = [
  { name_suffix = "assets" },                       # a new bucket for the extra mount
]
gcs_volumes = [
  # A new mount; bucket_name empty = derived from the storage_buckets entry "assets"
  { name = "assets", bucket_name = "", mount_path = "/app/public/images", readonly = true },
]
```

`/app/public/images` est l'emplacement à partir duquel Homepage sert les images locales (référencez-y une image en YAML sous la forme
`/images/<file>`). *Comportement produit de Homepage, non testé ici.*

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-assets` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|mountOptions"
# expect gcs-$SERVICE-storage at /app/config and gcs-$SERVICE-assets at /app/public/images
```

**Séquence écriture-redémarrage-lecture sur la configuration.** Effectuez la modification de la tâche 2 (ou changez `title:` dans
`settings.yaml`) dans le bucket, puis forcez une nouvelle révision et relisez-la :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
curl -s "$SERVICE_URL/" | grep -o "Added from the lab"     # still there
```

La modification persiste car elle réside dans le bucket, et non dans la révision. (La prochaine **Mise à jour**
supprime à nouveau la variable `LAB_RESTART` ; c'ens sans conséquence.) *Création de bucket et montage GCS Fuse
avec écriture-redémarrage-lecture vérifiés sur `Odoo_CloudRun`, Groupe 11 ; non réexécuté sur Homepage. Le fait
que vos entrées `gcs_volumes` soient ajoutées à celles du module est déduit du code du socle.*

#### Pour aller plus loin {#explore-further-7}

- Téléchargez une image : `gcloud storage cp ./logo.png "gs://gcs-$SERVICE-assets/"`, puis référencez
  `/images/logo.png` comme service `icon:` dans `services.yaml`.
- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://$BUCKET" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-8}

- `create_cloud_storage = false` empêche le module de créer `gcs-$SERVICE-storage` ; le
  montage `/app/config` se retrouve alors sans bucket et est supprimé, et la configuration est éphémère.
- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy`
  vaut true par défaut). Ne supprimez jamais le bucket `storage` du module.
- `enable_nfs` n'est pas nécessaire : l'état de Homepage se résume à quelques petits fichiers YAML et le bucket
  les contient. Activer NFS monte un partage vide sur `nfs_mount_path` que Homepage n'utilise jamais.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-assets` et le montage supplémentaire. Le propre montage `/app/config` du module est conservé.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** comprendre la configuration « sans base de données » de Homepage et les gardes-fous au moment du plan qui
> garantissent sa cohérence.

**Vous allez :** confirmer qu'aucune base de données, aucun utilisateur ni aucun proxy n'existe · observer les variables `DB_*` restantes ·
soumettre une rotation de mot de passe et lire le refus.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Non référencé — Homepage ne possède pas de base de données SQL ; database_type est fixé à NONE par Homepage_Common. |
| `database_password_length` | `32` | **No** | Longueur du mot de passe de la base de données généré aléatoirement. Non référencé — Homepage n'a pas de base de données SQL. Transmis au socle pour des raisons de compatibilité. (par ex. 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version de Secret Manager alors que la base de données détient toujours l'ancienne, et l'ancienne version est détruite, ce qui empêche tout retour arrière. Toute connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie la rotation automatisée des mots de passe de base de données. Non applicable — Homepage n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après une rotation de mot de passe de base de données avant de redémarrer Cloud Run. Non applicable — Homepage n'a pas de base de données SQL. (par ex., 90) |

Homepage n'a pas de base de données. La configuration de Homepage fixe `database_type = "NONE"` et
`enable_cloudsql_volume = false`, de sorte que le socle ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe ni
aucun socket Cloud SQL. `database_password_length` et `rotation_propagation_delay_sec` ne sont lues
que lorsqu'une base de données est présente, et `enable_auto_password_rotation = true` est refusé au moment du plan.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation = true
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Le plan échoue : *"enable_auto_password_rotation = true requires database_type to be
set to a valid database engine (not "NONE")."* Rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # none
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cloudsql|cloud-sql"                                                             # none
```

Aucun secret de mot de passe et aucun volume Cloud SQL. La révision emporte bien `DB_NAME`, `DB_USER`,
`DB_PORT = 0` et un `DB_HOST` vide (Tâche 2) ; Homepage les ignore. *Mesuré sur ce module ; le garde-fou réside dans la validation du socle,
et l'absence de base de données est prouvée sur `App_CloudRun`.*

#### Points de vigilance {#watch-out-for-9}

- `database_type` s'affiche sur le formulaire, mais la configuration de Homepage le fixe à `NONE` ;
  le modifier ici ne dote pas Homepage d'une base de données.

#### Rétablir {#revert-10}

```hcl
enable_auto_password_rotation = false
```

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et récurrents autour de Homepage, y compris un job qui
> écrit dans son bucket de configuration.

**Vous allez :** ajouter un job d'initialisation qui dépose un fichier dans `/app/config` · ajouter un job planifié
qui appelle l'URL de santé · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Cloud Run exécutés pendant le déploiement. Homepage ne requiert aucun job d'init par défaut ; fournissez uniquement des jobs pour des tâches personnalisées de chargement de données ou de migration. |
| `cron_jobs` | `[]` | Oui | Tâches récurrentes planifiées déployées en tant que jobs Cloud Run. (par exemple, pour des instantanés de collections ou des tâches de maintenance). |

Homepage n'embarque **aucun** job d'initialisation propre (son point d'entrée amorce la configuration), de sorte
que votre liste constitue la liste entière — il n'y a rien à récapituler.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [{
  name = "lab-marker", description = "Write a marker into the config bucket"
  image = "alpine:3.19", mount_gcs_volumes = ["storage"], execute_on_apply = true
  command = ["/bin/sh", "-c"]
  args = ["date -u > /app/config/lab-marker.txt && echo 'lab init job ran' && cat /app/config/lab-marker.txt"]
  cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
}]
cron_jobs = [{
  name = "health-check", schedule = "17 3 * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -sS -o /dev/null -w 'healthcheck %{http_code}\\n' \"$SERVICE_URL/api/healthcheck\""]
  env_vars = { SERVICE_URL = "<paste $SERVICE_URL>" }
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

Un job qui liste un volume dans `mount_gcs_volumes` le reçoit au **même chemin que le service**
(`/app/config` ici), de sorte que le job écrit directement dans la configuration de Homepage. *D'après
le code du socle (`App_CloudRun/jobs.tf`).*

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-health-check` ainsi que le déclencheur du planificateur (scheduler), et exécute le
job d'init. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
gcloud run jobs executions list --job="$SERVICE-lab-marker" --project="$PROJECT" --region="$REGION" \
  --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran"
gcloud storage ls "gs://$BUCKET/"                                # lab-marker.txt

gcloud scheduler jobs describe "$SERVICE-health-check-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-health-check-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-health-check\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # healthcheck 200
```

*Jobs fournis par le module et par l'appelant, chaînes et cron vérifiés sur `Odoo_CloudRun`, Groupe 13 ; non réexécuté sur Homepage.*

#### Pour aller plus loin {#explore-further-8}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- Ajoutez un second job d'init avec `depends_on_jobs = ["lab-marker"]` pour observer l'ordre d'enchaînement.

#### Points de vigilance {#watch-out-for-10}

- Les jobs d'init sont des conteneurs simples exécutant votre commande ; ils n'exécutent pas le point d'entrée de Homepage.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.
- Un test de santé planifié (health check) ciblant un service à mise à l'échelle à zéro (scale-to-zero) démarre une instance à chaque exécution.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés. Supprimez le marqueur avec
`gcloud storage rm "gs://$BUCKET/lab-marker.txt"`.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire les sondes de Homepage, configurer un test de disponibilité qui vous envoie des alertes et ajouter votre propre alerte sur une métrique.

**Vous allez :** inspecter les sondes en direct · créer un test de disponibilité sur `/api/healthcheck` · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active (always-on) est requise — voir ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et `support_users` (Lab 2) si vous souhaitez recevoir des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run. Homepage renvoie un code 200 'up' non authentifié sur GET /api/healthcheck une fois prête (intégré dans la directive HEALTHCHECK propre à l'image). Exemple : &#123; enabled = true, type = "HTTP", path = "/api/healthcheck", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run. Cible /api/healthcheck — l'endpoint de santé public et non authentifié de Homepage. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/healthcheck", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de démarrage. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de vivacité. Utilise / (l'endpoint de vivacité dédié de Homepage). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring pour le service Homepage. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Quels champs de sonde sont actifs.** `startup_probe` et `liveness_probe` sont transmis à la configuration de Homepage, que le socle utilise pour les sondes de la révision : les deux ont pour valeur par défaut HTTP `/api/healthcheck`, l'endpoint de santé non authentifié de Homepage. `startup_probe_config` et `health_check_config` sont transmis au socle mais ne sont pas utilisés pour ce module — les modifier ne change rien (et le texte du formulaire de `health_check_config` nommant `/` ne correspond pas à ce qui s'exécute).

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/api/healthcheck", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "homepage-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/healthcheck"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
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

Attendu : la sonde de vivacité affiche `periodSeconds: 60` sur `/api/healthcheck` ; un test de disponibilité `$SERVICE-uptime-check` sur `/api/healthcheck` pointant vers l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10 a été appliqué) ; une politique pour `homepage-request-volume`. *Les sondes sur `/api/healthcheck` ont été lues sur ce module ; le test de disponibilité et la politique d'alerte ont été vérifiés sur `Odoo_CloudRun`, Groupe 14.*

#### Pour aller plus loin {#explore-further-9}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est voulu — un
  test ciblant un service passant à zéro instance signalera soit qu'il est hors service pendant son sommeil, soit le maintiendra chaud
  et le facturera discrètement comme toujours actif.
- Modifiez `health_check_config` et observez l'absence de changement sur la révision — confirmant ainsi quels champs sont actifs.

#### Points de vigilance {#watch-out-for-11}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain.
- `/api/healthcheck` prouve que le serveur est opérationnel, pas que votre YAML s'analyse correctement : un `services.yaml` corrompu affiche une erreur sur la page alors que l'endpoint de santé répond toujours 200.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/healthcheck"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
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

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **alors même que vous avez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement passé, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée. *Vérifié sur `App_CloudRun` ; non réexécuté sur Homepage.*

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-10}

- Lisez un objet depuis le bucket de configuration (`gcloud storage cat "gs://$BUCKET/settings.yaml"`) et recherchez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-12}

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
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancer un job** que vous avez ajouté (Lab 13) : `gcloud run jobs execute "$SERVICE-<job>" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` sont également relancés à chaque **Mise à jour**. Homepage ne comporte pas de jobs de base de données.

6. **Sauvegarder la configuration avant des modifications à risque** : `gcloud storage rsync "gs://$BUCKET/" ./homepage-config-backup/ --recursive` (Lab 7).

7. **Modifier le tableau de bord** en changeant le YAML dans `gs://$BUCKET` (Tâche 2) ; aucun redéploiement n'est nécessaire.

8. **Attention aux quotas régionaux.** Un service "always-on" (toujours actif) mobilise le quota de processeur Cloud Run 24h/24 et 7j/7. Réduisez l'échelle avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant à rapporter `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-health-check\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; vérifiez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez Alertes (Alerting) → Règles (Policies).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 23), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journalisation (Logging) → Explorateur de journaux (Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Un mauvais `container_port` ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — 404 de l'application, 404 de Google (`run.invoker` manquant ou chemin géré par le frontal comme `/healthz`), ou 404 du trafic entrant (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Les widgets ne se chargent jamais, les appels `/api/…` renvoient 400 :** `HOMEPAGE_ALLOWED_HOSTS` n'inclut pas le nom d'hôte que vous avez consulté (Lab 3). La valeur par défaut `*` accepte n'importe quel hôte.
- **La page affiche une erreur YAML :** un fichier dans `gs://$BUCKET` ne s'analyse pas correctement. Corrigez-le à cet endroit (ou restaurez-le depuis votre copie, Lab 7) et rechargez ; aucun redéploiement n'est nécessaire.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
- **Test de disponibilité en échec sur un service sain :** il sonde `/healthz` à travers le frontal ; utilisez `/api/healthcheck` (Lab 14). Aucun test de disponibilité : le service passe à zéro instance.
- **Les modifications disparaissent après un redémarrage :** `/app/config` n'est plus présent sur le bucket — il s'agit généralement d'une entrée `gcs_volumes` personnelle nommée `storage`, ou de `create_cloud_storage = false` (Lab 11). Vérifiez `gcloud run services describe … --format=export | grep -E "bucketName|mountPath"`.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes se déclenchent avant que quoi que ce soit ne soit modifié (Labs 2, 5, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec sous Cloud Build → Historique (History).
- **403 / Erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Si une barrière est active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services toujours actifs (always-on) ; réduisez l'échelle des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Déploiements (Deployments)**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Supprimer (Delete)**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purger (Purge)** (depuis la même boîte de dialogue de suppression) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — le service Cloud Run, les buckets GCS (y compris `gcs-$SERVICE-storage` et **l'ensemble du code YAML de Homepage**), ainsi que tous les jobs Cloud Run que vous avez ajoutés. Les ressources appartenant à **Services_GCP** (le VPC, le registre partagé et l'image mise en miroir qu'il contient) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 7 | Votre copie locale de la configuration | conservez-la — c'est votre sauvegarde |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 23 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | gérée par l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes propres à Homepage pour les tâches 3 à 6 {#homepage-specific-notes-for-tasks-36}

- **Pas de connexion requise.** Le tableau de bord est public avec l'ingress par défaut. Utilisez IAP (Lab 5) avant d'y répertorier des services internes.
- **La configuration réside dans le bucket.** Chaque modification est une édition YAML dans `gs://$BUCKET` ; rien concernant le tableau de bord ne se trouve dans l'image ou la révision, de sorte que les mises à niveau et les nouvelles révisions la préservent.
- **Conservez le point de montage `storage`.** Ne nommez pas une entrée `gcs_volumes` avec votre propre `storage` : cela
  remplace le point de montage à `/app/config` (Lab 11), et les modifications peuvent cesser d'être enregistrées sans avertissement.
- **Liste blanche d'hôtes.** Si vous restreignez `homepage_allowed_hosts`, mettez-la à jour en même temps que chaque nom d'hôte
  que vous visitez (les hôtes `run.app`, l'hôte du répartiteur de charge, un domaine personnalisé).
- **Mises à niveau.** Modifiez `application_version` (Lab 3) ; le nouveau tag est mis en miroir et non recompilé.
- **La suppression (tear-down) supprime la configuration** (`force_destroy` sur le bucket). Copiez-la au préalable.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ces éléments ne s'affichent jamais dans le formulaire ; la plateforme les définit. Les lignes décrivant les bases de données, Redis ou les builds de l'application d'exemple (`application_database_*`, `backup_file`, `container_build_config`, les alias `db_*_env_var_name`, `redis_*`, `sql_instance_*`) n'ont aucun effet sur Homepage, qui ne comporte ni base de données, ni cache, ni build.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. (par ex., « Homepage Cloud Run : Déployer le tableau de bord / lanceur de services de l'application Homepage sur Google Cloud Run. ») |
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
| `enable_cloudsql_volume` | `false` | Oui | Injecte un sidecar Cloud SQL Auth Proxy. Homepage n'utilise pas Cloud SQL — cette valeur doit rester fausse. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod), ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des services additionnels (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service de Cloud Run ne peut pas transporter, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à l'emplacement nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous la forme `<NAME>_URL` (ou `output_env_var_name`). L'entrée par défaut est interne uniquement. |
| `application_database_name` | `"crappdb"` | Yes | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Yes | Description enregistrée sur le service Cloud Run. |
| `backup_file` | `"backup.sql"` | **Non** | Un simple **nom de fichier** — le module construit `gs://gcs-$SERVICE-backups/<file>` lui-même. |
| `container_build_config` | see `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, référentiel cible, `base_image` pour le build personnalisé. |
| `container_resources` | voir `variables.tf` | Yes | Limites de CPU/mémoire (`cpu_request`, `mem_request` optionnels). |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `enable_redis` | `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans authentification) `REDIS_URL`. En l'absence de `redis_host`, l'hôte est la VM NFS (qui exécute Redis). |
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
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Homepage sous son propre compte de service au lieu de celui partagé par le locataire |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision qu'elle produit |
| Lab 4 — Runtime et mise à l'échelle | Dimensionner le CPU et la mémoire, supprimer les démarrages à froid, exécuter plusieurs instances, répartir le trafic entre les révisions et identifier l'origine de l'image |
| Lab 5 — Trafic entrant, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app` et ajouter une authentification Google devant un tableau de bord qui ne possède pas son propre écran de connexion |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et provenant de Secret Manager, observer le déplacement automatique d'une variable nommée d'après ses identifiants vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Sauvegarde et maintenance | Voir ce que la sauvegarde planifiée copie lorsqu'il n'y a pas de base de données, et sauvegarder vous-même le bucket de configuration de Homepage |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur Homepage, qui ne comporte pas de base de données |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer Homepage derrière un répartiteur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Ajouter un bucket et un second point de montage GCS Fuse sans perdre le montage `/app/config`, et vérifier que la configuration survit à une nouvelle révision |
| Lab 12 — Backend de base de données | Comprendre la configuration « sans base de données » de Homepage et les contrôles au moment du plan qui garantissent sa cohérence |
| Lab 13 — Jobs et tâches planifiées | Ajouter votre propre job d'initialisation qui écrit dans le bucket de configuration, et un job planifié qui vérifie l'endpoint de santé |
| Lab 14 — Observabilité et santé | Lire les sondes de Homepage, ajouter un test de disponibilité sur `/api/healthcheck` et une alerte personnalisée |
| Lab 23 — VPC Service Controls et journaux d'audit | Activer la journalisation détaillée des audits et tenter de configurer un périmètre VPC-SC, tout en vérifiant s'il a réellement été créé |
