---
title: "Jellyfin sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Jellyfin sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Jellyfin_CloudRun.md @ ce7fdd13 sha256:88c5cbd4fcd5 -->

# Jellyfin sur Cloud Run — Guide de lab {#jellyfin-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Jellyfin_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 40 à 60 minutes, incluant le premier déploiement et la configuration d'un accès au VPC ; chaque lab de fonctionnalité 10 à 45 minutes ; l'ensemble des labs de bout en bout environ 6 heures.

Jellyfin est un serveur multimédia open-source : il analyse des bibliothèques de films, de séries, de musique et de livres, récupère leurs métadonnées et illustrations, et les diffuse en streaming vers des clients web, mobiles et TV, avec transcodage si un client le demande. Le module **Jellyfin on Cloud Run** déploie le serveur Jellyfin en tant que service Cloud Run v2 (gen2) sur le port 8096 **sans base de données** — Jellyfin conserve son état dans des fichiers SQLite sous `/config` — et monte le partage NFS partagé sur `/config`, car Cloud Run ne dispose pas de périphérique de bloc et GCS Fuse ne peut pas héberger SQLite. C'est une fine enveloppe : les éléments spécifiques à Jellyfin proviennent de la configuration de l'application Jellyfin partagée — une image d'une seule ligne construite `FROM jellyfin/jellyfin` (`latest` résout vers le `10.10.7` épinglé), `JELLYFIN_CONFIG_DIR=/config`, des sondes HTTP sur `/health` et un bucket de stockage. Tout le reste — réseau, secrets, jobs, sécurité et surveillance — provient du module socle App_CloudRun.

**Le service est privé par défaut.** `ingress_settings` a pour valeur par défaut `internal`, de sorte que l'URL `run.app` ne répond qu'aux appelants situés à l'intérieur du VPC du projet ; depuis l'internet, elle renvoie une erreur 404. La tâche 2 montre comment atteindre le serveur depuis l'intérieur du VPC.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non les fonctionnalités multimédias de Jellyfin. C'est un lab tout-en-un : tout le monde déploie et vérifie un socle de référence, puis vous choisissez les labs thématiques qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployez un socle de référence avec les valeurs par défaut, accédez-y depuis l'intérieur du VPC et connectez-vous en tant qu'administrateur. Tout le monde réalise cette étape.
- **Partie 2 — Labs thématiques.** Un lab par groupe de variables sur le formulaire de déploiement, numérotés par groupe (Lab 4 = Groupe 4). Après le socle de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes configuration → apply → vérification → exploration → retour arrière. Les labs 9 et 12 sont courts : ils montrent ce que font les fonctionnalités de base de données sur un module sans base de données. Le lab 7 présente la sauvegarde de fichiers qui remplace la sauvegarde de la base de données.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Jellyfin avec les valeurs par défaut, l'atteindre depuis l'intérieur du VPC, se connecter et retrouver chaque ressource créée | 40 à 60 min | Référence | Une VM dans le VPC (montrée) |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Jellyfin sous son propre compte de service plutôt que sous celui partagé par le tenant | 20 à 25 min | Non | Barrière uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'application, incrémenter `application_version` et tracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU et la mémoire pour les analyses et le transcodage, et voir pourquoi Jellyfin doit rester à une seule instance | 20 à 30 min | Oui (instance plus grande) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Voir pourquoi Jellyfin est uniquement interne par défaut, l'atteindre depuis le VPC et lire le garde-fou qui régit son ouverture | 15 à 30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et attribuer des libellés/annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Voir ce que contient la sauvegarde planifiée en l'absence de base de données, et copier vous-même le `/config` de Jellyfin depuis le partage NFS | 15 à 25 min | Faible | Aucun |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Voir le plan refuser du SQL personnalisé sur un module sans base de données, et apprendre à quoi servent les champs NFS de ce groupe | 5 à 10 min | Non | Aucun |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer Jellyfin derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé | 30 à 45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : un DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Mount a media bucket for a library, keep `/config` on NFS, and prove Jellyfin's state survives a new revision | 25–35 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Confirmer qu'il n'y a pas de base de données Cloud SQL, et voir le plan refuser la rotation du mot de passe | 10 min | Non | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter vos propres jobs d'initialisation enchaînés et un job planifié qui lit `/config` sur le partage NFS | 25 min | Faible | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read Jellyfin's `/health` probes, see why an uptime check needs a public endpoint, and add an alert policy | 20 min | Small | None |
| [Lab 23](#lab-23--vpc-service-controls--audit-logging-group-23) | 23 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20 à 30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Jellyfin depuis la plateforme RAD, accéder à son URL interne depuis l'intérieur du VPC, se connecter et localiser chaque ressource qu'il provisionne.
- Indiquer où Jellyfin conserve son état sur Cloud Run (`/config` sur le partage NFS) et pourquoi il ne doit pas être déplacé vers GCS Fuse.
- Modifier les paramètres d'exécution, de réseau, de secrets, de stockage, de job, d'observabilité et de sécurité via la plateforme, et vérifier chaque modification en relisant la ressource déployée.
- Exploiter, surveiller, dépanner et supprimer en toute sécurité le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le serveur NFS, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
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
export ZONE="${REGION}-a"            # for the in-VPC lab VM (Task 2)
```

La tâche 1 ajoute `SERVICE` et `SERVICE_URL` ; la tâche 2 ajoute une machine virtuelle de lab et deux assistants, `jcurl` et `jget`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérification par relecture de l'objet déployé.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Jellyfin (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'onglet **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme build l'image Jellyfin avec Cloud Build (un léger wrapper `FROM jellyfin/jellyfin`),
   exécute le job `nfs-setup` du socle pour créer le répertoire de cette application sur le serveur
   NFS partagé, et démarre le service avec ce répertoire monté sur `/config`. Il n'y a pas
   de base de données ni de job d'initialisation propre au module. Les premiers apply prennent
   grosomodo **15 à 30 minutes** (le build de l'image représente la majeure partie du temps).

3. Une fois l'opération terminée, découvrez le service à l'aide d'un filtre agnostique quant au nom :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~jellyfin" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   ```

La configuration de base par défaut : 1 vCPU / 1 GiB, **exactement un réplica** (`min_instance_count = 1`,
`max_instance_count = 1`) avec un processeur basé sur les requêtes (valeur par défaut du socle), un trafic
entrant (ingress) `internal`, des sondes de démarrage et de vivacité (liveness) HTTP sur `/health`,
le partage NFS monté sur `/config` (`enable_nfs = true`), aucun montage GCS Fuse, aucun Redis,
aucune base de données, aucune clé d'API, un secret contenant le mot de passe généré de
l'administrateur, et deux buckets : `gcs-$SERVICE-storage` issu de la configuration de Jellyfin (créé, mais non
monté tant que le NFS est actif) et le bucket de sauvegardes du socle `gcs-$SERVICE-backups`.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **No** | L'ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Depuis l'extérieur, l'URL est fermée.** Il s'agit du rejet lié au trafic entrant interne (internal-ingress), et non d'une anomalie :

   ```bash
   curl -s "$SERVICE_URL/health" | grep -o "<title>[^<]*</title>"   # 404 Page not found
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # internal
   ```

2. **Créez un accès depuis le VPC.** Les requêtes provenant d'une VM située dans le VPC du service sont comptabilisées comme internes.
   Consultez le réseau et le sous-réseau utilisés par le service, puis créez-y une petite VM :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="value(spec.template.metadata.annotations['run.googleapis.com/network-interfaces'])"
   gcloud compute instances create jellyfin-lab-vm --project="$PROJECT" --zone="$ZONE" \
     --machine-type=e2-small --network="<network>" --subnet="<subnetwork>" --no-address
   ```

   La VM ne possède pas d'IP externe, elle nécessite donc l'option **Private Google Access** sur ce sous-réseau pour atteindre `run.app`, et vous accédez à la VM par SSH via IAP, ce qui requiert une règle de pare-feu autorisant `35.235.240.0/20` sur le port TCP 22 vers le VPC. Ce module ne crée ni l'un ni l'autre ; vérifiez-les avec `gcloud compute networks subnets describe "<subnetwork>" --region="$REGION" --format="value(privateIpGoogleAccess)"` et `gcloud compute firewall-rules list --filter="network~<network>"`. Dans un projet qui autorise les IP externes, vous pouvez omettre `--no-address` au lieu d'activer l'accès privé Google (Private Google Access).

   Deux scripts auxiliaires exécutent `curl` sur la VM, afin que le reste de ce guide puisse vérifier le service :

   ```bash
   jcurl() { gcloud compute ssh jellyfin-lab-vm --project="$PROJECT" --zone="$ZONE" --tunnel-through-iap \
     --command="curl -s -o /dev/null -w '%{http_code}\n' '$1'"; }
   jget()  { gcloud compute ssh jellyfin-lab-vm --project="$PROJECT" --zone="$ZONE" --tunnel-through-iap \
     --command="curl -s '$1'"; echo; }
   jcurl "$SERVICE_URL/health"                 # 200
   jget  "$SERVICE_URL/System/Info/Public"     # JSON: ServerName, Version, Id, StartupWizardCompleted
   ```

3. **Connectez-vous avec un navigateur, via la VM.** Le module a déjà créé le compte administrateur `admin`, de sorte que personne d'autre ne peut s'approprier le serveur. Lisez son mot de passe (le nom du secret correspond également à la sortie de déploiement `admin_password_secret`) :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~jellyfin AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez un tunnel SOCKS et configurez le proxy SOCKS5 de votre navigateur sur `localhost:1080` (avec une résolution DNS effectuée via le proxy) :

   ```bash
   gcloud compute ssh jellyfin-lab-vm --project="$PROJECT" --zone="$ZONE" --tunnel-through-iap -- -N -D 1080
   ```

   Ouvrez `$SERVICE_URL` dans ce navigateur, connectez-vous et modifiez le mot de passe dans votre profil utilisateur.
   Il n'y a pas encore de médiathèque (le Lab 11 en ajoute une).
   `jget "$SERVICE_URL/System/Info/Public"` renvoie `"StartupWizardCompleted":true`.
   *L'enregistrement de test a atteint `/System/Info/Public` depuis l'intérieur du VPC ; la route SOCKS et
   la connexion dans un navigateur n'ont pas été enregistrées.*

4. **Vérifiez ce que le câblage a fourni à Jellyfin :**

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
     | grep -E "JELLYFIN_CONFIG_DIR|mountPath|nfs:|server:|path: /share|bucketName|containerPort"
   ```

   Attendu : `JELLYFIN_CONFIG_DIR` = `/config` ; un volume, le partage NFS (serveur = l'IP de la VM NFS, chemin `/share/$SERVICE`) monté sur `/config` ; **pas** de `bucketName` (pas de montage GCS Fuse) ; `containerPort: 8096`. Tout ce que Jellyfin connaît — utilisateurs, médiathèques, historique de visionnage, plugins — réside dans ce répertoire.

*Santé de l'application sur ce module : un test précédent (2026-09-12) : un volume NFS
sur `/config`, code `/System/Info/Public` 200 depuis l'intérieur du VPC.*

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts, et exécuter Jellyfin sous son propre compte de service à moindre privilège au sein d'un projet partagé.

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
resource_labels              = { environment = "lab", team = "media" } # lowercase keys/values
dedicated_service_account_id = "jellyfin-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: jellyfin-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~jellyfin-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Jellyfin still works under the new identity (NFS reachable) — from the lab VM
jcurl "$SERVICE_URL/health"   # expect 200
```

*Vérifié sur `App_CloudRun`, qui fait appel au même code de socle ; non réexécuté sur Jellyfin.*

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Le secret propre au module contient le mot de passe de l'administrateur (Tâche 2).
  `gcloud secrets get-iam-policy "$ADMIN_SECRET" --project="$PROJECT"` affiche l'attribution par secret
  au compte dédié.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte tous les jobs ainsi que le service ; effectuez cette opération lors d'une période creuse. La réinitialisation de cette valeur ramène Jellyfin vers le compte partagé.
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


---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre une montée de version jusqu'à une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"jellyfin"` | **No** | Identifiant interne du service Jellyfin. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit commencer par une lettre et comporter entre 1 et 20 caractères alphanumériques minuscules ou tirets (par exemple, 'jellyfin', 'jellyfin-prod'). |
| `application_display_name` | `"Jellyfin Media Server"` | Yes | Nom explicite affiché dans l'interface utilisateur de la plateforme et dans la console Cloud Run (par exemple, 'Jellyfin Media Server'). |
| `description` | voir `variables.tf` | Yes | Brève description de l'objectif du déploiement (par exemple, 'Serveur multimédia auto-hébergé Jellyfin pour les films, les séries et la musique'). |
| `application_version` | `"latest"` | Yes | Tag de version de l'image Docker Jellyfin. Utilisez 'latest' pour la version la plus récente ou épinglez une version spécifique (par exemple, 'latest', 'v1.9.0'). |
| `enable_api_key` | `false` | **No** | Génère une clé d'API aléatoire et la stocke dans Secret Manager pour un accès programmatique à l'API REST de Jellyfin. Recommandé pour tout déploiement accessible en dehors du VPC du service. L'authentification principale reste le compte administrateur ; les clés d'API peuvent également être créées et révoquées directement dans l'application sous Dashboard → API Keys. |

#### Étape 1 — Configurer {#step-1--configure-1}

`application_display_name` et `description` sont les champs de nom de ce module.

```hcl
application_display_name = "Jellyfin (lab)"            # free text, safe to change any time
description              = "Media server — module lab walkthrough"
application_version      = "10.10.7"   # an exact release tag; this is the one `latest` already builds
```

`application_version` alimente l'argument de build `JELLYFIN_VERSION` (le tag `FROM`) ; `latest` est
traduit vers le tag épinglé `10.10.7`. Le fait de modifier la valeur de `latest` vers le tag exact build la
même version sous un tag que vous pouvez lire, et force une nouvelle révision.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. Le changement de version exécute Cloud Build (~3 à 5 min) et crée une nouvelle révision ; les champs de nom mettent à jour le service en place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # …/jellyfin:10.10.7 (or its digest)
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
jget "$SERVICE_URL/System/Info/Public"     # Version 10.10.7; same Id, wizard still complete
```

La nouvelle révision monte le même répertoire NFS, de sorte que le serveur `Id` et
`StartupWizardCompleted` sont inchangés — l'état de Jellyfin ne se trouve pas dans l'image.

*Vérifié sur `App_CloudRun`, qui fait appel au même code de socle ; non réexécuté sur Jellyfin.*

#### Pour aller plus loin {#explore-further-1}

- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une reconstruction nécessite un changement de version.
- **`enable_api_key`** (Groupe 3) génère une valeur de 32 caractères dans un secret Secret Manager et
  l'injecte dans le conteneur — mais sous le nom de variable `QDRANT__SERVICE__API_KEY`, un
  paramètre d'un autre produit. Jellyfin ne la lit pas, elle n'authentifie donc rien.
  Les propres clés API de Jellyfin sont créées dans le tableau de bord (**Dashboard → API Keys**). Le fanion
  n'importe qu'en raison de la protection d'ingress (entrée) du Lab 5.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire ne prévient pas. Tous deux sont intégrés dans chaque nom de ressource, y compris le répertoire NFS `/share/$SERVICE` ; un changement démarre un nouveau Jellyfin vide.
- **Ne passez pas à une version de Jellyfin plus ancienne** que celle en cours d'exécution : Jellyfin migre ses bases de données SQLite au démarrage. Copiez `/config` d'abord (Lab 7).
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

Restaurez `application_display_name = "Jellyfin"` et la description par défaut. Laissez `application_version` sur le tag exact, ou remettez-le à `latest`, ce qui déclenche un autre build de la même release.

---


---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner Jellyfin pour les analyses de médiathèque et le transcodage, et comprendre pourquoi il s'exécute sous forme d'instance unique.

**Vous allez :** augmenter le CPU/la mémoire et le délai d'attente des requêtes · relire les champs de mise à l'échelle · comprendre pourquoi `max_instance_count` doit rester à 1 et pourquoi le fractionnement du trafic est exclu.
**Durée :** 20 à 30 min · **Coût :** oui — une instance plus grande toujours présente · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer Jellyfin. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur (par exemple, « 1000m », « 2000m »). |
| `memory_limit` | `"1Gi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur. Jellyfin met en cache les métadonnées, les illustrations et le tampon de transcodage en mémoire ; dimensionnez cette valeur en fonction de votre bibliothèque et de vos flux simultanés. (par ex., '1Gi', '4Gi') |
| `min_instance_count` | `1` | Yes | Nombre minimal d'instances de conteneur Cloud Run à garder en cours d'exécution. Définissez sur 1 ou plus pour éviter les démarrages à froid et les retards de rechargement de la bibliothèque en cours de lecture. (par ex., 1) |
| `cpu_always_allocated` | `false` | Oui | Conserver le processeur entre les requêtes (facturation basée sur les instances). Nécessaire pour le travail effectué par l'application sans requête : planificateurs, workers de file d'attente, jobs programmés. Valeur par défaut `false` : processeur uniquement pendant le traitement d'une requête, ce qui coûte moins cher. |
| `max_instance_count` | `1` | Yes | Nombre maximal d'instances de conteneur Cloud Run. Pour une seule instance Jellyfin, maintenez à 1 pour la cohérence des données. (par ex., 1) Au plus un conteneur s'exécute, même avec une valeur supérieure. |
| `container_port` | `8096` | Yes | Port TCP sur lequel le conteneur Jellyfin écoute. Cloud Run achemine le trafic HTTP entrant vers ce port. La valeur par défaut est 8096 (port web/API de Jellyfin). (par ex., 8096) |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez « gen2 » (recommandé) pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour une requête unique avant le renvoi d'une erreur 504 (timeout). Plage valide : 0 à 3600 (par exemple, 300). |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run (par exemple, &#123; "run.googleapis.com/ingress" = "internal" }). |
| `service_labels` | `{}` | Oui | Libellés (labels) personnalisés appliqués spécifiquement à la ressource de service Cloud Run (par exemple, &#123; category = "production", tier = "database" }). |
| `enable_image_mirroring` | `true` | Yes | Met en miroir l'image du conteneur Jellyfin dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les réplicas Cloud Run pour les déploiements canary ou blue-green. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers le dernier réplica. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le protocole HTTP/1.1 standard (par défaut pour Jellyfin), ou 'h2c' pour HTTP/2 en clair. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin de montage du socket Cloud SQL Auth Proxy. Non applicable — Jellyfin n'a pas de base de données Cloud SQL. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit          = "2000m"   # transcoding and library scans are CPU-bound
memory_limit       = "4Gi"     # metadata, artwork and transcode buffers live in memory
min_instance_count = 1         # keep the server warm (the default)
max_instance_count = 1         # ONE instance: SQLite on a shared NFS directory
timeout_seconds    = 3600      # long-lived streaming requests (the Cloud Run maximum)
service_labels     = { tier = "media" }
```

Ce module ne propose pas `cpu_always_allocated`, de sorte que le service s'exécute sur le processeur (CPU) par défaut basé sur les requêtes du socle : entre les requêtes, le processeur de l'instance est bridé. Les analyses de bibliothèque et les tâches planifiées qui s'exécutent sans client connecté s'exécutent donc lentement ou attendent la requête suivante. *Non mesuré sur Jellyfin.*

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et **d'une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:"
jcurl "$SERVICE_URL/health"   # 200
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '1'`,
`timeoutSeconds: 3600` et votre libellé.

*Vérifié sur `App_CloudRun`, qui fait appel au même code de socle ; non réexécuté sur Jellyfin.*

#### Pour aller plus loin {#explore-further-2}

- Essayez `min_instance_count = 2` avec `max_instance_count = 1` pour observer la validation du module au moment du plan.
- `container_resources` est un champ masqué du groupe 0 que ce wrapper ne transmet jamais ; dimensionnez l'instance avec `cpu_limit` et `memory_limit`.

#### Points de vigilance {#watch-out-for-2}

- **Conservez `max_instance_count = 1` et laissez `traffic_split` vide.** Une seconde instance, ou deux révisions partageant le trafic, exécuteraient deux processus Jellyfin sur les mêmes fichiers SQLite. Rien dans le module ne l'impose — la validation vérifie uniquement `min ≤ max`. Même un déploiement normal (rollout) fait se chevaucher brièvement l'ancienne et la nouvelle révision ; le test du 2026-09-12 a montré que la révision sortante continuait d'écrire pendant 57 secondes après la création de la nouvelle (sur GCS Fuse, avant le correctif NFS).
- `container_port` doit rester `8096`, le port HTTP de Jellyfin.
- `execution_environment = "gen1"` est refusé au moment du plan lorsque NFS est activé.

#### Rétablir {#revert-2}

```hcl
cpu_limit          = "1000m"
memory_limit       = "1Gi"
min_instance_count = 1
max_instance_count = 1
timeout_seconds    = 300
service_labels     = {}
```

---


---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** comprendre pourquoi Jellyfin est réservé au réseau interne par défaut, l'atteindre depuis le VPC et savoir exactement ce qu'il faut — et ce que cela n'apporte pas — pour l'ouvrir.

**Vous allez :** relire le paramètre d'ingress · comparer la réponse depuis l'extérieur et l'intérieur du VPC · soumettre `ingress_settings = "all"` et lire la règle de protection · lire (ou appliquer) IAP.
**Durée :** 15 min ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** la machine virtuelle de lab de la tâche 2. IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services → Écran de consentement OAuth). Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"internal"` | Yes | Contrôle quelles sources de trafic sont autorisées à atteindre le service Cloud Run. Utilisez 'internal' pour un accès VPC uniquement (recommandé pour un serveur multimédia privé), 'all' pour un accès à l'internet public, ou 'internal-and-cloud-load-balancing' lorsqu'il est placé derrière un équilibreur de charge (Load Balancer). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle le trafic sortant routé via le VPC. Utilisez 'PRIVATE_RANGES_ONLY' pour le trafic RFC 1918 ou 'ALL_TRAFFIC' pour un routage VPC complet. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP (ex. : ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés via IAP (ex. : ['group:engineering@example.com']). |

#### Étape 1 — Configurer {#step-1--configure-3}

La valeur par défaut est déjà le paramètre privé ; ce lab commence par la lire, puis tente de l'ouvrir :

```hcl
ingress_settings   = "all"                 # submit WITHOUT enable_api_key first
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Mise à jour**. Le plan échoue : *"Setting ingress_settings = 'all' (public internet access) without enable_api_key = true exposes the Jellyfin REST API and dashboard without authentication. Either restrict ingress to 'internal' or enable API key protection."* Rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"     # still internal
curl -s "$SERVICE_URL/health" | grep -o "<title>[^<]*</title>"             # from your machine: 404 Page not found
jcurl "$SERVICE_URL/health"                                                 # from the lab VM: 200
```

Les deux réponses à la même URL illustrent tout l'intérêt de `internal` : Internet reçoit le
404 de l'entrée réseau, le VPC reçoit Jellyfin.

*Vérifié sur `App_CloudRun`, qui fait appel au même code de socle ; non réexécuté sur Jellyfin.*

#### Pour aller plus loin {#explore-further-3}

- **Ce que le garde-fou vérifie réellement.** Il est satisfait par `enable_api_key = true`, mais cette clé est
  injectée sous un nom de variable Qdrant que Jellyfin ne lit jamais (Lab 3). Ouvrir l'entrée réseau de
  cette façon donne un Jellyfin public protégé uniquement par ses propres comptes utilisateur. Si vous
  devez rendre Jellyfin public, changez d'abord le mot de passe généré et préférez la voie de l'équilibreur de charge du Lab 10, qui ajoute un WAF et des règles sur l'adresse IP source.
- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` affiche alors
  l'agent de service IAP comme invocateur. IAP se place devant le point de terminaison public ; il n'est donc
  utile qu'avec un paramètre d'entrée qui admet Internet. Les applications TV et
  mobiles de Jellyfin ne peuvent pas effectuer une connexion Google : IAP convient à un usage par navigateur uniquement. *Non mesuré sur
  Jellyfin.*
- **Garde-fous, sans marque OAuth :** définissez `enable_iap = true` sans aucun utilisateur. Le plan échoue avant
  toute modification.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Jellyfin's outbound calls (metadata providers,
  plugin repository) through Cloud NAT.

#### Points de vigilance {#watch-out-for-3}

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; Jellyfin's own 404 =
  wrong path.
- Cloud Shell n'est pas à l'intérieur de votre VPC ; un `curl` lancé de là reçoit le 404 de l'entrée réseau comme tout autre
  client Internet.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "internal"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

---


---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant que vous auriez placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en clair nommée comme un identifiant en secret · ajouter une annotation de service personnalisée et des labels de service.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run. (p. ex. &#123; JELLYFIN_PublishedServerUrl = "https://jellyfin.example.com" }) |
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

*Vérifié sur `App_CloudRun`, qui fait appel au même code de socle ; non réexécuté sur Jellyfin.*

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- La plupart des paramètres de Jellyfin se trouvent dans ses propres fichiers XML sous `/config` et se modifient dans le tableau de bord, et non par des variables d'environnement. Les variables d'environnement conviennent aux options de démarrage telles que `JELLYFIN_PublishedServerUrl`. Ne remplacez pas `JELLYFIN_CONFIG_DIR` — elle dirige Jellyfin vers le partage NFS.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est soumis à rotation.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objective:** see what the foundation's scheduled backup holds on a module without a
> database, and how to take a copy of Jellyfin's state yourself.

**Vous allez :** trouver le job de sauvegarde des fichiers et sa planification · voir ce que fait ici
`backup_retention_days` · apprendre ce que fait ici un import · copier `/config` depuis le partage NFS avec un job.
**Durée :** 15 à 25 min · **Coût :** faible (stockage du bucket) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron pour les sauvegardes automatisées en UTC. Laissez vide pour désactiver (ex. : '0 2 * * *'). |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex. 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'import de sauvegarde lors du déploiement. Configurez backup_source, backup_file et backup_format avant l'activation. |
| `backup_source` | `"gcs"` | **Non** | Système source pour l'import de sauvegarde. Utilisez 'gcs' pour Cloud Storage ou 'gdrive' pour Google Drive (ex. : 'gcs'). |
| `backup_uri` | `""` | **Non** | Non utilisé. L'importation lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'identifiant de fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"tar"` | Oui | Format du fichier de sauvegarde (ex. : 'tar'). |

**Ce qui s'applique ici.** La configuration de Jellyfin fixe `database_type = "NONE"`, le socle ne
crée donc pas de job `db-export`. Comme ce site possède un dossier sur le disque NFS partagé, il crée à la place le
job `$SERVICE-files-export`, que le planificateur `$SERVICE-backup-schedule` démarre selon
`backup_schedule`. Le job écrit `backups/backup-<time>.tar.gz` dans le bucket de sauvegardes
`gcs-$SERVICE-backups` : `nfs_files/` contient chaque fichier de `/config`, lu pendant que Jellyfin fonctionne (comme
après une coupure de courant), et `sqlite_copies/` contient une copie vérifiée de chaque fichier de base de données SQLite. Il
copie aussi `gcs-$SERVICE-storage` dans `files/storage/` du bucket de sauvegardes. `backup_retention_days`
est la durée pendant laquelle le job conserve ses archives : une fois la nouvelle terminée, il supprime celles qui dépassent ce
nombre de jours, et garde toujours les trois plus récentes. `enable_backup_import = true` n'est plus refusé au
moment du plan ; la fin de l'étape 3 indique ce qu'il fait ici. `backup_source` et `backup_format` ne sont lus
que par un import, et `backup_uri` n'est pas utilisé par le socle (il lit `backup_file`).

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

Ne soumettez pas `enable_backup_import = true` sur ce site en cours d'exécution. Avant l'existence de la sauvegarde des
fichiers, le plan le refusait avec une erreur nommant `database_type` et `NONE` ; désormais, la mise à jour
crée le job `$SERVICE-files-import` et l'exécute. Le job ne restaure que dans un site dont le
dossier ne contient aucun fichier ; sur ce site en cours d'exécution, il s'arrête donc avec une erreur sans rien modifier, et
la mise à jour échoue. Restaurez dans un nouveau site comme décrit dans le
[guide App_CloudRun](https://docs.radmodules.dev/docs/modules/App_CloudRun). *Établi à la lecture du code du socle (`App_CloudRun/files_backup.tf` et ses deux scripts) ; la sauvegarde des fichiers et l'import n'ont pas été exécutés sur Jellyfin. La configuration « sans base de données » est prouvée sur `App_CloudRun`.*

**Protéger l'état de Jellyfin.** Tout ce que Jellyfin stocke — ses bases de données SQLite, utilisateurs,
bibliothèques, historique de lecture, plugins et métadonnées — se trouve dans `/config`, c'est-à-dire le répertoire
`/share/$SERVICE` du serveur NFS partagé. L'archive nocturne le contient ; pour disposer de votre propre
copie au moment de votre choix, sachez qu'il n'est pas dans un bucket : copiez-le avec un job qui
monte le partage (`mount_nfs = true` le monte sur le même chemin `/config`). Ajoutez ceci à
`cron_jobs` (le Lab 13 explique ce champ), avec le nom réel de votre bucket :

```hcl
cron_jobs = [{
  name = "config-backup", schedule = "0 4 * * *", paused = true
  image = "gcr.io/google.com/cloudsdktool/google-cloud-cli:slim"
  command = ["/bin/sh", "-c"]
  args = ["tar czf /tmp/config.tgz -C /config . && gcloud storage cp /tmp/config.tgz gs://gcs-<service>-backups/config-$(date +%Y%m%d).tgz"]
  mount_nfs = true, cpu_limit = "1000m", memory_limit = "1Gi"
}]
```

Exécutez-le une fois avec `gcloud run jobs execute "$SERVICE-config-backup" --project="$PROJECT" --region="$REGION" --wait`
et listez `gs://gcs-$SERVICE-backups/`. *Code uniquement : ce job n'a pas été exécuté sur Jellyfin.* Le
`$(date …)` est développé par le shell du job, et non par Cloud Run.

#### Points de vigilance {#watch-out-for-5}

- Une copie effectuée pendant que Jellyfin écrit peut capturer un fichier SQLite en pleine mise à jour. Effectuez-la lorsque
  personne ne diffuse de contenu ni n'analyse de bibliothèque, ou restaurez en gardant ce risque à l'esprit.
- `backup_retention_days` ne s'applique qu'aux archives du job de sauvegarde dans `backups/` : une copie que vous placez vous-même dans le bucket de sauvegardes n'est jamais supprimée par lui. Copiez ailleurs pour une conservation à long terme.
- Jellyfin dispose aussi de sa propre fonction de sauvegarde dans les versions récentes ; elle écrit sous `/config`, donc, dans
  ce déploiement, sur le même partage NFS. *Comportement du produit, non testé ici.*

#### Rétablir {#revert-5}

```hcl
backup_retention_days = 7
enable_backup_import  = false
cron_jobs             = []
```

---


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

*Vérifié sur `App_CloudRun`, qui fait appel au même code de socle ; non réexécuté sur Jellyfin.*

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

**Vous allez :** soumettre la fonctionnalité et lire le refus au moment du plan · apprendre à quoi servent les deux champs NFS
classés dans ce groupe.
**Durée :** 5 à 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécuter des scripts SQL personnalisés à partir d'un bucket GCS. Non applicable à Jellyfin (pas de base de données SQL). |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL. Non applicable à Jellyfin. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin pour les scripts SQL dans GCS. Non applicable à Jellyfin. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL en tant qu'utilisateur root. Non applicable à Jellyfin. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

Des scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. Jellyfin n'en a pas — ses données se trouvent dans des fichiers SQLite sous `/config` sur le partage NFS.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Le plan échoue avec une erreur mentionnant `database_type` et `NONE`. Rien n'est modifié.
`custom_sql_scripts_use_root` est lu uniquement par ce job.

#### Étape 3 — Vérifier {#step-3--verify-7}

La dernière opération du déploiement indique l'échec du plan, et le service dessert toujours sa révision actuelle (`jcurl "$SERVICE_URL/health"` → 200). *La protection fait partie de la validation du socle ; la configuration « sans base de données » est validée sur `App_CloudRun` ; elle n'est pas réexécutée sur Jellyfin.*

**Les deux champs NFS de ce groupe sont actifs ici**, car Jellyfin s'exécute avec `enable_nfs = true` :
`nfs_instance_name` cible une VM de serveur NFS spécifique au lieu de découvrir automatiquement celle
de `Services_GCP`, et `nfs_instance_base_name` nomme la VM NFS intégrée qu'un déploiement autonome crée. Laissez les deux vides ou par défaut sur un socle `Services_GCP` : pointer `nfs_instance_name` vers
un serveur différent monte un `/config` différent et vide, et Jellyfin redémarre comme un nouveau serveur vide.

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---


---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Jellyfin derrière un équilibreur de charge HTTPS global doté d'un pare-feu
> d'application web, d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibre de charge et bascule le trafic entrant) · joindre
Jellyfin sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert global, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** changer d'abord le mot de passe administrateur généré (tâche 2) — ce lab rend Jellyfin accessible depuis
l'Internet. Aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une politique de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global (Global HTTPS Load Balancer). |
| `admin_ip_ranges` | `[]` | Yes | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. ['203.0.113.0/24']) |
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. (par exemple, ['jellyfin.example.com']) |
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

# Jellyfin through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL stays closed to the internet (ingress becomes internal-and-cloud-load-balancing)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
comprennent votre plage administrative, les règles préconfigurées SQLi/XSS/LFI/RCE et un blocage basé sur le taux, et les deux URL de sonde renvoient **403**.

*Vérifié sur `App_CloudRun`, qui fait appel au même code de socle ; non réexécuté sur Jellyfin.*

#### Pour aller plus loin {#explore-further-6}

- **Domaine personnalisé :** créer un enregistrement `A` pour `media.<your-domain>` pointant vers `LB_IP`, puis définir
  `application_domains = ["media.<your-domain>"]`. Surveiller le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le HTTP sur le port 80 redirige vers le HTTPS tout en préservant l'hôte : `curl -sI "http://$LB_HOST/health" | grep -i location`.
- Vérifier les accès au CDN avec `curl -sI "https://$LB_HOST/web/favicon.ico" | grep -i -E "age|cache"` sur
  des requêtes répétées. Les flux vidéo sont des requêtes de plage (range requests) vers des points de terminaison authentifiés ; ne vous attendez pas à ce que le
  CDN les mette en cache.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-7}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- **L'équilibreur de charge rend Jellyfin public.** `admin_ip_ranges` ajoute une règle d'autorisation pour votre
  plage, mais la règle par défaut de la politique autorise toujours tout le monde, sous réserve uniquement des règles du WAF. Les comptes de Jellyfin constituent le contrôle d'accès. La protection `ingress_settings = "all"`
  du module (Lab 5) n'intervient pas, car Cloud Armor définit lui-même le trafic entrant.
- Les applications de Jellyfin et le client web diffusent des flux via des requêtes HTTP de longue durée ; les règles préconfigurées du WAF n'ont pas été optimisées pour le trafic multimédia. Surveillez les logs Cloud Armor à la recherche de `403` provenant de
  clients réels. *Non mesuré sur Jellyfin.*
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière (rollback) supprime l'équilibreur de charge, la politique, le certificat et l'IP, et rétablit le trafic entrant à votre
valeur `ingress_settings` (`internal`). Supprimez tout enregistrement DNS que vous avez créé.

---


---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** doter Jellyfin d'une médiathèque provenant d'un bucket, conserver son état sur NFS et prouver
> que cet état survit à une nouvelle révision.

**Vous allez :** ajouter un bucket et le monter en lecture seule sur `/media` · ajouter une bibliothèque à partir de celui-ci · effectuer un cycle écriture-redémarrage-lecture sur le `/config` de Jellyfin.
**Durée :** 25 à 35 min · **Coût :** faible (stockage dans un bucket) · **Prérequis / configuration externe :** la
première connexion effectuée (tâche 2) ; quelques fichiers multimédias personnels à importer. Les deux options CMEK
créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées sur ce module.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | `[]` | **Non** | Buckets GCS supplémentaires à provisionner. Le bucket de stockage de Jellyfin est créé automatiquement. |
| `enable_nfs` | `true` | **Non** | Monte le volume NFS partagé sur nfs_mount_path (/config). Doit rester sur TRUE sur Cloud Run, qui ne dispose d'aucun périphérique de bloc : Jellyfin conserve ses bases de données SQLite sous /config et GCS FUSE ne peut pas en héberger — pas de verrouillage POSIX/mémoire partagée, et les écritures en streaming nécessitent des ajouts séquentiels alors que SQLite écrit à des décalages arbitraires. Confirmé actif le 12-09-2026 : gcsfuse a enregistré WriteFile: stale file handle pour data/jellyfin.db-shm (écrasé en raison d'une non-correspondance de génération/méta-génération) et BufferedWriteHandler.OutOfOrderError pour data/jellyfin.db-shm et data/jellyfin.db-journal, tandis que la propre couche EF Core de Jellyfin a averti que la base de données pouvait ne pas être dans l'état attendu — et le déploiement signalait toujours un état sain. Sur GKE, le même montage a laissé library.db à 4 096 octets derrière un library.db-wal non checkpointé de 434 Ko, car le pointage (checkpointing) nécessite le verrouillage -shm que gcsfuse ne peut pas fournir. NFS est la solution déjà éprouvée pour cette catégorie sur UptimeKuma et Ntfy car il fournit un verrouillage POSIX, et il est sûr ici car min_instance_count et max_instance_count valent tous deux 1, garantissant un rédacteur unique. Désactiver cette option ramène /config à GCS FUSE. |
| `nfs_mount_path` | `"/config"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Doit être /config : il s'agit de JELLYFIN_CONFIG_DIR, qui contient les bases de données SQLite, les métadonnées, les plugins et le cache de transcodage de Jellyfin. L'ancien paramètre par défaut générique /mnt/nfs montait un partage sur lequel l'application n'écrivait jamais, tandis que les bases de données restaient sur GCS FUSE, de sorte que l'activation de NFS ne changeait rien. Utilisé uniquement lorsque enable_nfs est à true. |
| `gcs_volumes` | `[]` | **Non** | Buckets GCS à monter en tant que volumes du système de fichiers via GCS Fuse. Le bucket de stockage Jellyfin est ajouté automatiquement. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés (keyring) et une clé de chiffrement de stockage KMS CMEK. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK des images de conteneurs dans Artifact Registry. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
storage_buckets = [
  { name_suffix = "media" },                        # gcs-$SERVICE-media, for your library
]
gcs_volumes = [
  { name = "media", mount_path = "/media", readonly = true },   # bucket_name empty = derived from "media"
]
# leave enable_nfs = true and nfs_mount_path = "/config" exactly as they are
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.
Importez ensuite des médias et ajoutez une bibliothèque :

```bash
gcloud storage cp ./my-media/* "gs://gcs-$SERVICE-media/movies/"
```

Dans le tableau de bord (via le tunnel SOCKS de la tâche 2) : **Dashboard → Libraries → Add Media
Library** (Tableau de bord → Bibliothèques → Ajouter une bibliothèque de médias), type de contenu *Movies* (Films), dossier `/media/movies`, puis **Scan All Libraries** (Analyser toutes les bibliothèques).

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|readOnly|path: /share"
# expect gcs-$SERVICE-media at /media (read-only) and the NFS share at /config — and nothing else at /config
```

**Écriture-redémarrage-lecture sur `/config`.** Enregistrez l'identité du serveur, forcez une nouvelle révision et lisez-la à nouveau :

```bash
jget "$SERVICE_URL/System/Info/Public"      # note "Id" and "StartupWizardCompleted":true
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
jget "$SERVICE_URL/System/Info/Public"      # same Id, wizard still complete
```

Le même `Id` issu d'une nouvelle révision, et votre bibliothèque et votre compte toujours présents après la connexion, prouvent que l'état se trouve sur le partage : un `/config` frais générerait un nouveau `Id` et ne contiendrait aucune bibliothèque. (La **Update** (Mise à jour) suivante supprime `LAB_RESTART` ; c'est sans conséquence.) *Cette vérification exacte constituait la preuve de persistance sur la variante GKE lors d'un test précédent ; sur Cloud Run, la persistance d'une révision à l'autre n'a pas été testée séparément.* Montages : *Vérifié sur `App_CloudRun`, qui appelle le même code de socle ; non réexécuté sur Jellyfin.*

#### Pour aller plus loin {#explore-further-7}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(default_kms_key)"`.
- Regardez le bucket `gcs-$SERVICE-storage` inutilisé : `gcloud storage ls "gs://gcs-$SERVICE-storage"`.
  La configuration de Jellyfin le crée systématiquement ; il n'est monté sur `/config` que si NFS est désactivé.

#### Points de vigilance {#watch-out-for-8}

- **Ne désactivez pas `enable_nfs`.** Le module monterait alors `gcs-$SERVICE-storage` sur
  `/config` avec GCS Fuse — la configuration qui, lors d'un test précédent, écrivait les fichiers de verrouillage SQLite dans le désordre — et Jellyfin démarrerait à partir d'un bucket vide, comme un nouveau serveur.
- **Ne déplacez pas `nfs_mount_path`** hors de `/config` : le partage se monterait là où Jellyfin n'écrit jamais, et ses bases de données resteraient sur le disque de l'instance et disparaîtraient avec lui.
- Conservez le montage des médias en **lecture seule** (read-only) à moins que vous n'ayez besoin que Jellyfin écrive à côté de vos médias (fichiers d'illustrations ou `.nfo`). GCS Fuse convient aux fichiers multimédias volumineux ; il ne doit jamais héberger les bases de données de Jellyfin.
- La description de `gcs_volumes` indique que le bucket de stockage Jellyfin "est automatiquement ajouté". Lorsque NFS est activé (valeur par défaut), il ne l'est pas.
- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu
  (`force_destroy` a pour valeur par défaut true) — y compris vos médias.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Cela supprime `gcs-$SERVICE-media` **ainsi que les médias qu'il contient**. Supprimez d'abord la bibliothèque dans Jellyfin.

---


---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** comprendre la configuration "sans base de données" du module et les contrôles qui garantissent sa cohérence.

**Vous allez :** confirmer l'absence de base de données Cloud SQL ou de proxy · voir le plan refuser la rotation · identifier les champs de ce groupe qui n'ont aucun effet sur ce module.
**Temps :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Non référencé — Jellyfin n'a pas de base de données SQL ; database_type est défini à NONE par Jellyfin_Common. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — Jellyfin n'a pas de base de données SQL. Transmis au socle pour des raisons de compatibilité. (par ex. 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier apply. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie la rotation automatisée du mot de passe de la base de données. Non applicable — Jellyfin n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après une rotation du mot de passe de la base de données avant de redémarrer Cloud Run. Non applicable — Jellyfin n'a pas de base de données SQL. (par ex. 90) |

**Ce qui s'applique ici.** La configuration de Jellyfin fixe `database_type = "NONE"` ; sans base de données, le socle ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe ni aucun job de base de données. `database_password_length` ne change donc rien, `rotation_propagation_delay_sec` est lu uniquement par la rotation, et les alias `db_*_env_var_name` (groupe 0) nomment des valeurs que Jellyfin ne lit jamais. Le proxy Cloud SQL est désactivé dans le wrapper lui-même (`enable_cloudsql_volume = false` dans `Jellyfin_CloudRun/main.tf`).

#### Étape 1 — Configurer {#step-1--configure-10}

Soumettez ceci et lisez l'erreur du plan :

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update (Mise à jour)**. Échec au plan avec une erreur mentionnant `database_type` et `NONE` ; rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -c -E "cloudsql|DB_PASSWORD"                                         # 0
gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-$SERVICE$" --format="value(name)"   # none
```

*La vérification est assurée par la validation du socle ; la configuration "sans base de données" est prouvée sur `App_CloudRun` ; non réexécuté sur Jellyfin.*

#### Points de vigilance {#watch-out-for-9}

- Laissez `database_type` sur `NONE`. Les contrôles lisent la valeur du formulaire ; définir un moteur permettrait à la rotation de contourner sa vérification au moment du plan pour une base de données que Jellyfin n'utilise pas.

#### Rétablir {#revert-10}

```hcl
enable_auto_password_rotation = false
```

---


---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et périodiques aux côtés de Jellyfin.

**Vous allez :** ajouter une paire de jobs d'initialisation enchaînés · ajouter un job nocturne qui monte le partage NFS et signale la taille de `/config` · exécuter le job planifié à la demande.
**Temps :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Cloud Run exécutés pendant le déploiement. Jellyfin ne requiert aucun job d'initialisation par défaut ; ne fournissez des jobs que pour le chargement de données personnalisées ou les tâches de migration. |
| `cron_jobs` | `[]` | Oui | Tâches récurrentes planifiées déployées en tant que jobs Cloud Run. (par exemple, pour des instantanés de collections ou des tâches de maintenance). |

Jellyfin n'a **pas de job d'initialisation par défaut** — le serveur crée ses bases de données au premier démarrage — donc rien n'a besoin d'être redéfini. (Le propre job `nfs-setup` du socle est distinct et n'est pas affecté par cette liste.) Les jobs s'exécutent en tant que Cloud Run Jobs distincts ; avec `mount_nfs = true`, ils voient le partage au même chemin `/config`.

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
  name = "config-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /config && ls -l /config/data"]
  mount_nfs = true                                        # the share, at /config
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-config-size` ainsi que le déclencheur du planificateur (scheduler), et exécute les deux jobs d'initialisation dans l'ordre. Le service lui-même n'est pas modifié. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-config-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-config-size-trigger" --location="$REGION" --project="$PROJECT"
gcloud logging read "resource.labels.job_name=\"$SERVICE-config-size\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # the size of /config and the database files
```

Attendu : les deux jobs d'initialisation ont réussi, `lab-second` après `lab-first` ; le planificateur est `ENABLED` avec votre cron ; l'exécution manuelle liste les fichiers de base de données de Jellyfin (un test précédent a trouvé `jellyfin.db` et `library.db` avec leurs homologues `-wal`/`-shm` dans le répertoire de données).

*Vérifié sur `App_CloudRun`, qui fait appel au même code de socle ; non réexécuté sur Jellyfin.*

#### Pour aller plus loin {#explore-further-8}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- Le job `config-backup` du lab 7 suit le même modèle avec une copie vers le bucket de sauvegardes.

#### Points de vigilance {#watch-out-for-10}

- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.
- **Ne lisez `/config` depuis un job que pendant que Jellyfin est en cours d'exécution.** Un job qui y écrit entre en concurrence avec le serveur pour les mêmes fichiers SQLite.
- Les jobs d'initialisation contournent le point d'entrée du conteneur de Jellyfin ; ce sont des conteneurs simples dotés de votre commande.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---


---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire les sondes de Jellyfin, comprendre pourquoi un test de disponibilité (uptime check) nécessite un point de terminaison public, et ajouter votre propre alerte sur métrique.

**Vous allez :** inspecter les sondes en direct · comprendre pourquoi le test de disponibilité n'est pas créé sur un service interne · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible · **Prérequis :** `support_users` (lab 2) si vous souhaitez des notifications ; le load balancer du lab 10 si vous souhaitez un test de disponibilité.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Yes | Configuration de la sonde de démarrage (startup) Cloud Run. Jellyfin expose /health une fois totalement prêt. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Yes | Configuration de la sonde de vivacité (liveness) Cloud Run. Utilise /health (le point de terminaison de vivacité dédié de Jellyfin). Ne modifiez pas en /health — Jellyfin se signale comme non prêt lors du chargement de grandes collections, ce qui entraîne des redémarrages intempestifs du conteneur. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de démarrage. |
| `health_check_config` | voir `variables.tf` | Yes | Configuration alternative de la sonde de vivacité. Utilise /health (le point de terminaison de vivacité dédié de Jellyfin). |
| `uptime_check_config` | voir `variables.tf` | **No** | Configuration d'un test de disponibilité Google Cloud Monitoring pour le service Jellyfin. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

#### Étape 1 — Configurer {#step-1--configure-12}

Les deux sondes sont de type HTTP sur `/health`, le point de terminaison de santé non authentifié de Jellyfin : la sonde de démarrage attend 15 s et tolère 10 échecs espacés de 10 s ; la sonde de vivacité vérifie toutes les 30 s et redémarre après 3 échecs. (La description de la sonde de vivacité indique « Do not change to /health » alors que sa valeur par défaut *est* `/health` — la phrase se contredit elle-même ; c'est la valeur par défaut qui s'exécute.)
`startup_probe_config` et `health_check_config` ne sont pas utilisés.

```hcl
uptime_check_config = { enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "jellyfin-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée votre politique d'alerte. Le test de disponibilité est créé **uniquement lorsque le point de terminaison est publiquement accessible** — sur le trafic entrant (ingress) par défaut `internal`, il ne l'est pas, donc aucun test n'apparaît ; avec le load balancer du lab 10 en place, il cible le nom d'hôte du load balancer. Environ 2 à 4 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : deux sondes `httpGet` sur `/health` ; pas de test de disponibilité sur le trafic entrant interne (un sur l'hôte du load balancer avec le lab 10) ; une politique `$SERVICE-jellyfin-request-volume`.

*Vérifié sur `App_CloudRun`, qui fait appel au même code de socle ; non réexécuté sur Jellyfin.*

#### Pour aller plus loin {#explore-further-9}

- Une fois le lab 10 appliqué, relancez un apply et confirmez que le test de disponibilité apparaît désormais pour le nom d'hôte du load balancer.
- Modifiez `startup_probe_config` et observez l'absence de modification sur la révision — ce qui confirme quels champs
  sont actifs.

#### Points de vigilance {#watch-out-for-11}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin.
- Un premier démarrage sur une grande bibliothèque existante prend plus de temps ; augmentez le paramètre `failure_threshold` de la sonde de démarrage plutôt que de la désactiver.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/health" }
alert_policies      = []
```

---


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

*Vérifié sur `App_CloudRun`, qui fait appel au même code de socle ; non réexécuté sur Jellyfin.*

#### Pour aller plus loin {#explore-further-10}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et trouvez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.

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

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la plus récente qui soit saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les valeurs de l'instance min/max et en cliquant sur **Update** (Mettre à jour) sur la page des détails du déploiement. Le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le Lab 4.

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~jellyfin" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Copiez `/config` avant des modifications risquées** (un changement de version, de stockage, une suppression) — le lab 7 montre un job qui effectue cette opération. Il n'y a pas de job de base de données à relancer.

6. **Conservez une seule instance.** `max_instance_count` reste à 1 et `traffic_split` est vide (lab 4).

7. **Accédez au service depuis le VPC** pour toute vérification : la machine virtuelle de lab et les assistants `jcurl`/`jget` de la tâche 2.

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

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Le module crée des politiques d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité (uptime check)** n'existe que si vous l'avez activé **et** que le point de terminaison est public — sur ce module, derrière le load balancer du lab 10 (lab 14) ; confirmez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez Alertes (Alerting) → Politiques (Policies).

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
- **`404 Page not found` depuis votre machine :** il s'agit du trafic entrant (ingress) par défaut `internal`, ce n'est pas un dysfonctionnement. Effectuez la vérification depuis la machine virtuelle de lab (tâche 2).
- **Les bibliothèques ont disparu et seul l'utilisateur `admin` existe :** `/config` n'est pas sur le partage NFS. Vérifiez les volumes de la révision (tâche 2, étape 4) : `enable_nfs`, `nfs_mount_path` et `nfs_instance_name` (labs 9, 11).
- **`database is locked` ou `malformed` dans les logs :** deux processus Jellyfin sur les mêmes fichiers SQLite — vérifiez `max_instance_count = 1` et assurez-vous qu'aucun `traffic_split` n'est défini (lab 4).
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply qui a touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. La ligne `pg_hba.conf … no encryption` qui suit est une nouvelle tentative sans SSL de psql, et non un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **Échec du test de disponibilité sur un service sain :** il sonde `/healthz` via le front-end ; utilisez `/health` (lab 14). Aucun test de disponibilité du tout : le service est exclusivement interne.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes se déclenchent avant que quoi que ce soit ne soit modifié (Labs 2, 5, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec sous Cloud Build → Historique (History).
- **403 / Erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Si une barrière est active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services toujours actifs (always-on) ; réduisez l'échelle des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : le service Cloud Run, les buckets de stockage et de sauvegarde, tout bucket de médias que vous avez ajouté dans le Lab 11 **avec ses médias**, les jobs Cloud Run et les images Artifact Registry ; le nettoyage NFS du socle supprime le répertoire de cette application sur le partage, **ce qui correspond à tout l'état de Jellyfin**. Les ressources appartenant à **Services_GCP** (le VPC, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Task 2 | La VM de lab `jellyfin-lab-vm` (et toute règle de pare-feu ou accès Private Google Access que vous avez activée) | `gcloud compute instances delete jellyfin-lab-vm --zone="$ZONE" --project="$PROJECT"` |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 23 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | gérée par l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes spécifiques à Jellyfin pour les tâches 3 à 6 {#jellyfin-specific-notes-for-tasks-36}

- **L'état de votre serveur se trouve dans `/config` sur le partage NFS** (`/share/$SERVICE` sur le serveur NFS partagé) : les bases de données SQLite (utilisateurs, bibliothèques, historique de visionnage), les plugins, les métadonnées et les paramètres. Il survit aux révisions et aux redémarrages ; il ne survit pas à un teardown. Copiez-le d'abord (Lab 7).
- **Les médias sont séparés.** Les bibliothèques pointent vers ce que vous avez monté (Lab 11) ; le module ne fournit aucun stockage de médias propre.
- **Une seule instance.** Conservez `max_instance_count = 1` et aucun `traffic_split` (Lab 4).
- **Privé par défaut.** L'URL ne répond qu'à l'intérieur du VPC. Utilisez la VM de lab (Tâche 2) ou l'équilibreur de charge (Lab 10) ; `enable_api_key` ne protège pas un Jellyfin public (Lab 3).
- **L'administrateur est créé pour vous.** Modifiez le mot de passe généré de `admin` avant d'ouvrir le trafic entrant ou d'ajouter un équilibreur de charge (Tâche 2).
- **Mises à niveau.** Modifiez `application_version` (Lab 3) ; le wrapper est reconstruit par Cloud Build et Jellyfin migre ses bases de données au démarrage. Copiez d'abord `/config`.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

Plusieurs d'entre elles sont déclarées mais **non transmises** par ce module, donc les configurer n'a aucun effet ici : `enable_redis`, `redis_host`, `redis_port`, `redis_auth` (le wrapper désactive Redis ; Jellyfin n'en utilise aucun), `enable_cloudsql_volume` (désactivé), `sql_instance_name`, `sql_instance_base_name`, `container_image`, `container_image_source`, `container_build_config`, `container_resources` (utilisez `cpu_limit`/`memory_limit`), `additional_containers`, `additional_services`, `service_url_env_var_name`, `enable_postgres_extensions`, `postgres_extensions`, `enable_mysql_plugins`, `mysql_plugins`, `application_database_name`, `application_database_user`, `application_description`, `binauthz_evaluation_mode`, `max_revisions_to_retain`, `job_execution_wait_timeout`, `network_name`, `nfs_volume_name` et `prereq_subnet_cidr_override`. Les alias `db_*_env_var_name` sont transmis mais nomment des valeurs de base de données que Jellyfin ne lit jamais.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. (par ex., « Jellyfin Cloud Run : Déployez le serveur de médias auto-hébergé Jellyfin sur Google Cloud Run. ») |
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
| `enable_cloudsql_volume` | `false` | Oui | Injecte un sidecar Cloud SQL Auth Proxy. Jellyfin n'utilise pas Cloud SQL — cela doit rester faux. |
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
| `container_image` | `""` | Oui | URI de l'image pour `prebuilt` (requis alors — vérification au moment du plan), ou source de mise en miroir. |
| `container_image_source` | `"custom"` | Oui | Non transmis par ce wrapper : la configuration de Jellyfin fixe `custom`, qui construit l'image fine `FROM jellyfin/jellyfin` avec Cloud Build. Le modifier n'a aucun effet. |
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
| Lab 2 — Deployment Environment & Isolation | Ajoutez des destinataires d'alertes et des étiquettes de coût, et exécutez Jellyfin sous son propre compte de service au lieu de celui partagé par le locataire |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision qu'elle produit |
| Lab 4 — Runtime & Scaling | Dimensionnez le CPU et la mémoire pour les analyses et le transcodage, et découvrez pourquoi Jellyfin doit rester à une seule instance |
| Lab 5 — Ingress, VPC & IAP | Découvrez pourquoi Jellyfin est strictement interne par défaut, atteignez-le depuis le VPC et lisez la règle de sécurité qui régit son ouverture |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et provenant de Secret Manager, observer le déplacement automatique d'une variable nommée d'après ses identifiants vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Backup & Maintenance | Voyez ce que contient la sauvegarde planifiée lorsqu'il n'y a pas de base de données, et copiez vous-même le `/config` de Jellyfin depuis le partage NFS |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Custom Initialisation & SQL | Voyez le plan refuser le SQL personnalisé sur un module sans base de données, et apprenez ce que font les champs NFS de ce groupe |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Placez Jellyfin derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage & NFS | Montez un bucket de médias pour une bibliothèque, conservez `/config` sur NFS et prouvez que l'état de Jellyfin survit à une nouvelle révision |
| Lab 12 — Database Backend | Confirmez l'absence de base de données Cloud SQL et voyez le plan refuser la rotation des mots de passe |
| Lab 13 — Jobs & Scheduled Tasks | Ajoutez vos propres jobs d'initialisation chaînés et un job planifié qui lit `/config` sur le partage NFS |
| Lab 14 — Observability & Health | Lisez les sondes `/health` de Jellyfin, comprenez pourquoi un test de disponibilité nécessite un point de terminaison public et ajoutez une politique d'alerte |
| Lab 23 — VPC Service Controls et journaux d'audit | Activer la journalisation détaillée des audits et tenter de configurer un périmètre VPC-SC, tout en vérifiant s'il a réellement été créé |
