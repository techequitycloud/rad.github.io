---
title: "N8N sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez N8N sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/N8N_CloudRun.md @ ce7fdd13 sha256:b6bd7c87abd9 -->

# N8N sur Cloud Run — Guide de lab {#n8n-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/N8N_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 40 à 50 minutes, la majeure partie consistant à attendre le premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble du lab de bout en bout environ 7 à 8 heures.

n8n est une plateforme d'automatisation de workflows sous licence fair-code : un éditeur visuel de workflows construits à partir de déclencheurs (webhooks, plannings, scrutation) et de nœuds pour des centaines de services. Le module **N8N on Cloud
Run** le déploie en tant que service Cloud Run v2 (gen2) écoutant sur le port 5678, adossé à Cloud SQL pour PostgreSQL 15 via la socket Cloud SQL. Il s'agit d'un wrapper léger : les éléments spécifiques à n8n proviennent de la configuration d'application n8n partagée — une image personnalisée construite sur `node:24-alpine3.22` qui installe la version de n8n dans `application_version` avec `npm` et la démarre via un point d'entrée qui mappe les variables `DB_*` de la plateforme vers les noms `DB_POSTGRESDB_*` de n8n, le job `db-init` qui crée le rôle de base de données et la base de données, le job `n8n-prepare` qui crée le premier propriétaire, et trois secrets générés : `N8N_ENCRYPTION_KEY`, le mot de passe du propriétaire et un espace réservé `N8N_SMTP_PASS`. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du module socle App_CloudRun.

Les workflows, les identifiants et l'historique des exécutions résident dans PostgreSQL. Le propre répertoire de données de n8n (les données binaires des exécutions et les nœuds de la communauté installés depuis l'éditeur) est placé sur le partage NFS partagé à l'emplacement `/mnt/nfs/n8n`, de sorte qu'il survit aux nouvelles révisions. La configuration de base maintient une instance chaude avec un vCPU toujours alloué, car n8n exécute des déclencheurs de planning et de scrutation à l'intérieur de l'instance.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de workflow de n8n. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (tâches 1 et 2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, y compris en vous connectant en tant que propriétaire de n8n. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, sa durée et ses prérequis, puis vous guide à travers les étapes de configuration, d'apply, de vérification, d'exploration et de retour arrière.
- **Partie 3 — Exploitation, observation, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer n8n avec les valeurs par défaut, vous connecter en tant que propriétaire et trouver toutes les ressources créées | 30–40 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter n8n sous son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Clôture (fence) uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Modifier le nom d'affichage et la description, et voir ce que change `application_version` | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU/la mémoire, comprendre pourquoi n8n garde une instance chaude avec le CPU toujours actif, et répartir le trafic entre les révisions | 30–40 min | Oui (instance plus grande) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut atteindre l'URL `run.app`, placer la connexion Google devant n8n et voir l'impact sur les webhooks | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et dans Secret Manager, observer le déplacement automatique d'une variable nommée comme un identifiant vers Secret Manager, et étiqueter/annoter le service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir quel fichier lit une restauration | 20–30 min | Faible | Un dump de votre choix à restaurer (facultatif) |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Placer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application | 20–30 min | Non | Télécharger deux fichiers `.sql` (illustrés) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant n8n, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Trouver le répertoire de données de n8n sur NFS, ajouter un bucket et un point de montage GCS Fuse, et prouver qu'un fichier survit à une nouvelle révision | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de n8n, voir quels paramètres les nomment réellement et exécuter une rotation automatique des mots de passe de bout en bout | 30–40 min | Faible | Aucune |
| [Lab 13](#lab-13--initialization-jobs--health-checks-group-13) | 13 | Étendre la chaîne de jobs d'initialisation sans perdre le job `db-init` de n8n, et observer l'exécution des jobs dans l'ordre | 20–25 min | Petit | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes de n8n, créer un test de disponibilité et une politique d'alerte personnalisée | 20 min | Petit | Aucune |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir quelles variables Redis atteignent n8n et pourquoi n8n ne les utilise pas dans ce module | 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'enregistrement détaillé des audits et tenter d'appliquer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de logs) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer n8n depuis la plateforme RAD, vous connecter en tant que propriétaire et localiser chaque ressource provisionnée.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployé.
- Reconnaître les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisies (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Toute autre saisie — y compris tout ce qui se trouve dans les labs de fonctionnalités — est modifiée par la suite avec **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL` et `DB_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Update with advanced mode.** Sur la page **Deployments** (Déploiements), ouvrez votre déploiement, cliquez sur **Update** (Mettre à jour), cochez **Enable advanced mode** (Activer le mode avancé) pour afficher tous les groupes, modifiez les entrées selon les noms du lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms des champs correspondent aux noms des variables.
- **Update-safe vs not.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** déclenche un avertissement indiquant que le changement risque de détruire ou de remplacer des ressources (par exemple, un bucket, le mot de passe de la base de données ou l'équilibreur de charge). Lisez l'étape *Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** (Appliquer la sécurité des mises à jour) du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Plan-time rejection is expected and instructive.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison non valide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue lors du *plan* avec une erreur mentionnant la variable et rien n'est modifié — c'est le garde-fou qui fonctionne.
- **One lab at a time.** Appliquez, vérifiez, puis effectuez un **Revert** (Rétablir) avant de commencer le lab suivant, sauf si un lab indique qu'un autre s'appuie sur lui. Transmettre une liste telle que `initialization_jobs`, `storage_buckets` ou `gcs_volumes` **remplace** la liste que vous aviez définie précédemment. Veillez donc à ressaisir toutes vos propres entrées que vous souhaitez conserver. Les jobs d'initialisation intégrés restent (Lab 13).
- **Verify by reading the deployed object back.** Un apply réussi (vert) prouve seulement que Terraform est arrivé au bout. Chaque étape *Verify* (Vérifier) lit le service, le job, le bucket, le secret ou la règle en direct, ou teste l'endpoint. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'étaient appliqués sans erreur mais n'avaient eu aucun effet ; la relecture est le seul signal fiable.
- **Group 0 variables are never shown on the form** — elles sont définies par la plateforme ou par un module conteneur (wrapper). Reportez-vous à l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **N8N (Cloud Run)** dans la liste **Platform Modules** et choisissez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Comment souhaitez-vous configurer ce déploiement ?) (le formulaire s'ouvre sur l'**Conversational Assistant** [Assistant conversationnel] si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module** (Déployer le module). Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation du déploiement) et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm** [Confirmer]). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme construit l'image n8n dans Cloud Build, crée le mot de passe de la base de données et
   les trois secrets n8n (clé de chiffrement, mot de passe du propriétaire, espace réservé SMTP), exécute le job `db-init` (il
   crée le rôle et la base de données et accorde au rôle le schéma `public`) et le job `n8n-prepare`
   (il crée le propriétaire), puis démarre le service. La
   sonde de démarrage attend 120 secondes avant sa première vérification. Les premiers déploiements prennent environ
   **20 à 35 minutes** (Cloud SQL et la construction de l'image monopolisent l'essentiel du temps ; ces deux étapes sont ignorées lorsque
   `Services_GCP` fournit déjà la base de données et que l'image est mise en cache).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent
   de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~n8n" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

La baseline avec les valeurs par défaut : 1 vCPU / 2 Go, **une instance toujours active**
(`min_instance_count = 1`, `max_instance_count = 1`) avec un processeur toujours alloué, une sonde de démarrage et de vivacité HTTP sur `/`, le socket Cloud SQL monté sur `/cloudsql`, le partage NFS monté sur
`/mnt/nfs` (le répertoire de données de n8n est `/mnt/nfs/n8n`), les variables Redis pointant vers le serveur NFS
(`enable_redis = true` ; voir le Lab 21 pour comprendre pourquoi n8n ne les utilise pas), ainsi qu'un bucket issu de la
configuration de n8n, `gcs-$SERVICE-data`, en plus du bucket de sauvegardes du socle.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **Non** | L'ID d'un projet Google Cloud créé avec le module GCP_Services, dans lequel toutes les ressources du module sont déployées. Tous les noms de ressources, liaisons IAM et activations d'API sont limités à ce projet. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant de locataire (tenant) utilisé pour nommer les ressources. Partagé par chaque module déployé pour le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms séparé. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par exemple, prod, dev, t1) — la limite supérieure est fixée par la limite de 30 caractères des ID de compte de service de GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée en guise de solution de repli lorsque la découverte réseau ne parvient pas à déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que n8n est démarré. `/` correspond à l'éditeur et est appelé par les deux sondes :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"    # expect 200
   ```

   N'utilisez pas `/healthz` depuis votre station de travail : sur Cloud Run, le front-end répond lui-même à ce chemin
   avec la page 404 de Google, de sorte qu'il n'atteint jamais n8n.

2. Lisez la configuration de démarrage attribuée à n8n :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('WEBHOOK_URL','N8N_EDITOR_BASE_URL','N8N_USER_FOLDER','DB_TYPE','DB_HOST','DB_NAME','DB_USER','GENERIC_TIMEZONE','N8N_ENCRYPTION_KEY','QUEUE_BULL_REDIS_HOST')})"
   ```

   Attendu : `WEBHOOK_URL` et `N8N_EDITOR_BASE_URL` correspondent tous les deux à
   `https://<service>-<project-number>.<region>.run.app`, l'URL calculée par le wrapper afin que
   n8n affiche des adresses de webhook et de callback OAuth correctes ; sa forme peut différer de
   `$SERVICE_URL`, mais les deux accèdent au même service. `N8N_USER_FOLDER = /mnt/nfs/n8n`,
   `DB_TYPE = postgresdb`, `DB_HOST` est le répertoire du socket Cloud SQL
   `/cloudsql/<project>:<region>:<instance>`, `DB_NAME` et `DB_USER` sont les noms préfixés par le locataire créés par le socle (et non `n8n_db`), `GENERIC_TIMEZONE = America/Chicago`, et
   `N8N_ENCRYPTION_KEY` est une référence de secret. Les variables `DB_POSTGRESDB_*` que n8n lit réellement
   ne figurent pas dans la révision : le point d'entrée les définit à partir de `DB_*` au démarrage.

3. Lisez le mot de passe du propriétaire et connectez-vous sur `$SERVICE_URL` avec l'adresse e-mail indiquée dans `admin_email`
   (par défaut `admin@example.com`). Le secret est `secret-<tenant><hash>-n8n-admin-password` :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~n8n-admin-password" --format="value(name)" | head -1)"
   ```

   Le job `n8n-prepare` a créé ce propriétaire avant que le site ne soit public, afin qu'aucun visiteur ne puisse le revendiquer. Modifiez le mot de passe dans n8n si vous le souhaitez ; n8n le conserve dans PostgreSQL, et le secret ne
   correspond alors plus.

4. Découvrez ce que la baseline a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~n8n" --format="value(name)"
   # the DB password plus …-n8n-encryption-key, …-n8n-admin-password and …-n8n-smtp-password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

   **Ne faites jamais pivoter et ne supprimez jamais `N8N_ENCRYPTION_KEY`.** n8n chiffre chaque identifiant enregistré avec cette clé ;
   une nouvelle clé rendrait illisible tout identifiant stocké. Le secret `…-smtp-password` contient un espace réservé
   aléatoire injecté en tant que `N8N_SMTP_PASS` ; n8n n'envoie aucun e-mail tant que vous ne configurez pas vous-même le SMTP
   (Lab 6).

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter n8n avec son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · lire le fonctionnement de la barrière optionnelle IAM-deny (interdiction IAM) et comprendre pourquoi elle nécessite un accès au niveau de l'organisation.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — le seul Propriétaire (Owner) d'un projet ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant que destinataires pour les alertes et notifications de surveillance. (ex. : ['admin@example.com', 'ops@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. À utiliser pour appliquer les politiques de marquage organisationnelles telles que le centre de coûts, l'environnement ou l'équipe propriétaire. (ex. : &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application, afin qu'il ne puisse pas lire les secrets des autres applications et que celles-ci ne puissent pas lire les siens. Utilisez-le pour toute application qui exécute des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours d'exécution peut perturber une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une politique de refus IAM permet uniquement à son propre compte de service et aux fence_administrators d'y accéder, de sorte que le compte partagé perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes pouvant toujours accéder aux ressources protégées de cette application lorsque fence_enabled est activé : quiconque déploie l'application et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "automation" } # lowercase keys/values
dedicated_service_account_id = "n8n-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: n8n-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~n8n-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# n8n still starts under the new identity (secrets, DB and NFS all reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet aux secrets de chaque application du tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$MASTER_SECRET" --project="$PROJECT"`.
- **Barrière (visite guidée en lecture seule si vous n'avez pas les rôles au niveau de l'organisation).** Avec `fence_enabled = true`, le plan sonde d'abord les autorisations de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant l'autorisation manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne chaque job et le service ; effectuez cette opération au cours d'une période creuse. Le vider remet n8n sur le compte partagé.
- n8n exécute du code que vous ou vos utilisateurs placez dans les workflows (nœuds de code, appels HTTP). Un compte dédié limite ce que ce code peut atteindre avec l'identité du service ; il est conseillé de le conserver pour tout projet partagé.
- Le compte dédié et ses rôles au projet **sont supprimés lors de la destruction** (il est lié à l'application) ; le compte partagé ne l'est pas.
- `support_users` sont de véritables attributions IAM sur le projet, et pas seulement des destinataires d'e-mails.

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

> **Objectif :** modifier le nom de n8n sur la plateforme et observer l'effet d'un changement de version.

**Vous allez :** modifier le nom d'affichage et la description et les relire · modifier `application_version` et constater la mise à niveau de n8n · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"n8n"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le référentiel Artifact Registry et les secrets Secret Manager. Doit être en minuscules et ne contenir aucun espace. (ex. : 'n8n', 'n8n-prod') |
| `display_name` | `"N8N Workflow Automation"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme, la console Cloud Run et les tableaux de bord de surveillance. (ex. : 'N8N Workflow Automation', 'N8N Production') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. Remplit le champ de description du service Cloud Run et la documentation de la plateforme. (ex. : 'n8n Workflow Automation - Workflow automation platform') |
| `application_version` | `"2.49.9"` | Oui | Version de n8n à installer : une version exacte, 2.4.7 ou plus récente. `latest` installe la version 2.49.9. La modifier génère une nouvelle image et met à niveau la base de données. |

**Ce que fait réellement chaque paramètre dans ce module.**

- `display_name` devient le nom du tableau de bord Cloud Monitoring du déploiement, et `description` la description du service Cloud Run.
- `application_version` devient le **tag** d'image et la variable `APP_VERSION`, et sa modification génère une image avec cette version de n8n et lance une nouvelle révision. n8n met ensuite à niveau sa base de données. Utilisez une version exacte, 2.4.7 ou plus récente ; `latest` installe la version 2.49.9.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name = "n8n (lab)"                         # free text, safe to change any time
description  = "n8n lab walkthrough"
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** avec le mode avancé. La description du service et le nom du tableau de bord sont mis à jour sur place ; rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The image the revision runs, and the build that produced it
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Le tableau de bord se trouve dans **Monitoring → Dashboards** avec votre nom d'affichage.

#### Pour aller plus loin {#explore-further-1}

- Sur un **nouveau** déploiement réalisé avec `application_version = "2.4.7"`, créez un workflow, puis définissez `"2.49.9"` et faites un apply. Ne définissez pas l'ancienne version sur le déploiement que vous possédez déjà. **Settings → About n8n** affiche la nouvelle version, et vos workflows sont toujours là : ils résident dans Cloud SQL. Effectuez d'abord une sauvegarde (Lab 7) ; n8n ne prend pas en charge le retour à une version antérieure.
- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire n'émet aucun avertissement. Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un nouveau service, une nouvelle base de données et de nouveaux secrets — incluant un nouveau `N8N_ENCRYPTION_KEY`, qui ne peut pas déchiffrer les anciens identifiants — et rend les anciens orphelins.
- `application_name` plus `tenant_id` doivent respecter la limite de 63 caractères pour le nommage — une vérification au moment du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

```hcl
display_name = "N8N Workflow Automation"
description  = "n8n Workflow Automation - Workflow automation platform"
```

Laissez `application_version` tel quel : une version antérieure ne peut pas utiliser la base de données mise à niveau.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement n8n, comprendre pourquoi le module maintient une instance chaude avec le processeur toujours alloué, et déployer en toute sécurité grâce au découpage du trafic.

**Vous allez :** augmenter le CPU/la mémoire · lire les paramètres d'instance chaude et ce qui change si vous les supprimez · étiqueter et répartir le trafic entre les révisions · comprendre pourquoi n8n reste à une instance.
**Durée :** 30–40 min · **Coût :** oui — la configuration de base maintient déjà une instance facturée 25h/24 avec le CPU toujours alloué ; une instance plus grande coûte plus cher · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Contrôle si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure sous-jacente (secrets, stockage, IAM) sans déployer le conteneur de l'application n8n. Utile pour des déploiements par étapes ou des workflows privilégiant l'infrastructure. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. Spécifiée en millicores (par ex., '1000m' = 1 vCPU) ou en nombres entiers (par ex., '2'). n8n nécessite un minimum de 1 vCPU, et la valeur par défaut de 1 vCPU convient à un usage typique (une instance de production mesurée a une utilisation proche de 0 % au repos et culmine près de 50 %). Ne l'augmentez que pour des exécutions lourdes et soutenues ; le CPU représente la majeure partie du coût de ce service. (par ex., '1000m', '2000m') |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Spécifiée en Mi ou Gi (par ex., '512Mi', '4Gi'). n8n nécessite un minimum de 512Mi. La valeur par défaut de 2Gi convient à un usage typique (une instance de production mesurée se situe autour de 450Mi et culmine près de 620Mi) ; augmentez-la pour les fichiers volumineux, les grands jeux de données ou les nœuds Code exigeants. (par ex., '1Gi', '2Gi') |
| `cpu_always_allocated` | `true` | Oui | Si défini sur true, le CPU est alloué à tout moment (cpu_idle=false, facturation basée sur l'instance). Par défaut à true : les déclencheurs de type cron/planification + l'exécution en file d'attente s'exécutent sans requête entrante. |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en activité à tout moment. Maintenez à 1 : n8n exécute sa planification et ses déclencheurs de sondage à l'intérieur de l'instance, donc à 0, ils cessent de se déclencher dès que l'instance a réduit sa capacité, et le premier webhook suivant une période d'inactivité subit un démarrage à froid (cold start). La valeur 0 ne convient qu'aux workflows démarrés entièrement par des webhooks. (par ex., 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal de copies de n8n pouvant s'exécuter simultanément. Utilisé uniquement lorsque `environment_variables` définit `EXECUTIONS_MODE = "queue"` et que vous gérez vous-même les workers ; sinon, une seule copie s'exécute. |
| `container_port` | `5678` | Oui | Port TCP sur lequel l'application n8n écoute à l'intérieur du conteneur. Cloud Run achemine le trafic HTTP entrant vers ce port. Doit correspondre au port sur lequel n8n est lié. Par défaut à 5678. (par ex., 5678) |
| `execution_environment` | `"gen2"` | Oui | `gen2` est requis pour NFS et GCS Fuse ; `gen1` avec l'un ou l'autre est rejeté lors du plan. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes que Cloud Run autorise pour qu'une requête unique se termine avant de renvoyer un délai d'attente 504. Augmentez cette valeur pour les exécutions de workflows n8n de longue durée ou le traitement de webhooks. Plage valide : 0–3600. (par ex., 300) |
| `enable_cloudsql_volume` | `true` | Oui | Monte l'instance Cloud SQL sur le service Cloud Run en tant que volume exposant un socket de domaine Unix (au niveau du chemin cloudsql_volume_mount_path), permettant des connexions par socket sécurisées vers Cloud SQL. Requis lorsque n8n se connecte à Cloud SQL via un chemin de socket. Ne désactivez que si vous vous connectez via TCP avec une IP directe. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées de style Kubernetes appliquées à la ressource de service Cloud Run. À utiliser pour une configuration Cloud Run avancée non exposée en tant qu'attribut Terraform natif. (par ex., &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Oui | Libellés (labels) personnalisés appliqués spécifiquement à la ressource de service Cloud Run. Ceux-ci s'ajoutent à resource_labels et peuvent être utilisés pour l'attribution des coûts au niveau du service ou le regroupement opérationnel. (par ex., &#123; category = "production", tier = "automation" }) |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des tirages (pulls) dans les environnements de production. Ne désactivez que si l'image est déjà disponible dans un registre privé. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les révisions Cloud Run pour les déploiements canaris ou bleu-vert. Chaque entrée attribue un pourcentage de trafic à une révision spécifique ou à la dernière révision. Le total de toutes les entrées doit être exactement de 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. Exemple : [&#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 90 }, &#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "app-00002", percent = 10 }]. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour HTTP/1.1 standard (par défaut pour la plupart des applications) ou 'h2c' pour HTTP/2 en clair lorsque l'application le prend en charge. (par ex., 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté. La configuration de la base de données de l'application doit faire référence à ce chemin lors de l'utilisation de connexions basées sur des sockets. Utilisé uniquement lorsque enable_cloudsql_volume est à true. (par ex., '/cloudsql') |

**Notes spécifiques au module.** `cpu_limit`, `memory_limit`, `min_instance_count` et
`max_instance_count` atteignent le service via la configuration n8n. `container_port` doit rester
`5678` ; le point d'entrée (entrypoint) et `N8N_PORT` l'utilisent tous les deux. `enable_cloudsql_volume` doit rester `true` : le point d'entrée de n8n se connecte par le biais du socket.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit          = "2000m"   # 2 vCPU: heavy Code nodes or many parallel executions
memory_limit       = "4Gi"     # large files and big datasets (the default 2Gi suits typical use)
timeout_seconds    = 600       # long-running webhook calls that wait for a workflow to finish
service_labels     = { tier = "automation" }
service_annotations = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place (in-place) du service et à **une nouvelle révision**. Comptez environ 3 à 5 minutes, plus le démarrage de n8n (la sonde de démarrage attend 120 secondes avant sa première vérification).

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'false'` (toujours alloué, valeur par défaut du module), `timeoutSeconds: 600`, ainsi que
votre libellé (label) et votre annotation. Vos workflows et le compte propriétaire sont toujours présents.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
```

#### Pour aller plus loin {#explore-further-2}

- **Découpage du trafic / déploiement canari.** Listez les révisions, puis envoyez 10 % vers la plus récente et conservez 90 % sur
  la précédente, avec une balise (tag) stable pour chacune :

  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" --limit=2
  ```

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"` ;
  chaque balise obtient sa propre URL. Les entrées dont la somme n'est pas égale à 100, ou une entrée REVISION sans
  `revision`, font échouer le plan. Les URLs de webhook affichées par n8n utilisent toujours `WEBHOOK_URL`, l'URL principale.
- **Pourquoi l'instance chaude.** n8n exécute les déclencheurs de type Schedule et de sondage (polling) à l'intérieur du processus en cours d'exécution.
  Avec `min_instance_count = 0`, Cloud Run arrête l'instance après une période d'inactivité, et à partir
  de ce moment-là, aucun workflow planifié ne se déclenche tant qu'une requête ne la réveille pas ; `cpu_always_allocated = true`
  ne peut pas aider, car cela ne s'applique que lorsqu'une instance existe. Conservez `min_instance_count = 1`
  sauf si chaque workflow démarre à partir d'un webhook. La réduction de cette valeur n'a pas été testée sur ce module.

#### Points de vigilance {#watch-out-for-2}

- **Une valeur plus élevée pour `max_instance_count` n'a aucun effet.** Le module exécute n8n dans son mode d'exécution par défaut, où plusieurs copies peuvent exécuter le même déclencheur plusieurs fois (avec deux copies, la version 2.4.7 exécutait
  chaque planification deux fois), il n'exécute donc qu'une seule copie. Le passage à l'échelle horizontal (scaling out) nécessite le mode file d'attente (Lab 21), que ce module ne configure pas.
- `memory_limit` doit rester supérieur ou égal à 512Mi : Cloud Run gen2 refuse toute valeur inférieure.
- `container_port` doit rester à 5678.
- `execution_environment = "gen1"` est refusé au moment du plan lorsque NFS est activé.
- `min_instance_count = 1` est également ce qui rend possible le test de disponibilité (uptime check) du Lab 14.

#### Rétablir {#revert-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "2Gi"
timeout_seconds     = 300
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Le retour arrière (rollback) crée une révision de plus ; l'instance chaude est conservée, comme dans la configuration de base.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quelles réseaux peuvent atteindre l'URL `run.app` de n8n, exiger une connexion Google avant que quiconque n'affiche l'éditeur n8n, et comprendre l'impact de ces deux actions sur les webhooks.

**Vous allez :** restreindre l'ingress et observer l'erreur 404 distincte · choisir un mode d'egress · lire (ou appliquer) IAP et voir les garde-fous au moment du plan.
**Temps :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (API et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Contrôle quelles sources de trafic sont autorisées à atteindre le service Cloud Run. Utilisez 'all' pour autoriser le trafic Internet public (requis pour les webhooks n8n), 'internal' pour restreindre l'accès au VPC et aux services internes Google uniquement, ou 'internal-and-cloud-load-balancing' lorsque le service est placé derrière un équilibreur de charge Google Cloud (Google Cloud Load Balancer). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | `PRIVATE_RANGES_ONLY` ou `ALL_TRAFFIC` via le VPC (et son Cloud NAT). |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy (IAP) pour exiger une authentification d'identité Google avant que les utilisateurs ne puissent accéder à l'application n8n. Utilise l'intégration IAP native de Cloud Run — aucun équilibreur de charge requis. Remarque : l'activation d'IAP bloque les points de terminaison de webhook publics. Lorsqu'elle est activée, configurez iap_authorized_users et iap_authorized_groups pour accorder l'accès. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs individuels ou comptes de service autorisés à accéder à l'application via IAP. S'applique uniquement lorsque enable_iap est true. Utilisez le format 'user:email@example.com' ou 'serviceAccount:sa@project.iam.gserviceaccount.com'. Les utilisateurs doivent posséder un compte Google. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Groupes Google autorisés à accéder à l'application via IAP. S'applique uniquement lorsque enable_iap est true. Utilisez le format 'group:name@example.com' à privilégier par rapport aux utilisateurs individuels pour la gestion des accès au niveau de l'équipe. Au moins l'un des paramètres iap_authorized_users ou iap_authorized_groups doit être spécifié lorsque IAP est activé. (par ex., ['group:engineering@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe nécessaire) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour en place, environ 2 minutes. Aucun nouveau changement de base de données ou de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/` renvoie 200. Lorsque l'ingress était
`internal`, chaque webhook provenant de l'extérieur de Google Cloud a été rejeté de la même manière.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à l'éditeur n8n.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` affiche
  l'agent de service IAP comme invoker et aucun `allUsers`.
- **Garde-fous, sans marque :** définissez `enable_iap = true` sans utilisateurs, ou dans un projet sans écran de
  consentement. Le plan échoue avant que quoi que ce soit ne change. C'est délibéré : l'activation d'IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait n8n accessible par
  personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de n8n (chaque nœud HTTP Request et
  intégration) via Cloud NAT. Vérifiez que le service répond toujours 200, puis exécutez un workflow qui
  appelle une API externe.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais signifient des choses différentes : `404 Page not found` = ingress interne ;
  la page `Error 404 (Not Found)!!1` de Google = autorisation d'invoker manquante (ou chemin géré
  par le front-end tel que `/healthz`) ; la propre réponse de n8n = chemin incorrect.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec le `enable_cdn` du lab 10.
- IAP ajoute une connexion en amont de n8n ; n8n nécessite toujours sa propre connexion en aval.
- **L'ingress IAP et `internal` bloquent tous deux les webhooks publics.** Chaque appelant d'une URL de webhook
  doit alors passer par IAP ou provenir de l'intérieur de Google Cloud ; ne les utilisez donc que pour une instance n8n qui ne reçoit aucun webhook depuis Internet.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation d'IAP restaure la liaison d'invoker public.

---


---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · voir une variable en clair nommée comme un identifiant être convertie en secret · ajouter une annotation de service personnalisée et des labels de service.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | voir `variables.tf` | Yes | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour la configuration n8n non sensible telle que les paramètres SMTP, les indicateurs de fonctionnalités (feature flags) ou les URL de base des webhooks. Pour les valeurs sensibles, utilisez secret_environment_variables à la place. (par ex., &#123; SMTP_HOST = "smtp.example.com", N8N_LOG_LEVEL = "info" }) |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement dans la révision Cloud Run. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. La valeur du secret est résolue au moment de l'exécution ; le texte en clair n'est jamais stocké dans l'état Terraform. (par ex., &#123; N8N_ENCRYPTION_KEY = "n8n-encryption-key", DB_PASSWORD = "n8n-db-password" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte sous forme de secret portant le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Yes | Temps d'attente en secondes après la création ou la mise à jour d'un secret avant de procéder aux opérations dépendantes. Permet à la réplication globale de Secret Manager de se terminer avant que l'application n'essaie de lire la valeur du secret. À augmenter si les déploiements échouent avec des erreurs de secret introuvable. Plage valide : 0 à 300. (par ex., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation pour les secrets gérés par Secret Manager. Configure une notification Pub/Sub pour alerter lorsqu'une rotation est due. Spécifié sous forme de durée en secondes avec un suffixe 's'. Définir à null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours, '7776000s' pour 90 jours) |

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

**Mise à jour**. Crée un nouveau secret pour `LAB_PASSWORD`, des attributions IAM sur les deux secrets, et une nouvelle révision (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Socle ; cette étape n'a pas été relancée sur ce module.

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

n8n ignore les variables `LAB_*` et `API_KEY` ; elles illustrent seulement le mécanisme. Les véritables paramètres n8n
(par exemple `N8N_SMTP_HOST`, `N8N_SMTP_USER` et, en tant que secret, `N8N_SMTP_PASS`) vont dans les mêmes
deux maps, et une valeur définie dans `environment_variables` prévaut sur celle du module.

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`.

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'erreur — les secrets référencés doivent exister avant le déploiement.
- Changez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le `s` pour voir la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` programme uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est soumis à rotation.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et faites un apply. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes de base de données, en effectuer une à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier le planning et la durée de conservation des sauvegardes · exécuter une sauvegarde à la demande et retrouver le fichier · voir quel fichier une restauration lit réellement.
**Durée :** 20 à 30 min · **Coût :** faible (stockage bucket) · **Prérequis / configuration externe :** aucun ; une restauration nécessite un dump personnel dans le bucket de sauvegardes.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression cron définissant le moment où le job automatisé de sauvegarde de la base de données et du NFS s'exécute. Crée ou met à jour un job Cloud Scheduler ciblant le job Cloud Run de sauvegarde. Utilise le format cron Unix standard en UTC. Laissez vide pour désactiver les sauvegardes planifiées. (par ex., '0 2 * * *' pour tous les jours à 02:00 UTC, '0 */6 * * *' toutes les 6 heures) |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-$SERVICE-backups` : une fois qu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes et conserve les trois plus récentes. Il ne s'agit pas d'une règle de cycle de vie du bucket. |
| `enable_backup_import` | `false` | **No** | Exécute `$SERVICE-backup-import` pendant l'apply pour restaurer `backup_file`. Avec `database_type = "NONE"`, il exécute `$SERVICE-files-import` à la place, ce qui restaure les fichiers d'un site disposant d'un dossier sur le disque partagé ou d'un bucket propre, et est rejeté au plan lorsque le site ne possède ni l'un ni l'autre. |
| `backup_source` | `"gcs"` | **No** | Système source à partir duquel le fichier de sauvegarde est récupéré pour l'importation. Utilisez 'gcs' pour importer depuis un chemin Cloud Storage, ou 'gdrive' pour importer depuis un ID de fichier Google Drive. GCS est recommandé en production pour de meilleures sécurité et performances. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde à importer. Utilisez 'auto' pour détecter automatiquement le format à partir de l'extension du fichier. Pour les sources Google Drive, utilisez 'sql', 'tar' ou 'zip'. Utilisé uniquement lorsque enable_backup_import est à true. (par ex., 'sql', 'gz', 'tar') |
| `backup_file` | `"backup.sql"` | **No** | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier brut, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true. (par ex., 'backup.sql', '2024-01-15-dump.sql.gz') |

**Il n'y a pas d'exemple de dump pour n8n.** `backup_file` désigne un fichier situé dans
`gs://gcs-$SERVICE-backups/`, et rien n'en prépare un pour n8n. Par conséquent, activer
`enable_backup_import` sans avoir préalablement téléchargé de dump crée un job d'importation sans fichier à lire.
La restauration elle-même n'a pas été exécutée sur ce module.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Met à jour le job Cloud Scheduler et le paramètre de conservation du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Attendez-vous au nouveau planning, à une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/`
après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : dès sa prochaine exécution, il supprime
les archives dans `backups/` plus anciennes que cette durée et conserve les trois plus récentes), ainsi qu'à un nouveau fichier dump dans
le bucket de sauvegardes après l'exportation.

#### Pour aller plus loin {#explore-further-5}

- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restauration (lue dans le code, non exécutée sur ce module).** Une sauvegarde ne s'injecte que dans une base de données **vide** ; sur un site contenant déjà des données, l'importation s'arrête et ne modifie rien. Créez donc un deuxième déploiement avec un autre `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis configurez `enable_backup_import = false`.

#### Points de vigilance {#watch-out-for-5}

- Un dump restauré dans un déploiement n8n **différent** importe les workflows, mais leurs
  identifiants enregistrés sont chiffrés avec le `N8N_ENCRYPTION_KEY` du déploiement source ; ils ne peuvent pas être
  déchiffrés à moins que la cible n'utilise la même clé.
- Le dump de la base de données n'inclut pas le répertoire de données de n8n sur NFS (données binaires et modules communautaires installés).
- `backup_file` est un nom de fichier, pas une URI. Un nom erroné fait échouer le job d'importation, et l'apply avec lui.

#### Rétablir {#revert-5}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, voir ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses dépendances · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portée `repo`, `admin:repo_hook`), soit une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Crée une connexion GitHub Cloud Build v2 et un déclencheur (trigger) de push. Nécessite `github_repository_url` (vérification au plan) et un jeton ou un jeton stocké existant. |
| `github_repository_url` | `""` | Yes | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | Personal Access Token (PAT) GitHub utilisé pour authentifier Cloud Build auprès du dépôt GitHub. Requis lorsque enable_cicd_trigger est à true. Pour le générer : GitHub Settings → Developer settings → Personal access tokens → Generate new token (classic). Portées requises : repo, admin:repo_hook, workflow, read:user, user:email, read:org. S'exclut mutuellement avec github_app_installation_id — utilisez l'un ou l'autre, pas les deux. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build, utilisé comme alternative à un Personal Access Token pour l'authentification auprès de GitHub. Pour le trouver : GitHub Settings → Applications → Configure Google Cloud Build → copiez l'ID depuis l'URL (par ex., .../installations/12345678). S'exclut mutuellement avec github_token. Préféré pour les dépôts au niveau d'une organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `description`, `substitutions`. |
| `enable_cloud_deploy` | `false` | **No** | Bascule le pipeline CI/CD des déploiements directs Cloud Build vers un pipeline Google Cloud Deploy géré avec des étapes de promotion définies. Permet une livraison progressive contrôlée avec des approbations facultatives entre les étapes. Lorsqu'il est activé, Cloud Deploy crée automatiquement une release Cloud Deploy déployant vers dev ; la promotion vers staging et prod s'effectue via la console Cloud ou 'gcloud deploy releases promote'. Nécessite que enable_cicd_trigger soit à true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Chaque étape crée une cible Cloud Deploy et un service Cloud Run associé. Les noms d'étape deviennent des noms de profil Skaffold et doivent être uniques. Définissez require_approval = true pour imposer une validation manuelle avant la promotion. Utilisé uniquement lorsque enable_cloud_deploy est à true. Pipeline par défaut : dev → staging → prod (prod nécessite une approbation). Exemple : [&#123; name = "dev", require_approval = false, auto_promote = true }, &#123; name = "prod", require_approval = true }]. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) permet à chaque image de s'exécuter. Les images ne sont refusées que lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (aucune configuration externe) :

```hcl
enable_binary_authorization = true
```

CI/CD (externe — uniquement si vous disposez d'un dépôt et de justificatifs d'identité) :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$", ignored_files = ["**.md"] }
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le trigger (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Binary Authorization is set on the service (and on any additional_services sibling)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i "binary-authorization"
# expect run.googleapis.com/binary-authorization: default

# The project policy and its evaluation mode
gcloud container binauthz policy export --project="$PROJECT"
gcloud container binauthz attestors list --project="$PROJECT"
```

Si vous avez configuré la CI/CD :

```bash
gcloud builds triggers list --project="$PROJECT" --region="$REGION" --format="table(name,disabled)"
# push a commit to the matching branch, then:
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=5 --format="table(id,status,createTime)"
```

Attendez-vous à un trigger dont le nom contient votre locataire (tenant) et le nom de votre application, ainsi qu'à un nouveau build (et révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-6}

- **Règles de protection (Guard rails).** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le trigger opérationnel, configurez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des différentes étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; ceci est configuré dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, y compris pour les retours arrière (rollbacks).
- Cloud Deploy constitue un **deuxième chemin d'exécution** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image à la manière du chemin direct.
- Le jeton GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le trigger et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont été exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** nul · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql`. Ce lab utilise le bucket `gcs-$SERVICE-data` par défaut du module, qui existe toujours.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute le job `$SERVICE-custom-sql`, en exécutant chaque `.sql` situé sous le chemin dans l'ordre lexicographique. Nécessite un bucket, un chemin et une base de données (vérifications au moment du plan). |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL à exécuter sur la base de données (sans le préfixe gs://). Le compte de service Cloud Run doit disposer d'un accès en lecture à ce bucket. Requis lorsque enable_custom_sql_scripts a la valeur true. (ex. : 'my-sql-scripts-bucket') |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Tous les fichiers .sql trouvés sous ce préfixe sont exécutés dans l'ordre lexicographique. Nommez les scripts avec des préfixes numériques pour contrôler l'ordre d'exécution (ex. : '001_schema.sql', '002_data.sql'). Requis lorsque enable_custom_sql_scripts a la valeur true. (ex. : 'scripts/init/', 'migrations/v2/') |
| `custom_sql_scripts_use_root` | `false` | Oui | `true` s'exécute en tant qu'utilisateur root de l'instance au lieu de l'utilisateur de l'application. |
| `nfs_instance_name` | `""` | **Non** | Cible une VM NFS spécifique au lieu de l'auto-découverte. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une VM NFS intégrée (mode autonome uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**`nfs_instance_name` et `nfs_instance_base_name`** se trouvent également dans ce groupe. Ils permettent de choisir le serveur
NFS monté sur `nfs_mount_path`, qui héberge le répertoire de données de n8n : une VM existante par son nom,
ou le nom de base pour celle que ce déploiement crée lorsqu'aucune n'est trouvée. Laissez ces deux
paramètres sur leur valeur par défaut sur un socle `Services_GCP`, qui fournit le serveur.

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre échoue de manière explicite.
Ils utilisent leur propre table et ne touchent pas aux tables de n8n :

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

**Update**. Crée et exécute le job (~2–3 min).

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

- Ajoutez `03-grant.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et relancez avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait rien silencieusement).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` situé sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec les privilèges de l'ensemble de l'instance sur une instance **partagée**.
- Ne modifiez pas les tables propres de n8n de cette façon : les migrations de n8n gèrent ce schéma.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites un apply. Supprimez les fichiers préparés : `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. La table `lab_order` reste dans la base de données.

---


---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer n8n derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application web,
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder à n8n sur un nom d'hôte `nip.io` automatique · prouver que les sondes d'attaque XSS et d'injection SQL sont bloquées · activer le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une règle de sécurité de pare-feu d'application web (WAF) Cloud Armor placée devant un équilibreur de charge HTTPS global. Fournit une protection contre les menaces du Top 10 OWASP, l'atténuation des DDoS et des contrôles de liste blanche/noire d'adresses IP. Lorsqu'elle est activée, configurez application_domains avec vos noms de domaine personnalisés. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées à contourner certaines restrictions réseau pour l'accès administratif. À utiliser pour mettre en liste blanche des plages IP de bureaux ou de VPN pour un accès direct au service Cloud Run ou à Cloud SQL. (ex. : ['203.0.113.0/24', '198.51.100.0/24']) |
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Le module provisionne des certificats SSL gérés par Google pour chaque domaine. Le DNS doit être configuré pour pointer vers l'adresse IP de l'équilibreur de charge avant que les certificats ne puissent être provisionnés. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. (ex. : ['app.example.com', 'www.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global pour mettre en cache les ressources statiques et les réponses d'API sur les nœuds de périphérie de Google. Réduit la latence pour les utilisateurs finaux et décharge le service Cloud Run. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry pour ce déploiement. Sert de filet de sécurité : les images au-delà de ce nombre peuvent être supprimées par d'autres règles de nettoyage, mais ne sont pas supprimées indépendamment. S'applique uniquement au dépôt créé en mode intégré et est limité aux images de ce déploiement par nom de paquet. Définissez sur 0 pour désactiver la protection de rétention. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Si cette valeur est définie sur true, supprime automatiquement les images de conteneur sans tag (couches orphelines et artefacts de build intermédiaires) du dépôt Artifact Registry créé en mode intégré. N'affecte que les images associées au nom d'application de ce déploiement ; les autres images du même dépôt ne sont pas modifiées. (ex. : true) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré. Dans un déploiement de type socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées du dépôt Artifact Registry créé en mode intégré. Les images comprises dans la limite max_images_to_retain sont toujours conservées quel que soit leur âge. N'affecte que les images associées au nom d'application de ce déploiement ; les autres images du même dépôt ne sont pas modifiées. Définissez sur 0 pour désactiver la suppression basée sur l'âge. (ex. : 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré. Dans un déploiement de type socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant sur le service. L'apply prend 5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes de plus.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# n8n through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                               # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un blocage basé sur le taux, et les deux URLs de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `n8n.<your-domain>` pointant vers `LB_IP`, puis définissez `application_domains = ["n8n.<your-domain>"]`. Surveillez le certificat avec `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte : `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès au CDN en récupérant deux fois la même ressource statique (un chemin issu de la source de la page de l'éditeur) et en recherchant un en-tête `Age` ; l'API et les réponses aux webhooks de n8n sont dynamiques.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles du WAF mettent environ 5 à 10 minutes à se propager** après l'apply ; les sondes peuvent renvoyer 200 jusque-là. Patientez avant de conclure que la politique ne fonctionne pas.
- **Les URLs propres de n8n mentionnent toujours l'adresse `run.app` fermée.** `WEBHOOK_URL` et `N8N_EDITOR_BASE_URL` sont calculés à partir du nom du service, l'éditeur continue donc d'afficher des URLs de webhook et de callback OAuth qui renvoient désormais 404. Remplacez les deux dans `environment_variables` (Lab 6) par `https://$LB_HOST/` ou votre domaine — une valeur définie ici l'emporte sur celle du module — lors de la même mise à jour ou d'une mise à jour ultérieure. Cela n'a pas été testé sur ce module.
- Le WAF analyse également les charges utiles (payloads) des webhooks ; une charge utile légitime qui ressemble à du code SQL ou à un script peut être bloquée avec le code 403.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est activé.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière supprime l'équilibreur de charge, la règle, le certificat et l'IP, et remet le trafic entrant à votre valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---


---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** trouver où n8n conserve ses fichiers, ajouter des buckets et un point de montage GCS Fuse, et prouver qu'un fichier écrit dans le point de montage survit à une nouvelle révision.

**Vous allez :** lire le répertoire de données de n8n sur le partage NFS · ajouter un bucket et un point de montage GCS Fuse · écrire un fichier via le bucket, forcer une nouvelle révision et le relire.
**Temps :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées dans le test de référence.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Commutateur principal pour `storage_buckets`. |
| `storage_buckets` | `[]` | **Non** | Liste de buckets GCS à provisionner pour l'application. Chaque entrée définit un bucket avec un suffixe de nom (ajouté au nom du projet et de l'application), une classe de stockage, le versioning, des règles de cycle de vie et des contrôles d'accès. Utilisé uniquement lorsque create_cloud_storage est à true. Exemple : [&#123; name_suffix = "workflows", location = "US", storage_class = "STANDARD", force_destroy = true, versioning_enabled = false, public_access_prevention = "enforced" }]. |
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run en tant que volume persistant partagé. À utiliser pour les données de workflow n8n, le stockage des identifiants et la persistance de l'historique d'exécution sur plusieurs instances. Lorsqu'il est activé, configure le chemin de montage du conteneur à l'aide de nfs_mount_path. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. n8n lira et écrira les données partagées de workflow et d'identifiants à cet emplacement. Utilisé uniquement lorsque enable_nfs est à true. (ex. : '/mnt/nfs', '/mnt', '/data') |
| `gcs_volumes` | `[]` | **Non** | Liste de buckets GCS à monter en tant que volumes du système de fichiers à l'intérieur du conteneur à l'aide de GCS Fuse. Chaque entrée spécifie le nom du bucket, le chemin de montage du conteneur et des options de montage facultatives. Nécessite l'environnement d'exécution gen2. Exemple : [&#123; name = "workflows", bucket_name = "my-n8n-workflows", mount_path = "/home/node/.n8n", readonly = false }]. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée le trousseau de clés CMEK / `storage-key` du projet s'il est absent et accorde les droits de chiffrement/déchiffrement au compte de service. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé KMS d'Artifact Registry et l'accorde à l'identité de service du registre. **[Externe]** dans le sens où cela modifie l'état KMS du projet. |

**Où n8n conserve ses données.** Les workflows, les identifiants, les utilisateurs et l'historique des exécutions se trouvent dans PostgreSQL. Le répertoire de données de n8n — les données binaires provenant des exécutions (`N8N_DEFAULT_BINARY_DATA_MODE =
filesystem`) et les nœuds communautaires installés depuis l'éditeur — est `N8N_USER_FOLDER`, que la configuration de n8n définit sur `<nfs_mount_path>/n8n` tant que `enable_nfs = true` ; n8n y crée un répertoire `.n8n`. Avec `enable_nfs = false`, il se replie sur `/home/node/.n8n` sur le disque du conteneur, ce qui est perdu à chaque nouvelle révision. Le cycle de référence du 2026-09-08 a mesuré exactement cette perte lorsque le dossier se trouvait sur le disque du conteneur.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 N8N_USER_FOLDER   # /mnt/nfs/n8n
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# expect gcs-$SERVICE-data, gcs-$SERVICE-media and gcs-$SERVICE-backups
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /mnt/gcs-media, the NFS volume at /mnt/nfs, and /cloudsql
```

**Écriture-redémarrage-lecture.** Écrivez un objet dans le bucket, forcez une nouvelle révision et confirmez que l'objet est toujours présent :

```bash
echo "lab file $(date -u)" | gcloud storage cp - "gs://gcs-$SERVICE-media/lab.txt"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-media/lab.txt"     # the same text
```

Le point de montage est le bucket, le contenu survit donc à toutes les révisions. (La **Mise à jour** suivante supprime à nouveau la variable `LAB_RESTART` ; c'est sans conséquence.) Pour les fichiers propres à n8n, exécutez un workflow dont le résultat inclut un fichier (par exemple un nœud HTTP Request qui télécharge une image), forcez une nouvelle révision de la même manière et rouvrez cette exécution : le fichier s'affiche toujours, car il a été écrit sous `/mnt/nfs/n8n`.

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- **Ne désactivez pas `enable_nfs`.** Le répertoire de données de n8n retourne sur le disque du conteneur et les données binaires ainsi que les nœuds installés sont perdus lors de la révision suivante. Redis se replie également sur l'adresse du serveur NFS (Lab 21).
- Déplacer `nfs_mount_path` déplace le répertoire de données de n8n avec lui ; les fichiers déjà écrits sous l'ancien chemin ne sont pas transférés.
- Le bucket `data` de la configuration n8n existe quoi que vous passiez dans `storage_buckets` ; vos entrées y sont ajoutées. Un bucket que vous ajoutez puis supprimez de la liste est supprimé avec son contenu (`force_destroy` est par défaut à true).
- Ne montez pas de bucket par-dessus `/mnt/nfs/n8n` : les fichiers de n8n ont besoin de véritables sémantiques de fichiers POSIX.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` et le point de montage supplémentaire ; le bucket `data` du module est conservé.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver l'identité de la base de données de n8n, voir quels paramètres la nomment réellement et faire pivoter son mot de passe automatiquement sans casser n8n.

**Vous allez :** lire le nom de la base de données, l'utilisateur et l'hôte à partir de la révision · confirmer quelles variables sont inactives · activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Temps :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Utilisez 'POSTGRES' ou 'MYSQL' pour déployer la dernière version prise en charge, une version spécifique telle que 'POSTGRES_15' ou 'MYSQL_8_0' pour des déploiements épinglés à une version, ou 'NONE' pour ignorer entièrement le provisionnement de la base de données. |
| `db_name` | `"n8n_db"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL PostgreSQL. Injecté dans l'application en tant que variable d'environnement DB_NAME. Utilisé uniquement lorsqu'une instance Cloud SQL est provisionnée. (ex. : 'n8n_db', 'n8n_prod') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"n8n_user"` | Oui | Nom d'utilisateur de la base de données créé pour l'application n8n. Injecté dans l'application en tant que variable d'environnement DB_USER. Utilisé uniquement lorsqu'une instance Cloud SQL est provisionnée. (ex. : 'n8n_user', 'n8n_svc') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré (16–64). Le modifier sur un déploiement en cours d'exécution interrompt la connexion à la base de données — voir *Attention à*. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation de mot de passe de base de données à l'aide de Cloud Run et Eventarc. Lorsqu'il est activé, le mot de passe de la base de données est renouvelé selon la planification définie par secret_rotation_period, et la nouvelle valeur est propagée à l'application via Secret Manager. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run pour prendre en compte la nouvelle valeur du secret. Permet à la réplication Secret Manager de se terminer avant que l'application ne se reconnecte. (ex. : 90) |

**`db_name` et `db_user` ne nomment rien.** Leurs descriptions indiquent qu'ils deviennent `DB_NAME` et `DB_USER`. Le socle crée toujours la base de données et l'utilisateur sous des noms dérivés du nom du service (`$SERVICE`, les tirets devenant des underscores) et les injecte en tant que `DB_NAME` et `DB_USER` ; le point d'entrée de n8n les copie vers `DB_POSTGRESDB_DATABASE` et `DB_POSTGRESDB_USER`. Laissez les deux sur leurs valeurs par défaut. Les variables d'alias `DB_*` (`db_host_env_var_name` et les autres) sont des variables de câblage de plateforme dans ce module (Annexe) ; n8n n'en a pas besoin.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Ajoute le job de rotation, un service de répartition, un déclencheur Eventarc et un compte de service de rotation dédié (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The database identity the revision uses
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_NAME|DB_USER|DB_PASSWORD"
```

Attendez-vous à ce que `DB_HOST = /cloudsql/<project>:<region>:<instance>`, `DB_NAME` et `DB_USER` soient égaux au nom du service avec des underscores, et à ce que `DB_PASSWORD` soit une référence de secret.

Faites maintenant pivoter le mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à une ligne de fin de rotation (rotation-complete), à une nouvelle version `ENABLED` et à la version précédente `DISABLED` (conservée pour le retour arrière). n8n lit le mot de passe une seule fois, au démarrage, de sorte que le job déploie également une nouvelle révision du service. Si ce redémarrage échoue, le job écrit une ligne `ERROR` dans ses logs ; lancez alors vous-même une nouvelle révision (une **Mise à jour** avec une modification inoffensive telle que `environment_variables = { ROTATION_CHECK = "1" }`). Ouvrez l'éditeur et un workflow — ce qui lit la base de données — et vérifiez les logs de révision à la recherche d'erreurs de connexion :

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 | grep -i -E "password authentication|ECONNREFUSED|database"
```

La rotation s'exécute également selon son propre calendrier : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance=<instance> --project="$PROJECT"`) et `DB_NAME` reste inchangé.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` rompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager alors que la base de données détient toujours l'ancien. Récupérez la situation en réexécutant le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour changer les mots de passe.
- **Ne modifiez pas `database_type`.** La configuration de n8n définit `DB_TYPE = postgresdb`, et son job `db-init` utilise le client PostgreSQL.
- La rotation ne modifie que le mot de passe de la **base de données**. `N8N_ENCRYPTION_KEY` ne doit jamais faire l'objet d'une rotation.

#### Rétablir {#revert-10}

Définissez `enable_auto_password_rotation = false` et appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte de rotation sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

### Lab 13 — Jobs d'initialisation et contrôles de santé (Groupe 13) {#lab-13--initialization-jobs--health-checks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels autour de n8n en plus du job intégré `db-init` du module, et les voir s'exécuter dans l'ordre.

**Vous allez :** ajouter un job qui s'exécute après le job intégré `db-init` · lire les deux exécutions dans l'ordre · constater que les jobs intégrés sont maintenus.
**Durée :** 20 à 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois pendant ou après le déploiement pour initialiser l'application. Les cas d'usage courants incluent la configuration du schéma de base de données n8n, l'injection de données d'identification et l'importation de workflows. Chaque job s'exécute séquentiellement dans l'ordre indiqué, sauf si depends_on_jobs est spécifié. Définissez execute_on_apply = true pour exécuter le job à chaque apply Terraform. Exemple : [&#123; name = "n8n-setup", image = "n8nio/n8n:2.4.7", command = ["n8n", "import:workflow", "--input=/workflows"], execute_on_apply = true }]. |

**Ce que le module exécute par défaut.** Deux jobs. `db-init` (image `postgres:15-alpine`, script `db-init.sh` issu de la configuration n8n) s'exécute en premier. Il attend PostgreSQL, crée ou met à jour le rôle avec le mot de passe actuel, crée la base de données appartenant à ce rôle et accorde au rôle le schéma `public` ; il s'exécute à chaque apply. `n8n-prepare` crée ensuite le premier propriétaire si le site n'en a aucun. L'exemple de la description ci-dessus (`n8n import:workflow`) n'est pas un job exécuté par le module.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # your job, chained after the built-in db-init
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

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Creating|Granting|DB Init complete"
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp
```

Résultat attendu : les deux jobs ont réussi et `lab-marker` s'est terminé après `db-init` ; le log `db-init` contient les propres lignes de n8n (`Creating User …`, `PostgreSQL DB Init complete.`), et non `Sample DB Init complete`.

#### Pour aller plus loin {#explore-further-11}

- Définissez `execute_on_apply = false` sur `lab-marker` : le job est toujours créé, mais l'apply ne l'exécute plus ; exécutez-le vous-même avec `gcloud run jobs execute "$SERVICE-lab-marker" --project="$PROJECT" --region="$REGION" --wait`.

#### Points de vigilance {#watch-out-for-11}

- **Vos jobs s'exécutent en plus de `db-init` et `n8n-prepare`.** Un job portant l'un de ces noms remplace le job intégré, choisissez donc un autre nom à moins que ce ne soit l'effet recherché.
- Les jobs d'init contournent le point d'entrée de n8n ; ce sont de simples conteneurs exécutant votre commande.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512 Mo ; les valeurs inférieures sont rejetées. Sur Cloud Run, les jobs d'init se terminent avant la mise à jour du service.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
```

Votre job est supprimé ; les éléments intégrés `db-init` et `n8n-prepare` sont conservés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** comprendre comment les sondes de n8n sont configurées, obtenir un test de disponibilité (uptime check) qui vous alerte, et ajouter votre propre alerte de métrique.

**Vous allez :** lire les sondes en direct · voir quelles variables de sonde sont actives · créer un test de disponibilité sur `/` · ajouter une alerte de volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité) · **Prérequis :** `min_instance_count >= 1` (par défaut) pour le test de disponibilité, et `support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run, qui détermine quand le conteneur n8n est prêt à recevoir du trafic après son démarrage. Cloud Run n'acheminera pas les requêtes vers l'instance tant que cette sonde n'aura pas réussi. n8n a besoin de temps pour se connecter à la base de données et initialiser l'état des workflows au démarrage. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 120, timeout_seconds = 3, period_seconds = 10, failure_threshold = 3 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run, qui vérifie périodiquement si le conteneur n8n en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. Assurez-vous que l'endpoint de santé répond rapidement et n'effectue pas d'opérations lourdes. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de démarrage utilisant le format d'objet structuré. A priorité sur startup_probe lorsque les deux sont définis. Vérifie si l'application n8n a démarré avec succès avant d'accepter le trafic. Utilisez un timeout_seconds et un period_seconds généreux pour les déploiements lents à démarrer. Exemple : &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 0, timeout_seconds = 240, period_seconds = 240, failure_threshold = 1 }. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de vivacité utilisant le format d'objet structuré. A priorité sur liveness_probe lorsque les deux sont définis. Vérifie périodiquement si l'application n8n est en cours d'exécution et redémarre le conteneur si elle n'est pas saine. Assurez-vous que l'endpoint de santé répond rapidement et n'effectue pas d'opérations lourdes. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 0, timeout_seconds = 1, period_seconds = 10, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring qui envoie périodiquement des requêtes HTTP à l'application n8n depuis plusieurs emplacements mondiaux. Déclenche une alerte si l'endpoint devient injoignable. Les valeurs check_interval et timeout doivent être spécifiées en secondes avec un suffixe 's'. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (défaut `ALIGN_MEAN`). |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le service : le socle (foundation) récupère ses sondes à partir de la configuration n8n, qui contient ces deux éléments. `startup_probe_config` et `health_check_config` ne sont **pas utilisés** dans ce module, quelles que soient leurs descriptions concernant la priorité. Les valeurs par défaut sont une sonde de démarrage HTTP sur `/` qui démarre après 120 secondes et tolère 3 échecs espacés de 10 secondes, ainsi qu'une sonde de vivacité HTTP sur `/` toutes les 30 secondes.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "n8n-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
startup_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 10, failure_threshold = 12
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre règle d'alerte, et déploie une nouvelle révision pour la modification de la sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Résultat attendu : la sonde de démarrage indique `initialDelaySeconds: 60` et `failureThreshold: 12` ; un test de disponibilité `$SERVICE-uptime-check` sur `/` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une règle `$SERVICE-n8n-request-volume`. Dans la Console, **Monitoring → Uptime checks** indique que le test réussit depuis plusieurs régions en quelques minutes.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et relancez l'apply : le test de disponibilité est supprimé. C'est voulu — un test ciblant un service à mise à l'échelle à zéro (scale-to-zero) indique soit qu'il est hors ligne pendant qu'il dort, soit le maintient éveillé.
- Modifiez `startup_probe_config` et observez l'absence de changement sur la révision — confirmant ainsi quels champs sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte qu'un test externe échoue indéfiniment alors que n8n est sain.
- Veillez à ce que la fenêtre totale de la sonde de démarrage (`initial_delay_seconds` plus `failure_threshold` × `period_seconds`) soit suffisamment longue pour que n8n exécute ses migrations de base de données lors du premier démarrage ou après une mise à niveau ; une révision qui ne réussit jamais maintient le trafic sur la précédente.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
startup_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 120, timeout_seconds = 3, period_seconds = 10, failure_threshold = 3
}
```

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement quelles variables Redis parviennent à n8n, et pourquoi n8n ne les utilise pas dans ce module.

**Vous allez :** lire les variables Redis injectées · configurer `redis_auth` et observer ce qui est ajouté et
ce qui est supprimé · comprendre ce dont le mode queue de n8n aurait besoin.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la VM NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `true` | **Non** | Transmet une adresse Redis à n8n. n8n ne l'utilise qu'en mode queue, que ce module ne configure pas. Lorsqu'aucun `redis_host` n'est défini, l'adresse est celle du serveur NFS. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis injecté en tant que variable d'environnement REDIS_HOST. Utilisé uniquement lorsque enable_redis est à true. Laissez vide pour utiliser par défaut l'adresse IP du serveur NFS. Remplacez par un hôte Redis externe tel qu'une instance Memorystore pour les déploiements de production (par ex. '10.0.0.5', 'redis.example.internal'). |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis injecté en tant que variable d'environnement REDIS_PORT. Utilisé uniquement lorsque enable_redis est à true. Doit correspondre au port configuré sur l'instance Redis (par ex. '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec AUTH activé, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les logs, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à l'état. Définir une valeur MODIFIE également ce que le socle injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

**Redis est câblé mais inutilisé.** Avec `enable_redis = true`, deux ensembles de variables parviennent au
conteneur : les variables du socle `REDIS_HOST`, `REDIS_PORT` et `REDIS_URL`, ainsi que celles de la configuration
de n8n `QUEUE_BULL_REDIS_HOST` (l'adresse du serveur NFS sauf si `redis_host` est défini),
`QUEUE_BULL_REDIS_PORT` et `ENABLE_REDIS`. n8n lit les paramètres `QUEUE_BULL_*` uniquement en **mode
queue** (`EXECUTIONS_MODE = queue`), qui nécessite également des processus workers séparés. Ce module ne
définit aucun `EXECUTIONS_MODE` et n'exécute aucun worker ; n8n s'exécute donc dans son mode par défaut et ne se connecte jamais à
Redis. La configuration du mode queue
n'a pas été testée sur ce module.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_auth   = "lab-redis-secret"         # injected as SECRETS; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update**. Crée les secrets de mot de passe Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

Lisez les variables avant et après :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 -E "REDIS|NFS_SERVER_IP"
```

| `redis_auth` | Injecté |
|---|---|
| `""` (référence) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379/<number>` (une référence secrète lorsque le Redis partagé demande un mot de passe), `QUEUE_BULL_REDIS_HOST` = IP de la VM NFS, `QUEUE_BULL_REDIS_PASSWORD` = vide |
| défini | `REDIS_HOST`, `REDIS_PORT`, `REDIS_AUTH` et `QUEUE_BULL_REDIS_PASSWORD` en tant que références secrètes — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.
Le comportement du socle sous-jacent à ce tableau est vérifié sur `Odoo_CloudRun` ; les lignes `QUEUE_BULL_*` proviennent du code de
configuration de n8n et n'ont pas été relues sur ce module.

#### Pour aller plus loin {#explore-further-13}

- Recherchez toute connexion Redis dans les logs de n8n : `gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 | grep -i redis`.
  En mode par défaut, il n'y en a aucune.

#### Points de vigilance {#watch-out-for-13}

- N'augmentez pas `max_instance_count` en supposant que Redis permet aux instances de partager du travail ;
  ce n'est pas le cas ici (Lab 4).
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas.
- Laissez `enable_redis` activé : le partage NFS reste monté pour les données de n8n dans les deux cas, et le modifier
  n'est pas update-safe.

#### Rétablir {#revert-13}

```hcl
redis_auth = ""
```

`REDIS_URL` revient et les secrets de mot de passe sont supprimés.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. Lorsqu'à true, l'accès aux API GCP est restreint aux requêtes provenant de l'intérieur du périmètre VPC-SC configuré, empêchant l'exfiltration de données. Nécessite un périmètre VPC-SC existant dans le projet. |
| `vpc_cidr_ranges` | `[]` | Oui | CIDR pour le niveau d'accès réseau ; vide = découverte des sous-réseaux du VPC. |
| `vpc_sc_dry_run` | `true` | Oui | Journalise les violations sans bloquer. Conservez `true` jusqu'à ce que les logs soient propres. |
| `organization_id` | `""` | Oui | ID d'organisation numérique ; requis pour les projets imbriqués dans un dossier. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud (Cloud Audit Logs) détaillés pour tous les services GCP pris en charge dans le projet. Capture les événements DATA_READ, DATA_WRITE et ADMIN_READ en plus de l'événement ADMIN_WRITE par défaut. Recommandé pour les environnements sensibles en matière de conformité. Augmente le volume des logs et les coûts de stockage Cloud Logging associés. |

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

**Update** (~3 à 5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le log affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; le déploiement réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `App_CloudRun`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **même si vous avez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement passé, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-14}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et trouvez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que lorsque la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-14}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une IP manque dans les niveaux d'accès.
- Avec un `admin_ip_ranges` vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-14}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecttez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les valeurs d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement. Le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du apply suivant). Voir le Lab 4.

3. **Mettez à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancez un job de base de données** lorsque les identifiants et la base de données divergent (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` s'exécutent également à nouveau à chaque **Update**.

6. **Effectuez une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrez une session de base de données** à des fins d'inspection ou de maintenance. L'instance partagée n'a généralement qu'une IP privée, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Attention aux quotas régionaux.** Un service toujours actif (always-on) consomme le quota de processeur Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro réinstance tout en continuant de signaler `Ready`.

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

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module crée des stratégies d'alerte pour le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; vérifiez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus probables. Ce sont des diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Un mauvais `container_port` ou une sonde de démarrage (startup) sur un chemin que l'application ne dessert pas empêche définitivement la révision de devenir prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — 404 de l'application, 404 de Google (`run.invoker` manquant ou chemin géré par le frontal comme `/healthz`), ou 404 de l'entrée (ingress) (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply qui a touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. Une ligne `pg_hba.conf … no encryption` suivante correspond à la nouvelle tentative sans SSL de psql, et non à un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
- **L'application a perdu son URL Redis :** paramétrer `redis_auth` retire `REDIS_URL` (Lab 21).
- **Échec du test de disponibilité sur un service sain :** il sonde `/healthz` via le frontal ; utilisez un chemin desservi par l'application (Lab 14). Aucun test de disponibilité : le service passe à zéro instance.
- **Données manquantes après un redémarrage :** prouvez où l'application écrit avec une opération écriture-redémarrage-lecture (Lab 11) — un montage sur le mauvais chemin a l'air sain et reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Échec du plan sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces protections se déclenchent avant toute modification (Labs 5, 2, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build défaillant sous Cloud Build → History.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière (fence) activée, toute identité extérieure à `fence_administrators` est refusée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid :** le quota de processeur Cloud Run régional est épuisé par les services toujours actifs ; réduisez les autres avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de **Corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources gérées par **Services_GCP** (le VPC, la instance Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 9 | Les fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket partent avec le bucket) | supprimer localement |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartenant à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur (serverless) du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes spécifiques à n8n {#n8n-specific-notes}

- **Jour 2 — mises à niveau.** Remplacez `application_version` par la version de n8n souhaitée (lab 3). Effectuez d'abord une sauvegarde (lab 7), car n8n met à niveau sa base de données au premier démarrage.
- **Jour 2 — secrets.** Conservez `N8N_ENCRYPTION_KEY` tel quel pendant toute la durée de vie du déploiement ; tous les identifiants enregistrés en dépendent.
- **Dépannage — `password authentication failed` ou `database … does not exist` au démarrage.**
  Lisez le dernier journal d'exécution `$SERVICE-db-init` (lab 13). S'il contient
  `Sample DB Init complete`, le déploiement a été appliqué pour la dernière fois avant que le wrapper ne transmette
  `initialization_jobs` ; lancez un **Update** (mise à jour) pour exécuter le script propre à n8n.
- **Dépannage — les webhooks renvoient une erreur 404 ou pointent vers le mauvais hôte.** Comparez l'URL de webhook affichée par n8n
  avec `WEBHOOK_URL` (tâche 2). Après le lab 10, ou avec IAP ou un trafic entrant `internal` (lab 5),
  l'URL `run.app` n'accepte plus les appels publics.
- **Dépannage — un workflow planifié ne s'est pas exécuté.** Vérifiez que `minScale` est toujours `1` (lab 4) et
  que le workflow est actif ; avec une seconde instance, il pourrait s'exécuter deux fois à la place.
- **Suppression.** La suppression ne supprime le contenu du sous-répertoire NFS qu'avec le partage lui-même ;
  exportez tous les workflows que vous souhaitez conserver (**Download** dans n8n ou via la CLI) avant la suppression.


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface. Ne pas modifier, sauf en cas de personnalisation du module (ex. : "N8N: Deploy n8n fair-code workflow automation platform on Google Cloud Run with PostgreSQL 15 and GCS Fuse persistence."). |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe de ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement (ex. : 'https://docs.radmodules.dev/docs/modules/N8N_CloudRun'). |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement (ex. : ['Services_GCP']). |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels bascules create_* de Services_GCP doivent être activées lors du provisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent les noms des variables booléennes de Services_GCP 1:1. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est obtenue par chaque déploiement automatisé ; basculer vers Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement (ex. : ["Cloud Run", "Cloud SQL (PostgreSQL 15)", "Artifact Registry"]). |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lorsque ce module est déployé. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement (ex. : 100). |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si la valeur est vraie, les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai pour qu'il soit répertorié publiquement dans le catalogue ; faux le réserve uniquement aux utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsqu'il est défini sur vrai, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux pour autoriser un déploiement autonome avec des ressources prérequises intégrées. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs chargés de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. Remplacez cette valeur par un compte de service propre au projet pour les déploiements en production. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir des images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas d'permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur (ex. : 'deployer@my-project.iam.gserviceaccount.com'). |
| `backup_uri` | `""` | **Non** | Non utilisé : l'importation lit backup_file, un nom de fichier simple dans le compartiment (bucket) de sauvegardes. Modifier ceci ne change rien ; la variable est conservée afin que les configurations existantes continuent d'être analysées. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour un verrouillage complet. Utilisé uniquement lorsque enable_binary_authorization est défini sur vrai et que Services_GCP n'a pas préconfiguré la politique. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Les révisions plus anciennes dépassant cette limite sont automatiquement supprimées. Les révisions servant activement du trafic ne sont jamais supprimées. Définissez sur 0 pour désactiver le nettoyage (ex. : 7). Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. Chaque entrée définit le conteneur du job, la planification au format cron, les limites de ressources et des montages de volume NFS ou GCS facultatifs. Définissez paused = true pour désactiver un job sans le supprimer. Exemple : [&#123; name = "workflow-backup", schedule = "0 3 * * *", image = "n8nio/n8n:2.4.7", command = ["n8n", "export:workflow", "--all", "--output=/backup"] }]. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts de additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/de boucle locale (loopback) que la communication de service à service de Cloud Run ne peut pas prendre en charge, par ex. une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (de trafic entrant) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Oui | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal en tant que `<NAME>_URL` (ou `output_env_var_name`). Le trafic entrant par défaut est strictement interne. |
| `application_database_name` | `"crappdb"` | Oui | **Inerte.** La base de données porte toujours le nom de `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Oui | **Inerte.** L'utilisateur porte toujours le nom de `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Oui | Nom lisible par l'homme pour l'interface de la plateforme et les tableaux de bord. |
| `container_build_config` | voir `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build personnalisé. |
| `container_image` | `""` | Oui | URI de l'image pour `prebuilt` (requis dans ce cas — vérification au moment du plan), ou source de mise en miroir. |
| `container_image_source` | `"custom"` | Oui | `custom` compile l'image du module avec Cloud Build ; `prebuilt` déploie `container_image` tel quel. |
| `container_resources` | voir `variables.tf` | Oui | Limites de processeur/mémoire (`cpu_request`, `mem_request` facultatifs). |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant de s'interrompre. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai global du build. Définissez cette valeur au moins sur le produit du délai d'expiration de la tâche du job par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID de secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les scripts de post-installation réécrivent des valeurs dans Secret Manager. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la mise en conformité), 'validate_password' (renforcement de la robustesse des mots de passe). Vérifiez la disponibilité du plugin pour votre version spécifique de MySQL dans Cloud SQL avant de l'activer. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lorsqu'elle est appelée depuis un module wrapper, et non directement de cette variable. La définition de cette variable lors du déploiement d'App_CloudRun de manière autonome n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lorsqu'elle est appelée depuis un module wrapper, et non directement de cette variable. La définition de cette variable lors du déploiement d'App_CloudRun de manière autonome n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur une fondation `Services_GCP`, ce lab ne le modifie donc pas. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base d'une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu de lancer une découverte. |

**Non transmis par ce wrapper.** Ces variables d'annexe n'atteignent aucune ressource de ce module,
quelles que soient leurs descriptions. Par conséquent, les modifier ne change rien : `backup_uri`,
`service_url_env_var_name`, `cron_jobs`, `additional_services`, `additional_containers`,
`application_database_name`, `application_database_user`, `application_description`,
`application_display_name`, `container_build_config`, `container_image`,
`container_image_source`, `container_resources`, `enable_postgres_extensions`,
`postgres_extensions`, `enable_mysql_plugins`, `mysql_plugins`, `network_name`,
`nfs_volume_name`, `sql_instance_name`, `sql_instance_base_name`, `prereq_subnet_cidr_override`
et `module_writable_secret_ids`.

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter n8n avec son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Modifier le nom d'affichage et la description, et observer ce que `application_version` modifie |
| Lab 4 — Exécution et mise à l'échelle | Dimensionner le processeur et la mémoire, comprendre pourquoi n8n conserve une instance chaude avec le processeur toujours actif, et répartir le trafic entre les révisions |
| Lab 5 — Ingrédients, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app`, ajouter une authentification Google devant n8n, et voir l'impact sur les webhooks |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et depuis Secret Manager, observer une variable nommée d'après un identifiant de connexion être déplacée automatiquement vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en lancer une à la demande, et identifier le fichier lu par une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer l'autorisation binaire et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Placer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de l'application |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer n8n derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Trouver le répertoire de données de n8n sur NFS, ajouter un bucket et un point de montage GCS Fuse, et prouver qu'un fichier survit à une nouvelle révision |
| Lab 12 — Backend de base de données | Trouver la base de données et les identifiants de n8n, identifier les paramètres qui les nomment réellement, et exécuter une rotation automatique des mots de passe de bout en bout |
| Lab 13 — Jobs d'initialisation et vérifications de santé | Étendre la chaîne de jobs d'initialisation sans perdre le job `db-init` de n8n, et observer l'exécution des jobs dans l'ordre |
| Lab 14 — Observabilité et santé | Ajuster les sondes de n8n, créer un test de disponibilité et une stratégie d'alerte personnalisée |
| Lab 21 — Cache Redis | Voir quelles variables Redis parviennent à n8n, et pourquoi n8n ne les utilise pas dans ce module |
| Lab 22 — Contrôles de service VPC et journaux d'audit | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé |
