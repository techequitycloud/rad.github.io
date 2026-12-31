---
title: "Fider on Cloud Run \u2014 Guide de lab"
description: "Lab pratique : déployer Fider sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Fider_CloudRun.md @ ce7fdd13 sha256:eec528174d81 -->

# Fider on Cloud Run — Guide de lab {#fider-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Fider_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** parcours principal (tâches 1 à 2) environ 40 à 50 minutes, la plus grande partie étant consacrée à l'attente du premier déploiement ; chaque lab de fonctionnalité prend 10 à 40 minutes ; l'ensemble du lab de bout en bout prend environ 7 à 8 heures.

Fider est un tableau de bord open source de commentaires et de vote de fonctionnalités : les utilisateurs publient des idées, votent et commentent, et vous priorisez selon la demande. C'est un unique binaire Go ; sa file d'attente de messages et ses jobs planifiés s'exécutent dans le même processus. Le module **Fider on Cloud Run** l'exécute en tant que service Cloud Run v2 (gen2) sur le port 3000, adossé à Cloud SQL pour PostgreSQL 15, que Fider utilise pour tout — y compris les images téléchargées, qu'il stocke par défaut sous forme de blobs dans la base de données. Il s'agit d'un wrapper léger : les éléments spécifiques à Fider proviennent de la configuration partagée de l'application Fider — une image légère construite `FROM getfider/fider` dont le script de démarrage assemble `DATABASE_URL` à partir des variables de base de données de la plateforme, définit `BASE_URL` sur l'URL du service, exécute `./fider migrate` puis démarre `./fider` ; un `JWT_SECRET` généré dans Secret Manager ; des paramètres SMTP fictifs pour que Fider puisse démarrer sans serveur de messagerie ; un bucket `storage` ; un job `db-init` ; et un job `fider-first-admin` qui crée le site et son administrateur avant que le site ne soit public. Le module ne monte aucun partage NFS et n'utilise pas Redis. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non les fonctionnalités de commentaires de Fider. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 et 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris la configuration initiale du site Fider. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes configurer → apply → vérifier → explorer → revenir en arrière.
- **Partie 3 — Exploiter, observer, dépannage, supprimer (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Fider avec les valeurs par défaut, vous connecter en tant qu'administrateur créé par le module et trouver chaque ressource créée | 30 à 40 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Fider sous son propre compte de service au lieu de celui partagé par le locataire | 20 à 25 min | Non | Barrière (fence) uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'app, incrémenter `application_version` et tracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU/la mémoire, supprimer les démarrages à froid (cold starts) et répartir le trafic entre les révisions | 30 à 40 min | Oui (instance chaude) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google en amont de Fider | 15 à 30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et gérées par Secret Manager, et voir les valeurs nommées avec des identifiants déplacées automatiquement vers Secret Manager | 20 min | Négligeable | Aucune |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir quel fichier une restauration lit réellement | 20 à 30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer l'autorisation binaire (Binary Authorization) et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40 min et plus (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de l'application | 20 à 30 min | Non | Télécharger deux fichiers `.sql` (illustrés) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF et un CDN en amont de Fider, sur un domaine nip.io ou personnalisé | 30 à 45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS sous votre contrôle |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un point de montage GCS Fuse et prouver qu'une publication et son image survivent à une nouvelle révision | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Voir quels paramètres de base de données sont actifs, où résident les données et les blobs de Fider, et exécuter une rotation automatique de mot de passe de bout en bout | 30 à 40 min | Faible | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job après le job intégré `db-init`, et ajouter un job planifié qui vérifie l'endpoint de santé de Fider | 25 min | Petit | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes de Fider, créer un test de disponibilité (uptime check) et une politique d'alerte personnalisée | 20 min | Petit | Aucune |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir exactement quelles variables Redis le module injecte, et comment le paramètre `redis_auth` les modifie (Fider les ignore) | 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'enregistrement d'audit détaillé et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20 à 30 min | Oui (volume de logs) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer Fider depuis la plateforme RAD, vous connecter en tant qu'administrateur créé par le module et localiser chaque ressource qu'il provisionne.
- Expliquer comment le module connecte Fider à PostgreSQL et à son URL publique, et où Fider conserve ses données.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service déployé, le job, le bucket, le secret ou la politique.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tout autre paramètre — y compris l'ensemble des labs de fonctionnalités — se modifie par la suite avec **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est ouvert à tous les comptes lorsque les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL`, `DB_SECRET` et `SQL_INSTANCE`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Update with advanced mode.** Sur la page **Deployments** (déploiements), ouvrez votre déploiement, cliquez sur **Update** (mettre à jour), cochez **Enable advanced mode** (activer le mode avancé) pour afficher tous les groupes, modifiez les entrées selon les noms du lab, puis validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des logs en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms des champs correspondent aux noms des variables.
- **Update-safe vs not.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement risque de détruire ou de remplacer des ressources (par exemple un compartiment, le mot de passe de la base de données ou l'équilibreur de charge). Lisez l'*Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** (imposer la sécurité des mises à jour) du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Plan-time rejection is expected and instructive.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur mentionnant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **One lab at a time.** Appliquez, vérifiez, puis effectuez un **Revert** (rétablir) avant de démarrer le lab suivant, sauf si un lab indique qu'un lab ultérieur s'appuie sur lui. Une liste que vous transmettez (jobs, compartiments, volumes) remplace la liste présente sur le formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que les valeurs par défaut du formulaire. Les jobs et volumes intégrés du module sont conservés, sauf si vous donnez à une entrée le même nom.
- **Verify by reading the deployed object back.** Un apply vert prouve uniquement que Terraform s'est terminé. Chaque étape de *vérification* (Verify) lit le service, le job, le compartiment, le secret ou la stratégie en direct, ou teste l'point de terminaison. Des tests de groupe sur ce module ont révélé plusieurs paramètres qui s'étaient appliqués correctement mais n'avaient eu aucun effet ; la relecture est le seul signal fiable.
- **Group 0 variables are never shown on the form** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Fider (Cloud Run)** dans la liste des **Platform Modules** (modules de plateforme), et choisissez **Configuration Form** (formulaire de configuration) sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** (assistant conversationnel) si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module** (déployer le module). Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (confirmation du déploiement) et cliquez sur **Submit** (soumettre) (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec des logs en temps réel.

2. La plateforme compile l'image Fider dans Cloud Build (`application_version = "latest"` est associé
   à la base `getfider/fider:v0.42.0`, la version testée),
   crée le mot de passe de la base de données et le secret `JWT_SECRET`, exécute le job `db-init` (qui
   crée le rôle de base de données, la base de données et fait du rôle le propriétaire du schéma `public`), puis
   démarre le service. Au démarrage, le point d'entrée construit `DATABASE_URL` pour la socket Cloud SQL, exécute
   `./fider migrate` pour créer ou mettre à jour le schéma, puis lance Fider. Les premiers déploiements prennent environ
   **20 à 35 minutes** (Cloud SQL et la compilation de l'image constituent l'essentiel du temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent
   à fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~fider" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

Le socle avec les valeurs par défaut : 2 vCPU / 4 Gio, processeur basé sur les requêtes (`cpu_always_allocated = false`),
mise à l'échelle à zéro (`min_instance_count = 0`) et au maximum cinq instances, sondes de démarrage et de vivacité HTTP
sur `/_health`, la socket Cloud SQL sur `/cloudsql`, **pas** de partage NFS (`enable_nfs = false`)
et **pas** de Redis (`enable_redis = false`), et deux compartiments — `gcs-$SERVICE-data` issu de la liste par défaut
`storage_buckets` et `gcs-$SERVICE-storage` issu de la configuration Fider — ainsi que le
compartiment de sauvegardes du socle. Fider n'utilise aucun des compartiments : ses données et ses images téléchargées se trouvent dans
PostgreSQL.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant de locataire (tenant) utilisé pour le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la contrainte de GCP sur la longueur des ID de comptes de service (30 caractères). |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Fider est actif :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/_health"   # expect 200
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"          # the home page: the site exists, so no redirect to /signup
   ```

   `/_health` est le chemin des sondes de démarrage et de vivacité ; il répond sans authentification.
   Avec `min_instance_count = 0`, la première requête subit un démarrage à froid (cold start), et lors d'un déploiement récent, le premier
   démarrage exécute également les migrations. La sonde de démarrage dispose d'environ 7 minutes et demie (30 s de délai d'attente plus 30
   échecs espacés de 15 s). Le test du 12/09/2026 a enregistré `/_health` 200 et `/` → `307 /signup` sur la
   variante GKE, qui exécute la même image et le même point d'entrée. C'était avant que le module ne crée le
   site lui-même.

2. Observez la manière dont le point d'entrée a configuré Fider :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
     | grep "cloud-entrypoint"
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.spec.containers[0].env)" \
     | grep -A2 -E "CLOUDRUN_SERVICE_URL|DB_HOST|JWT_SECRET|EMAIL_"
   ```

   Attendu : `DATABASE_URL: Cloud SQL Unix socket (/cloudsql/…)`, une ligne `BASE_URL=` égale à
   `CLOUDRUN_SERVICE_URL`, `Running database migrations: ./fider migrate`, puis le passage de relais à
   `./fider`. `JWT_SECRET` est une référence de secret ; `EMAIL_SMTP_HOST = localhost`,
   `EMAIL_SMTP_PORT = 25` et `EMAIL_NOREPLY = noreply@fider.local` sont des espaces réservés (placeholders) permettant à Fider
   de démarrer sans serveur de messagerie.

3. **Connectez-vous en tant qu'administrateur.** Vous ne créez pas le site. Le job `fider-first-admin` l'a fait
   pendant le déploiement, avant que le service ne soit public : il a nommé le site d'après
   `display_name` et a créé l'administrateur avec l'adresse indiquée dans `admin_email`. La page
   d'inscription publique est fermée — `/signup` renvoie à la page d'accueil — afin qu'un visiteur ne puisse pas s'emparer du site.
   Un site qui possède déjà des utilisateurs n'est pas modifié par le job.

   Fider ne comporte **pas de mots de passe** : il connecte les utilisateurs à l'aide d'un lien envoyé par e-mail. Le premier lien de
   l'administrateur est stocké dans Secret Manager ; la sortie `admin_sign_in_link_secret` nomme le secret.

   ```bash
   LINK_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~fider AND name~admin-sign-in-link" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$LINK_SECRET" --project="$PROJECT"; echo
   # prints a path: /signin/verify?k=…
   ```

   Ouvrez l'URL affichée sur la ligne de log `BASE_URL=` suivie de ce chemin. Fider construit ses liens de page
   à partir de `BASE_URL`, utilisez donc exactement cette URL ; Cloud Run sert également le service sous un second
   nom d'hôte `run.app`, qui peut être celui renvoyé par `status.url`.

   Le lien fonctionne une seule fois (Fider l'accepte à nouveau pendant cinq minutes après la première utilisation). S'il n'est pas utilisé, il
   expire au bout de sept jours. Pour rendre le même lien valide pour sept jours supplémentaires, réexécutez le job :

   ```bash
   gcloud run jobs execute "$SERVICE-fider-first-admin" --project="$PROJECT" --region="$REGION" --wait
   ```

   **Les e-mails ne sont pas acheminés avec les valeurs par défaut, et Fider a besoin d'e-mails.** L'hôte SMTP est un
   espace réservé (`localhost:25`), par conséquent aucun e-mail de connexion envoyé par Fider ne peut arriver. Chaque connexion ultérieure
   à la première nécessite un serveur de messagerie fonctionnel, car Fider envoie chaque lien de connexion par e-mail.
   Configurez un véritable service SMTP (Lab 6) avant d'utiliser le site en production.

4. Découvrez ce que le socle a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~fider" --format="value(name)"
   # the DB password, secret-<tenant-prefix>-fider-jwt-secret (JWT_SECRET)
   # and secret-<tenant-prefix>-fider-admin-sign-in-link (the administrator's first sign-in link)
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

   **Considérez `JWT_SECRET` comme permanent** : Fider signe les sessions et les liens de connexion avec cette valeur, de sorte qu'une nouvelle
   valeur déconnecte tout le monde et invalide tous les liens en attente.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Fider avec son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs destinataires et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle basée sur IAM Deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM et des alertes de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. (ex. : &#123; env = "prod", team = "support" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application avec SON PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé du tenant cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et que celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Le changement d'un déploiement en cours peut perturber une application qui s'appuyait sur les attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une règle IAM Deny permet uniquement à son propre compte de service et aux administrateurs de la barrière (fence_administrators) d'y accéder, de sorte que le compte partagé du tenant perd son accès à l'échelle du projet à ces éléments. Nécessite dedicated_service_account_id. Le déployeur a besoin des rôles roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes pouvant toujours accéder aux ressources protégées de cette application lorsque fence_enabled est activé : la personne qui le déploie et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "product" } # lowercase keys/values
dedicated_service_account_id = "fider-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois règles d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: fider-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~fider-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Fider still works under the new identity (secrets and database reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/_health"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets des applications du tenant ; le compte dédié est limité aux secrets de cette application, de sorte qu'il ne peut pas lire les identifiants d'une autre application.
- Lisez la règle IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Barrière (parcours en lecture seule si vous ne disposez pas des rôles d'organisation).** Avec `fence_enabled = true`, le plan sonde d'abord les permissions de l'identité qui effectue le déploiement ; si `iam.denyAdmin` ou `tagAdmin` est manquant, **l'exécution du plan échoue** avec un message indiquant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application et une règle de refus (deny policy) qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte tous les jobs ainsi que le service ; effectuez cette opération lors d'une période calme. Le vider remet Fider sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors d'un destroy** (le compte est propre à l'application) ; ce n'est pas le cas du compte partagé du tenant.
- `support_users` constituent de véritables attributions IAM sur le projet, et pas seulement des destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Le retour arrière du compte crée une nouvelle révision s'exécutant avec le compte partagé ; le compte dédié est supprimé par le apply.

---


---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre la montée en version d'une image jusqu'à une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `application_name` | `"fider"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run et les secrets Secret Manager. (ex. : 'fider') |
| `display_name` | `"Fider"` | Oui | Nom explicite de l'application. Affiché dans l'interface utilisateur de la plateforme. (ex. : 'Fider') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (ex. : 'Fider feedback board sur Cloud Run') |
| `application_version` | `"latest"` | Oui | Version de Fider à exécuter, sous forme de tag exact de son image. 'latest' désigne la version testée 'v0.42.0', afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. Un tag mobile tel que 'stable' suit chaque nouvelle version sans test préalable et n'est pas recommandé. |
| `admin_email` | `"admin@example.com"` | **Non** | Adresse e-mail de l'administrateur du site. Fider n'utilise pas de mots de passe : les utilisateurs se connectent via un lien envoyé par e-mail. Sur un site qui ne compte aucun utilisateur, le module crée cet administrateur ainsi qu'un premier lien de connexion (Secret Manager, sortie admin_sign_in_link_secret : ajoutez sa valeur à l'adresse du site ; il fonctionne une seule fois, dans un délai de sept jours). Toute connexion ultérieure nécessite un serveur de messagerie. (ex. : 'vous@example.com') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "Fider (lab)"                       # free text, safe to change any time
description         = "Fider feedback board - lab deployment"
application_version = "<fider-tag>"                       # an exact tag published for getfider/fider; was latest (v0.42.0)
```

**Ce que font ces paramètres dans ce module.** `application_version` est transmis au build de l'image en tant qu'argument `FIDER_VERSION`, il sélectionne donc la version de Fider ; `latest` est associé à la version testée `v0.42.0`. Choisissez un tag de version exact existant sur Docker Hub (le tag mobile `stable` existe également mais n'est pas recommandé) ; un tag manquant entraîne l'échec de l'étape Cloud Build. `description` devient la description du service Cloud Run. `display_name` est uniquement transmis au titre du tableau de bord Cloud Monitoring (`<display_name> - Cloud Run Dashboard (…)`), et ce tableau de bord n'existe qu'une fois la surveillance configurée (destinataires d'alertes, règles d'alerte ou test de disponibilité — Labs 2 et 14). Les paramètres `application_display_name` et `application_description` du socle correspondent ici au groupe 0 et ne sont pas transmis.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. Le changement de version exécute Cloud Build (~3 à 5 min) et crée une nouvelle révision ; son démarrage exécute `./fider migrate` avant d'accepter le trafic. Rien n'est détruit. **Ne revenez pas à une version plus ancienne** que celle déjà en cours d'exécution : les migrations de Fider ne vont que de l'avant.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/fider:<fider-tag> (or its digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect <fider-tag>

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service; dashboard title (only when monitoring is configured)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep -i fider

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Connectez-vous à nouveau : votre site, vos publications et vos votes sont toujours présents, car ils résident dans Cloud SQL et non dans la révision.

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_version = "latest"` et relancez un apply : le build utilise la version testée `v0.42.0`, et l'image dans Artifact Registry est étiquetée `v0.42.0`, de sorte que le tag vous indique ce qui s'exécute. Le **digest** de l'image de la révision le confirme (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Relancez un apply avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une reconstruction (rebuild) nécessite un changement de version.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire ne prévient pas. Tous deux sont intégrés dans chaque nom de ressource ; une modification crée un service, une base de données, des buckets et des secrets flambant neufs, tout en rendant les anciens orphelins ou en les détruisant.
- `application_name` plus `tenant_id` doivent respecter la limite de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

Restaurez `display_name = "Fider"` et `description = "Fider - Open-source feedback & feature-voting board"`. Laissez `application_version` sur la version que vous avez choisie ; revenir à `latest` (c'est-à-dire `v0.42.0`) n'est sûr que si `v0.42.0` n'est pas plus ancien que cette dernière.

---


---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement Fider, éliminer les démarrages à froid (cold starts) et déployer en toute sécurité avec un découpage du trafic.

**Vous allez :** ajuster la taille du CPU et de la mémoire · maintenir une instance active · plafonner le nombre d'instances · étiqueter et répartir le trafic entre les révisions · voir quels champs de runtime sont modifiables à chaud.
**Durée :** 30 à 40 min · **Coût :** oui — `min_instance_count = 1` maintient une instance active 24h/24 ; avec un CPU basé sur les requêtes, vous payez un tarif d'inactivité réduit pour celle-ci, et le tarif complet avec un CPU toujours alloué · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable à chaud | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `"custom"` | **Non** | Détermine la source de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement une image existante, ou 'custom' pour compiler une image modifiée à partir des sources à l'aide de Cloud Build. |
| `container_image` | `""` | Oui | URI complète de l'image de conteneur à déployer. Laissez vide pour utiliser l'image Fider par défaut. |
| `cpu_limit` | `"2000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. (par ex. '2000m') |
| `memory_limit` | `"4Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Fider nécessite au moins 2Gi pour un fonctionnement stable. (par ex. '4Gi') |
| `cpu_always_allocated` | `false` | Oui | Si défini sur true, le conteneur conserve son CPU entre les requêtes (facturation basée sur l'instance). Valeur par défaut : false (le CPU n'est facturé que pendant le traitement d'une requête, ce qui coûte moins cher). Fider envoie ses e-mails et webhooks depuis une file d'attente interne au conteneur et exécute de petites tâches de nettoyage planifiées ; avec la valeur par défaut, ces éléments s'interrompent entre les requêtes, ce qui peut retarder un e-mail de notification ou le perdre si le conteneur s'arrête avant. Pour que tout soit exécuté à temps, définissez cette valeur sur true et min_instance_count sur 1 ; cela implique le coût d'un conteneur toujours actif. |
| `container_resources` | `null` | Oui | Limites de ressources CPU et mémoire allouées à chaque instance de conteneur. cpu_limit s'exprime en millicores (par ex. '2000m'). memory_limit s'exprime en Mi ou Gi (par ex. '4Gi'). Lorsqu'elle est définie, cette variable remplace cpu_limit et memory_limit. |
| `min_instance_count` | `0` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en vie. Par défaut, Fider utilise 0 (mise à l'échelle à zéro), ce qui ne coûte rien en période d'inactivité. Sa file d'attente d'e-mails et ses tâches de nettoyage planifiées s'exécutant à l'intérieur du conteneur, définissez cette valeur sur 1 (avec cpu_always_allocated = true) si les e-mails de notification doivent impérativement partir à l'heure. |
| `max_instance_count` | `5` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Sert de plafond de coûts. Doit être supérieur ou égal à min_instance_count. (par ex. 5) |
| `container_port` | `3000` | Oui | Port TCP sur lequel Fider écoute à l'intérieur du conteneur. Fider écoute sur le port 3000 (le point d'entrée exporte PORT=3000 ; Cloud Run injecte également automatiquement PORT=&lt;container_port>). |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé). |
| `timeout_seconds` | `300` | Oui | Durée maximale d'une requête en secondes avant que Cloud Run ne renvoie une erreur 504. (par ex. 300) |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un proxy d'authentification Cloud SQL (Cloud SQL Auth Proxy) sous forme de sidecar pour des connexions sécurisées via socket Unix PostgreSQL. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource du service Cloud Run. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource du service Cloud Run. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Toujours activé (true) pour Fider (image provenant de Docker Hub). |
| `traffic_split` | `[]` | Oui | Répartition du trafic entre les révisions Cloud Run pour les déploiements canary. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. (par ex. 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers pour la socket Unix du proxy d'authentification Cloud SQL. (par ex. '/cloudsql') |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "1000m"   # 1 vCPU: Fider is a single Go binary
memory_limit         = "2Gi"     # the module's own guidance is "at least 2Gi"
cpu_always_allocated = false     # default; true if mails must go out on time
min_instance_count   = 1         # no cold starts (and no first-request migrate check)
max_instance_count   = 2         # a second instance during bursts or rollouts
timeout_seconds      = 600
service_labels       = { tier = "feedback" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place (in-place) du service et à **une nouvelle révision**. Comptez environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Résultat attendu : `cpu: 1000m` (ou `'1'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '2'`, pas de ligne `cpu-throttling: 'false'` (le CPU reste basé sur les requêtes), `timeoutSeconds: 600`, ainsi que votre label et votre annotation. Confirmez ensuite qu'une instance reste active : attendez 20 minutes sans trafic et chronométrez une requête — elle doit répondre en bien moins d'une seconde, évitant ainsi un démarrage à froid.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/_health"
```

#### Pour aller plus loin {#explore-further-2}

- **Répartition du trafic / canary.** Listez les révisions, puis envoyez 10 % du trafic vers la plus récente et conservez 90 % sur la précédente, avec un tag stable pour chacune :

  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" --limit=2
  ```

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"` ; chaque tag possède sa propre URL (`https://canary---...run.app`). Les entrées dont la somme ne fait pas 100, ou une entrée de révision sans `revision`, invalideront le plan.
- **Quand activer le CPU toujours alloué.** Fider envoie ses e-mails et webhooks depuis une file d'attente interne au conteneur et exécute de petites tâches de nettoyage planifiées. Avec un CPU basé sur les requêtes, ceux-ci s'interrompent entre les appels, ce qui peut retarder un e-mail de notification ou le perdre si le conteneur s'arrête avant. Pour que le travail soit fait à l'heure, configurez `cpu_always_allocated = true` avec `min_instance_count = 1` ; cela facture le conteneur 24h/24.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation lors de la phase de plan.

#### Points de vigilance {#watch-out-for-2}

- `memory_limit` doit rester supérieur ou égal à 512Mi (la limite minimale de Cloud Run en gen2). La description du module indique que Fider a besoin de 2 Gio et utilise 4 Gio par défaut ; aucune de ces valeurs n'ayant été mesurée précisément, surveillez l'utilisation de la mémoire (Tâche 4) après le redimensionnement.
- `container_port` doit rester fixé à 3000. Cloud Run y injecte `PORT=3000` et le point d'entrée transmet cette information à Fider ; n'ajoutez pas de variable d'environnement `PORT` (Cloud Run la rejeterait).
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité du Lab 14.
- L'utilisation de plusieurs instances ne pose aucun problème pour Fider : elles ne partagent rien d'autre que PostgreSQL, et `JWT_SECRET` est identique sur chaque instance. Par conséquent, une session signée par l'une est valide sur une autre. Fider n'utilise pas Redis.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "2000m"
memory_limit         = "4Gi"
cpu_always_allocated = false
min_instance_count   = 0
max_instance_count   = 5
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

La rétrogradation (revert) crée une révision supplémentaire et stoppe la facturation de l'instance de secours.

---


---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` de Fider et exiger une connexion Google avant d'afficher l'application.

**Vous allez :** restreindre l'ingress et observer le code 404 spécifique · choisir un mode d'egress · lire (ou appliquer) IAP et observer les garde-fous lors du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé depuis la console Cloud (APIs & Services → Écran de consentement OAuth) — gcloud ne peut plus en créer un sur les nouveaux projets. Une marque ne peut plus être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Modifiable à chaud | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Détermine quelles sources de trafic peuvent accéder au service Cloud Run. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Détermine quel trafic sortant est routé à travers le VPC. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs autorisés à accéder via IAP. (par ex. ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder via IAP. (par ex. ['group:support@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe requise) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Aucun changement sur la base de données ou le stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/_health" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Rédéfinissez ensuite `ingress_settings = "all"` et confirmez que `/_health` renvoie un code 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/_health"` renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à Fider. `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique l'agent de service IAP en tant qu'invoker et l'absence de `allUsers`.
- **Garde-fous, sans marque OAuth :** définissez `enable_iap = true` sans aucun utilisateur, ou dans un projet dépourvu d'écran de consentement. Le plan échoue avant toute modification. C'est un comportement voulu : activer IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur ne laisserait Fider accessible par personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Fider (SMTP une fois configuré, fournisseurs de connexion OAuth) via Cloud NAT. Vérifiez que le service renvoie toujours un code 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ; page `Error 404 (Not Found)!!1` de Google = autorisation d'invoker manquante ; propre page 404 de Fider = chemin incorrect.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec `enable_cdn` du Lab 10.
- IAP ajoute une authentification Google en amont de Fider ; la propre page de connexion de Fider continue de s'appliquer en aval.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

Désactiver IAP rétablit la liaison d'invoker public.

---


---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre des configurations et des identifiants à Fider en toute sécurité, et voir le module empêcher que des valeurs ressemblant à des identifiants n'apparaissent en clair.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · voir une variable portant un nom d'identifiant être convertie automatiquement en secret.
**Temps :** 20 min · **Coût :** négligeable (un ou deux secrets) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en clair injectées dans la révision Cloud Run. À utiliser pour les configurations Fider non sensibles (par ex. &#123; ZAMMAD_RAILSSERVER_HOST = "0.0.0.0" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, etc.) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes écrites directement dans Secret Manager pendant le déploiement. À utiliser lorsque la valeur du secret est connue au moment du plan et doit être injectée sans référencer de secret existant. Toutes les valeurs sont traitées comme sensibles (par ex. &#123; MY_API_KEY = "secret-value" }). |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création d'un secret avant de continuer (par ex. 30). |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets dans Secret Manager (par ex. '2592000s' pour 30 jours). |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que vous allez référencer (épinglé à votre région, ce qu'exigent les projets gérés par RAD) :

```bash
printf 'lab-secret-value' | gcloud secrets create fider-lab-marker --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  TZ                = "UTC"
  FIDER_LAB_MARKER  = "group-6"
  SMTP_PASSWORD     = "not-a-real-password"   # credential-named: will be moved to Secret Manager
}
secret_environment_variables            = { FIDER_LAB_SECRET = "fider-lab-marker" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Attendez-vous à un nouveau secret (pour `SMTP_PASSWORD`), à des attributions IAM sur les secrets et à une nouvelle révision.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (TZ|FIDER_LAB_MARKER|FIDER_LAB_SECRET|SMTP_PASSWORD)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-smtp-password"
```

Attendu : `TZ` et `FIDER_LAB_MARKER` contiennent des lignes `value:` en clair ; `FIDER_LAB_SECRET` et `SMTP_PASSWORD` contiennent des blocs `secretKeyRef` (pas de texte en clair) ; un secret nommé `secret-$SERVICE-env-smtp-password-...` existe.

#### Pour aller plus loin {#explore-further-4}

- Définissez `protect_sensitive_environment_variables = false` et réexécutez apply : `SMTP_PASSWORD` s'affiche désormais en clair pour toute personne ayant un accès en lecture au service — c'est la raison pour laquelle la valeur par défaut est `true`.
- Référencez un secret qui n'existe pas : le plan affiche un avertissement le mentionnant (il ne s'arrête pas en échec), et la révision échoue ensuite au démarrage car le secret ne peut pas être résolu.
- **Courrier sortant.** Fider lit ses paramètres de messagerie dans l'environnement. Remplacez les espaces réservés par votre serveur dans `environment_variables` (`EMAIL_SMTP_HOST`, `EMAIL_SMTP_PORT`, `EMAIL_NOREPLY`, ainsi que le nom d'utilisateur et les paramètres TLS documentés par votre version de Fider) et placez le mot de passe dans `secret_environment_variables`. Définissez également explicitement `EMAIL_NOEMAIL = "false"` : le point d'entrée lui attribue par défaut `true`. Vos valeurs l'emportent sur celles du module car `environment_variables` est fusionné en dernier. Aucun envoi réel de courrier n'a été testé dans les tests enregistrés.
  Fider en a besoin : chaque connexion après la première connexion de l'administrateur utilise un lien envoyé par e-mail.

#### Points de vigilance {#watch-out-for-4}

- Les secrets sont lus au démarrage d'une instance. L'ajout d'une nouvelle version d'un secret référencé n'est pris en compte par Fider qu'à la révision suivante ou au redémarrage de l'instance.
- Dans un projet géré par RAD, les secrets doivent être épinglés à la région de déploiement ; un secret avec une réplication automatique (globale) est refusé par la politique de localisation.

#### Rétablir {#revert-4}

```hcl
environment_variables                   = {}
secret_environment_variables            = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

Supprimez ensuite le secret que vous avez créé : `gcloud secrets delete fider-lab-marker --project="$PROJECT" --quiet`.

---


---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** programmer des sauvegardes de base de données, en effectuer une à la demande et restaurer un dump dans la base de données.

**Vous allez :** modifier le calendrier et la durée de rétention des sauvegardes · exécuter une sauvegarde à la demande et trouver le fichier · apprendre quel fichier lit une restauration.
**Temps :** 20 à 30 min · **Coût :** faible (stockage dans un bucket) · **Prérequis / configuration externe :** aucun. Une restauration nécessite un dump vous appartenant et placé dans `gs://gcs-$SERVICE-backups/` ; Fider ne fournit aucun exemple de dump.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour la sauvegarde automatique de la base de données (par ex. '0 2 * * *'). |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde (par ex. 7). |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'importation de base de données unique lors du déploiement. |
| `backup_source` | `"gcs"` | **Non** | Source pour l'importation de sauvegarde : 'gcs' ou 'gdrive'. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à importer. Pour la source GCS, indiquez le nom du fichier dans le bucket de sauvegardes (par ex. 'backup.sql'). Pour la source Google Drive, indiquez l'ID du fichier. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde (par ex. 'sql', 'gz'). |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

**Restauration (lue à partir du code, non exécutée sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site contenant des données, l'importation s'arrête et ne modifie rien. Effectuez donc un second déploiement avec un autre `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`. Les images importées de Fider se trouvent également dans la base de données.

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min). Une mise à jour de restauration ultérieure exécute le job d'importation ; l'apply échoue de manière explicite si l'importation se termine par un code de retour non nul.

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Attendez-vous au nouveau calendrier, à une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : lors de sa prochaine exécution, il supprime les archives dans `backups/` plus anciennes que cette durée et conserve les trois plus récentes) ainsi qu'à un nouveau fichier de dump dans le bucket de sauvegardes. Comme Fider stocke les images importées sous forme de blobs dans PostgreSQL, le dump contient tout : paramètres du site, utilisateurs, publications, votes et pièces jointes.

#### Pour aller plus loin {#explore-further-5}

- Déclenchez le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- Restaurez l'un de vos propres exports : transférez-le dans le bucket de sauvegardes, définissez `backup_file` sur son nom et activez l'importation comme décrit ci-dessus.

#### Points de vigilance {#watch-out-for-5}

- Une importation ne remplace jamais les données d'un site en cours d'exécution : elle s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez à nouveau la mise à jour.
- `backup_file` est un nom de fichier, pas un URI. Un nom incorrect fait échouer le job d'importation, et l'apply avec lui.
- Une importation qui échoue avec `password authentication failed` signifie généralement que le mot de passe de la base de données et le secret ont divergé (voir le Lab 12, `database_password_length`) ; réexécutez `$SERVICE-db-create`.

#### Rétablir {#revert-5}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

Si vous avez effectué une restauration, définissez `enable_backup_import = false` dans le même retour arrière.

---


---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ses effets, et comprendre (ou exécuter) le pipeline de build et de promotion Cloud Deploy piloté par GitHub.

**Vous allez :** activer Binary Authorization et récupérer le paramètre depuis le service et ses équivalents · observer une règle de contrôle au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build lors d'un push · *(externe)* promouvoir une release de dev vers staging, puis prod.
**Temps :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub sous votre contrôle et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un trigger Cloud Build pour un déploiement automatique depuis GitHub. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub. (par ex. 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Oui | Personal Access Token GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le trigger Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Fait passer la CI/CD des déploiements Cloud Build directs à un pipeline Cloud Deploy. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des environnements de promotion pour le pipeline Cloud Deploy. Supprimer un environnement de la liste supprime la base de données et les buckets de cet environnement. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestations. La politique s'applique à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (pas de configuration externe) :

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est le groupe 0 dans ce module et n'est pas transmis, la valeur par défaut du socle, `ALWAYS_ALLOW`, s'applique donc : toutes les images s'exécutent.

CI/CD (externe — uniquement si vous disposez d'un dépôt et d'identifiants) :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$", ignored_files = ["**.md"] }
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le trigger (~3 min).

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

Si vous avez configuré la CI/CD :

```bash
gcloud builds triggers list --project="$PROJECT" --region="$REGION" --format="table(name,disabled)"
# push a commit to the matching branch, then:
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=5 --format="table(id,status,createTime)"
```

Attendez-vous à un trigger dont le nom contient votre tenant et le nom de votre application, ainsi qu'à un nouveau build (et une nouvelle révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-6}

- **Règle de contrôle (Guard rail).** Soumettez `enable_cloud_deploy = true` sans `enable_cicd_trigger` : l'opération échoue lors du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : avec le trigger opérationnel, définissez `enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services d'environnement `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, toutes les images s'exécutent. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière compris.
- Cloud Deploy constitue un **second chemin de code** : chaque environnement possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image à l'instar du chemin direct.
- Le token GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le trigger et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** placer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont été exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql` — ce lab utilise le propre bucket `gcs-$SERVICE-data` du module, que Fider n'utilise pas.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS après le provisioning. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin au sein du bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-7}

Placez deux scripts dont le second dépend du premier, de sorte qu'un mauvais ordre entraîne un échec explicite :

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

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Attendez-vous à voir `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`.

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-grant.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et relancez avec `use_root = false`, puis `true`, pour observer quelles instructions requièrent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait silencieusement rien du tout).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` situé sous le préfixe s'exécute lors de chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec des privilèges étendus à l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; appliquez. Supprimez les fichiers placés : `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. La table `lab_order` reste dans la base de données ; Fider l'ignore.

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Fider derrière un équilibreur de charge HTTPS mondial doté d'un pare-feu d'applications web (WAF),
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui déploie l'équilibreur de charge et active le trafic entrant) · accéder
à Fider sur un nom d'hôte automatique `nip.io` · prouver que les probes XSS et d'injection SQL sont bloqués · activer
le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend la majeure partie du temps) · **Coût :** oui — une règle
de transfert mondiale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis /
configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous gérez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active le WAF Cloud Armor devant un équilibreur de charge HTTPS mondial (Global HTTPS Load Balancer). |
| `admin_ip_ranges` | `[]` | Yes | Liste des plages CIDR IP autorisées pour l'accès administratif. |
| `application_domains` | `[]` | Yes | Noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. |
| `enable_cdn` | `false` | Yes | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. (ex. : 7) |
| `delete_untagged_images` | `true` | Yes | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet ici — vérifié en direct : définir 7 jours a laissé la politique du dépôt à 30 selon Services_GCP. |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. (ex. : 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet ici — vérifié en direct : définir 7 jours a laissé la politique du dépôt à 30 selon Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Prévoyez environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale,
certificat, proxy HTTPS, règles de transfert) et une modification du trafic entrant sur le service. L'apply prend
5 à 10 minutes ; le certificat géré doit ensuite passer à l'état `ACTIVE`, ce qui peut prendre 15 à 60 minutes de plus.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Fider through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/_health"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/_health?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/_health?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/_health"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` vaut `True`, les règles
incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un bannissement basé sur le débit, et les deux
URL de test renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `feedback.<your-domain>` pointant vers `LB_IP`, puis configurez
  `application_domains = ["feedback.<your-domain>"]`. Surveillez le certificat à l'aide de
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/_health" | grep -i location`.
- Vérifiez le comportement du CDN lors de requêtes répétées pour l'un des fichiers statiques de Fider (ouvrez le code source
  de la page pour un chemin d'accès) avec `curl -sI "https://$LB_HOST/<static-path>" | grep -i -E "age|cache"`.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles du WAF mettent environ 5 à 10 minutes à se propager** après l'apply ; les tests peuvent renvoyer 200
  jusqu'à ce que ce soit le cas. Patientez avant de conclure que la politique ne fonctionne pas.
- Fider construit ses liens, ainsi que les URL de ses propres scripts et feuilles de style, à partir de `BASE_URL`, que le
  point d'entrée définit sur l'URL `run.app`. Une fois que Cloud Armor ferme cette URL, définissez
  `environment_variables = { BASE_URL = "https://<lb-host>" }` dans la même mise à jour — le point d'entrée
  conserve un `BASE_URL` que vous fournissez. Cela découle du code et n'a pas été testé ; sur la variante GKE, un
  `BASE_URL` désignant un hôte autre que celui consulté affichait chaque page sans style, ses ressources
  étant bloquées par la politique de sécurité du contenu (Content-Security-Policy) de Fider.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière supprime l'équilibreur de charge, la politique, le certificat et l'IP, et remet le trafic entrant sur votre
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter un point de montage GCS Fuse et prouver que les messages et les images téléchargées de Fider sont
> durables sans aucun stockage de fichiers.

**Vous allez :** monter un bucket de réserve · effectuer une séquence écriture-redémarrage-lecture sur un post avec une image · comprendre pourquoi
`enable_nfs` reste désactivé.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK
créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Contrôle si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **No** | Liste des buckets GCS à provisionner pour l'application. |
| `enable_nfs` | `false` | **No** | Monte le volume NFS partagé dans le conteneur. Laissez à FALSE. Fider stocke les pièces jointes dans POSTGRES par défaut et ce module ne bascule jamais en mode système de fichiers, de sorte que le partage ne reçoit rien. Confirmé en direct le 12-09-2026 : le partage est réel et monté (10.0.0.2:/share/fider-gkedemo1a2b3c4d, nfs4, 9.8G sur /opt/fider/storage) et VIDE, tandis que le conteneur n'a AUCUNE variable BLOB_STORAGE. Le mode système de fichiers de Fider existe mais est piloté par BLOB_STORAGE et BLOB_STORAGE_FS_PATH — tous deux présents dans les chaînes du binaire fourni, AUCUN N'ÉTANT défini par ce module —, de sorte que Fider revient à son comportement par défaut consistant à stocker les objets (blobs) dans POSTGRES, ce que confirment ses propres migrations au démarrage (create_blob_table.sql, migrate_to_blobs.sql, attachments.sql ont tous été exécutés). Corrigé délibérément en désactivant le montage plutôt qu'en configurant BLOB_STORAGE=fs : Postgres est déjà provisionné et sauvegardé par la plateforme, le choix par défaut de Fider est sql, les pièces jointes sur un forum de retours sont de petite taille, et basculer un déploiement EXISTANT vers le mode système de fichiers compromettrait tous les blobs déjà présents dans la base de données. La désactivation supprime également une dépendance de démarrage critique — le montage NFS est établi avant l'exécution du point d'entrée, de sorte qu'un serveur NFS inaccessible ou saturé ferait échouer le démarrage du conteneur sans contrepartie. |
| `nfs_mount_path` | `"/opt/fider/storage"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté, lorsque enable_nfs est activé. Utile uniquement si BLOB_STORAGE=fs et BLOB_STORAGE_FS_PATH sont AUSSI définis via environment_variables — ce module ne définissant ni l'un ni l'autre, rien n'y est écrit par défaut. Confirmé en direct le 12-09-2026 : le partage est réel et monté (10.0.0.2:/share/fider-gkedemo1a2b3c4d, nfs4, 9.8G sur /opt/fider/storage) et VIDE, tandis que le conteneur n'a AUCUNE variable BLOB_STORAGE. Le mode système de fichiers de Fider existe mais est piloté par BLOB_STORAGE et BLOB_STORAGE_FS_PATH — tous deux présents dans les chaînes du binaire fourni, AUCUN N'ÉTANT défini par ce module —, de sorte que Fider revient à son comportement par défaut consistant à stocker les blobs dans POSTGRES, ce que confirment ses propres migrations au démarrage (create_blob_table.sql, migrate_to_blobs.sql, attachments.sql ont tous été exécutés). |
| `nfs_instance_name` | `""` | **No** | Nom d'une machine virtuelle GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la machine virtuelle GCE NFS intégrée. (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **No** | Liste des buckets GCS à monter en tant que volumes de système de fichiers à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **No** | Si défini sur true, crée un trousseau de clés KMS CMEK et active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **No** | Si défini sur true, active le chiffrement CMEK sur le dépôt Artifact Registry. |

**Où Fider conserve ses données.** Tout — paramètres du site, utilisateurs, messages, votes et images
téléchargées — se trouve dans PostgreSQL. Fider peut stocker des blobs sur un système de fichiers ou dans S3, mais uniquement lorsque
`BLOB_STORAGE` (et, pour le système de fichiers, `BLOB_STORAGE_FS_PATH`) est défini, et ce module ne définit
ni l'un ni l'autre, de sorte que Fider utilise son mode par défaut consistant à stocker les blobs dans la base de données. Le test du 12-09-2026 l'a
confirmé : les propres migrations de démarrage de Fider ont créé et alimenté les tables de blobs, et un partage NFS monté sur
`/opt/fider/storage` est resté vide. C'est pourquoi `enable_nfs` a désormais pour valeur par défaut `false`. Les deux buckets
(`gcs-$SERVICE-data` et `gcs-$SERVICE-storage`) sont créés mais ne sont pas utilisés par Fider ; ci-dessous, l'un d'eux est
monté pour illustrer le mécanisme.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
]
gcs_volumes = [
  # bucket_name empty = derived from the Fider configuration's "storage" bucket
  { name = "storage", bucket_name = "", mount_path = "/mnt/gcs-storage", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Génère une nouvelle révision avec le volume supplémentaire ; aucun bucket n'est créé ou détruit. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# expect gcs-$SERVICE-data, gcs-$SERVICE-storage and gcs-$SERVICE-backups
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-storage at /mnt/gcs-storage and /cloudsql; no NFS volume
```

**Séquence écriture-redémarrage-lecture sur un post.** Dans Fider, connecté en tant qu'administrateur, créez un post et,
si votre version de Fider le permet, joignez-y une petite image. Forcez ensuite une nouvelle révision et lisez-la
à nouveau :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Rechargez le post : le texte et l'image doivent toujours être présents. Ce sont deux lignes dans PostgreSQL et non
des fichiers dans le conteneur, ils survivent donc aux révisions et à la mise à l'échelle à zéro (scale-to-zero). Aucun téléchargement n'a été effectué lors du
test réutilisé, c'est donc l'étape qui le prouve sur votre déploiement. (La **Mise à jour** suivante
retire à nouveau la variable `LAB_RESTART` ; c'est sans conséquence.)

#### Pour aller plus loin {#explore-further-9}

- Copiez un fichier dans le bucket de stockage (`gcloud storage cp <file> "gs://gcs-$SERVICE-storage/"`) ; une
  nouvelle révision le verra sous `/mnt/gcs-storage` (Fider lui-même ne le verra pas).
- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- Omettre `storage` de `storage_buckets` ne le supprime pas — la configuration de Fider en a la charge.
- Supprimer une entrée de `storage_buckets` (y compris la valeur par défaut `data`) supprime ce bucket et
  son contenu (`force_destroy` a true pour valeur par défaut).
- **Laissez `enable_nfs = false`.** Activer cette option monte un partage réel, sain et vide sur lequel Fider n'écrit
  jamais, ajoute le serveur NFS comme dépendance de démarrage critique et ajoute les jobs NFS du socle.
  Déplacer les blobs de Fider vers le partage nécessiterait `BLOB_STORAGE = "fs"` et `BLOB_STORAGE_FS_PATH`, et
  sur un déploiement existant, cela compromettrait toutes les images déjà présentes dans la base de données — non tenté ici.

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

Cette opération supprime le montage supplémentaire ; les deux buckets sont conservés.

---

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** voir quels paramètres de base de données sont actifs, comment Fider s'y connecte et faire pivoter automatiquement le mot de passe de la base de données sans interrompre l'application.

**Vous allez :** confirmer quelles variables nomment réellement la base de données · lire la connexion construite par le point d'entrée · activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Temps :** 30 à 40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. Fider requiert PostgreSQL (par ex. 'POSTGRES_15'). |
| `db_name` | `"fider"` | Oui | Nom de la base de données PostgreSQL pour Fider (par ex. 'fider'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"fider"` | Oui | Nom d'utilisateur de la base de données PostgreSQL pour Fider (par ex. 'fider'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré aléatoirement pour l'utilisateur de la base de données. Plage valide : 16 à 64 (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même comportement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe avant de redémarrer le service Cloud Run (par ex. 90). |

**Ce que chaque paramètre fait réellement dans ce module.**

- `db_name` et `db_user` ne nomment rien : la base de données et l'utilisateur portent le nom du service
  (`$SERVICE`, avec des tirets remplacés par des underscores), et le socle injecte ces noms sous les formes `DB_NAME` et
  `DB_USER`. Ces deux variables parviennent à la configuration de Fider et s'arrêtent là ; le mécanisme de secours
  `fider` du point d'entrée n'est utilisé que si les noms injectés sont absents.
- `database_type` doit rester sur PostgreSQL. Une vérification au moment du plan (plan-time) rejette tout moteur MySQL, et le point d'entrée construit une URL `postgres://` quel que soit le moteur.
- Fider lit un paramètre `DATABASE_URL` unique, que le point d'entrée compose au démarrage à partir de `DB_HOST` (le répertoire des sockets), `DB_USER`, `DB_NAME` et `DB_PASSWORD`. Les alias `db_*_env_var_name` ne se trouvent pas
  dans ce formulaire et Fider ne les lirait pas.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Ajoute le job de rotation, le service de répartition (dispatcher), le déclencheur Eventarc et un compte de service dédié au rotateur (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_NAME|DB_USER"
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
  | grep "DATABASE_URL"
```

Attendez-vous à ce que `DB_HOST = /cloudsql/<project>:<region>:<instance>`, `DB_NAME` et `DB_USER` soient égaux au
nom du service (et non à `fider`), ainsi qu'à la ligne de journal `DATABASE_URL: Cloud SQL Unix socket (/cloudsql/…)` —
le point d'entrée place le socket dans le paramètre `host=` de l'URL avec `sslmode=disable`, car les
deux-points du socket ne peuvent pas figurer dans la partie hôte d'une URL.

À présent, effectuez une rotation complète du mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/_health"
```

Attendez-vous à `=== Rotation complete. New=… Old=… ===` et à une nouvelle version `ENABLED`, l'ancienne version étant
`DISABLED` (conservée pour le retour arrière). Les instances lisent le mot de passe au démarrage. Par conséquent, pour prouver qu'une instance *fraîche* utilise le nouveau mot de passe, forcez-en une (appliquez un **Update** avec une modification inoffensive, par ex.
`environment_variables = { ROTATION_CHECK = "1" }`). Une nouvelle instance exécute `./fider migrate` sur
la base de données avant de traiter les requêtes. Ainsi, le fait que `/_health` réponde par 200 et que vos messages se chargent prouve que le nouveau mot de passe fonctionne.

La rotation s'exécute également selon son propre calendrier : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`) et `DB_NAME` reste inchangé.
- `database_type = "NONE"` avec `enable_cloudsql_volume` toujours défini sur `true` fait échouer le plan — lisez le message et n'allez pas plus loin : Fider ne peut pas fonctionner sans PostgreSQL.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt les connexions s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager et détruit l'ancienne version alors que la base de données contient toujours l'ancien mot de passe. Pour récupérer, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **Ne modifiez pas `database_type`.** Fider ne prend en charge que PostgreSQL, et tout ce qu'il stocke, y compris les images importées, se trouve dans cette base de données.
- Lors du diagnostic d'un échec de connexion, une ligne `pg_hba.conf … no encryption` sous `password authentication failed` correspond à la nouvelle tentative sans SSL de psql, et non à un défaut TLS — corrigez les identifiants.

#### Rétablir {#revert-10}

Définissez `enable_auto_password_rotation = false` et `db_name = "fider"`, puis appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---


---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs uniques et récurrents autour de Fider sans perdre le job `db-init` essentiel du module.

**Vous allez :** enchaîner votre propre job après le job intégré `db-init` · ajouter un job planifié qui
vérifie l'URL de santé (health) de Fider · exécuter le job planifié à la demande.
**Temps :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés pendant le déploiement pour initialiser Fider. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes pour la maintenance de Fider. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # your job, chained after db-init
    name = "lab-marker", description = "Prove ordering after db-init"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["echo 'lab init job ran' && date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "health-ping", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["wget -q -O- https://<your-service-host>/_health"]   # paste $SERVICE_URL's host
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

`script_path` est résolu à partir du répertoire du socle, d'où la forme `../Fider_Common/…`. Le
socle et la configuration de Fider fournissent tous deux les identifiants de la base de données (`DB_PASSWORD`,
`ROOT_PASSWORD`, `DB_HOST` et le reste) à chaque job.

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-health-ping` ainsi que le déclencheur du planificateur (scheduler), et exécute la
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

gcloud scheduler jobs describe "$SERVICE-health-ping-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-health-ping-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-health-ping\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # Fider's health response
```

Attendu : chaque job d'initialisation a réussi dans l'ordre de la chaîne (`lab-marker` se termine après `db-init`), le
planificateur est `ENABLED` avec votre expression cron, et l'exécution manuelle journalise la réponse de santé de Fider.

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et réappliquez : le job du planificateur devient `PAUSED`.
- Ajoutez `secret_env_vars` à un job pour lui transmettre un secret, comme le fait `db-init`.

#### Points de vigilance {#watch-out-for-11}

- Les jobs que vous répertoriez dans `initialization_jobs` s'exécutent **en même temps** que les éléments intégrés `db-init` et `fider-first-admin`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- Le schéma n'est pas créé par un job : le point d'entrée du service exécute `./fider migrate` à chaque
  démarrage, de sorte qu'aucun job n'a besoin de migrer Fider.
- Les jobs d'initialisation contournent le point d'entrée du conteneur Fider ; ce sont des conteneurs standard exécutant votre commande.
- Les jobs Cloud Run nécessitent au moins 1 vCPU / 512 Mio ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Le paramètre par défaut `db-init` du module est rétabli ; vos jobs et le déclencheur sont supprimés.

---


---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajuster les sondes de Fider en fonction de son temps de démarrage, configurer un test de disponibilité (uptime check) qui vous envoie des alertes et ajouter votre propre alerte sur métrique.

**Ce que vous allez faire :** inspecter et ajuster les sondes en direct · créer un test de disponibilité sur `/_health` · ajouter une alerte sur le volume de requêtes.
**Temps :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et `support_users` (Lab 2) si vous souhaitez recevoir des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run. Fider renvoie un code 200 sans authentification sur /_health et exécute automatiquement les migrations de schéma au démarrage. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run. Fider renvoie un code 200 sans authentification sur /_health. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage au niveau du service Cloud Run. Détermine à quel moment le conteneur est prêt à recevoir du trafic après son démarrage. Le démarrage de Fider est lent en raison de la migration du schéma au premier lancement. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité au niveau du service Cloud Run. Vérifie périodiquement si le conteneur en cours d'exécution est sain. Si les échecs se répètent pendant failure_threshold fois consécutives, Cloud Run redémarre le conteneur. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/_health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "fider-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/_health"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

**Quels paramètres de sonde sont actifs ici.** `startup_probe` et `liveness_probe` sont transmis à la configuration de Fider et deviennent les sondes de la révision ; toutes deux utilisent par défaut HTTP `/_health` sur le port 3000. Le test de disponibilité utilise également `/_health`, le chemin qui répond à `200` sans authentification.

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre règle d'alerte, et déploie une nouvelle révision pour la modification de la sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de vivacité affiche `periodSeconds: 60` ; un test de disponibilité `$SERVICE-uptime-check` sur `/_health` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une règle `$SERVICE-fider-request-volume`. Dans la console, **Monitoring → Uptime checks** indique que le test est réussi depuis plusieurs régions en quelques minutes.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réexécutez l'apply : le test de disponibilité est supprimé. C'est intentionnel — un test ciblant un service à mise à l'échelle à zéro (scale-to-zero) indique soit qu'il est arrêté pendant sa mise en veille, soit qu'il le maintient actif tout en le facturant silencieusement comme toujours actif.
- Modifiez `startup_probe_config` et observez l'absence de changement sur la révision — ce qui confirme quels champs sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte qu'un test externe échouerait indéfiniment alors que le service est sain.
- Allouez une marge généreuse au budget de la sonde de démarrage : chaque démarrage exécute `./fider migrate` avant que le serveur n'écoute, et une mise à niveau de version peut ajouter des migrations. La valeur par défaut autorise environ 7 minutes et demie.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/_health"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---


---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module transmet à l'application concernant Redis, et l'impact de la définition d'un mot de passe.

**Ce que vous allez faire :** lire les variables Redis injectées · modifier le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun. Fider n'utilise pas Redis ; ce lab se contente de lire ce que le module socle injecterait.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active Redis. Fider fonctionne uniquement avec Postgres et n'utilise pas Redis ; laissez sur false. |
| `redis_host` | `""` | Oui | Nom d'hôte ou IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS lorsque enable_redis est défini sur true. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis. (par ex. '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si aucun n'est requis. La définition d'une valeur MODIFIE également ce que le module socle injecte : tant que ce champ est vide, le module socle injecte REDIS_URL (redis://hôte:port) ; une fois défini, il injecte REDIS_AUTH sous forme de SECRET plutôt que de simple variable d'environnement et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL construite par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true                       # redis_host empty: the shared NFS server's IP is used
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour (Update)**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

Lisez les variables avant et après :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

| `redis_auth` | Injecté |
|---|---|
| `""` (port 6379) | `REDIS_HOST` = IP de la machine virtuelle NFS, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379` |
| défini | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` en tant que référence de secret — **pas de `REDIS_URL`** |

Sur la configuration de référence (`enable_redis = false`), il n'y a aucune variable `REDIS_*`. Fider n'en lit aucune dans les deux cas.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a aucun hôte vers lequel basculer.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit uniquement `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire l'URL elle-même à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur mais ne le modifient pas. Des valeurs erronées donnent une application incapable de se connecter alors que le déploiement réussit.
- Fider n'utilise pas Redis, le bon paramètre est donc la valeur par défaut, `enable_redis = false`.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_host   = ""
redis_port   = "6379"
redis_auth   = ""
```

Les variables `REDIS_*` disparaissent et le secret d'authentification est supprimé.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit détaillés et demander un périmètre VPC-SC tout en vérifiant honnêtement s'il en a bien été créé un.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Temps :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume de Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application des périmètres VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Lorsque cette option est définie sur true, les violations VPC-SC sont enregistrées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la stratégie VPC-SC Access Context Manager. |
| `enable_audit_logging` | `false` | **Non** | Active les Cloud Audit Logs détaillés pour tous les services GCP pris en charge. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 10 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update** (~3 à 5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **bien que vous ayez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement produit, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-14}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et recherchez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-14}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Avec un paramètre `admin_ip_ranges` vide, VPC-SC est ignoré afin d'éviter d'isoler les administrateurs.

#### Rétablir {#revert-14}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la révision saine la plus récente) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les valeurs d'entrée min/max d'instances et en cliquant sur **Update** sur la page des détails du déploiement —
   le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, et non une
   modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le lab 4.

3. **Mettez à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; une nouvelle image est buildée ou mise en miroir et une nouvelle révision est déployée. Voir le lab 3.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancez un job de base de données** lorsque les identifiants et la base de données divergent (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` sont également réexécutés à chaque **Update**.

6. **Effectuez une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (lab 7).

7. **Ouvrez une session de base de données** à des fins d'inspection ou de maintenance. L'instance partagée n'utilise généralement que des adresses IP privées, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe issu de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une adresse IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Surveillez les quotas régionaux.** Un service permanent (always-on) monopolise le quota de vCPU Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant de signaler `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre
   de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur
   et de la mémoire. Le module crée des stratégies d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (lab 14) ; confirmez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et consultez Alertes (Alerting) → Stratégies (Policies).

3. **Piste d'audit** — avec `enable_audit_logging = true` (lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journalisation (Logging) → Explorateur de journaux (Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour faire face aux modes de défaillance que vous risquez le plus de rencontrer. Il s'agit de
diagnostics au niveau de la plateforme qui ne changent pas selon la charge de travail déployée à l'intérieur
du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses
   journaux à la recherche d'erreurs de démarrage, et vérifiez que les variables d'environnement et les secrets ont bien été résolus. Un mauvais paramètre `container_port` ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreur 404 sans journaux de conteneur :** lisez le titre de la page (lab 5) — erreur 404 de l'application, erreur 404 de Google (absence de `run.invoker` ou chemin géré par le front-end tel que `/healthz`), ou erreur 404 de l'ingress (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`, que
   le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply ayant modifié `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. La ligne `pg_hba.conf … no encryption` qui suit correspond à une nouvelle tentative sans SSL par psql, et non à un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
   Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **Échec du test de disponibilité sur un service sain :** il sonde `/healthz` via le front-end, ou `/`, qui redirige ; utilisez `/_health` (lab 14). Aucun test de disponibilité du tout : le service passe à zéro instance.
- **Données manquantes après un redémarrage :** prouvez où l'application écrit grâce à un cycle écriture-redémarrage-lecture (lab 11) — un point de montage sur le mauvais chemin a l'air correct mais reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour s'appliquer après l'apply (lab 10).
- **Échec du plan sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces mécanismes de protection se déclenchent avant toute modification (labs 5, 2, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour lire le journal du
   build défaillant sous Cloud Build → Historique.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution et
   assurez-vous que tous les secrets référencés existent dans Secret Manager. Si une barrière est active, toute identité située hors de `fence_administrators` se voit refuser l'accès par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de vCPU Cloud Run régional est épuisé par les services permanents ; réduisez la voilure des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du guide de configuration pour connaître
les spécificités de chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) : cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (RAD « oublie » ainsi le déploiement). Cela supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le cluster Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs pratiques peuvent laisser des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Élément | Comment le supprimer |
|---|---|---|
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans incidence |
| Lab 6 | Le secret `fider-lab-marker` que vous avez créé, s'il n'a pas déjà été supprimé | `gcloud secrets delete fider-lab-marker --project="$PROJECT"` |
| Lab 8 | L'attesteur Binary Authorization / la clé KMS créés par le module s'ils étaient absents | ressources de projet partagé ; à conserver ou à supprimer délibérément |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket suivent le bucket) | supprimer localement |
| Lab 10 | Enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la destruction échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP serverless du service — patientez 20 à 30 minutes et relancez **Delete** (Supprimer).

---

### Notes propres à Fider pour les tâches 3 à 6 {#fider-specific-notes-for-tasks-36}

- **Mises à niveau.** Définissez `application_version` sur une balise `getfider/fider` plus récente (Lab 3) ; la nouvelle révision s'exécute `./fider migrate` avant d'accepter du trafic. Il n'y a pas de job de migration séparé. Exportez d'abord la base de données (Lab 7) — les migrations ne s'effectuent que vers l'avant.
- **La révision ne devient jamais prête et le journal se termine après `Running database migrations`.** La migration n'a pas pu joindre la base de données ou a échoué. Vérifiez que l'instance est `RUNNABLE`, que la ligne `DATABASE_URL: Cloud SQL Unix socket` indique `/cloudsql/…` et que le job `db-init` a réussi (il accorde au rôle la propriété du schéma `public`, dont les migrations ont besoin).
- **La page se charge sans style ou les liens pointent vers le mauvais hôte.** Fider construit les liens et les URL des assets à partir de `BASE_URL`. Accédez à l'URL figurant sur la ligne `BASE_URL=` du journal de démarrage, ou définissez `BASE_URL` dans `environment_variables` lorsque vous placez un équilibreur de charge ou un domaine personnalisé en amont (Lab 10).
- **Personne ne reçoit les e-mails de Fider, donc personne ne peut se connecter.** Les paramètres SMTP sont des espaces réservés (`localhost:25`) ; configurez de vrais paramètres (Lab 6). Fider connecte les utilisateurs via un lien envoyé par e-mail.
- **Le lien de connexion de l'administrateur ne fonctionne plus.** Il fonctionne une seule fois et, s'il n'est pas utilisé, reste valide pendant sept jours. Exécutez à nouveau le job `fider-first-admin` (Tâche 2) pour le rendre valide pour sept jours supplémentaires.
- **Tout le monde a été déconnecté.** `JWT_SECRET` a changé. Il est généré une seule fois et conservé dans Secret Manager ; ne le faites pas pivoter.
- **Échec de la construction de l'image.** Le build récupère `getfider/fider:<FIDER_VERSION>` ; un tag qui n'existe pas fait échouer Cloud Build.
- **Démantèlement.** La suppression du déploiement supprime la base de données Fider — les publications, votes, utilisateurs et images importées s'y trouvent — ainsi que `JWT_SECRET`. Effectuez d'abord un export (Lab 7) si vous avez besoin du contenu.


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ceux-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Table explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette table (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour déterminer quels indicateurs create_* de Services_GCP doivent être activés lors de l'auto-approvisionnement ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés correspondent trait pour trait aux noms de variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le parcours de déploiement automatisé : la VM NFS+Redis gratuite de Compute Engine (create_network_filesystem) est ce que reçoit chaque déploiement automatisé ; basculer vers Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. |
| `credit_cost` | voir `110` | **Non** | Nombre de crédits de plateforme consommés lorsque ce module est déployé. |
| `require_credit_purchases` | voir `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | voir `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez une sauvegarde au préalable. |
| `public_access` | voir `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | voir `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque cette option est vraie (true), le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées. |
| `shared_users` | voir `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | voir `[]` | **Non** | Liste des utilisateurs chargés de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. (par ex., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | voir `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel aux API GCP depuis des scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `binauthz_evaluation_mode` | voir `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé dans ce module d'application. |
| `max_revisions_to_retain` | voir `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Non référencé dans ce module d'application. |
| `db_host_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**IP privée** de l'instance et non du chemin du socket. |
| `db_user_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `elasticsearch_url` | voir `""` | Oui | Point de terminaison HTTP Elasticsearch pour la recherche en texte intégral de Fider. Définissez-le sur la sortie elasticsearch_endpoint provenant d'Elasticsearch_GKE (par ex., 'http://10.0.0.20:9200'). Laissez vide pour désactiver Elasticsearch. |
| `elasticsearch_username` | voir `""` | Oui | Nom d'utilisateur pour l'authentification Elasticsearch. Laissez vide lorsque xpack.security.enabled est à false. |
| `elasticsearch_password_secret` | voir `""` | Oui | ID de secret Secret Manager contenant le mot de passe Elasticsearch (émis en tant qu'elasticsearch_password_secret_id par le module Elasticsearch). Lorsqu'il est défini, il est injecté en tant que ELASTICSEARCH_PASSWORD et le socle accorde au SA de la charge de travail le rôle secretAccessor. Laissez vide pour un cluster non authentifié. |
| `application_display_name` | voir `"App_CloudRun Application"` | Oui | Nom explicite pour l'interface de la plateforme et les tableaux de bord. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Spécifie l'emplacement du Dockerfile, le contexte de build, les arguments de build et le dépôt Artifact Registry cible. Définissez enabled = false pour ignorer l'étape de build. |
| `additional_services` | `[]` | Oui | Liste des services Cloud Run supplémentaires déployés aux côtés de l'application principale (modèle de sidecar tel qu'un Redis dédié, un worker ou un proxy). L'URL de chacun peut être injectée dans l'application principale via output_env_var_name. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). Le conteneur principal (d'entrée/ingress) démarre après chaque sidecar dont le paramètre startup_tcp_port est défini. |
| `module_writable_secret_ids` | `{}` | Oui | ID de secrets Secret Manager pour lesquels le SA de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks de post-installation écrivent des valeurs dans SM. Laissez vide en cas de déploiement autonome. |
| `network_name` | voir `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `prereq_subnet_cidr_override` | voir `""` | **Non** | CIDR de sous-réseau primaire du VPC **intégré** (en mode autonome uniquement). Vide = un /24 unique généré par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `nfs_volume_name` | voir `"nfs-data-volume"` | Oui | Nom de volume Cloud Run utilisé pour le montage NFS. À remplacer lorsqu'un déploiement nécessite un deuxième partage NFS avec un nom de volume distinct. (par ex., 'nfs-data-volume', 'nfs-media-volume') |
| `sql_instance_name` | voir `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |
| `sql_instance_base_name` | voir `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `application_database_name` | voir `"crappdb"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. Injecté dans l'application en tant que variable d'environnement DB_NAME. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (par ex., 'app_db') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles dérivent le vrai nom de la base de données à partir du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé pour des raisons de compatibilité et INERTE : le modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | voir `"crappuser"` | Oui | Nom d'utilisateur de l'utilisateur de base de données créé pour l'application. Injecté dans l'application en tant que variable d'environnement DB_USER. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (par ex., 'app_user') REMARQUE : cette valeur ne nomme PAS l'utilisateur de base de données. Les deux socles dérivent le vrai utilisateur à partir du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour des raisons de compatibilité et INERTE : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `db_password_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_postgres_extensions` | voir `false` | Oui | Active l'installation des extensions PostgreSQL listées dans postgres_extensions une fois la base de données approvisionnée. S'applique uniquement lorsque database_type est une variante PostgreSQL. La liste et l'indicateur d'activation sont normalement injectés depuis la configuration du module d'application lorsqu'il est appelé depuis un wrapper. |
| `postgres_extensions` | voir `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis', 'uuid-ossp', 'pg_trgm', 'pgcrypto'. |
| `enable_mysql_plugins` | voir `false` | Oui | Active l'installation des plugins MySQL listés dans mysql_plugins une fois la base de données approvisionnée. S'applique uniquement lorsque database_type est une variante MySQL. Utilisé pour la validation des entrées uniquement. |
| `mysql_plugins` | voir `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log', 'validate_password'. |
| `job_execution_wait_timeout` | voir `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant de s'interrompre. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`. Définissez cette valeur au moins sur le temps d'attente (timeout) du job multiplié par (max_retries + 1), plus une marge. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajout de destinataires d'alertes et de libellés de coûts, et exécution de Fider sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Changement du nom d'affichage et de la description de l'application, incrémentation de `application_version` et suivi de la nouvelle image et de la révision produite |
| Lab 4 — Exécution et mise à l'échelle | Dimensionnement du CPU et de la mémoire, suppression des démarrages à froid (cold starts) et répartition du trafic entre les révisions |
| Lab 5 — Ingrédients d'accès, VPC et IAP | Contrôle des accès à l'URL `run.app` et ajout d'une authentification Google devant Fider |
| Lab 6 — Variables d'environnement et secrets | Injection de variables d'environnement en clair et adossées à Secret Manager, et observation du déplacement automatique des valeurs aux noms évocateurs de secrets vers Secret Manager |
| Lab 7 — Sauvegarde et maintenance | Reprogrammation de la sauvegarde de la base de données, déclenchement d'une sauvegarde à la demande et identification du fichier réellement lu lors d'une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activation de Binary Authorization et lecture de la règle associée ; parcours (ou exécution) du pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Préparation de scripts SQL ordonnés dans un bucket et exécution de ceux-ci par le module sur la base de données de l'application |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Association de Fider à un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Ajout d'un point de montage GCS Fuse et vérification qu'une publication et son image survivent à une nouvelle révision |
| Lab 12 — Backend de base de données | Consultation des paramètres de base de données actifs, de l'emplacement des données et des blobs de Fider, et exécution de bout en bout d'une rotation automatique de mot de passe |
| Lab 13 — Jobs et tâches planifiées | Ajout de votre propre job après le job intégré `db-init` et ajout d'une tâche planifiée qui vérifie l'endpoint de santé de Fider |
| Lab 14 — Observabilité et santé | Ajustement des sondes de Fider, création d'un test de disponibilité (uptime check) et d'une règle d'alerte personnalisée |
| Lab 21 — Cache Redis | Observation précise des variables Redis injectées par le module et de l'impact de la configuration de `redis_auth` sur celles-ci (Fider les ignore) |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activation d'une journalisation d'audit détaillée et tentative d'établissement d'un périmètre VPC-SC, avec vérification de sa création effective |
