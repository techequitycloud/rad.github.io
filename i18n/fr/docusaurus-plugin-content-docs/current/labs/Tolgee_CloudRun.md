---
title: "Tolgee sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Tolgee sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Tolgee_CloudRun.md @ ce7fdd13 sha256:48dc04c631b4 -->

# Tolgee sur Cloud Run — Guide de lab {#tolgee-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Tolgee_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (tâches 1 à 2) environ 30 à 45 minutes, principalement consacrées au build de l'image et
à la migration de schéma du premier démarrage de Tolgee ; chaque lab de fonctionnalité 5 à 45 minutes ; l'ensemble des labs de bout en bout environ
7 à 8 heures.

Tolgee est une plateforme de localisation (i18n) open source : les développeurs poussent des clés de traduction depuis
leur code, les traducteurs les modifient dans un éditeur web, et les applications récupèrent les chaînes traduites via
l'API REST de Tolgee. C'est une application Spring Boot qui conserve toutes ses données — projets, clés,
traductions, utilisateurs — dans **PostgreSQL**, et écrit les fichiers téléversés (avatars, captures d'écran, fichiers d'importation)
dans un répertoire de données sur disque.

Le module **Tolgee on Cloud Run** construit une image légère `FROM tolgee/tolgee:<application_version>`
(par défaut `latest`, ce qui signifie `v3.269.4`) avec Cloud Build — le seul ajout étant un script de démarrage — et l'exécute en tant
que service Cloud Run v2 sur le port **8080** (gen2, 2 vCPU / 4 GiB, CPU toujours alloué, une instance chaude
et jamais plus d'une par défaut). Au démarrage, le script construit la connexion JDBC de Tolgee à partir des variables
de base de données injectées par le socle. Le pilote PostgreSQL de Tolgee ne peut pas utiliser le socket Unix Cloud SQL,
il se connecte donc via l'**IP privée** de l'instance avec `sslmode=require` (`enable_cloudsql_volume
= false`). Tolgee applique ensuite ses propres migrations de schéma (Liquibase) à chaque démarrage ; il n'y a pas
de job de schéma. La base de données et son utilisateur sont créés par le job `db-create` du socle sur
l'instance partagée Services_GCP Cloud SQL **PostgreSQL 15**.

Les fichiers téléversés vont sur le volume **NFS** partagé : le module le monte sur `nfs_mount_path`
(`/data`) et pointe Tolgee vers le même chemin via `TOLGEE_FILE_STORAGE_FS_DATA_PATH`. La
configuration de Tolgee crée également deux secrets — un mot de passe généré de 24 caractères pour l'administrateur initial,
injecté sous la forme `TOLGEE_AUTHENTICATION_INITIAL_PASSWORD`, et un secret de signature JWT de 64 caractères,
injecté sous la forme `TOLGEE_AUTHENTICATION_JWT_SECRET` — et définit le nom d'utilisateur de
l'administrateur via `TOLGEE_AUTHENTICATION_INITIAL_USERNAME`. Tout le reste — réseau, jobs,
sauvegardes, sécurité et surveillance — provient du socle App_CloudRun.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non les fonctionnalités de
traduction de Tolgee. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous
sélectionnez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, incluant la
  première connexion et un fichier téléversé qui survit à une nouvelle révision. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Tolgee avec les valeurs par défaut, se connecter en tant qu'administrateur initial et trouver toutes les ressources créées | 30 à 45 min | Base de référence (une instance toujours active) | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Tolgee sous son propre compte de service au lieu de celui partagé par le tenant | 20 à 25 min | Non | Isolation seule : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage et la description de l'application, épingler `application_version` à un tag Tolgee exact et tracer le build et la révision qu'il produit | 20 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner les vCPU/la mémoire, choisir entre une configuration toujours active et une configuration privilégiant les coûts, et répartir le trafic entre les révisions | 30–40 min | Dépend du choix | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et ajouter une authentification Google en amont de Tolgee | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Transmettre des paramètres supplémentaires à Tolgee et un secret Secret Manager, et voir les valeurs nommées avec des identifiants migrées automatiquement vers Secret Manager | 20 min | Négligeable | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en lancer une à la demande et observer le fonctionnement d'une restauration | 20 min | Faible | Aucun |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de Tolgee | 20–30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS mondial, un WAF et un CDN en amont de Tolgee, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS sous votre contrôle |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Vérifier l'emplacement de stockage des fichiers importés, ajouter un bucket et un point de montage GCS Fuse, et prouver qu'un import survit à une nouvelle révision | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de Tolgee, identifier les champs de base de données sans effet ici, et exécuter une rotation de mot de passe de bout en bout | 30–40 min | Faible | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter une paire de jobs d'initialisation enchaînés et un job planifié qui indique la taille du répertoire d'import | 25 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes de Tolgee, identifier les champs de sonde actifs, et ajouter un test de disponibilité et une alerte personnalisée | 20 min | Petit | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Observer précisément quelles variables Redis le module injecte — sur une application qui ne les utilise pas — et comment `redis_auth` les modifie | 15 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Tolgee depuis la plateforme RAD, vous connecter en tant qu'administrateur initial et localiser chaque ressource provisionnée.
- Expliquer comment Tolgee accède à sa base de données (IP privée sur TLS, et non le socket Cloud SQL) et où résident ses fichiers importés.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Reconnaître les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, l'instance Cloud SQL PostgreSQL, la machine virtuelle du serveur NFS, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL`, `ADMIN_SECRET`, `ADMIN_USER` et `DB_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérification par relecture de l'objet déployé.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Tolgee (Cloud Run)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistante conversationnelle** si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous fournissez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne le possède pas. Elle crée ensuite les deux secrets Tolgee, exécute le job `db-create` du socle (rôle et base de données PostgreSQL), compile l'image légère de Tolgee avec Cloud Build et démarre le service avec le partage NFS monté sur `/data`. Lors de son premier démarrage, Tolgee crée l'intégralité de son schéma, c'est pourquoi la sonde de démarrage (startup) tolère environ huit minutes. Prévoyez **15 à 30 minutes** dans un projet qui dispose déjà de Services_GCP.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~tolgee" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~tolgee-admin-password" --format="value(name.basename())" --limit=1)
   ADMIN_USER=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format=json | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print([x.get('value') for x in e if x['name']=='TOLGEE_AUTHENTICATION_INITIAL_USERNAME'][0])")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" --filter="name~$SERVICE$" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "Admin user: $ADMIN_USER"
   ```

   Les deux secrets Tolgee portent le nom du tenant et de l'application
   (`secret-<tenant><hash>-tolgee-admin-password` et `…-tolgee-jwt-secret`) et non celui du
   service, c'est pourquoi le filtre effectue une correspondance sur `tolgee-admin-password`.

La configuration de référence avec les valeurs par défaut : 2 vCPU / 4 GiB, **CPU toujours alloué** et `min_instance_count = 1`
— une instance s'exécute et est facturée en continu — et au plus une instance (`max_instance_count = 1`) ; gen2 ; trafic
entrant public ; PostgreSQL 15 sur l'IP privée avec TLS ; le partage NFS sur `/data` ; pas de Redis ; aucun
job d'initialisation propre au module (uniquement le job `db-create` du socle) ; trois buckets,
`gcs-$SERVICE-data` (l'entrée `storage_buckets` par défaut), `gcs-$SERVICE-storage` (ajouté par la
configuration de Tolgee) et `gcs-$SERVICE-backups` (celui du socle), aucun d'eux n'étant monté.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Vérifiez que Tolgee est démarré. L'endpoint de santé de Spring Boot répond sans qu'il soit nécessaire de se connecter :

   ```bash
   curl -s "$SERVICE_URL/actuator/health"; echo
   ```

   Attendez-vous à obtenir `{"status":"UP"}` (éventuellement avec plus de détails). Les sondes appellent le même chemin. *Le
   test Cloud Run d'août 2026 a enregistré la configuration
   par défaut comme réussie (PASS).*

2. Vérifiez le câblage du démarrage — la manière dont Tolgee a été configuré pour joindre la base de données et l'endroit où il stocke les fichiers :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; c=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]; \
   print([(m['name'], m['mountPath']) for m in c.get('volumeMounts', [])]); \
   print({e['name']: e.get('value', '<secret>') for e in c['env'] if e['name'].startswith(('DB_','TOLGEE_','SERVER_'))})"
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
     | grep "cloud-entrypoint"
   ```

   Attendu : un volume NFS à `/data` ; `TOLGEE_FILE_STORAGE_FS_DATA_PATH = /data` ;
   `SERVER_PORT = 8080` ; `DB_HOST` et `DB_IP` tous deux sur l'IP privée de Cloud SQL (aucun socket
   n'est monté) ; `DB_PASSWORD`, `TOLGEE_AUTHENTICATION_INITIAL_PASSWORD` et
   `TOLGEE_AUTHENTICATION_JWT_SECRET` en tant que `<secret>`. Le journal de démarrage affiche
   `SPRING_DATASOURCE_URL: private-IP TCP (sslmode=require)`.

3. Connectez-vous. Le nom d'utilisateur de l'administrateur initial est la valeur que vous avez enregistrée dans `ADMIN_USER` ; le
   module y définit une adresse e-mail fixe, désignée dans ce guide par `<your-admin-email>`. Le
   mot de passe se trouve dans Secret Manager :

   ```bash
   echo "$ADMIN_USER"
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous à l'aide de ces deux valeurs. Tolgee crée ce compte
   **uniquement lors de son premier démarrage**, lorsqu'aucun utilisateur n'existe encore ; ensuite, le compte réside dans la
   base de données, de sorte qu'une nouvelle version du secret ne modifie pas le mot de passe. Modifiez-le dans Tolgee
   (paramètres de votre utilisateur) si d'autres personnes peuvent lire le secret. *La campagne de la variante GKE du 27/07/2026
   s'est connectée de cette manière et a atteint le tableau de bord Projects ; non répété sur Cloud Run.*

   Le champ du nom d'utilisateur ne figure pas sur le formulaire de déploiement. Pour utiliser votre propre adresse, définissez
   `TOLGEE_AUTHENTICATION_INITIAL_USERNAME = "<your-admin-email>"` dans `environment_variables`
   (lab 6) **avant le premier apply** — après quoi le compte existe déjà. *Code uniquement.*

4. Prouvez que les imports persistent — la vérification effectuée par l'enregistrement du 08/09/2026. Dans Tolgee, ouvrez les
   paramètres de votre organisation, uploadez une petite image comme avatar et vérifiez qu'elle s'affiche. Forcez ensuite
   une nouvelle révision et rechargez :

   ```bash
   gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --update-env-vars=LAB_RESTART="$(date +%s)"
   ```

   L'avatar s'affiche toujours, car il a été écrit sur `/data` sur le partage NFS plutôt que dans
   le conteneur. Avant le correctif du 08/09/2026, cette séquence exacte transformait l'avatar en erreur 500
   après le redémarrage alors que la base de données pointait toujours vers lui. (Le **Update** suivant supprime
   `LAB_RESTART` ; cela est sans conséquence.) *Mesuré sur ce module dans l'enregistrement du 08/09/2026 : upload 200
   → nouvelle révision → récupération 200.*

Ce que la configuration de référence a provisionné, en un coup d'œil :

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # db-create, db-export, …
gcloud secrets list --project="$PROJECT" --filter="name~tolgee OR name~$SERVICE" --format="value(name.basename())"                 # admin, JWT, DB password
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"                                  # data, storage, backups
gcloud sql databases list --instance="$(gcloud sql instances list --project="$PROJECT" --format='value(name)' --filter="databaseVersion~POSTGRES" | head -1)" \
  --project="$PROJECT" --format="value(name)" | grep "${SERVICE//-/_}"                                                           # Tolgee's database
```

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le rapport de coûts, et exécuter
> Tolgee sous son propre compte de service à moindre privilège au sein d'un projet partagé.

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
resource_labels              = { environment = "lab", team = "i18n" } # lowercase keys/values
dedicated_service_account_id = "tolgee-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: tolgee-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~tolgee-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Tolgee still works under the new identity (secrets, database and NFS reachable)
curl -s "$SERVICE_URL/actuator/health"; echo     # {"status":"UP"}
```

Connectez-vous ensuite à nouveau : la nouvelle identité peut lire les secrets admin et JWT ainsi que le mot de passe de la base de données, sans quoi la révision n'aurait pas démarré.

*Compte de service dédié vérifié sur `Odoo_CloudRun` ; la barrière n'a pas été exercée là-bas (elle nécessite des rôles au niveau de l'organisation) ; non relancé sur Tolgee.*

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret administrateur pour observer l'attribution accordée par secret :
  `gcloud secrets get-iam-policy "$ADMIN_SECRET" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réoriente chaque job et le service ; effectuez
  cette opération lors d'une période creuse. Le vider ramène Tolgee vers le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est lié à l'application) ; le compte partagé ne l'est pas.
- `support_users` sont de véritables attributions IAM sur le projet, et non de simples destinataires d'e-mails. Elles n'accordent
  aucun droit au sein de Tolgee, qui possède ses propres utilisateurs.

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

> **Objectif :** modifier le nom et la version de l'application, et suivre un changement de version
> jusqu'à un nouveau build et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · épingler `application_version` à un tag Tolgee
exact et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 20 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"tolgee"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run et les secrets Secret Manager (par ex. 'tolgee'). |
| `display_name` | `"Tolgee"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'UI de la plateforme (par ex. 'Tolgee'). |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application (par ex. 'Tolgee localization platform on Cloud Run'). |
| `application_version` | `"latest"` | Oui | Version de Tolgee à exécuter, sous forme de tag exact de son image. 'latest' désigne la version testée 'v3.269.4', afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "Tolgee (lab)"                    # free text
description         = "Tolgee localization - lab"       # becomes the Cloud Run service description
application_version = "<an exact tolgee/tolgee tag from Docker Hub>"   # default "latest"
```

**Ce que font les champs Tolgee de ce groupe :**

- `display_name` est le nom affiché dans la plateforme et sur le tableau de bord de surveillance.
- `description` est transmis à la configuration de Tolgee, et le socle l'utilise comme description du service
  Cloud Run.
- `application_version` est le tag de l'image `tolgee/tolgee` amont à partir de laquelle le thin
  Dockerfile du module compile (**FROM** `FROM tolgee/tolgee:<tag>`, passé en tant qu'argument de build
  `TOLGEE_VERSION`). Une nouvelle valeur déclenche un build Cloud Build et une nouvelle révision. Copiez le
  tag exact depuis Docker Hub (la version testée est `v3.269.4`).
- `application_name` (`tolgee`) est la base de chaque nom de ressource — consultez *Attention à*.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update** avec le mode avancé. Un changement de version exécute Cloud Build (quelques minutes) et crée une
nouvelle révision ; au démarrage, Tolgee applique d'éventuelles nouvelles migrations de schéma à sa base de données. La description
met à jour le service en place.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(description,spec.template.spec.containers[0].image)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=300 | grep -i liquibase | tail -5
```

Connectez-vous ensuite : vos projets et l'avatar de la tâche 2 sont toujours là. *Changement de version, build
et nouvelle révision vérifiés sur `App_CloudRun` ;
non relancés sur Tolgee.*

#### Pour aller plus loin {#explore-further-1}

- Avec le `latest` par défaut, l'image est étiquetée avec la version testée, `v3.269.4`, et une
  reconstruction ne fait pas progresser Tolgee. Le condensé (digest) d'image de la révision le confirme :
  `gcloud run revisions describe <revision> --project="$PROJECT" --region="$REGION" --format="value(status.imageDigest)"`.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche pas d'avertissement. Tous deux sont intégrés dans le nom de chaque ressource ; un changement crée un service, une base de données, des buckets et des secrets flambant neufs, tout en rendant les anciens orphelins ou en les détruisant.
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.
- **Un schéma ayant progressé ne peut pas être rétrogradé.** Revenir à un ancien tag Tolgee après une
  mise à niveau n'est pas pris en charge par les migrations Liquibase ; effectuez d'abord une sauvegarde (lab 7).
- Un tag qui n'existe pas fait échouer le build ; le service conserve sa révision précédente.

#### Rétablir {#revert-1}

```hcl
display_name = "Tolgee"
description  = "Tolgee - Open-source localization (i18n) platform"
# keep application_version at the tag you upgraded to
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner le conteneur de Tolgee, comprendre pourquoi il s'exécute en continu par défaut, et
> déterminer à quel moment une configuration privilégiant les coûts est sans risque.

**Vous allez :** redimensionner le CPU/la mémoire · comprendre pourquoi le CPU est toujours alloué et une instance maintenue chaude · basculer sur une configuration privilégiant les coûts et revenir en arrière · répartir le trafic entre révisions · consulter les paramètres de source d'image et de port.
**Durée :** 30–40 min · **Coût :** la valeur par défaut facture déjà une instance 2 vCPU / 4 GiB en continu ; la configuration privilégiant les coûts supprime cela · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `"custom"` | **No** | Détermine la source de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement une image existante, ou 'custom' pour compiler une image modifiée à partir du code source à l'aide de Cloud Build. |
| `container_image` | `""` | Yes | URI complète de l'image de conteneur à déployer. Laissez vide pour utiliser l'image Tolgee par défaut. |
| `cpu_limit` | `"2000m"` | Yes | Limite de processeur allouée à chaque instance de conteneur. (par ex., '2000m') |
| `memory_limit` | `"4Gi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur. Tolgee nécessite au moins 2Gi pour un fonctionnement fiable (par ex., '4Gi'). |
| `cpu_always_allocated` | `true` | Oui | Lorsque défini sur true, le vCPU est alloué en permanence (cpu_idle=false, facturation basée sur les instances). Défini par défaut à TRUE pour Tolgee : les opérations par lot (traduction automatique en masse, imports, suppressions) s'exécutent de manière asynchrone dans des threads d'arrière-plan du processus une fois que la requête déclencheuse a répondu, et la facturation basée sur les requêtes les briderait à un vCPU proche de 0. Basculez à false (+ min_instance_count=0) pour un déploiement purement interactif, axé sur les économies, qui n'exécute pas de gros jobs par lot. |
| `container_resources` | `null` | Yes | Limites de ressources processeur et mémoire allouées à chaque instance de conteneur. cpu_limit est spécifié en millicores (par ex., '2000m'). memory_limit est spécifié en Mo ou Go (par ex., '4Gi'). Lorsqu'il est défini, remplace cpu_limit et memory_limit. |
| `min_instance_count` | `1` | Yes | Nombre minimal d'instances de conteneur Cloud Run à garder en cours d'exécution. Tolgee a par défaut 1 pour que les opérations par lot asynchrones (traduction automatique en masse, importations) continuent de s'exécuter entre les requêtes ; la mise à l'échelle à zéro (0) est sûre pour un déploiement purement interactif. |
| `max_instance_count` | `1` | Yes | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Sert de plafond de coûts. Doit être >= min_instance_count. Par défaut 1 : sans Redis partagé, chaque conteneur conserve son propre état de job par lot ; par conséquent, avec plusieurs instances, un job par lot peut se bloquer ou s'exécuter deux fois. N'augmentez cette valeur que si vous l'acceptez (par ex., 1). |
| `container_port` | `8080` | Yes | Port TCP sur lequel Tolgee (Spring Boot) écoute à l'intérieur du conteneur. Par défaut : 8080. |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez « gen2 » (recommandé). |
| `timeout_seconds` | `300` | Yes | Durée maximale d'une requête en secondes avant que Cloud Run ne renvoie une erreur 504. (par ex., 300) |
| `enable_cloudsql_volume` | `false` | Yes | Injecte un sidecar Cloud SQL Auth Proxy pour les connexions sécurisées via socket Unix à PostgreSQL. Défini par défaut à FALSE pour Tolgee : le pilote JDBC PostgreSQL fourni ne peut pas utiliser de socket Unix, donc sur Cloud Run, le point d'entrée se connecte via l'IP privée Cloud SQL (TCP, sslmode=require). Conserver cette valeur à false évite le chemin de socket. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées à la ressource de service Cloud Run. |
| `enable_image_mirroring` | `true` | Yes | Met en miroir l'image du conteneur dans Artifact Registry avant le déploiement. Toujours vrai pour Tolgee (image Docker Hub). |
| `traffic_split` | `[]` | Yes | Allocation du trafic entre les réplicas Cloud Run pour les déploiements canaris. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. (par ex., 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers pour le socket Unix Cloud SQL Auth Proxy. (par ex., '/cloudsql') |

**Pourquoi les valeurs par défaut sont ainsi configurées.** Tolgee exécute ses jobs par lot (traduction automatique en masse, importations, suppressions) dans des threads d'arrière-plan **après** le retour de la requête qui les a déclenchés. Avec un CPU basé sur les requêtes (`cpu_always_allocated = false`), Cloud Run réduit le CPU à presque rien entre les requêtes, et avec `min_instance_count = 0`, l'instance peut être complètement supprimée, ce qui ralentit considérablement ces opérations ou les stoppe. Le module configure donc par défaut le CPU toujours alloué et une instance chaude. Pour un déploiement purement interactif qui n'exécute jamais de gros jobs par lot, `cpu_always_allocated = false` avec `min_instance_count = 0` est le choix axé sur les coûts. *Ni la limitation du CPU ni la configuration axée sur les coûts n'ont été mesurées sur Tolgee.*

**Plus d'une instance.** `max_instance_count` a pour valeur par défaut 1, de sorte que Cloud Run exécute une seule instance. Les fichiers importés se trouvent sur le volume NFS partagé et toutes les données sont dans PostgreSQL, de sorte que les instances partageraient cet état. Cependant, ce module exécute Tolgee sans Redis partagé, chaque instance conserve donc son propre état de job par lot. Avec plus d'une instance, un job par lot peut se bloquer ou s'exécuter deux fois. Vous pouvez augmenter `max_instance_count` si vous l'acceptez ; cela n'a pas été testé.

**Les champs d'image et de port.**

- `container_image_source = "custom"` compile le Dockerfile léger du module (Cloud Build). Ne définissez pas `"prebuilt"` : l'image `tolgee/tolgee` standard n'a pas le script de démarrage, Tolgee ne recevrait donc pas sa connexion à la base de données. *Non testé.*
- `container_image` est laissé vide ; le build utilise `tolgee/tolgee:<application_version>` comme base.
- `container_port = 8080` correspond à `SERVER_PORT = 8080`, défini dans la configuration de Tolgee. Modifiez les deux en même temps ou aucun des deux. Ne définissez jamais `PORT` — Cloud Run le réserve.
- `container_resources`, lorsqu'il est défini, remplace `cpu_limit`/`memory_limit`. Tolgee a besoin d'au moins 2 GiB de mémoire.
- `enable_cloudsql_volume` reste `false` : le pilote JDBC de Tolgee ne peut pas utiliser le socket. Le définir à `true` monte le socket, et le script de démarrage revient de toute façon à l'IP privée. `cloudsql_volume_mount_path` n'a donc aucun effet.
- `container_protocol = "http1"` ; Tolgee sert du HTTP/1.1.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"
memory_limit         = "4Gi"
cpu_always_allocated = false       # cost-first: CPU only while a request is served
min_instance_count   = 0           # scale to zero after ~15 idle minutes
max_instance_count   = 1           # the default: one instance
timeout_seconds      = 600         # large imports
service_labels       = { tier = "i18n" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et **d'une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Résultat attendu : `minScale` absent ou `'0'`, `maxScale: '1'`, `cpu-throttling: 'true'` (basé sur les requêtes), `timeoutSeconds: 600`, ainsi que votre libellé et votre annotation. Patientez 20 minutes sans trafic et chronométrez une requête : la première subit un démarrage à froid, ce qui est long pour une application Spring Boot.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/actuator/health"
```

*Vérifié sur `App_CloudRun` ; non réexécuté sur Tolgee.*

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

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"` ; chaque tag obtient sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une entrée REVISION sans `revision`, font échouer le plan. Les deux révisions s'exécutent sur la **même** base de données, ne répartissez donc pas le trafic sur un changement de version dont les migrations ne peuvent pas être lues par l'ancienne révision.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `memory_limit` en deçà de 2 GiB n'est pas recommandé pour Tolgee.
- `execution_environment = "gen1"` est refusé lors de la planification lorsque NFS est activé ; conservez `gen2`.
- `min_instance_count = 0` supprime le test de disponibilité (Lab 14) — un test ciblant un service à mise à l'échelle à zéro (scale-to-zero) n'est pas créé.
- Sous un CPU basé sur les requêtes, lancez une importation importante ou un job de traduction automatique uniquement avec l'onglet du navigateur ouvert, et vérifiez qu'il est terminé.

#### Rétablir {#revert-2}

```hcl
cpu_always_allocated = true
min_instance_count   = 1
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Le retour arrière (rollback) crée une révision supplémentaire et restaure la valeur par défaut de disponibilité continue.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` de Tolgee et exiger une connexion Google avant d'atteindre la page de connexion de Tolgee.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) l'IAP et voir les barrières de sécurité (guardrails) au moment du plan.
**Temps :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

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

Mise à jour sur place, environ 2 minutes. Aucun changement de base de données ou de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/actuator/health" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/actuator/health` répond à `UP`. *Vérifié sur `App_CloudRun` ; non réexécuté sur Tolgee.*

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifier : un `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/actuator/health"` non authentifié
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de Tolgee.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme demandeur et aucun `allUsers`.
- **Filets de sécurité, sans marque :** configurez `enable_iap = true` sans aucun utilisateur ou dans un projet sans écran de consentement. Le plan échoue avant que quoi que ce soit ne soit modifié. C'est délibéré : l'activation d'IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Tolgee accessible par personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Tolgee (fournisseurs de traduction automatique, e-mail) via Cloud NAT. Vérifiez que le service répond toujours à `UP`.

#### Points de vigilance {#watch-out-for-3}

- Les trois 404 se ressemblent mais ont des significations différentes : `404 Page not found` = entrée interne ; la page `Error 404 (Not Found)!!1` de Google = permission d'invocation manquante ; la réponse propre de Tolgee = chemin erroné.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- L'IAP couvre également l'API REST de Tolgee. Les SDK et la CLI utilisés par les applications pour récupérer les traductions avec une clé d'API Tolgee ne peuvent pas contourner l'IAP, cette solution ne convient donc qu'à un déploiement utilisé via le navigateur.
- L'IAP ajoute une connexion Google en amont de Tolgee ; Tolgee demande toujours sa propre connexion en aval.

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

> **Objectif :** transmettre en toute sécurité la configuration et les identifiants à Tolgee, et veiller à ce que le module protège les valeurs sensibles contre l'affichage en clair.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion automatique d'une variable au nom d'identifiant en secret.
**Temps :** 20 min · **Coût :** négligeable (un ou deux secrets) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en clair injectées dans la révision Cloud Run. À utiliser pour la configuration Tolgee non sensible (par ex., &#123; TOLGEE_FRONT_END_URL = "https://tolgee.example.com" }). |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `explicit_secret_values` | `{}` | Yes | Valeurs sensibles brutes écrites directement dans Secret Manager lors du déploiement. À utiliser lorsque la valeur du secret est connue au moment du plan et doit être injectée sans référencer un secret existant. Toutes les valeurs sont traitées comme sensibles. (ex. : &#123; MY_API_KEY = "secret-value" }) |
| `secret_propagation_delay` | `30` | Yes | Secondes à attendre après la création d'un secret avant de continuer. (ex. : 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets dans Secret Manager. (ex. : '2592000s' pour 30 jours) |

Tolgee est configuré via des variables d'environnement de style Spring (`TOLGEE_…`, `SPRING_…`). C'est donc dans ce groupe que vous définissez ses options — par exemple le serveur de messagerie sortant (`TOLGEE_SMTP_HOST` et associés) ou la clé d'un fournisseur de traduction automatique. Vos valeurs sont fusionnées **après** celles du module, elles ont donc la priorité : ne surchargez pas `TOLGEE_FILE_STORAGE_FS_DATA_PATH`, `SERVER_PORT`, `TOLGEE_POSTGRES_AUTOSTART_ENABLED` ou les valeurs `SPRING_DATASOURCE_*` sauf si c'est intentionnel.

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que vous allez référencer (épinglé à votre région, ce qui est requis pour les projets gérés par RAD) :

```bash
printf 'lab-secret-value' | gcloud secrets create tolgee-lab-marker --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  TZ                = "UTC"
  TOLGEE_LAB_MARKER = "group-6"
  SMTP_PASSWORD     = "not-a-real-password"   # credential-named: will be moved to Secret Manager
}
secret_environment_variables            = { TOLGEE_LAB_SECRET = "tolgee-lab-marker" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Attendez-vous à la création d'un nouveau secret (pour `SMTP_PASSWORD`), à l'attribution de rôles IAM sur les secrets et à une nouvelle révision. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (TZ|TOLGEE_LAB_MARKER|TOLGEE_LAB_SECRET|SMTP_PASSWORD)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-smtp-password"
```

Attendu : `TZ` et `TOLGEE_LAB_MARKER` comportent des lignes `value:` en clair ; `TOLGEE_LAB_SECRET` et `SMTP_PASSWORD` comportent des blocs `secretKeyRef` (pas de texte en clair) ; un secret nommé `secret-$SERVICE-env-smtp-password-...` existe. *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Tolgee.*

#### Pour aller plus loin {#explore-further-4}

- Définissez `protect_sensitive_environment_variables = false` et relancez apply : `SMTP_PASSWORD` s'affiche
  désormais en texte clair pour toute personne ayant un accès en lecture au service — c'est la raison pour laquelle la valeur par défaut est `true`.
- Référencez un secret qui n'existe pas : le plan affiche un avertissement le mentionnant (il n'échoue pas),
  et la révision échoue ensuite à démarrer car le secret ne peut pas être résolu.

#### Points de vigilance {#watch-out-for-4}

- Les secrets sont lus au démarrage d'une instance. L'ajout d'une nouvelle version d'un secret référencé n'est pris en compte par Tolgee qu'à la révision suivante ou au redémarrage de l'instance.
- Dans un projet géré par RAD, les secrets doivent être épinglés à la région de déploiement ; un secret avec réplication automatique (globale) est refusé par la politique d'emplacement.
- `explicit_secret_values` écrit les valeurs brutes dans Secret Manager au moment du déploiement ; elles figurent également dans l'état Terraform du déploiement.
- `secret_rotation_period` planifie uniquement une notification ; rien n'est pivoté. Le mot de passe administrateur et le secret JWT ne sont jamais pivotés par le module ; pivoter manuellement le secret JWT déconnecterait tous les utilisateurs.

#### Rétablir {#revert-4}

```hcl
environment_variables                   = {}
secret_environment_variables            = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

Supprimez ensuite le secret que vous avez créé : `gcloud secrets delete tolgee-lab-marker --project="$PROJECT" --quiet`.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes de base de données, en effectuer une à la demande et savoir comment en restaurer une.

**Vous allez :** modifier le calendrier de sauvegarde et la rétention · exécuter une sauvegarde à la demande et trouver le fichier · voir comment fonctionne une restauration.
**Temps :** 20 min · **Coût :** faible (stockage bucket) · **Prérequis / configuration externe :** aucun. Une restauration (étape 4) nécessite un second déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour la sauvegarde automatisée de la base de données. (ex. : '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (ex. : 7) |
| `enable_backup_import` | `false` | **Non** | Exécute le job `$SERVICE-backup-import` pendant l'apply, en restaurant `backup_file` dans une base de données **vide**. Il refuse une base de données qui contient déjà des tables. |
| `backup_source` | `"gcs"` | **Non** | Source pour l'import de la sauvegarde : 'gcs' ou 'gdrive'. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à importer. Pour une source GCS, indiquez le nom du fichier dans le bucket de sauvegardes (ex. : 'backup.sql'). Pour une source Google Drive, indiquez l'ID du fichier. Utilisé uniquement lorsque enable_backup_import est défini sur true. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. (ex. : 'sql', 'gz') |

Le module socle exporte la base de données PostgreSQL de Tolgee et les fichiers du partage NFS vers `gs://gcs-$SERVICE-backups/backups/` sur `backup_schedule`. Tolgee ne fournit **aucun exemple de dump** (il n'y a pas de `backup.sql` dans ses scripts), une restauration nécessite donc un fichier de sauvegarde que vous placez vous-même dans le bucket de sauvegardes.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Met à jour le planificateur et le paramètre de rétention du job de sauvegarde (~2 min). Pas de nouvelle révision.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
# Schedule and retention
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --format="table(name,schedule)" | grep "$SERVICE"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"
```

Attendez-vous à trouver votre planification sur le déclencheur de sauvegarde, une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : à partir de sa prochaine exécution, il supprime les archives dans `backups/` plus anciennes que cette durée et conserve les trois plus récentes), ainsi qu'un nouveau fichier de dump dans le bucket. *Planification et rétention vérifiées sur `Odoo_CloudRun` ; export vérifié sur `App_CloudRun` ; non réexécuté sur Tolgee.*

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde effectuée par ce module contient la base de données (projets, clés, traductions, utilisateurs) **ainsi que** les fichiers importés sur le disque partagé (avatars, captures d'écran). Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site contenant déjà des données, l'importation s'arrête et ne modifie rien. Restaurez donc dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un second déploiement avec **un autre `application_name`**, le `application_version` de l'ancien site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais ne démarre pas Tolgee. Avec une version plus récente, Liquibase met à jour l'ancien schéma au démarrage ; la sauvegarde d'une version plus récente n'est pas compatible avec une version plus ancienne.
3. Copiez le fichier d'un bucket à l'autre. `<NEW_SERVICE>` est le nom de service du nouveau
   déploiement :
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-backup-import` restaure la sauvegarde avant le démarrage de Tolgee :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l'**ancien** site, et ouvrez un projet et une capture d'écran. Les mots de passe de l'ancien site s'appliquent, de même que celui de l'administrateur ; le mot de passe du secret du nouveau site ne s'applique pas.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

*Ces étapes sont lues à partir du code ; la restauration n'a pas été exécutée sur Tolgee.*

#### Pour aller plus loin {#explore-further-5}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et répertoriez son contenu (`tar tzf <file>`) : `database.sql`, ainsi que les fichiers importés sous `nfs_files/`.

#### Points de vigilance {#watch-out-for-5}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- `backup_file` est un nom de fichier, et non un URI. Un nom incorrect fait échouer le job d'importation, ainsi que l'apply.
- Un dump provenant d'une version plus récente de Tolgee restauré sous une image plus ancienne ne correspondra pas à son schéma.

#### Rétablir {#revert-5}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service · observer une vérification au moment du plan (plan-time guard) sur les bascules de Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** aucun (les stages de Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub sous votre contrôle et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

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

Binary Authorization (pas de configuration externe) :

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est déclaré sur ce module (groupe 0) mais **non transmis** par
`Tolgee_CloudRun/main.tf`, ce qui fait que la valeur par défaut du socle (`ALWAYS_ALLOW`) s'applique peu importe ce que vous définissez ;
Binary Authorization est enregistré sur le service mais rien n'est bloqué.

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
# Binary Authorization is set on the service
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

Attendez-vous à un déclencheur (trigger) dont le nom contient votre tenant et le nom de votre application. *Binary Authorization vérifié sur `App_CloudRun` ; le pipeline GitHub relève d'une configuration externe et ne fait pas partie de cet enregistrement.*

Le déclencheur (trigger) compile le Dockerfile dans **votre** dépôt. Pour que Tolgee continue de fonctionner, ce Dockerfile
doit reproduire le wrapper léger du module — `FROM tolgee/tolgee:<tag>` plus le script de démarrage
qui établit la connexion à la base de données — sans quoi Tolgee démarrera sans base de données.

#### Pour aller plus loin {#explore-further-6}

- **Garde-fous.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- Cloud Deploy constitue un **second chemin de code** : chaque stage possède son propre service, sa propre base de données et ses propres jobs. La présence d'un répertoire NFS dédié sur Tolgee pour chaque stage n'a pas été testée ; vérifiez les volumes des services de stage avant de vous fier aux imports dans un stage.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de Tolgee dans le cadre d'un déploiement.

**Vous allez :** stocker deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils se sont exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20–30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql` — ce lab utilise le bucket `gcs-$SERVICE-storage` du module, que possède chaque déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts dont le second dépend du premier, de sorte qu'un ordre incorrect échouerait bruyamment.
Utilisez un nom de table qui vous est propre — ne touchez jamais aux tables de Tolgee, dont le schéma est géré par les migrations de Tolgee :

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-storage/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-storage"   # paste the real bucket name ($SERVICE expanded)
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

Attendez-vous à `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`. *Ordre vérifié sur `App_CloudRun` et le job sur `Odoo_CloudRun` ; non réexécuté sur Tolgee.*

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-ext.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et relancez avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait rien silencieusement).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec les privilèges globaux de l'instance sur une instance **partagée**.
- N'initialisez pas (seed) et ne modifiez pas les tables propres de Tolgee de cette manière ; utilisez plutôt l'interface utilisateur, l'API ou l'import de Tolgee.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites apply. Supprimez les fichiers stockés : `gcloud storage rm "gs://gcs-$SERVICE-storage/sqlscripts/**"`. La table `lab_order` reste dans la base de données ; supprimez-la avec un script ultérieur si vous le souhaitez.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Tolgee derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application Web,
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · atteindre
Tolgee sur un nom d'hôte `nip.io` automatique · prouver que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Durée :** 30–45 min (l'obtention du certificat prend le plus clair du temps) · **Coût :** oui — une règle de transmission globale (forwarding rule), une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration
externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS sous votre contrôle.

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

# Tolgee through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/actuator/health"              # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/actuator/health"              # 404
```

Résultat attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` vaut `True`, les règles
incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un bannissement basé sur le taux (rate-based ban), et les deux
URL de sonde renvoient **403**. *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Tolgee.*

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `tolgee.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["tolgee.<your-domain>"]`. Suivez l'état du certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le protocole HTTP sur le port 80 redirige vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Pointez votre navigateur, vos SDK et votre CLI vers le nom d'hôte de l'équilibreur de charge une fois que Cloud Armor est actif ; l'URL
  `run.app` est fermée.
- Les règles OWASP inspectent le corps des requêtes. Le texte de traduction étant de forme libre, une traduction
  qui ressemble à un script ou à du SQL peut déclencher une règle et se voir refusée avec une erreur 403 ; consultez le journal des requêtes de l'équilibreur de charge pour identifier la règle qui s'est déclenchée. *Non testé sur Tolgee.*
- Le module ne définit aucune politique de cache CDN propre ; les valeurs par défaut de Cloud CDN décident donc de ce qui est mis en cache.
  Vérifiez les en-têtes de réponse avant de vous fier au CDN pour une application authentifiée.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- `image_retention_days`, `max_images_to_retain` et `delete_untagged_images` ne peuvent pas nettoyer
  l'Artifact Registry partagé que Services_GCP possède (voir le tableau).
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

> **Objectif :** lire l'emplacement où Tolgee stocke les fichiers importés, ajouter un bucket et un point de montage
> GCS Fuse, et prouver qu'un fichier importé survit à une nouvelle révision.

**Vous allez :** lire le montage NFS et le chemin de données de Tolgee depuis la révision · ajouter un bucket et un
montage en lecture seule · effectuer une séquence écriture → nouvelle révision → relecture.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK
créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Liste des buckets GCS à provisionner pour l'application. |
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) pour le stockage des pièces jointes Tolgee. |
| `nfs_mount_path` | `"/data"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Tolgee est pointé vers ce même chemin via TOLGEE_FILE_STORAGE_FS_DATA_PATH, afin que les avatars et captures d'écran importés atterrissent sur le volume partagé plutôt que sur la couche éphémère du conteneur. Par défaut à /data, le volume autour duquel l'image en amont tolgee/tolgee est construite. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés CMEK KMS et active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK sur le dépôt Artifact Registry. |

**Comment Tolgee utilise ce groupe.** Les fichiers importés vont sur le partage NFS : `enable_nfs = true` monte le
serveur NFS de Services_GCP à `nfs_mount_path` (`/data`), et la configuration de Tolgee définit
`TOLGEE_FILE_STORAGE_FS_DATA_PATH` à partir de la **même** variable, de sorte que les deux ne peuvent pas diverger. Si
vous modifiez `nfs_mount_path`, les deux évoluent ensemble. Chaque déploiement obtient son propre répertoire sur le
partage (`/share/<service>`), de sorte que les locataires voisins ne peuvent pas voir les fichiers des autres. Les buckets sont une question distincte : le bucket par défaut
`data` et le bucket de la configuration de Tolgee `storage` sont créés mais **non montés** —
Tolgee n'y écrit rien à moins que vous n'en montiez un ou que vous ne configuriez le stockage compatible S3 propre à Tolgee.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "lab-files", versioning_enabled = true },   # a new bucket
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "lab-files"
  { name = "lab-files", bucket_name = "", mount_path = "/mnt/lab-files", readonly = true },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-lab-files` et une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|readOnly|server:|path:"
# expect the NFS volume at /data and gcs-<SERVICE>-lab-files at /mnt/lab-files
```

**Écriture → nouvelle révision → relecture.** Importez un nouvel avatar d'organisation (Tâche 2, étape 4). La
mise à jour que vous venez d'appliquer a créé une nouvelle révision ; rechargez et l'avatar s'affiche toujours.

*Montages GCS Fuse vérifiés sur `Odoo_CloudRun` ;
un import survécuant à une nouvelle révision sur Tolgee a été mesuré dans l'enregistrement du 2026-09-08.*

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.
- Le lab 13 ajoute un job planifié qui liste `/data` sur le partage, ce qui vous permet de voir les fichiers
  sans shell dans le conteneur.

#### Points de vigilance {#watch-out-for-9}

- **Ne désactivez pas `enable_nfs`.** Tolgee continuerait d'écrire sur `/data`, qui serait alors le
  disque propre du conteneur : les imports fonctionneraent jusqu'au redémarrage suivant puis renverraient une erreur 500, tandis que
  leurs lignes en base de données survivraient — l'échec que l'enregistrement du 2026-09-08 a mesuré avant le correctif.
- `nfs_mount_path` choisit uniquement l'endroit où le même partage apparaît à l'intérieur du conteneur, et le chemin de données de Tolgee
  suit ce choix, de sorte que le déplacer devrait maintenir les fichiers existants visibles. *Non testé ; il n'y a aucune
  raison de le modifier.*
- Supprimer une entrée de `storage_buckets` (y compris le `data` par défaut) supprime ce bucket et
  son contenu (`force_destroy` est défini à true par défaut). Le bucket `storage` est ajouté par le module et
  n'est pas affecté.
- Ne montez pas de volume GCS sur `/data` ; cela entrerait en collision avec le montage NFS.

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data" }]   # DELETES gs://gcs-<SERVICE>-lab-files and its objects
gcs_volumes     = []
```

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver la base de données et les identifiants de Tolgee, comprendre quels champs de ce groupe
> ne font rien sur ce module, et pivoter le mot de passe de la base de données de bout en bout.

**Vous allez :** lire le nom de la base de données, l'utilisateur et le mot de passe · voir pourquoi `db_name`, `db_user` et
`database_type` ne modifient rien · activer la rotation automatique du mot de passe et l'exécuter.
**Temps :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de dispatch) ·
**Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. Tolgee nécessite PostgreSQL. (par ex., 'POSTGRES_15') |
| `db_name` | `"tolgee"` | Oui | Nom de la base de données PostgreSQL pour Tolgee. (par ex., 'tolgee') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"tolgee"` | Oui | Nom d'utilisateur de la base de données PostgreSQL pour Tolgee. (par ex., 'tolgee') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré aléatoirement pour l'utilisateur de la base de données. Plage valide : 16-64. (par ex., 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe avant de redémarrer le service Cloud Run. (par ex., 90) |

**Quels champs sont actifs.**

- **`db_name` et `db_user` sont INERTES.** Leurs descriptions nomment la base de données `tolgee`, mais le
  socle nomme la base de données et son utilisateur d'après le service (`$SERVICE` avec `-` remplacé par
  `_`) et les injecte comme `DB_NAME` et `DB_USER`. Modifier l'un ou l'autre champ ne change rien.
- **`database_type` est INERTE** pour le moteur : la configuration de Tolgee fixe PostgreSQL 15. Le
  champ est lu uniquement par les vérifications au moment du plan — le module refuse les valeurs MySQL —, alors laissez-le à
  `POSTGRES_15`.
- `database_password_length`, `enable_auto_password_rotation` et `rotation_propagation_delay_sec`
  sont actifs.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Environ 15 à 20 nouvelles ressources : le job de rotation et son compte de service, un service de dispatch à mise à l'échelle à zéro
(`$SERVICE-rot-dispatch`), un déclencheur Eventarc et le câblage Pub/Sub. Environ 5
minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
# The database identity Tolgee uses
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "name: DB_(NAME|USER|HOST|IP|PORT)"

# Rotate now instead of waiting for the schedule
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s "$SERVICE_URL/actuator/health"; echo
```

Attendu : `DB_NAME` et `DB_USER` sont le nom du service avec des underscores, et non `tolgee` ; `DB_PORT =
5432` ; après la rotation, une nouvelle version `ENABLED` avec la précédente `DISABLED` ; et après le
délai de propagation, le service redémarre et `/actuator/health` est de nouveau `UP` (sa vérification
de base de données utilise le nouveau mot de passe). Connectez-vous une fois de plus pour vous en assurer. *Rotation réelle suivie d'une nouvelle révision
avec zéro échec d'authentification vérifiée sur `Odoo_CloudRun` ; non réexécuté sur Tolgee.*

#### Pour aller plus loin {#explore-further-10}

- Pour voir les données, ouvrez **Cloud SQL → votre instance → Cloud SQL Studio**, connectez-vous à la base de données
  `${SERVICE//-/_}` en tant qu'utilisateur du même nom avec
  `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`, et listez
  les tables de Tolgee (`\dt` n'y est pas disponible ; interrogez `information_schema.tables`).

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager et détruit l'ancienne version alors que la base de données conserve l'ancien mot de passe. Pour corriger ce problème, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- Tolgee lit le mot de passe une seule fois, au démarrage ; une instance en cours d'exécution conserve ses connexions ouvertes
  jusqu'à ce que le service redémarre, ce que le flux de rotation fait après `rotation_propagation_delay_sec`.
- Lors du diagnostic d'un échec de connexion, une ligne `pg_hba.conf … no encryption` sous `password authentication failed` est une nouvelle tentative sans SSL d'un client, et non une erreur TLS — corrigez l'identifiant.

#### Rétablir {#revert-10}

```hcl
enable_auto_password_rotation  = false
rotation_propagation_delay_sec = 90
```

Le job de rotation, le dispatcher, le déclencheur et le compte de service du rotateur sont supprimés ; la base de données conserve le
mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs uniques et récurrents autour de Tolgee.

**Vous allez :** ajouter une paire enchaînée de jobs d'initialisation · ajouter un job nocturne qui indique la taille du répertoire de téléchargement sur le partage NFS · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés lors du déploiement pour initialiser Tolgee. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées périodiques pour la maintenance de Tolgee. |

Tolgee n'a **pas de job d'initialisation par défaut** propre — la base de données est créée par le job `db-create` du socle, et Tolgee crée son schéma lui-même —, donc `initialization_jobs` vous appartient entièrement. (Le dossier de scripts du module contient toujours un `db-init.sh` qu'aucun job n'utilise.) Les champs que vous omettez dans un job obtiennent des valeurs par défaut : 1 vCPU / 512 Mo, une nouvelle tentative et `execute_on_apply = false`.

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
  name = "uploads-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /data && ls -R /data | head -50"]
  mount_nfs = true, cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-uploads-size` et son déclencheur scheduler, et exécute les deux jobs d'init dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-uploads-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-uploads-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-uploads-size\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)"                       # the size and file list of /data
```

Attendu : les deux jobs d'init ont réussi, `lab-second` après `lab-first` ; le scheduler est `ENABLED` avec votre expression cron ; l'exécution manuelle liste les fichiers sous `/data`, y compris l'avatar de la tâche 2.
*L'ordre des jobs et le scheduler ont été vérifiés sur `Odoo_CloudRun` ; non réexécutés sur Tolgee. Le fait que le job voie le partage à `/data` provient du code (les jobs le montent à `nfs_mount_path`).*

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- Ajouter `secret_env_vars` à un job pour lui transmettre un secret.

#### Points de vigilance {#watch-out-for-11}

- Les jobs d'init sont de simples conteneurs dotés de votre commande ; ils n'exécutent pas le script de démarrage de Tolgee.
- N'écrivez pas dans `/data` à partir d'un job pendant que Tolgee est en cours d'exécution ; ajoutez des fichiers via Tolgee.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire les sondes de Tolgee, voir quels champs de sonde sont actifs, puis ajouter un test de disponibilité et votre propre alerte.

**Vous allez :** lire les sondes actives · ajouter un test de disponibilité sur `/actuator/health` · ajouter une alerte sur le volume de requêtes · voir quels champs de sonde sont inerts.
**Durée :** 20 min · **Coût :** faible (test de disponibilité) · **Prérequis :** `min_instance_count >= 1` (la valeur par défaut) pour le test de disponibilité, et `support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run. Tolgee connaît un démarrage lent pendant que Liquibase applique les migrations de schéma au premier démarrage ; /actuator/health renvoie 200 une fois prêt. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run. Tolgee sert un code 200 non authentifié sur /actuator/health. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage au niveau du service Cloud Run. Détermine le moment où le conteneur est prêt à recevoir du trafic après son démarrage. Tolgee connaît un démarrage lent pendant que Liquibase applique les migrations de schéma au premier démarrage. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité au niveau du service Cloud Run. Vérifie périodiquement si le conteneur en cours d'exécution est sain. En cas d'échec pendant failure_threshold fois consécutives, Cloud Run redémarre le conteneur. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration pour un test de disponibilité Google Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Les sondes actives proviennent de `startup_probe` et `liveness_probe`**, que la configuration de Tolgee transmet au socle :

- `startup_probe` — HTTP `GET /actuator/health`, délai initial de 60 s, délai d'attente (timeout) de 10 s, toutes les 15 s, jusqu'à 30 échecs : environ huit minutes pour la migration de schéma du premier démarrage.
- `liveness_probe` — HTTP `GET /actuator/health`, délai initial de 60 s, délai d'attente (timeout) de 5 s, toutes les 30 s, 3 échecs.

`/actuator/health` répond sans s'identifier et ne renvoie `UP` que lorsque la connexion à la base de données de Tolgee fonctionne, c'est donc une cible de sonde fiable. **`startup_probe_config` et `health_check_config` sont INERTS** : ils sont transmis, mais le socle utilise plutôt les sondes de la configuration de Tolgee, de sorte que leur modification n'a aucun effet sur la révision.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
uptime_check_config = { enabled = true, path = "/actuator/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "tolgee-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour**. Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre politique d'alerte ; aucune nouvelle révision. Environ 2 à 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A8 -E "startupProbe|livenessProbe"        # httpGet path /actuator/health on both
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,httpCheck.path,period)"                                  # /actuator/health 60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~tolgee-request-volume" \
  --format="table(displayName,enabled)"
```

*Vérifié sur `App_CloudRun` ; non réexécuté sur Tolgee.*

#### Pour aller plus loin {#explore-further-12}

- Remplacez `health_check_config.path` par `/nope` et faites un apply : la sonde de vivacité de la révision appelle toujours `/actuator/health`. C'est le champ inerte, démontré ainsi.
- Remplacez plutôt `liveness_probe.period_seconds` par `60` : la révision change. C'est le champ actif.

#### Points de vigilance {#watch-out-for-12}

- N'écourtez pas la sonde de démarrage : lors d'un premier démarrage, ou après un changement de version comportant de nombreuses migrations, Tolgee a besoin de plusieurs minutes avant que `/actuator/health` ne réponde.
- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain.
- Abaisser `min_instance_count` à 0 (Lab 4) supprime le test de disponibilité lors du prochain apply.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module indique à l'application concernant Redis (sur une application qui ne l'utilise pas) et comment la définition d'un mot de passe modifie ce comportement.

**Vous allez :** lire les variables Redis injectées · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active Redis. Tolgee stocke tout son état dans PostgreSQL et ne nécessite pas Redis, laissez donc cette valeur à false. |
| `redis_host` | `""` | Oui | Nom d'hôte ou IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS lorsque enable_redis est true. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis. (par ex., '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si non requis. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se trouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

Tolgee conserve son état dans PostgreSQL et n'est pas configuré pour utiliser Redis : les variables génériques `REDIS_*` injectées par le socle ne sont pas des paramètres lus par Tolgee, l'activation de ce groupe ne modifie donc en rien le comportement de Tolgee. Ce lab illustre uniquement le mécanisme du socle.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour (Update)**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 -E "REDIS|NFS_SERVER_IP"
```

| `redis_auth` | Injecté |
|---|---|
| `""` | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT`, `REDIS_URL` = `redis://<ip>:<port>` |
| défini | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` en tant que référence de secret — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide. *Vérifié sur `App_CloudRun` ; non réexécuté sur Tolgee.*

#### Points de vigilance {#watch-out-for-13}

- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

Le secret d'authentification est supprimé et les variables `REDIS_*` sont retirées.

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
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 10 variable; VPC-SC skips when empty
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

*Vérifié sur `App_CloudRun`, la journalisation d'audit (audit logging) et le chemin d'évitement de VPC-SC ; non réexécuté sur Tolgee.*

#### Pour aller plus loin {#explore-further-13}

- Lisez le secret administrateur (`gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"`) et recherchez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que lorsque la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-14}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-14}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la plus récente qui est opérationnelle) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle (Scale)** en modifiant les valeurs d'instance min/max et en cliquant sur **Update** sur la page de détails du déploiement — le module gère la spécification du service, le passage à l'échelle est donc une modification de configuration et non une édition manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Consultez le Lab 4 pour aborder le choix entre disponibilité continue (always-on) et priorité au coût.

3. **Mettez à jour Tolgee** en modifiant `application_version` via **Update** ; Cloud Build recompile
   l'image légère et Tolgee migre son schéma au démarrage. Effectuez d'abord une sauvegarde de la base de données (Lab 7) et
   définissez le tag exact de la version souhaitée (Lab 3).

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~tolgee OR name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancez le job de base de données** si le mot de passe de la base de données et le secret viennent à diverger (Lab 12) :
   `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`.

6. **Attention aux quotas régionaux.** L'instance permanente par défaut consomme 2 vCPU de quota de processeur Cloud Run 24h/24 et 7j/7. Réduisez la taille avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, ce qui fige définitivement le service à zéro instance tout en continuant à déclarer `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # the database job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-create\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de Logs Explorer :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.
   Les lignes de démarrage de Tolgee ont pour préfixe `[cloud-entrypoint]` ; les lignes de migration Liquibase suivent.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre
   de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation
   du processeur / de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; vérifiez qu'il est au vert sous Surveillance → Tests de disponibilité, et examinez Alertes → Règles. **Cloud SQL → votre instance → Surveillance** affiche les connexions de Tolgee.

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journaux → Explorateur de journaux (Logging → Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Des techniques durables pour les modes de défaillance que vous rencontrerez le plus probablement.

- **Révision non saine / le service ne répond pas :** examinez la dernière révision et ses logs. Lisez d'abord les
  lignes `[cloud-entrypoint]` : `SPRING_DATASOURCE_URL=<unset>` signifie que les variables
  de base de données ne sont pas arrivées, et `DB_HOST is a socket dir and DB_IP is unset` signifie que la connexion va
  échouer. Un premier démarrage qui prend plus de temps que ne l'autorise la sonde de vivacité (environ huit minutes) est
  interrompu en cours de migration ; le trafic reste sur la révision précédente entre-temps.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200
  ```
- **`password authentication failed` :** le mot de passe de la base de données et son secret ont divergé
  (généralement après une modification de `database_password_length`, Lab 12). Relancez `$SERVICE-db-create`, puis
  forcez une nouvelle révision.
- **Le mot de passe administrateur provenant de Secret Manager ne permet pas la connexion :** le compte est créé lors du tout
  premier démarrage uniquement. Si le mot de passe a été modifié dans Tolgee, utilisez celui-ci. Une nouvelle version de secret
  ne le modifie pas.
- **Une image téléchargée s'affiche de manière incorrecte après un redémarrage :** le fichier ne se trouve pas sur le partage NFS. Vérifiez
  que la révision monte le volume NFS au chemin indiqué dans `TOLGEE_FILE_STORAGE_FS_DATA_PATH` (Tâche
  2, étape 2), et que `enable_nfs` est toujours `true` (Lab 11).
- **Les jobs d'arrière-plan (traduction automatique, importations) se bloquent :** vérifiez `cpu_always_allocated` et
  `min_instance_count` (Lab 4).
- **404 sans logs de conteneur :** lisez le titre de la page (Lab 5) — la réponse de l'application, la 404 de Google (absence de `run.invoker` ou chemin géré par le front-end tel que `/healthz`), ou la 404 de l'ingress (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
- **Échec du build :** le tag dans `application_version` n'existe pas sur Docker Hub, ou Cloud Build
  n'a pas pu l'atteindre ; ouvrez **Cloud Build → Historique**. Le service conserve sa révision précédente.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes se déclenchent avant que quoi que ce soit ne soit modifié (Labs 2, 5, 10).
- **403 / Erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Si une barrière est active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services toujours actifs (always-on) ; réduisez l'échelle des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run,
**la base de données de Tolgee et son utilisateur** sur l'instance Cloud SQL partagée (chaque projet, clé et
traduction), **le répertoire de ce déploiement sur le partage NFS** (chaque fichier téléchargé — un
job `nfs-cleanup` au moment de la destruction le supprime), les secrets administrateur, JWT et de mot de passe de base de données, les
buckets `data`, `storage` et de sauvegardes (`force_destroy`), les Cloud Run Jobs et l'image compilée.
Les ressources appartenant à **Services_GCP** (le VPC, l'instance Cloud SQL, le serveur NFS lui-même, le
registre partagé) sont gérées séparément et ne sont pas supprimées ici. Exportez d'abord la base de données
(Lab 7) et copiez les fichiers téléchargés hors du partage si vous souhaitez les conserver.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Secret `tolgee-lab-marker` que vous avez créé | `gcloud secrets delete tolgee-lab-marker --project="$PROJECT"` |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ceux-ci ne sont jamais affichés sur le formulaire ; la plateforme les définit. Certains sont déclarés uniquement pour refléter le socle : `Tolgee_CloudRun/main.tf` ne les transmet pas, donc les modifier n'a aucun effet — ces lignes le signalent.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objet du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. |
| `credit_cost` | `175` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **No** (Non) | **Not forwarded by this wrapper — the foundation default applies.** (Non transmis par ce wrapper — la valeur par défaut du socle s'applique.) Impose que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est vraie (true), le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. (ex. : 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes (Oui) | **Not forwarded by this wrapper — the foundation default applies.** (Non transmis par ce wrapper — la valeur par défaut du socle s'applique.) Mode d'application pour Binary Authorization. Non référencé dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Yes (Oui) | **Not forwarded by this wrapper — the foundation default applies.** (Non transmis par ce wrapper — la valeur par défaut du socle s'applique.) Nombre maximal de révisions Cloud Run à conserver. Non référencé dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Yes (Oui) | **Not forwarded by this wrapper — the foundation default applies.** (Non transmis par ce wrapper — la valeur par défaut du socle s'applique.) Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `elasticsearch_url` | `""` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Point de terminaison HTTP Elasticsearch pour la recherche textuelle Tolgee. Défini sur la sortie elasticsearch_endpoint provenant de Elasticsearch_GKE (par exemple, 'http://10.0.0.20:9200'). Laissez vide pour désactiver Elasticsearch. |
| `elasticsearch_username` | `""` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom d'utilisateur pour l'authentification Elasticsearch. Laissez vide lorsque xpack.security.enabled est à false. |
| `elasticsearch_password_secret` | `""` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** ID de secret Secret Manager contenant le mot de passe Elasticsearch (émis en tant que elasticsearch_password_secret_id par le module Elasticsearch). Lorsqu'il est défini, injecté en tant que ELASTICSEARCH_PASSWORD et le socle accorde au SA de la charge de travail le rôle secretAccessor. Laissez vide pour un cluster non authentifié. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom lisible par l'homme pour l'interface utilisateur de la plateforme et les tableaux de bord. |
| `application_description` | voir `variables.tf` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Description enregistrée sur le service Cloud Run. |
| `container_build_config` | voir `variables.tf` | Oui | **Non transmis par cet enrobeur — la valeur par défaut du socle s'applique.** Configuration de build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Spécifie l'emplacement du Dockerfile, le contexte de build, les arguments de build et le dépôt Artifact Registry cible. Définissez enabled = false pour ignorer l'étape de build. |
| `additional_services` | `[]` | Yes (Oui) | **Not forwarded by this wrapper — the foundation default applies.** (Non transmis par ce wrapper — la valeur par défaut du socle s'applique.) Liste des services Cloud Run supplémentaires déployés aux côtés de l'application principale (modèle de sidecar tel qu'un Redis, un worker ou un proxy dédié). L'URL de chacun peut être injectée dans l'application principale via output_env_var_name. |
| `additional_containers` | `[]` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Conteneurs SIDECAR au sein du même pod, ajoutés au MÊME service Cloud Run que l'application principale (révision multiconteneur), partageant localhost et le cycle de vie du pod — distincts de additional_services (services séparés). Le conteneur principal (ingress) démarre après chaque sidecar dont startup_tcp_port est défini. |
| `module_writable_secret_ids` | `{}` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** ID de secret Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks post-installation réécrivent des valeurs dans SM. Laissez vide en cas de déploiement autonome. |
| `network_name` | `""` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `prereq_subnet_cidr_override` | `""` | **No** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** CIDR du sous-réseau primaire du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom de volume Cloud Run utilisé pour le montage NFS. À surcharger lorsqu'un déploiement nécessite un second partage NFS avec un nom de volume distinct (par ex., 'nfs-data-volume', 'nfs-media-volume'). |
| `sql_instance_name` | `""` | **No** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Cible une instance spécifique au lieu d'effectuer une découverte. |
| `sql_instance_base_name` | `"app-sql"` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom de base pour une instance intégrée (autonome uniquement). |
| `application_database_name` | `"crappdb"` | Yes | **Non transmis por ce wrapper — la valeur par défaut du socle s'applique.** Nom de la base de données à créer au sein de l'instance Cloud SQL. Injecté dans l'application en tant que variable d'environnement DB_NAME. Utilisé uniquement lorsque database_type n'est pas 'NONE' (par ex., 'app_db'). REMARQUE : cette valeur ne donne PAS son nom à la base de données. Les deux socles dérivent le véritable nom de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"crappuser"` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom d'utilisateur de l'utilisateur de base de données créé pour l'application. Injecté dans l'application en tant que variable d'environnement DB_USER. Utilisé uniquement lorsque database_type n'est pas 'NONE' (par ex., 'app_user'). REMARQUE : cette valeur ne donne PAS son nom à l'utilisateur de la base de données. Les deux socles dérivent le véritable utilisateur du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_postgres_extensions` | `false` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Permet l'installation des extensions PostgreSQL listées dans postgres_extensions après le provisionnement de la base de données. S'applique uniquement lorsque database_type est une variante PostgreSQL. La liste et l'indicateur d'activation sont normalement injectés depuis la configuration du module d'application lors d'un appel depuis un wrapper. |
| `postgres_extensions` | `[]` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis', 'uuid-ossp', 'pg_trgm', 'pgcrypto'. |
| `enable_mysql_plugins` | `false` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Permet l'installation des plugins MySQL listés dans mysql_plugins après le provisionnement de la base de données. S'applique uniquement lorsque database_type est une variante MySQL. Utilisé uniquement pour la validation des entrées. |
| `mysql_plugins` | `[]` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log', 'validate_password'. |
| `job_execution_wait_timeout` | `900` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'avorter. Limite les provisioners qui exécutent des jobs via `gcloud run jobs execute --wait`. Définissez cette valeur au moins sur le temps d'attente de la tâche du job (max_retries + 1), plus une marge. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Tolgee avec son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage/la description de l'application, épingler `application_version` à un tag Tolgee exact et tracer le build et la révision générés |
| Lab 4 — Runtime et mise à l'échelle | Dimensionner le CPU et la mémoire, choisir entre une configuration toujours active (always-on) et une configuration axée sur les coûts, et répartir le trafic entre les révisions |
| Lab 5 — Ingress, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app` et placer une authentification Google devant Tolgee |
| Lab 6 — Variables d'environnement et secrets | Transmettre des paramètres supplémentaires à Tolgee ainsi qu'un secret Secret Manager, et voir les valeurs nommées d'après des identifiants déplacées automatiquement vers Secret Manager |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir comment fonctionne une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Disposer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de Tolgee |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer Tolgee derrière un équilibreur de charge HTTPS global, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Consulter l'emplacement de stockage des imports, ajouter un bucket et un point de montage GCS Fuse, et prouver qu'un import survit à une nouvelle révision |
| Lab 12 — Backend de base de données | Trouver la base de données et les identifiants de Tolgee, apprendre quels champs de base de données n'ont aucun effet ici, et exécuter une rotation de mot de passe de bout en bout |
| Lab 13 — Jobs et tâches planifiées | Ajouter une paire chaînée de jobs d'initialisation et un job planifié qui rapporte la taille du répertoire d'import |
| Lab 14 — Observabilité et santé | Lire les sondes de Tolgee, voir quels champs de sonde sont actifs, et ajouter un test de disponibilité (uptime check) et une alerte personnalisée |
| Lab 15 — Cache Redis | Voir exactement quelles variables Redis le module injecte — sur une application qui ne les utilise pas — et comment `redis_auth` les modifie |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
