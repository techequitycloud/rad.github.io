---
title: "OpenEMR sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez OpenEMR sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/OpenEMR_CloudRun.md @ ce7fdd13 sha256:f80fc207fe38 -->

# OpenEMR sur Cloud Run — Guide de lab {#openemr-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/OpenEMR_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 40 à 60 minutes, la plus grande partie étant consacrée au premier déploiement (build d'image et trois jobs d'initialisation) ; chaque lab de fonctionnalité 15 à 40 minutes ; l'ensemble du lab de bout en bout environ 7 à 8 heures.

OpenEMR est un système open-source de dossiers médicaux électroniques et de gestion de cabinet (patients, plannings, consultations, ordonnances, facturation). C'est une application PHP sur MySQL. Le module **OpenEMR on Cloud Run** compile sa propre image avec Cloud Build — Alpine, PHP et Apache avec la version d'OpenEMR de votre choix — et l'exécute en tant que service Cloud Run v2 (gen2) sur le port 80, adossé à Cloud SQL pour MySQL 8.0 via le socket Cloud SQL monté à l'emplacement `/cloudsql`. Les éléments spécifiques à OpenEMR proviennent de la configuration de l'application OpenEMR partagée :

- **le répertoire `sites/` sur NFS.** `/var/www/localhost/htdocs/openemr/sites` — qui contient
  `default/sqlconf.php` (la connexion à la base de données, y compris son mot de passe), `config.php` et
  chaque document patient importé — est le partage NFS ;
- **trois jobs d'initialisation.** `nfs-init` (prépare le partage `sites/`) et `db-init` (crée la base de données MySQL
  et l'utilisateur) s'exécutent en premier, suivis de `openemr-install`, qui exécute l'image OpenEMR en
  mode installation uniquement (`K8S=admin`), écrit `sqlconf.php`, crée le schéma et l'utilisateur
  `admin`, et marque le site comme configuré (`$config = 1`) avant le démarrage du service ;
- **le mot de passe administrateur.** Un mot de passe généré de 20 caractères dans Secret Manager (secret
  `secret-<tenant-prefix>-openemr-admin-password`), injecté en tant que `OE_PASS` ;
- **Redis activé par défaut** pour les sessions PHP, pointant vers la VM NFS partagée, qui exécute également Redis ;
- **une instance toujours active avec un processeur toujours alloué.** `min_instance_count = 1` et
  `cpu_always_allocated = true`, car la configuration au démarrage d'OpenEMR se bloque lorsque le processeur est bridé
  entre les requêtes.

Tout le reste — mise en réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du module socle App_CloudRun.

**Pourquoi `sites/` importe.** Le script de démarrage détermine si OpenEMR est installé en lisant
`$config` depuis `sites/default/sqlconf.php`. Par conséquent, plusieurs labs ci-dessous traitent le partage NFS comme
des données qui ne doivent jamais être vidées ni déplacées : si ce fichier est absent alors que la base de données contient des tables,
le script refuse de procéder à l'installation par-dessus et OpenEMR ne démarre pas (Lab 11).

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités cliniques d'OpenEMR. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous
choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 à 2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, y compris
  la première connexion en tant que `admin`. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalité.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par
  groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés
  dans n'importe quel ordre. Chacun indique son objectif, son coût, sa durée et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage, suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code du socle partagé et de déploiements antérieurs de ce
catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code
  de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer OpenEMR avec les valeurs par défaut, se connecter en tant que `admin` avec le mot de passe provenant de Secret Manager, et trouver chaque ressource créée | 40–60 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter OpenEMR sous son propre compte de service afin qu'aucune autre application ne puisse lire sa base de données ou son mot de passe administrateur | 20–25 min | Non | Cloisonnement uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage et la description de l'application, et voir quelle version d'OpenEMR `application_version` a installée | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur et la mémoire, comprendre pourquoi OpenEMR conserve une instance active avec un processeur toujours alloué et une seule instance au maximum, et répartir le trafic entre les réplicas | 30–40 min | Oui (instance toujours active, déjà présente dans la base de référence) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google en amont de la page de connexion OpenEMR | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et dans Secret Manager, observer le déplacement automatique d'une variable nommée selon un identifiant de secret vers Secret Manager, et ajouter des libellés et des annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde, en effectuer une à la demande, vérifier qu'elle contient la base de données et le partage `sites/`, et suivre une procédure de restauration | 20–30 min | Faible | Aucune (rien n'est préparé pour OpenEMR) |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Placer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de l'application | 20–30 min | Non | Importer deux fichiers `.sql` (illustrés) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer OpenEMR derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS sous votre contrôle |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter des buckets et un point de montage GCS Fuse, et prouver qu'un document patient importé sur le partage `sites/` survit à un nouveau réplica | 25 min | Petit | Options CMEK : un anneau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de l'application, ajouter des alias de variables d'environnement, et apprendre comment OpenEMR obtient un mot de passe de base de données modifié | 25–30 min | Non | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Lire la chaîne d'installation à trois jobs d'OpenEMR et ajouter un job planifié qui indique la taille de son répertoire de documents | 25 min | Petit | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes d'OpenEMR, créer un test de disponibilité sur la page de connexion et une politique d'alerte personnalisée | 20 min | Petit | Aucune |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir quelles variables Redis atteignent le gestionnaire de session PHP d'OpenEMR, et ce que `redis_auth` modifie | 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée, et tenter de configurer un périmètre VPC-SC tout en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer OpenEMR depuis la plateforme RAD, vous connecter en tant qu'administrateur de premier lancement et localiser chaque ressource provisionnée.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la stratégie déployés.
- Reconnaître les modifications qui mettent en péril le partage `sites/` d'OpenEMR ou sa connexion à la base de données.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, le serveur NFS, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé pour vous par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris l'ensemble des éléments des labs de fonctionnalités — sont modifiés ultérieurement à l'aide du bouton **Update** sur la page du déploiement après avoir coché la case **Enable advanced mode**, qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- **Aucune vraie donnée de patient.** Il s'agit d'un déploiement de lab ; n'utilisez que des dossiers de test fictifs.

Définissez ces variables d'environnement une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL`, `LOGIN_URL`, `DB_SECRET`, `ADMIN_SECRET` et `SQL_INSTANCE`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les saisies indiquées par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs marqués comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non marqué** génère un avertissement indiquant que le changement risque de détruire ou de remplacer des ressources (par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge). Lisez la section *Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non marqués sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur mentionnant le nom de la variable et rien n'est modifié — c'est le mécanisme de sécurité qui fonctionne.
- **Un lab à la fois.** Appliquez (apply), vérifiez, puis effectuez un retour arrière (**Revert**) avant de commencer le lab suivant, sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module sont conservés, sauf si vous donnez à une entrée le même nom.
- **Vérification par la relecture de l'objet déployé.** Un apply vert prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste l'endpoint. Les tests de groupe sur ce module ont révélé que plusieurs paramètres s'appliquaient correctement sans avoir aucun effet ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne sont jamais affichées dans le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **OpenEMR (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel (**Conversational Assistant**) si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme construit l'image OpenEMR avec Cloud Build, crée les secrets du mot de passe de la base de données et du mot de passe administrateur, puis exécute les jobs d'initialisation dans l'ordre et attend la fin de chacun d'eux : `nfs-init` (prépare le partage `sites/`), `db-init` (crée la base de données MySQL et l'utilisateur), et `openemr-install` (2 vCPU / 4 Go ; exécute le programme d'installation d'OpenEMR, crée le schéma et l'utilisateur `admin`, et définit `$config = 1`). Ce n'est qu'alors que le service est créé. Un premier déploiement prend environ **25 à 45 minutes** : la construction de l'image et le programme d'installation représentent la majeure partie du temps, auxquels s'ajoute Cloud SQL si le projet ne dispose pas encore de `Services_GCP`.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~openemr" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   LOGIN_URL="$SERVICE_URL/interface/login/login.php"
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~openemr-admin-password" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   echo "Service: $SERVICE"; echo "Login: $LOGIN_URL"; echo "DB secret: $DB_SECRET"; echo "Admin secret: $ADMIN_SECRET"
   ```

   Le secret du mot de passe administrateur est `secret-<tenant-prefix>-openemr-admin-password` (sortie `admin_password_secret_id`). Il est nommé d'après le préfixe du tenant, et non d'après le service ; si le projet contient plusieurs instances OpenEMR, choisissez celle dont le nom contient le préfixe de votre tenant.

La configuration de base avec les valeurs par défaut : 2 vCPU / 4 Go, une instance chaude (`min_instance_count = 1`) et jamais plus d'une (`max_instance_count = 1`), CPU toujours alloué (`cpu_always_allocated =
true`), gen2, MySQL 8.0 via le socket Cloud SQL, le partage NFS à l'adresse `/var/www/localhost/htdocs/openemr/sites`, Redis activé (sessions, sur la machine virtuelle NFS), et un bucket `gcs-$SERVICE-data` (provenant de `storage_buckets` ; OpenEMR ne l'utilise pas) à côté de `gcs-$SERVICE-backups` du socle. L'instance toujours active est facturée en continu dès le premier déploiement.

Paramètres du groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **No** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par tous les modules déployés sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par ex. prod, dev, t1) — la limite supérieure est imposée par la limite de 30 caractères des ID de compte de service GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex. 'us-central1'). Utilisée comme solution de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez qu'OpenEMR répond. La sonde de vivacité utilise la page de connexion, qui est publique :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$LOGIN_URL"                 # 200
   curl -s "$LOGIN_URL" | grep -o "<title>[^<]*</title>"                 # <title>OpenEMR Login</title>
   ```

   Les deux valeurs sont celles enregistrées lors du test du 10-09-2026. `/` redirige lui-même vers la page de connexion, utilisez donc le chemin complet dans les scripts.

2. Confirmez que la chaîne d'installation s'est terminée :

   ```bash
   for J in nfs-init db-init openemr-install; do
     gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
       --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
   done
   ```

3. **Connectez-vous.** `openemr-install` a déjà créé l'administrateur, il n'y a donc pas de page de configuration. Lisez le mot de passe et connectez-vous sur `$LOGIN_URL` en tant qu'utilisateur `admin` :

   ```bash
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"; echo
   ```

   Le mot de passe est défini une seule fois, par `openemr-install`. Le modifier ultérieurement dans OpenEMR ne met pas à jour le secret, et une nouvelle version du secret ne change pas le mot de passe d'OpenEMR. La connexion n'a pas été testée dans les enregistrements de test.

4. Ce que le socle a provisionné, en une seule vue :

   ```bash
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT" | grep "$SERVICE"
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
     | grep -E "cpu-throttling|minScale|maxScale|mountPath"
   ```

   La base de données et son utilisateur se nomment tous deux `$SERVICE` — les paramètres `db_name` et `db_user` ne les nomment pas (Lab 12).

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter OpenEMR sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir le fonctionnement de la barrière IAM-deny facultative et pourquoi elle nécessite un accès au niveau de l'organisation.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant destinataires des alertes et notifications de surveillance. (par ex., ['admin@example.com', 'ops@example.com']) |
| `resource_labels` | `{}` | Oui | Libellés clé-valeur appliqués à toutes les ressources créées par ce module. À utiliser pour appliquer les politiques de marquage organisationnelles telles que le centre de coût, l'environnement ou l'équipe propriétaire. (par ex., &#123; env = "prod", team = "clinical-ops" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement les rôles réseau, client Cloud SQL et journaux à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et celles-ci ne peuvent pas lire les siens. À utiliser pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut perturber une application qui dépendait des rôles à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM (deny) ne permet qu'à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé du tenant perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur doit posséder les rôles roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est actif : quiconque déploie l'application et les administrateurs de secours (break-glass). (par ex., ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "clinic" } # lowercase keys/values
dedicated_service_account_id = "openemr-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles attributions IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications de libellés sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_CloudRun`, qui exécute le même code de socle ; non réexécuté sur OpenEMR.*

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: openemr-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~openemr-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# OpenEMR still works under the new identity (secrets + DB + NFS all reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$LOGIN_URL"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet aux secrets de toutes les applications du tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$ADMIN_SECRET" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan évalue d'abord les permissions de l'identité de déploiement ; si `iam.denyAdmin` ou `tagAdmin` est absent, **l'exécution échoue au stade du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus (deny) bloquant tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte chaque job et le service ; effectuez cette opération lors d'une période calme. Le fait de vider ce champ ramène OpenEMR sur le compte partagé.
- Le secret du mot de passe administrateur appartient au préfixe du tenant, et non au service ; confirmez que le compte dédié peut toujours le lire (`gcloud secrets get-iam-policy "$ADMIN_SECRET" --project="$PROJECT"`).
- Le compte dédié et ses rôles de projet **sont supprimés lors de la destruction** (il est lié à l'application) ; le compte partagé du tenant ne l'est pas.
- `support_users` constituent de véritables attributions IAM sur le projet, et pas seulement des destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant en tant que compte partagé ; le compte dédié est supprimé lors de l'apply.

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom de l'application et observer l'impact d'un changement de version sur ce module (ce qu'il fait et ce qu'il ne fait pas).

**Vous allez :** définir un nom d'affichage et une description · voir quelle version d'OpenEMR s'exécute · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"openemr"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le référentiel Artifact Registry et les secrets Secret Manager. Doit être en minuscules et ne contenir aucun espace. (par ex., 'openemr', 'openemr-prod') |
| `display_name` | `"OpenEMR"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme, la console Cloud Run et les tableaux de bord de surveillance. (par ex., 'OpenEMR', 'OpenEMR Production') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. Remplit le champ de description du service Cloud Run et la documentation de la plateforme. (par ex., 'OpenEMR Electronic Health Records on Cloud Run') |
| `application_version` | `"latest"` | Oui | Version d'OpenEMR à installer : `latest` (8.6.0), `7.0.4`, ou une version 8.x exacte. |
| `allow_openemr_8_upgrade` | `false` | Yes | Permet à une mise à jour de faire passer un site d'OpenEMR 7 à 8. Effectuez d'une sauvegarde au préalable. |

**Ce que font ces paramètres ici.** `display_name` et `description` sont les noms attribués par ce module à `application_display_name` et `application_description` du socle ; ils étiquettent le service, son tableau de bord et la plateforme. `application_version` sélectionne la version d'OpenEMR. Une modification génère une nouvelle image, exécute le job `openemr-install`, qui met à niveau la base de données, puis déploie une nouvelle révision. Une version antérieure à celle actuellement installée sera refusée.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "OpenEMR (lab)"                     # free text, safe to change any time
description         = "OpenEMR lab walkthrough"
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** en mode avancé. Les champs de nom mettent à jour le service en place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`, qui exécute le même code de socle ; non réexécuté sur OpenEMR.*

```bash
# The image
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"

# The OpenEMR release and the state of its database
gcloud logging read "resource.labels.service_name=$SERVICE AND textPayload:\"[database]\"" \
  --project="$PROJECT" --limit=1 --format="value(textPayload)"       # site default: OpenEMR 8.6.0, database is up to date.

# The login page answers and you can still sign in
curl -s -o /dev/null -w "%{http_code}\n" "$LOGIN_URL"
```

#### Pour aller plus loin {#explore-further-1}

- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé.

#### Points de vigilance {#watch-out-for-1}

- **Le passage d'OpenEMR 7 à 8 est irréversible sans sauvegarde.** Lisez d'abord la section *Upgrading from OpenEMR 7* dans le [guide du module](../modules/OpenEMR_CloudRun.md).
- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Ces deux éléments sont intégrés dans le nom de chaque ressource ; une modification crée un nouveau service, une nouvelle base de données, un nouveau répertoire NFS et de nouveaux secrets — soit un OpenEMR vide — tout en rendant les anciens orphelins.

#### Rétablir {#revert-1}

Restaurez `display_name = "OpenEMR"` et la description par défaut.

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner OpenEMR, comprendre pourquoi il conserve une instance chaude avec
> un CPU toujours alloué, et déployer en toute sécurité avec la division du trafic.

**Vous allez :** augmenter la mémoire · relire les paramètres de mise à l'échelle et de facturation du CPU · étiqueter et diviser le trafic entre les révisions · voir quels champs d'exécution sont dynamiques (live).
**Temps :** 30 à 40 min · **Coût :** la référence facture déjà une instance toujours active à 2 vCPU /
4 GiB ; augmenter la taille augmente ce coût · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer le conteneur de l'application OpenEMR. Utile pour les déploiements par étapes ou les flux de travail axés sur l'infrastructure. |
| `cpu_limit` | `"2000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. Spécifiée en millicores (ex. '1000m' = 1 vCPU) ou en nombres entiers (ex. '2'). OpenEMR nécessite un minimum de 1 vCPU ; 2 vCPU sont recommandés pour la production avec des utilisateurs cliniques simultanés. (ex. '2000m') |
| `memory_limit` | `"4Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Spécifiée en Mi ou Gi (ex. '512Mi', '4Gi'). OpenEMR avec PHP 8.3 nécessite un minimum de 1Gi ; 4Gi sont recommandés pour la production avec un accès actif aux dossiers des patients. (ex. '4Gi') |
| `cpu_always_allocated` | `true` | Oui | Lorsqu'il est défini sur true, le conteneur Cloud Run se voit allouer du CPU à tout moment, et pas seulement lors du traitement des requêtes (facturation basée sur l'instance). OpenEMR définit cette valeur par défaut sur TRUE : sa configuration de premier démarrage (nettoyage du cache Twig, vérification de la base de données de la mise en page de la page de connexion et passe récurrente de renforcement des permissions de fichiers) est un processus en arrière-plan non lié à une seule requête HTTP entrante. Avec une facturation basée sur les requêtes (false), le CPU du conteneur est bridé à presque zéro entre les requêtes, de sorte que cette configuration peut prendre de nombreuses minutes (ou ne jamais se terminer) alors qu'elle s'effectue en quelques secondes avec un CPU complet. Confirmé dynamique : la séquence de démarrage identique est passée d'un état bloqué/inachevé à une page de connexion entièrement rendue en moins de 15 s une fois cette option définie sur true. |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en activité à tout moment. Définissez sur 1 ou plus pour OpenEMR afin de garantir aux cliniciens un accès immédiat sans délais de démarrage à froid (cold start). La mise à l'échelle à zéro (0) n'est pas recommandée pour les applications de santé. (ex. 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Pour OpenEMR, limitez à 1, sauf si l'affinité de session et le stockage NFS partagé sont confirmés pour prendre en charge les déploiements multi-instances. (ex. 1) |
| `container_port` | `80` | Oui | Port TCP sur lequel l'application OpenEMR écoute à l'intérieur du conteneur. Cloud Run achemine le trafic HTTP entrant vers ce port. OpenEMR s'exécute sur Apache, qui utilise par défaut le port 80. (ex. 80) |
| `execution_environment` | `"gen2"` | Oui | `gen2` est requis pour NFS et GCS Fuse ; `gen1` avec l'un ou l'autre est rejeté lors du plan. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes que Cloud Run autorise pour qu'une seule requête se termine avant de renvoyer un délai d'attente (timeout) 504. À augmenter pour les opérations OpenEMR de longue durée telles que la génération de rapports, les exportations de données de patients ou les transferts de fichiers volumineux. Plage valide : 0 à 3600. (ex. 300) |
| `service_annotations` | `{}` | Oui | Annotations personnalisées de style Kubernetes appliquées à la ressource de service Cloud Run. À utiliser pour une configuration Cloud Run avancée non exposée en tant d'attribut Terraform direct. (ex. &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource de service Cloud Run. Ceux-ci s'ajoutent à resource_labels et peuvent être utilisés pour l'attribution des coûts au niveau du service ou le regroupement opérationnel. (ex. &#123; category = "production", tier = "clinical" }) |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté. La configuration de la base de données de l'application doit faire référence à ce chemin lors de l'utilisation de connexions basées sur des sockets. Utilisé uniquement lorsque enable_cloudsql_volume est à true. (ex. '/cloudsql') |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le protocole HTTP/1.1 standard (par défaut pour la plupart des applications) ou 'h2c' pour HTTP/2 cleartext lorsque l'application le prend en charge. (ex. 'http1' ou 'h2c') |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des récupérations dans les environnements de production. À désactiver uniquement si l'image est déjà disponible dans un registre privé. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les révisions Cloud Run pour les déploiements canary ou blue-green. Chaque entrée attribue un pourcentage de trafic à une révision spécifique ou à la dernière révision. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. Exemple : [&#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 90 }, &#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "app-00002", percent = 10 }]. |

**Comment OpenEMR est dimensionné et mis à l'échelle.** `cpu_limit` et `memory_limit` atteignent la révision via
la configuration d'OpenEMR et sont dynamiques à chaque mise à jour (le paramètre `container_resources` du groupe 0 n'est pas
utilisé). Les valeurs par défaut sont délibérées :

- `cpu_always_allocated = true` — La configuration au démarrage d'OpenEMR s'exécute en dehors de toute requête ; avec
  un CPU basé sur les requêtes, il a été observé qu'elle se bloquait et ne rendait jamais la page de connexion, tandis qu'avec un CPU complet,
  elle s'affichait en moins de 15 secondes (description du module ; le test du 2026-09-10 a confirmé que
  la révision transporte `cpu-throttling: false`).
- `min_instance_count = 1` — pas de démarrage à froid pour les cliniciens, et c'est ce qui permet d'effectuer un test de disponibilité
  (Lab 14).
- `max_instance_count = 1` — une seconde instance n'a pas été testée. Toutes deux partageraient le
  partage `sites/` et le stockage de session Redis ; ce lab maintient le plafond à 1.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"   # unchanged
memory_limit         = "6Gi"     # was 4Gi
timeout_seconds      = 600       # long reports and exports
service_labels       = { tier = "clinical" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place (in-place) du service et **d'une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_CloudRun`, qui exécute le même code Foundation ; non réexécuté sur OpenEMR.*

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 6Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'false'`, `timeoutSeconds: 600`, ainsi que votre libellé et votre annotation. L'instance chaude
répond sans démarrage à froid :

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$LOGIN_URL"
```

#### Pour aller plus loin {#explore-further-2}

- **Division du trafic / canary.** Listez les révisions, puis envoyez 10 % vers la plus récente et conservez 90 % sur
  la précédente, avec une balise stable pour chacune :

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
  chaque balise obtient sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une
  entrée REVISION sans `revision`, font échouer le plan. Les deux révisions desservent le même
  partage `sites/` et la même base de données.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- **Ne définissez pas `cpu_always_allocated = false`** sur ce module : la configuration au démarrage est la tâche
  qui se bloque (ci-dessus).
- `container_port` doit rester à 80 — Apache y écoute.
- `execution_environment = "gen1"` est refusé au moment du plan lorsque NFS est activé.
- `min_instance_count = 0` supprime le test de disponibilité (Lab 14) et réintroduit les démarrages à froid.
- Augmenter `max_instance_count` au-delà de 1 n'est pas testé ; gardez Redis activé (Lab 21) si vous essayez.

#### Rétablir {#revert-2}

```hcl
memory_limit        = "4Gi"
timeout_seconds     = 300
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

La réversion crée une révision supplémentaire.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` d'OpenEMR et exiger une connexion Google avant qu'quiconque ne voie la page de connexion d'OpenEMR.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) IAP et voir les garde-fous au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (API et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle les sources de trafic autorisées à atteindre le service Cloud Run. Utilisez 'all' pour autoriser le trafic Internet public, 'internal' pour restreindre l'accès au VPC et aux services internes Google uniquement, ou 'internal-and-cloud-load-balancing' lorsque le service est placé derrière un équilibreur de charge Google Cloud. Pour les déploiements conformes à la norme HIPAA, envisagez 'internal' ou 'internal-and-cloud-load-balancing'. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | `PRIVATE_RANGES_ONLY` ou `ALL_TRAFFIC` via le VPC (et son Cloud NAT). |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à l'application OpenEMR. Utilise l'intégration IAP native de Cloud Run — aucun équilibreur de charge requis. Recommandé pour restreindre l'accès au seul personnel clinique autorisé. Lorsqu'il est activé, configurez iap_authorized_users et iap_authorized_groups pour accorder l'accès. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés à accéder à l'application via IAP. S'applique uniquement lorsque enable_iap est défini sur true. Utilisez le format 'user:email@example.com' ou 'serviceAccount:sa@project.iam.gserviceaccount.com'. Les utilisateurs doivent posséder un compte Google. (par ex., ['user:doctor@clinic.com']) |
| `iap_authorized_groups` | `[]` | Oui | Google Groups autorisés à accéder à l'application via IAP. S'applique uniquement lorsque enable_iap est défini sur true. Utilisez le format 'group:name@example.com'. Préféré aux utilisateurs individuels pour la gestion des accès à l'échelle de la clinique. Au moins l'un des paramètres iap_authorized_users ou iap_authorized_groups doit être spécifié lorsque IAP est activé. (par ex., ['group:clinical-staff@clinic.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Aucun nouveau changement de base de données ou de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `Odoo_CloudRun`, qui exécute le même code de socle ; non réexécuté sur OpenEMR.*

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$LOGIN_URL" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `$LOGIN_URL` renvoie 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$LOGIN_URL"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion d'OpenEMR.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` affiche
  l'agent de service IAP comme invoker et aucun `allUsers`.
- **Garde-fous, sans marque :** configurez `enable_iap = true` sans utilisateurs, ou dans un projet sans écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est délibéré : l'activation d'IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait OpenEMR inaccessible à tout le monde.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants d'OpenEMR (SMTP, e-prescribing ou interfaces de lab) via Cloud NAT. Vérifiez que le service renvoie toujours 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais signifient des choses différentes : `404 Page not found` = ingress interne ; la page `Error 404 (Not Found)!!1` de Google = autorisation invoker manquante ; la page 404 propre à Apache = mauvais chemin.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec `enable_cdn` du lab 10.
- IAP ajoute une connexion en amont d'OpenEMR ; OpenEMR exige toujours sa propre connexion en aval.
- Avec IAP activé, le test de disponibilité (Lab 14) reçoit 403 et signale que le service est hors service.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation d'IAP restaure la liaison invoker publique.

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en texte clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en texte clair nommée comme un identifiant en secret · ajouter une annotation de service personnalisée et des labels de service.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour la configuration OpenEMR non sensible telle que les feature flags, les niveaux de journalisation ou les paramètres PHP. Pour les valeurs sensibles, utilisez plutôt secret_environment_variables. (par ex., &#123; PHP_MEMORY_LIMIT = "256M", LOG_LEVEL = "info" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement dans la révision Cloud Run. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. La valeur du secret est résolue au moment de l'exécution ; le texte clair n'est jamais stocké dans l'état Terraform. (par ex., &#123; OE_PASS = "openemr-admin-password", DB_PASSWORD = "openemr-db-password" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création ou la mise à jour d'un secret avant de poursuivre les opérations dépendantes. Permet à la réplication globale de Secret Manager de se terminer avant que l'application n'essaie de lire la valeur du secret. À augmenter si les déploiements échouent avec des erreurs de secret introuvable. Plage valide : 0–300. (par ex., 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager. Configure une notification Pub/Sub pour alerter lorsqu'une rotation est requise. Spécifié sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours, '7776000s' pour 90 jours) |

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

**Update**. Crée un nouveau secret pour `LAB_PASSWORD`, des attributions IAM sur les deux secrets et une nouvelle révision (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_CloudRun`, qui exécute le même code de socle ; non réexécuté sur OpenEMR.*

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`.

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est soumis à rotation.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30` et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes, en lancer une à la demande, examiner son contenu et comprendre le fonctionnement d'une restauration sur ce module.

**Vous allez :** modifier le planning et la durée de rétention des sauvegardes · exécuter une sauvegarde à la demande et ouvrir l'archive · parcourir la restauration de son dump de base de données.
**Durée :** 20 à 30 min · **Coût :** faible (stockage Cloud Storage) · **Prérequis / configuration externe :** aucun. Rien ne prépare un exemple de dump pour OpenEMR.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron définissant l'exécution automatisée des jobs de sauvegarde NFS et de base de données. Utilise le format cron Unix standard en UTC. Laissez vide pour désactiver les sauvegardes planifiées. Pour des données de santé, des sauvegardes quotidiennes sont fortement recommandées (par ex. « 0 2 * * * » chaque jour à 02:00 UTC). |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket Cloud Storage de sauvegarde. Le job de sauvegarde supprime les plus anciens après avoir créé une nouvelle sauvegarde ; les trois plus récents sont toujours conservés. Pour des données de santé, tenez compte des exigences réglementaires en matière de rétention avant de réduire cette valeur (par ex. 7 pour une semaine, 30 pour un mois). |
| `enable_backup_import` | `false` | **Non** | Exécute `$SERVICE-backup-import` pendant l'apply pour restaurer `backup_file`. Avec `database_type = "NONE"`, il exécute `$SERVICE-files-import` à la place, qui restaure les fichiers d'un site disposant d'un dossier sur le disque partagé ou d'un bucket dédié, et est rejeté lors du plan si le site n'a ni l'un ni l'autre. |
| `backup_source` | `"gcs"` | **Non** | Système source à partir duquel le fichier de sauvegarde est récupéré pour l'importation. Utilisez « gcs » pour importer depuis un chemin Cloud Storage, ou « gdrive » pour importer depuis l'ID d'un fichier Google Drive. GCS est recommandé en production pour des raisons de sécurité et de performances. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde à importer. Pour les sources GCS, tous les formats sont pris en charge. Pour les sources Google Drive, utilisez « sql », « tar » ou « zip ». Utilisé uniquement lorsque enable_backup_import est à true (par ex. « sql », « gz », « tar »). |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Il s'agit d'un nom de fichier simple et non d'un URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true (par ex. « backup.sql », « 2024-01-15-dump.sql.gz »). |
| `backup_uri` | `""` | **Non** | Les fichiers concernés lors du déplacement d'un OpenEMR externe vers un nouveau site : adresse `gs://` ou ID de fichier Google Drive d'un fichier zip contenant son dossier `sites` ou le contenu de ce dossier. Utilisé une seule fois, et uniquement tant que le disque partagé ne contient aucun site. |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

Conservez `enable_backup_import = false` ; la restauration est présentée en détail dans la section *Explore further*.

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Met à jour le planificateur et le paramètre de rétention du job de sauvegarde (~2 minutes).

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur WordPress, la référence MySQL (consultez le [lab WordPress](Wordpress_CloudRun.md)), qui exécute le même code socle sur Cloud SQL for MySQL ; non réexécuté sur OpenEMR.*

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the archive
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"
```

**Contenu de l'archive.** Le script d'exportation du socle écrit `backups/backup-<timestamp>.tar.gz`
contenant `database.sql` (un fichier `mysqldump`) et, lorsque le job monte le partage NFS,
`nfs_files/` — une copie du partage qui, pour OpenEMR, correspond au répertoire `sites/` avec
`sqlconf.php`, `config.php` et tous les documents importés. Vérifiez le vôtre :

```bash
gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<archive>.tar.gz" .
tar -tzf <archive>.tar.gz | grep -E "database.sql|sqlconf.php|documents/" | head
```

Cette arborescence n'a pas été capturée sur un déploiement OpenEMR ; si `nfs_files/` est absent, votre
sauvegarde ne contient que la base de données.

#### Pour aller plus loin {#explore-further-5}

- **Restauration de la base de données (procédure guidée ; non exécutée sur ce module).** Extrayez `database.sql`,
  téléchargez-le vers `gs://gcs-$SERVICE-backups/` sous un nouveau nom, puis définissez
  `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<that-name>.sql"`,
  `backup_format = "sql"` et lancez apply ; définissez `enable_backup_import = false` immédiatement après. Effectuez
  cette opération sur un nouveau site : sur un site en cours d'exécution, cela remplace les données. Cette action restaure uniquement la
  base de données. L'archive complète (`backup_format = "auto"`) restaure également les documents.
- Déclenchez le chemin planifié plutôt que le job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.

#### Points de vigilance {#watch-out-for-5}

- Une importation ne remplace jamais directement les données d'un site en cours d'exécution : elle s'arrête avec le message *« already has … tables, so the backup was not restored »* et l'apply échoue. Restaurez dans un nouveau site. Pour remplacer volontairement les données, accordez l'autorisation ponctuelle mentionnée par l'erreur ; tout ce qui a été enregistré depuis la sauvegarde sera alors perdu. Le même fichier n'est pas restauré deux fois : une note dans le bucket de sauvegardes l'interdit. Définissez `enable_backup_import = false` une fois la restauration effectuée.
- `backup_file` est un nom de fichier, pas un URI. Un nom incorrect fait échouer le job d'importation et par conséquent l'apply.
- `backup_uri` sert à migrer un OpenEMR existant : `nfs-init` décompresse un fichier zip
  provenant de ce chemin `gs://` ou de cet ID Google Drive, une seule fois, et uniquement tant que le disque partagé ne contient aucun site. Le zip
  contient le dossier `sites`, ou son contenu, ainsi que `default/sqlconf.php`. Sa
  base de données provient d'un dump situé dans `backup_file`. Une sauvegarde de ce module ne nécessite pas cette étape.
- L'archive contient le mot de passe de la base de données dans `sqlconf.php` ainsi que les documents des patients ; traitez le
  bucket de sauvegardes comme une donnée sensible.

#### Rétablir {#revert-5}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

Supprimez votre copie locale de l'archive.

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ses effets, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion via Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses dépendances · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur chaque push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (scopes `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Crée une connexion GitHub Cloud Build v2 et un déclencheur (trigger) de push. Nécessite `github_repository_url` (vérification au moment du plan) et un token ou un token existant stocké. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui | Personal Access Token (PAT) GitHub utilisé pour authentifier Cloud Build auprès du dépôt GitHub. Requis lorsque enable_cicd_trigger est à true. Pour le générer : GitHub Settings → Developer settings → Personal access tokens → Generate new token (classic). Scopes requis : repo, admin:repo_hook, workflow, read:user, user:email, read:org. Exclusif avec github_app_installation_id. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build, utilisé comme alternative à un Personal Access Token pour l'authentification auprès de GitHub. Pour le trouver : GitHub Settings → Applications → Configure Google Cloud Build → copiez l'ID présent dans l'URL (par ex. .../installations/12345678). Exclusif avec github_token. Préféré pour les dépôts au niveau d'une organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `description`, `substitutions`. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer le pipeline CI/CD des déploiements directs Cloud Build vers un pipeline géré Google Cloud Deploy avec des étapes de promotion définies. Permet une livraison progressive contrôlée avec des approbations optionnelles entre les étapes. Lorsqu'il est activé, Cloud Build crée une release Cloud Deploy déployant automatiquement sur dev ; la promotion vers staging et prod s'effectue via la console Google Cloud ou la commande « gcloud deploy releases promote ». Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Chaque étape crée une cible Cloud Deploy et un service Cloud Run associé. Les noms des étapes deviennent des noms de profil Skaffold et doivent être uniques. Définissez require_approval = true pour imposer une validation manuelle avant la promotion. Utilisé uniquement lorsque enable_cloud_deploy est à true. Pipeline par défaut : dev → staging → prod (la prod requiert une approbation). Exemple : [&#123; name = "dev", require_approval = false, auto_promote = true }, &#123; name = "prod", require_approval = true }]. La suppression d'une étape de la liste supprime la base de données et les buckets associés à cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique l'exige via des attestations. La politique appartient à l'ensemble du projet et se configure dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (sans configuration externe) :

```hcl
enable_binary_authorization = true
```

CI/CD (externe — uniquement si vous disposez d'un dépôt et de vos identifiants) :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$", ignored_files = ["**.md"] }
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le trigger (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_CloudRun`, qui exécute le même code socle ; non réexécuté sur OpenEMR.*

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

Attendez-vous à voir un trigger dont le nom contient votre tenant et le nom de l'application, ainsi qu'un nouveau build (et une nouvelle révision) à chaque push sur la branche.

#### Pour aller plus loin {#explore-further-6}

- **Règles de validation (Guard rails).** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : lorsque le trigger fonctionne, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` ainsi que les services des différentes étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la politique du projet exige des attestations ; ceci se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, y compris pour les retours arrière (rollbacks).
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement pré-construit Cloud Deploy effectue la mise en miroir de son image de la même manière que le chemin direct.
- Le token GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le trigger et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données d'OpenEMR dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils se sont exécutés dans l'ordre avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket pour vos fichiers `.sql` — ce lab utilise le propre bucket `gcs-$SERVICE-data` du module, qu'OpenEMR n'utilise pas.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute le job `$SERVICE-custom-sql`, en exécutant chaque `.sql` sous le chemin dans l'ordre lexicographique. Nécessite un bucket, un chemin et une base de données (vérifications au moment du plan). |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL à exécuter sur la base de données (sans le préfixe gs://). Le compte de service Cloud Run doit disposer d'un accès en lecture à ce bucket. Requis lorsque enable_custom_sql_scripts a la valeur true. (ex. : 'my-sql-scripts-bucket') |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Tous les fichiers .sql trouvés sous ce préfixe sont exécutés dans l'ordre lexicographique. Nommez les scripts avec des préfixes numériques pour contrôler l'ordre d'exécution (ex. : '001_schema.sql', '002_data.sql'). Requis lorsque enable_custom_sql_scripts a la valeur true. (ex. : 'scripts/init/', 'migrations/v2/') |
| `custom_sql_scripts_use_root` | `false` | Oui | `true` s'exécute en tant qu'utilisateur root de l'instance au lieu de l'utilisateur de l'application. |
| `nfs_instance_name` | `""` | **Non** | Cible une VM NFS spécifique au lieu de la découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une VM NFS intégrée (inline) (mode autonome uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**`nfs_instance_name` et `nfs_instance_base_name`** se trouvent dans ce groupe mais n'ont rien à voir avec
le SQL. Si `Services_GCP` est présent, la VM NFS est découverte automatiquement et aucun des deux ne s'applique ;
`nfs_instance_name` épingle une VM spécifique, et `nfs_instance_base_name` nomme une VM intégrée (inline) créée
uniquement lorsqu'aucun serveur NFS n'existe. Modifier l'un ou l'autre sur un déploiement en cours déplace OpenEMR vers un
partage différent (vide) — voir le Lab 11 pour comprendre pourquoi c'est dangereux.

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre échoue clairement :

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id INT AUTO_INCREMENT PRIMARY KEY, note VARCHAR(100));\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n" > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-data/sql/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-data"   # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sql/"
custom_sql_scripts_use_root = false                  # prove the app user has enough privilege
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Crée et exécute le job `$SERVICE-custom-sql` (environ 2 à 3 minutes) ; l'apply échoue si
un script échoue.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur WordPress, la référence MySQL (voir le [lab WordPress](Wordpress_CloudRun.md)), qui exécute le même code de socle sur Cloud SQL for MySQL ; non réexécuté sur OpenEMR.*

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=40 --format="value(textPayload)" | grep -E "Found|Executing|✓|✗|ERROR"
```

Attendez-vous à `Found 2 SQL script(s)`, puis `01-create.sql` avant `02-insert.sql`, chacun suivi de
`✓ Script … executed successfully` (le libellé de l'exécution WordPress).

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-user.sql` avec `CREATE USER IF NOT EXISTS 'labreader'@'%' IDENTIFIED BY '<pw>';` et
  exécutez-le avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan.

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts
  idempotents (`IF NOT EXISTS`).
- Les scripts s'exécutent dans la propre base de données d'OpenEMR. Limitez-vous à vos propres tables ; ne modifiez jamais les tables cliniques ou ACL d'OpenEMR avec du SQL.
- `use_root = true` exécute du SQL arbitraire avec des privilèges globaux à l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; appliquez. Supprimez les fichiers préparés :
`gcloud storage rm "gs://gcs-$SERVICE-data/sql/**"`. Supprimez `lab_order` avec un script ultérieur si vous
souhaitez qu'il disparaisse.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer OpenEMR derrière un équilibreur de charge HTTPS mondial avec un pare-feu d'application web,
> un CDN optionnel et un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · atteindre
OpenEMR sur un nom d'hôte automatique `nip.io` · prouver que les probes XSS et d'injection SQL sont bloqués · activer
le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert globale, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Le module provisionne des certificats SSL gérés par Google pour chaque domaine. Le DNS doit être configuré pour pointer vers l'IP de l'équilibreur de charge avant que les certificats ne puissent être provisionnés. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. (ex. : ['app.example.com', 'www.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global pour mettre en cache les assets statiques et les réponses API sur les serveurs de bordure de Google. Réduit la latence pour les utilisateurs finaux et décharge le trafic du service Cloud Run. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry pour ce déploiement. Sert de filet de sécurité — les images dépassant ce nombre peuvent être supprimées par d'autres politiques de nettoyage, mais ne sont pas supprimées indépendamment. S'applique uniquement au dépôt créé en mode intégré (inline) et est limité aux images de ce déploiement par nom de paquet. Définissez sur 0 pour désactiver la protection de rétention. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Lorsque cette option est activée (true), supprime automatiquement les images de conteneur sans tag (couches orphelines et artefacts de build intermédiaires) du dépôt Artifact Registry créé en mode intégré (inline). N'affecte que les images associées au nom d'application de ce déploiement — les autres images du même dépôt ne sont pas touchées. (ex. : true) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées du dépôt Artifact Registry créé en mode intégré (inline). Les images comprises dans le quota max_images_to_retain sont toujours conservées quel que soit leur âge. N'affecte que les images associées au nom d'application de ce déploiement — les autres images du même dépôt ne sont pas touchées. Définissez sur 0 pour désactiver la suppression basée sur l'âge. (ex. : 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `enable_cloud_armor` | `false` | **Non** | Active une politique de sécurité de pare-feu d'application web (WAF) Cloud Armor placée devant un équilibreur de charge HTTPS global. Fournit une protection contre les menaces du Top 10 OWASP, une atténuation des attaques DDoS et des contrôles de liste blanche/noire d'adresses IP. Lorsqu'elle est activée, configurez application_domains avec vos noms de domaine personnalisés. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées à contourner certaines restrictions réseau pour l'accès administratif. À utiliser pour mettre en liste blanche les plages IP de bureau ou de VPN pour un accès direct au service Cloud Run ou à Cloud SQL. (ex. : ['203.0.113.0/24', '198.51.100.0/24']) |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (politique de sécurité, NEG, service backend, mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert) et à un changement de trafic entrant (ingress) sur le service. L'apply prend
5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre
15 à 60 minutes supplémentaires.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `Odoo_CloudRun`, qui exécute le même code de socle ; non réexécuté sur OpenEMR.*

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# OpenEMR through the load balancer (after the certificate is ACTIVE)
L="https://$LB_HOST/interface/login/login.php"
curl -s -o /dev/null -w "%{http_code}\n" "$L"                                              # 200
curl -s -o /dev/null -w "%{http_code}\n" "$L?q=%3Cscript%3Ealert(1)%3C/script%3E"          # 403
curl -s -o /dev/null -w "%{http_code}\n" "$L?id=1%27%20OR%20%271%27=%271"                  # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$LOGIN_URL"                                      # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE et un bannissement basé sur le taux, et les deux
URL de probe renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `emr.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["emr.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/interface/login/login.php" | grep -i location`.
- Vérifiez les accès au CDN sur un fichier statique : prenez l'URL d'une feuille de style ou d'une image à partir de la source de la page de connexion
  et répétez `curl -sI "https://$LB_HOST/<that-path>" | grep -i -E "age|cache"`.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les probes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la politique ne fonctionne pas.
- Connectez-vous via le nom d'hôte de l'équilibreur de charge une fois que Cloud Armor est activé ; l'URL `run.app` est fermée.
  La connexion via l'équilibreur de charge n'a pas été testée sur OpenEMR.
- Le WAF inspecte également les envois de formulaires (POST). Si des notes cliniques ou des recherches commencent à échouer avec une erreur 403, lisez les
  logs de l'équilibreur de charge (`jsonPayload.enforcedSecurityPolicy`) avant de rejeter la faute sur OpenEMR.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est activé.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

La réversion supprime l'équilibreur de charge, la politique, le certificat et l'IP, et remet le trafic entrant (ingress) à votre
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter des buckets et des points de montage GCS Fuse sans perturber le partage `sites/` d'OpenEMR, et prouver qu'un document patient importé survit à une nouvelle révision.

**Vous allez :** ajouter un bucket et un point de montage GCS Fuse · lire l'emplacement du montage du partage NFS · effectuer un test d'écriture-redémarrage-lecture avec un document de test.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés et des clés KMS ; elles n'ont pas été testées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Commutateur principal pour `storage_buckets`. |
| `storage_buckets` | voir `variables.tf` | **Non** | Liste des buckets GCS à provisionner pour l'application. Chaque entrée définit un bucket avec un suffixe de nom (ajouté au nom du projet et de l'application), une classe de stockage, le versionnage, des règles de cycle de vie et des contrôles d'accès. Utilisé uniquement lorsque create_cloud_storage est défini sur true. Exemple : [&#123; name_suffix = "patient-docs", location = "US", storage_class = "STANDARD", force_destroy = true, versioning_enabled = false, public_access_prevention = "enforced" }]. |
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run en tant que volume persistant partagé. Requis pour qu'OpenEMR conserve le répertoire sites contenant les documents des patients, les fichiers importés et la configuration de l'application entre les redémarrages du conteneur. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | voir `variables.tf` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. OpenEMR utilise ce chemin pour persister le répertoire sites contenant les documents des patients et les données de l'application. Utilisé uniquement lorsque enable_nfs est défini sur true. (par ex., '/var/www/localhost/htdocs/openemr/sites') |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers à l'intérieur du conteneur à l'aide de GCS Fuse. Chaque entrée spécifie le nom du bucket, le chemin de montage dans le conteneur et des options de montage facultatives. Nécessite l'environnement d'exécution gen2. Exemple : [&#123; name = "patient-docs", bucket_name = "my-openemr-docs", mount_path = "/var/www/localhost/htdocs/openemr/sites", readonly = false }]. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée le trousseau de clés / `storage-key` CMEK du projet s'il est absent et accorde au compte de service les droits de chiffrement/déchiffrement sur celui-ci. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé KMS Artifact Registry et l'accorde à l'identité de service du registre. **[Externe]** dans le sens où cela modifie l'état KMS du projet. |

**Ce que contient le partage.** Le partage NFS est monté sur `/var/www/localhost/htdocs/openemr/sites`,
le véritable répertoire de site d'OpenEMR : `default/sqlconf.php` (connexion à la base de données, avec le mot de passe),
`default/config.php` et `default/documents/` (documents de patients importés, journaux, certificats).
Le test du 2026-09-10 a confirmé que le programme d'installation a écrit `sqlconf.php` sur le partage. OpenEMR n'utilise
aucun bucket par défaut ; `gcs_volumes` est vide par défaut.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the extra mount
]
gcs_volumes = [
  # bucket_name empty = derived from storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. La même
liste `gcs_volumes` est également transmise aux jobs d'initialisation d'OpenEMR. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`, qui exécute le même code Socle ; non réexécuté sur OpenEMR.*

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /mnt/gcs-media, the NFS volume at
# /var/www/localhost/htdocs/openemr/sites, and /cloudsql
```

**Écriture-redémarrage-lecture sur le partage.** Dans OpenEMR, créez un patient de test (**Patient → New/Search** [Patient -> Nouveau/Rechercher],
informations fictives), ouvrez **Documents** et importez un petit fichier. Forcez ensuite une nouvelle révision et relisez-le :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Connectez-vous à nouveau, ouvrez les documents du patient et téléchargez le fichier : il doit toujours s'ouvrir, car
il se trouve sous `sites/default/documents/` sur le partage NFS. Cette vérification dans l'interface n'a pas été exécutée dans les enregistrements de test.
(La **Update** [Mise à jour] suivante supprime à nouveau `LAB_RESTART` ; c'est sans danger.)

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- **Ne désactivez jamais `enable_nfs`, ne déplacez jamais `nfs_mount_path` et ne pointez pas le déploiement vers un autre
  serveur NFS.** Sans les éléments `sqlconf.php` d'un site installé, le script de démarrage examine la
  base de données. Si elle contient des tables, le script s'arrête avec `[setup] STOPPED, nothing was changed`, et
  OpenEMR ne démarre pas tant que le partage n'est pas de retour (lu depuis `rad-setup-guard.php`, non testé).
  Rien n'est supprimé, mais le site est indisponible. Un nouveau partage vide produit exactement cet état.
- La suppression d'une entrée de `storage_buckets` (y compris l'élément par défaut `data`) supprime ce bucket et
  son contenu (`force_destroy` est défini sur true par défaut).
- Ne montez pas de bucket sur un chemin situé sous `/var/www/localhost/htdocs/openemr` ; cela masquerait
  les fichiers de l'application.

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media`. Supprimez le patient de test dans OpenEMR si vous souhaitez l'effacer.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver la base de données OpenEMR et ses identifiants, les exposer sous des noms supplémentaires et comprendre comment un mot de passe de base de données modifié parvient à OpenEMR.

**Vous allez :** identifier quelles variables nomment réellement la base de données · ajouter des alias de variables d'environnement et les comparer avec `DB_HOST` · lire l'endroit où OpenEMR conserve réellement son mot de passe de base de données.
**Durée :** 25–30 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"MYSQL_8_0"` | **Non** | Moteur de base de données Cloud SQL à provisionner. OpenEMR prend en charge MySQL. Utilisez 'MYSQL' ou 'MYSQL_8_0' pour des déploiements avec une version épinglée, ou 'NONE' pour ignorer le provisionnement de la base de données. |
| `db_name` | `"openemr"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL MySQL. Injecté dans l'application OpenEMR en tant que configuration du nom de base de données. (par ex., 'openemr', 'openemr_prod') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"openemr"` | Oui | Nom de l'utilisateur de base de données créé pour l'application OpenEMR. Injecté dans l'application en tant que configuration de l'utilisateur de base de données. (par ex., 'openemr', 'openemr_svc') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré (16 à 64). La modifier sur un déploiement en cours d'exécution rompt la connexion à la base de données — voir *Points de vigilance*. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation des mots de passe de base de données utilisant Cloud Run et Eventarc. Lorsqu'il est activé, le mot de passe de la base de données fait l'objet d'une rotation selon la planification définie par secret_rotation_period, et la nouvelle valeur est propagée à l'application via Secret Manager. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation de mot de passe de base de données avant de redémarrer le service Cloud Run pour prendre en compte la nouvelle valeur de secret. Permet à la réplication Secret Manager de se terminer avant que l'application ne se reconnecte. (par ex., 90) |

**D'où viennent les noms.** La base de données et son utilisateur portent tous deux le nom du service
(`$SERVICE`) ; `db_name` et `db_user` (par défaut `openemr`) sont transmis mais ne nomment rien.
`database_type` est `MYSQL_8_0`. Le service reçoit `DB_HOST` en tant que répertoire de sockets Cloud SQL,
que le script de démarrage d'OpenEMR transforme en `localhost` suivi d'un chemin de socket.

**Où OpenEMR conserve son mot de passe.** PHP ne lit pas `DB_PASSWORD` au moment de la requête. Il lit
`sites/default/sqlconf.php` sur le partage NFS, qu'écrit `openemr-install`. Chaque démarrage compare
ce fichier avec les paramètres du module et y écrit l'hôte, l'utilisateur, le mot de passe et la base de données actuels.

#### Étape 1 — Configurer {#step-1--configure-10}

Alias avec des noms qu'OpenEMR ne lit pas, afin qu'ils ne puissent pas modifier son comportement :

```hcl
db_host_env_var_name     = "LAB_DB_HOST"
db_user_env_var_name     = "LAB_DB_USER"
db_name_env_var_name     = "LAB_DB_NAME"
db_port_env_var_name     = "LAB_DB_PORT"
db_password_env_var_name = "LAB_DB_PASSWORD"
```

N'utilisez **pas** `MYSQL_HOST`, `MYSQL_USER`, `MYSQL_PASS` ou `MYSQL_DATABASE` ici : le script de démarrage
d'OpenEMR lit ces variables, et sur Cloud Run, l'alias d'hôte est l'IP privée plutôt que le socket.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update** [Mise à jour]. Ajoute les alias dans une nouvelle révision (~3 minutes).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur WordPress, la référence MySQL (voir le [lab WordPress](Wordpress_CloudRun.md)), qui exécute le même code Socle sur Cloud SQL pour MySQL ; non réexécuté sur OpenEMR.*

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|LAB_DB_"
gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT" | grep "$SERVICE"
gcloud sql users list --instance="$SQL_INSTANCE" --project="$PROJECT" | grep "$SERVICE"
```

Attendez-vous à `DB_HOST = /cloudsql/<project>:<region>:<instance>` mais `LAB_DB_HOST = <private IP>`
(égal à `DB_IP`) ; `LAB_DB_PASSWORD` est une référence secrète. La base de données et l'utilisateur sont `$SERVICE`.

#### Pour aller plus loin {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît et `DB_NAME` reste inchangé.
- **Rotation des mots de passe (lue dans le code, non exécutée sur OpenEMR).**
  `enable_auto_password_rotation = true` crée un job de rotation qui modifie le mot de passe MySQL
  et ajoute une nouvelle version de secret, puis redémarre le service. Chaque démarrage écrit le mot de passe
  actuel dans `sqlconf.php`, de sorte qu'OpenEMR fonctionne avec le nouveau.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` modifie également le mot de passe.** Il écrit un nouveau secret tandis que MySQL et
  l'application en cours d'exécution conservent l'ancien. Ne le modifiez pas sur un déploiement en cours d'exécution.
- **Ne modifiez pas `database_type`.** OpenEMR s'exécute ici sur MySQL.

#### Rétablir {#revert-10}

Remettez les cinq champs `*_env_var_name` à leur valeur `""` (et `db_name` à `"openemr"` si vous
l'avez modifié), puis appliquez.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** lire la chaîne d'installation d'OpenEMR et ajouter votre propre job récurrent sans toucher à cette chaîne.

**Vous allez :** lire l'ordre et le résultat de `nfs-init` → `db-init` → `openemr-install` ; ajouter un job nocturne qui signale la taille du répertoire des documents ; l'exécuter à la demande ; comprendre pourquoi ce lab utilise `cron_jobs` et non `initialization_jobs`.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois pendant ou après le déploiement pour initialiser l'application. Les utilisations courantes incluent la configuration du répertoire NFS, l'installation du schéma de base de données et la configuration initiale d'OpenEMR. Chaque job s'exécute séquentiellement dans l'ordre indiqué, sauf si depends_on_jobs est spécifié. Définissez execute_on_apply = true pour exécuter le job à chaque apply Terraform. Exemple : [&#123; name = "nfs-init", image = "openemr:7.0.4", command = ["/init-nfs.sh"], mount_nfs = true, execute_on_apply = true }]. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. Chaque entrée définit le conteneur du job, le calendrier au format cron, les limites de ressources et les montages de volume NFS ou GCS optionnels. Définissez paused = true pour désactiver un job sans le supprimer. Exemple : [&#123; name = "ehr-backup", schedule = "0 2 * * *", image = "openemr:7.0.4", command = ["/backup.sh"], mount_nfs = true }]. |

**Jobs d'initialisation propres à OpenEMR.** Le module en fournit trois : `nfs-init` (image Cloud SDK Alpine ; prépare le partage `sites/` ; restaure `backup_uri` une fois lorsqu'il est défini), `db-init` (`mysql:8.0-debian` ; crée la base de données et l'utilisateur), et `openemr-install` (l'image OpenEMR avec `K8S=admin`, 2 vCPU / 4 Go / 9 Go de disque éphémère, délai d'attente de 30 minutes), que `depends_on_jobs = ["nfs-init", "db-init"]`. Tous les trois ont `execute_on_apply = true`.

Les jobs que vous placez dans `initialization_jobs` sont **ajoutés** à ces trois-là ; seul un job portant le même nom remplace celui du module. Ne réutilisez jamais le nom `openemr-install` : un nouveau déploiement n'obtiendrait aucun schéma ni aucun administrateur. **Ce lab utilise uniquement `cron_jobs`.**

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
cron_jobs = [{
  name = "docs-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"]
  args = ["du -sh /var/www/localhost/htdocs/openemr/sites/default/documents && ls /var/www/localhost/htdocs/openemr/sites/default"]
  mount_nfs = true, cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
}]
```

Le montage NFS d'un job planifié utilise le même chemin que le service, de sorte que la commande lit `sites/` là où OpenEMR le stocke. Elle lit seulement ; n'écrivez jamais dans le partage depuis votre propre job.

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-docs-size` et son déclencheur scheduler. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_CloudRun`, qui exécute le même code Foundation ; non réexécuté sur OpenEMR.*

```bash
# OpenEMR's chain, in order
for J in nfs-init db-init openemr-install; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done

gcloud scheduler jobs describe "$SERVICE-docs-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-docs-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-docs-size\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"          # the documents size, then config.php, documents, sqlconf.php …
```

Attendu : `openemr-install` s'est terminé après les deux autres, le planificateur est `ENABLED` avec votre expression cron, et l'exécution manuelle journalise la taille du répertoire et son contenu.

#### Pour aller plus loin {#explore-further-11}

- Lisez les logs de `openemr-install` pour suivre la progression du programme d'installation : `gcloud logging read "resource.labels.job_name=\"$SERVICE-openemr-install\"" --project="$PROJECT" --limit=50 --format="value(textPayload)"`.
- Définissez `paused = true` sur l'entrée cron et faites un nouvel apply : le job du planificateur devient `PAUSED`.

#### Points de vigilance {#watch-out-for-11}

- **Ne nommez pas l'un de vos propres jobs `nfs-init`, `db-init` ou `openemr-install`** (voir ci-dessus).
- Les jobs d'initialisation contournent le démarrage normal de l'image ; `openemr-install` ne fonctionne que parce qu'il exécute l'image OpenEMR avec `K8S=admin`, ce qui fait que le script de démarrage s'installe et se termine.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512 Mo ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
cron_jobs = []
```

Le job et son déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire et ajuster les sondes d'OpenEMR, obtenir un test de disponibilité qui vous envoie une alerte, et ajouter votre propre alerte de métrique.

**Vous allez :** inspecter et ajuster les sondes en direct ; créer un test de disponibilité sur la page de connexion ; ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité) · **Prérequis :** `min_instance_count >= 1` (par défaut) pour le test de disponibilité, et `support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe) de Cloud Run, qui détermine quand le conteneur OpenEMR est prêt à recevoir du trafic après son démarrage. Cloud Run ne route pas les requêtes vers l'instance tant que cette sonde n'a pas réussi. OpenEMR utilise une sonde TCP au démarrage pour permettre à la pile Apache/PHP de s'initialiser complètement avant que les contrôles de santé HTTP ne commencent. Exemple : &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 0, timeout_seconds = 5, period_seconds = 10, failure_threshold = 12 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness probe) de Cloud Run, qui vérifie périodiquement si le conteneur OpenEMR en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. Utilise la page de connexion d'OpenEMR comme point de terminaison de santé pour confirmer que l'application PHP et la connexion à la base de données fonctionnent. Exemple : &#123; enabled = true, type = "HTTP", path = "/interface/login/login.php", initial_delay_seconds = 0, timeout_seconds = 10, period_seconds = 30, failure_threshold = 10 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité (uptime check) Google Cloud Monitoring qui envoie périodiquement des requêtes HTTP à l'application OpenEMR à partir de plusieurs emplacements mondiaux. Déclenche une alerte si le point de terminaison devient inaccessible. Les valeurs check_interval et timeout doivent être spécifiées en secondes avec un suffixe 's'. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Politiques d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Quels paramètres de sonde sont modifiables en direct.** `startup_probe` et `liveness_probe` atteignent la révision via la configuration OpenEMR. Les valeurs par défaut : **TCP** au démarrage sur le port 80 (toutes les 10 s, jusqu'à 24 échecs, soit environ quatre minutes) et **HTTP** de vivacité `/interface/login/login.php` (toutes les 30 s, délai d'attente de 10 secondes, 10 échecs). `health_check_config` et `startup_probe_config` (Annexe) ne sont pas utilisés.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
uptime_check_config = { enabled = true, path = "/interface/login/login.php", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "openemr-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/interface/login/login.php"
  initial_delay_seconds = 0, timeout_seconds = 10, period_seconds = 60, failure_threshold = 5
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour** (attention : `uptime_check_config` n'est pas modifiable en toute sécurité). Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre politique d'alerte, et déploie une nouvelle révision pour la modification des sondes. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `Odoo_CloudRun`, qui exécute le même code Foundation ; non réexécuté sur OpenEMR.*

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : une sonde de démarrage `tcpSocket` ; une sonde de vivacité `httpGet` sur `/interface/login/login.php` avec `periodSeconds: 60` ; un test de disponibilité `$SERVICE-uptime-check` sur la page de connexion par rapport à l'hôte du service (ou au nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une politique `$SERVICE-openemr-request-volume`.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et faites un nouvel apply : le test de disponibilité est supprimé — un test effectué sur un service à mise à l'échelle à zéro (scale-to-zero) indique soit qu'il est inactif pendant qu'il dort, soit le maintient éveillé.
- Modifiez `startup_probe_config` et faites un apply : les sondes de la révision ne changent pas — ce qui confirme quels champs sont modifiables en direct.

#### Points de vigilance {#watch-out-for-12}

- Conservez les sondes sur `/interface/login/login.php` ou TCP. `/` génère des redirections et `/healthz` reçoit une réponse du frontal de Cloud Run, de sorte qu'un contrôle externe à cet endroit échoue indéfiniment.
- Ne basculez pas la sonde de démarrage sur HTTP avec un budget trop court : l'installation au démarrage d'OpenEMR s'exécute avant qu'Apache ne réponde.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/interface/login/login.php"
  initial_delay_seconds = 0, timeout_seconds = 10, period_seconds = 30, failure_threshold = 10
}
```

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module indique à l'application concernant Redis, et comment la définition d'un mot de passe modifie ce comportement.

**Vous allez :** lire les variables Redis injectées · changer le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `true` | **Non** | Active Redis comme magasin de sessions OpenEMR. Lorsqu'elle est définie sur true et qu'aucun redis_host n'est fourni, le module utilise par défaut l'IP du serveur NFS comme hôte Redis. Fortement recommandé pour les déploiements en production afin de garantir un traitement cohérent des sessions PHP et d'éviter la perte de sessions lors des redémarrages de conteneurs. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis utilisé par OpenEMR pour le stockage des sessions PHP. Laissez vide pour utiliser par défaut l'IP du serveur NFS lorsque enable_redis est true. Remplacez par un hôte Redis externe tel qu'une instance Memorystore (par ex. '10.0.0.5', 'redis.example.internal'). |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute. Doit correspondre au port configuré sur l'instance Redis. OpenEMR l'utilise pour se connecter au stockage des sessions PHP (par ex. '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification (AUTH) activée, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_CloudRun`, qui exécute le même code de socle ; non réexécuté sur OpenEMR.*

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

Lorsque le Redis partagé du tenant possède un mot de passe, `REDIS_URL` de référence devient à la place une référence de secret,
et la plateforme fournit également à l'application son mot de passe ainsi que sa propre base de données Redis.

**Ce qu'OpenEMR lit.** La configuration OpenEMR ajoute ses propres variables : `ENABLE_REDIS`,
`REDIS_SERVER` (l'IP de la VM NFS lorsque `redis_host` est vide) et `REDIS_PORT`. Au démarrage,
le script bascule la configuration `session.save_handler` de PHP vers Redis sur `REDIS_SERVER:REDIS_PORT`. Le mot de passe est
`REDIS_AUTH` lorsque vous définissez `redis_auth`, sinon celui fourni par la plateforme pour le Redis partagé ; le
journal de démarrage indique `Sessions are kept in Redis at …`. `redis_auth` décrit un serveur Redis qui
vous appartient : configurez-le conjointement avec `redis_host`. `REDIS_PORT = 6380` pointe ici OpenEMR vers un port sur lequel rien n'est
à l'écoute, et les sessions échouent — revenez en arrière rapidement.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a pas d'hôte sur lequel se replier.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit uniquement `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire elle-même l'URL à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Des valeurs erronées entraînent une application incapable de se connecter alors que le déploiement réussit.
- `enable_redis = false` ramène OpenEMR au stockage des sessions dans des fichiers au sein de l'instance ; les connexions existantes sont perdues lors de la prochaine révision.
- Le changement de session PHP s'effectue une seule fois au démarrage du conteneur ; un nouveau paramètre Redis prend effet à la révision suivante.

#### Rétablir {#revert-13}

```hcl
redis_port = "6379"
redis_auth = ""
```

`REDIS_URL` revient et le secret d'authentification est supprimé.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20–30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet niché dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. Lorsqu'elle est vraie, l'accès aux API GCP est restreint aux requêtes provenant de l'intérieur du périmètre VPC-SC configuré, empêchant ainsi l'exfiltration de données. Nécessite un périmètre VPC-SC existant dans le projet. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR pour le niveau d'accès réseau ; vide = découvrir les sous-réseaux du VPC. |
| `vpc_sc_dry_run` | `true` | Oui | Journalise les violations sans bloquer. Conservez `true` jusqu'à ce que les journaux soient propres. |
| `organization_id` | `""` | Oui | ID d'organisation numérique ; requis pour les projets nichés dans des dossiers. |
| `enable_audit_logging` | `false` | **Non** | Active Cloud Audit Logs détaillés pour tous les services GCP pris en charge dans le projet. Capture les événements DATA_READ, DATA_WRITE et ADMIN_READ en plus de l'événement par défaut ADMIN_WRITE. Recommandé pour les environnements sensibles en matière de conformité. Augmente le volume des journaux et les coûts de stockage Cloud Logging associés. |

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

**Update** (~3–5 min). Dans un projet sans organisation, ou niché dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; le déploiement (apply) réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `App_CloudRun`, qui exécute le même code de socle ; non réexécuté sur OpenEMR.*

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **alors même que vous avez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement passé, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-14}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et trouvez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe qu'avec la journalisation d'audit activée.

#### Points de vigilance {#watch-out-for-14}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Avec un paramètre `admin_ip_ranges` vide, VPC-SC est ignoré pour éviter de bloquer les administrateurs hors de la console.

#### Rétablir {#revert-14}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en fonctionnement (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la nouvelle révision saine la plus récente) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les entrées du nombre min/max d'instances et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, et non une modification manuelle via `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le Lab 4.

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancer un job de base de données** lorsque les identifiants et la base de données se désynchronisent (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` sont également réexécutés à chaque **Update**.

6. **Effectuer une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 13).

7. **Ouvrir une session de base de données** à des fins d'inspection ou de maintenance. L'instance partagée utilise généralement uniquement une IP privée, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Attention aux quotas régionaux.** Un service permanent (always-on) monopolise le quota de CPU Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant à comptabiliser `Ready`.

---

## Tâche 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du CPU et de la mémoire. Le module crée des règles d'alerte CPU et mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; vérifiez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et vérifiez que les variables d'environnement et les secrets ont été résolus. Un mauvais `container_port` ou une sonde de santé (startup probe) sur un chemin que l'application ne dessert pas empêche définitivement la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — la page 404 de l'application, la page 404 de Google (`run.invoker` manquant ou chemin géré par le front-end tel que `/healthz`), ou la page 404 de l'ingress (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **200 mais l'application est cassée :** la page de connexion s'affiche avant toute requête de base de données ; connectez-vous, ou lisez les journaux du service pour trouver les erreurs `mysqli`.
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que les jobs d'initialisation sont terminés. `Access denied for user` après une rotation de mot de passe ou un changement de `database_password_length` signifie que l'application s'exécute toujours avec l'ancien mot de passe : déployez une nouvelle révision, qui écrit le mot de passe actuel dans `sqlconf.php`.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Un job personnalisé nommé `db-init` remplace celui du module, et la configuration de la base de données ne s'exécute plus.
- **Service frère inaccessible (`404` de l'intérieur) :** `additional_services` sont purement internes et leur URL injectée est publique — définissez `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 5).
- **L'application a perdu son URL Redis :** définir `redis_auth` retire `REDIS_URL` (Lab 21). OpenEMR n'a pas besoin de `REDIS_URL`.
- **Échec du test de disponibilité sur un service sain :** il sonde `/healthz` via le front-end ; utilisez `/interface/login/login.php` (Lab 14). Aucun test de disponibilité du tout : le service passe à zéro instance.
- **Données manquantes après un redémarrage :** prouvez où l'application écrit avec une opération écriture-redémarrage-lecture (Lab 11) — un point de montage sur le mauvais chemin a l'air sain mais reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur l'IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes-fous se déclenchent avant toute modification (Labs 5, 2, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour le journal du build en échec sous Cloud Build → History.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière (fence) activée, toute identité extérieure à `fence_administrators` est refusée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de CPU Cloud Run régional est épuisé par les services permanents ; réduisez les autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du guide de configuration pour connaître les spécificités de chaque paramètre.

---

## Task 6 — Supprimer (Tear down) [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources gérées par **Services_GCP** (le VPC, le cluster Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 6 | Secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket partent avec le bucket) | supprimer localement |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | supprimer chez votre fournisseur DNS |
| Lab 2 | Un rôle supplémentaire accordé au compte `cloudrun-sa-…` **partagé** | `gcloud projects remove-iam-policy-binding` (illustré au Lab 2) |
| Lab 8 | Attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartenant à l'organisation ; non supprimée |

Si la suppression (destroy) échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur (serverless IP reservations) du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes spécifiques à OpenEMR pour les tâches 3 à 6 {#openemr-specific-notes-for-tasks-36}

- **Erreurs de base de données après un changement de mot de passe.** Chaque démarrage écrit le mot de passe depuis Secret Manager vers `sites/default/sqlconf.php`. Déployez une nouvelle révision pour prendre en compte un mot de passe modifié.
- **« Boots forever » ou la page de connexion ne s'affiche jamais.** Vérifiez `cpu-throttling` sur la révision — il doit s'agir de `false` (Lab 4).
- **Le service ne démarre pas et consigne `[setup] STOPPED, nothing was changed`.** Le script de démarrage a trouvé des données dans la base de données ou sur le partage, mais aucun site installé : `sqlconf.php` est absent ou contient `$config = 0` (Lab 11). Le message indique ce qu'il faut restaurer.
- **`openemr-install` a expiré.** Il dispose de 30 minutes et de 2 vCPU / 4 Go ; lisez son journal (Lab 13) avant de relancer le déploiement.
- **Mot de passe administrateur inconnu.** Il s'agit de la première version de `$ADMIN_SECRET`, à moins que quelqu'un ne l'ait modifié ultérieurement au sein d'OpenEMR.
- **Suppression.** La suppression supprime le service et la base de données de l'application avec le déploiement. Téléchargez d'abord une archive de sauvegarde (Lab 7) si les enregistrements s'avèrent nécessaires par la suite.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. (ex. : « OpenEMR : Déployez un dossier médical électronique (EHR) open-source et une gestion de cabinet médical sur Google Cloud Run avec MySQL 8.0 et un stockage de documents patients basé sur NFS. ») |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. Affichée dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. (ex. : 'https://docs.radmodules.dev/docs/modules/OpenEMR_CloudRun') |
| `module_dependency` | `["Services_GCP"]` | **Non** | Répertorie les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour faire respecter l'ordre de déploiement. Métadonnées uniquement. (ex. : ['Services_GCP']) |
| `requires_services` | voir `variables.tf` | **Non** | Carte explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette carte (et non module_services, qui est une liste lisible par l'homme pour l'interface utilisateur de confirmation de déploiement) pour décider quels bascules create_* de Services_GCP doivent être activées lors de l'approvisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent les noms de variables booléennes de Services_GCP 1:1. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est obtenue par chaque déploiement automatisé ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Répertorie les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. (ex. : ["Cloud Run Gen 2", "Cloud SQL", "MySQL 8.0", "Serveur NFS"]) |
| `credit_cost` | `300` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. (ex. : 100) |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde des crédits avant le déploiement. Si la valeur est vraie, les utilisateurs doivent disposer de crédits suffisants pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai pour qu'il soit répertorié publiquement dans le catalogue ; faux le réserve uniquement aux utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est vraie, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux pour autoriser un déploiement autonome avec des ressources préalables intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module quel que soit le paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir un support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. Remplacez cette valeur par un compte de service propre au projet pour les déploiements en production. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service à usurper (emprunt d'identité) lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir des images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas d'autorisations directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (ex. : 'deployer@my-project.iam.gserviceaccount.com') |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour le verrouillage. Utilisé uniquement lorsque enable_binary_authorization est défini sur vrai et que Services_GCP n'a pas préconfiguré la politique. Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Les révisions plus anciennes dépassant cette limite sont automatiquement supprimées. Les révisions qui desservent activement du trafic ne sont jamais supprimées. Définissez sur 0 pour désactiver le nettoyage. (ex. : 7) Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod) ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). À utiliser pour les sidecars que l'application doit joindre via un protocole autre que HTTP/loopback que la communication de service à service Cloud Run ne peut pas acheminer, par exemple un MongoDB auquel l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (ingress) démarre après chaque sidecar dont le paramètre startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Oui | Services Cloud Run distincts nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal en tant que `<NAME>_URL` (ou `output_env_var_name`). L'entrée (ingress) par défaut est strictement interne. |
| `application_database_name` | `"crappdb"` | Oui | **Inerte.** La base de données porte toujours le nom de `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Oui | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Oui | Nom lisible par l'homme pour l'interface utilisateur de la plateforme et les tableaux de bord. |
| `container_build_config` | voir `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build personnalisé. |
| `container_image` | `""` | Oui | URI d'image pour `prebuilt` (requis dans ce cas — vérification au moment du plan), ou source de mise en miroir. |
| `container_image_source` | `"custom"` | Oui | `custom` compile l'application d'exemple avec Cloud Build ; `prebuilt` déploie `container_image` tel quel. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire (facultatif `cpu_request`, `mem_request`). |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_cloudsql_volume` | `true` | Oui | Monte le socket Cloud SQL. Doit être `false` lorsque `database_type = "NONE"`. |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `health_check_config` | voir `variables.tf` | Oui | Sonde de vivacité ; redémarre le conteneur après `failure_threshold` (3) échecs toutes les `period_seconds` (30). |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'une exécution de job d'initialisation ou de configuration de base de données se termine avant de s'interrompre. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur le produit du temps de tâche du job par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID de secret Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks de post-installation écrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) en cas d'appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche de texte par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) en cas d'appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR de sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'utiliser la découverte. |
| `startup_probe_config` | voir `variables.tf` | Oui | Porte d'entrée (gate) avant qu'une instance ne reçoive du trafic. Champs : `type` (HTTP/TCP), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (10). |

**Non utilisés par ce module, quelles que soient leurs descriptions :** `container_resources` (utilisez `cpu_limit`/`memory_limit`), `health_check_config` et `startup_probe_config` (utilisez `liveness_probe`/`startup_probe`), `enable_cloudsql_volume` (la configuration OpenEMR fixe le socket sur), et `db_name`/`db_user` comme noms (Lab 12).

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajout de destinataires d'alertes et de libellés de coûts, et exécution d'OpenEMR sous son propre compte de service afin qu'aucune autre application ne puisse lire sa base de données ou son mot de passe administrateur |
| Lab 3 — Identité de l'application | Modification du nom d'affichage et de la description de l'application, et consultation de la version d'OpenEMR installée par `application_version` |
| Lab 4 — Exécution et mise à l'échelle | Dimensionnement du processeur et de la mémoire, compréhension de la raison pour laquelle OpenEMR conserve une instance à chaud avec un processeur toujours alloué et au maximum une instance, et répartition du trafic entre les révisions |
| Lab 5 — Ingrédients, VPC et IAP | Contrôle des accès à l'URL `run.app` et ajout de la connexion Google devant la page de connexion d'OpenEMR |
| Lab 6 — Variables d'environnement et secrets | Injection de variables d'environnement en clair et depuis Secret Manager, observation du déplacement automatique d'une variable nommée avec des identifiants vers Secret Manager, et ajout de libellés et d'annotations sur le service |
| Lab 7 — Sauvegarde et maintenance | Modification de la planification de la sauvegarde, exécution d'une sauvegarde à la demande, vérification de la présence de la base de données et du partage `sites/`, et parcours d'une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activation de Binary Authorization et lecture de la politique associée ; parcours (ou exécution) du pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Préparation de scripts SQL ordonnés dans un bucket et exécution de ceux-ci par le module sur la base de données de l'application |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Protection d'OpenEMR par un équilibrage de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Ajout de buckets et d'un point de montage GCS Fuse, et vérification qu'un document patient importé sur le partage `sites/` survit à une nouvelle révision |
| Lab 12 — Back-end de base de données | Localisation de la base de données de l'application et de ses identifiants, ajout d'alias de variables d'environnement, et découverte de la manière dont OpenEMR récupère un mot de passe de base de données modifié |
| Lab 13 — Jobs et tâches planifiées | Lecture de la chaîne d'installation à trois jobs d'OpenEMR et ajout d'un job planifié qui rapporte la taille de son répertoire de documents |
| Lab 14 — Observability et santé | Réglage des sondes d'OpenEMR, création d'un test de disponibilité sur la page de connexion et d'une politique d'alerte personnalisée |
| Lab 21 — Cache Redis | Observation des variables Redis transmises au gestionnaire de session PHP d'OpenEMR et des modifications apportées par `redis_auth` |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activation d'une journalisation d'audit détaillée et tentative d'établissement d'un périmètre VPC-SC, avec vérification de sa création effective |
