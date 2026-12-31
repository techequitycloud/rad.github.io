---
title: "Rallly on Cloud Run — Lab Guide"
description: "Hands-on lab: deploy Rallly on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

<!-- translated-from: docs/labs/Rallly_CloudRun.md @ ce7fdd13 sha256:0b840e0c3515 -->

# Rallly on Cloud Run — Lab Guide {#rallly-on-cloud-run--lab-guide}

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Rallly_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** parcours principal (tâches 1 à 2) environ 40 à 50 minutes, dont une grande partie à attendre le premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 7 à 8 heures.

Rallly est un outil de planification et de sondage de groupe open source (une alternative auto-hébergée à Doodle) : vous proposez des dates candidates, les participants indiquent leurs disponibilités sans avoir besoin de compte, et vous choisissez l'option qui convient à tout le monde. C'est une application Next.js utilisant Prisma sur PostgreSQL. Le module **Rallly on Cloud Run** la déploie en tant que service Cloud Run v2 (gen2) écoutant sur le port **3000**, adossé à Cloud SQL pour PostgreSQL 15. C'est un wrapper léger : les éléments spécifiques à Rallly proviennent de la configuration partagée de l'application Rallly (`Rallly_Common`) — une image personnalisée construite `FROM lukevella/rallly:<version>` dont le point d'entrée assemble le fichier `DATABASE_URL` de Prisma à partir des variables `DB_*` de la plateforme, définit l'URL de base publique, puis passe le relais au propre `./docker-start.sh` de l'image (qui exécute `prisma migrate deploy` et lance le serveur) ; un job `db-init` qui crée le rôle de base de données et la base de données ; un job `rallly-first-admin` qui crée l'administrateur ; trois secrets générés (`SECRET_PASSWORD`, `NEXTAUTH_SECRET` et, tant que `smtp_host` est défini, `SMTP_PWD`) ; ainsi que les paramètres SMTP que Rallly utilise pour envoyer ses e-mails. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun. Rallly conserve son état dans PostgreSQL ; le module ne monte aucun volume d'application, et Redis est désactivé dans ce wrapper.

**L'e-mail fait partie du parcours principal.** N'importe qui peut créer un sondage en tant qu'invité, mais la connexion envoie un code à usage unique par e-mail ; par conséquent, un Rallly dont le SMTP ne fonctionne pas ne permet à personne de se connecter. L'inscription est fermée par défaut (`registration_open = false`). Le module crée l'administrateur avec l'adresse indiquée dans `admin_email`, qui doit donc être une adresse que vous pouvez consulter. La valeur par défaut du module pour `smtp_host` est `smtp.gmail.com` avec un paramètre `smtp_user` vide et un mot de passe généré aléatoirement — les variables SMTP sont injectées, mais elles ne peuvent pas s'authentifier. Le lab 5 montre comment attribuer à Rallly un véritable compte de messagerie.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non les fonctionnalités de sondage de Rallly. C'est un ensemble de labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris un premier sondage. Tout le monde effectue cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration, d'apply, de vérification, d'exploration et de retour arrière.
- **Partie 3 — Exploiter, observer, dépanner, nettoyer (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Tous les pas n'ont pas été réexécutés sur ce module. Chaque étape de *Vérification* indique sur quoi elle s'appuie :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Rallly avec les valeurs par défaut, créer un premier sondage et identifier chaque ressource créée | 30 à 40 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Rallly sous son propre compte de service au lieu de celui partagé par les tenants | 20 à 25 min | Non | Cloisonnement uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Épingler `application_version` et tracer la nouvelle image et révision produites, puis pointer l'URL publique de Rallly vers votre propre domaine | 15 à 20 min | Non | URL personnalisée uniquement : un domaine que vous contrôlez |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU/la mémoire, supprimer les démarrages à froid (cold starts) et répartir le trafic entre les révisions | 30 à 40 min | Oui (instance toujours active) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app`, intégrer la connexion Google devant Rallly et attribuer à Rallly un compte SMTP fonctionnel pour que les e-mails de connexion soient reçus | 20 à 40 min | Non | SMTP : un compte de messagerie ; IAP : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un identifiant vers Secret Manager, et attribuer des libellés et des annotations au service | 20 à 30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et identifier le fichier effectivement lu lors d'une restauration | 20 à 30 min | Faible | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données Rallly | 20 à 30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 10](#lab-10--cloud-armor--cdn-group-10) | 10 | Placer un équilibreur de charge HTTPS global, Cloud Armor WAF et CDN devant le service, et observer le blocage d'une sonde XSS | 30 à 40 min | **Oui** (équilibreur de charge, politique) | Aucune (domaine personnalisé optionnel : nécessite un DNS) |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter des buckets et un montage GCS Fuse, et prouver qu'un fichier qui y est écrit survit à une nouvelle révision | 25 min | Faible | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de Rallly, identifier les paramètres qui les définissent réellement et exécuter une rotation automatique de mot de passe de bout en bout | 30 à 40 min | Faible | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation chaîné et un job planifié qui vérifie les réponses Rallly | 25 min | Faible | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire la sonde de démarrage TCP et la sonde de vivacité désactivée de Rallly, créer un test de disponibilité et ajouter une politique d'alerte personnalisée | 20 min | Faible | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20 à 30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Rallly à partir de la plateforme RAD, créer un premier sondage et localiser chaque ressource qu'il provisionne.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en consultant le service, le job, le bucket, le secret ou la politique déployés.
- Reconnaître les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et nettoyer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées par la suite avec **Update** (mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (activer le mode avancé), qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La Tâche 1 ajoute `SERVICE`, `SERVICE_URL` et `DB_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments** (déploiements), ouvrez votre déploiement, cliquez sur **Update** (mettre à jour), cochez **Enable advanced mode** (activer le mode avancé) pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Modifications sans risque vs risquées.** Les champs signalés comme sûrs pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** déclenche un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** (imposer la sécurité des mises à jour) du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au moment du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis effectuez un **Revert** (rétablir) avant de commencer le lab suivant — sauf si un lab indique qu'un lab ultérieur s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace celle du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, à moins de donner à une entrée le même nom.
- **Vérifiez en relisant l'objet déployé.** Un apply réussi prouve seulement que Terraform s'est terminé. Chaque étape de *vérification* lit le service, le job, le bucket, le secret ou la politique en direct, ou teste l'point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'étaient appliqués correctement mais n'avaient eu aucun effet ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** (catalogue de solutions > modules RAD) dans la navigation supérieure de la plateforme RAD, ouvrez **Rallly (Cloud Run)** dans la liste des **Platform Modules** (modules de la plateforme), et choisissez **Configuration Form** (formulaire de configuration) sous *How would you like to configure this deployment?* (comment souhaitez-vous configurer ce déploiement ?) (le formulaire s'ouvre sur l'**assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module** (déployer le module). Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (confirmation du déploiement) et cliquez sur **Submit** (soumettre) (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm** (confirmer)). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

   Si vous possédez déjà des identifiants SMTP (Lab 5), vous pouvez saisir `smtp_host`, `smtp_user`, `smtp_password` et `mail_from` dès maintenant ; sinon, la connexion ne fonctionnera pas tant que vous ne l'aurez pas fait.

   Définissez `admin_email` sur une adresse que vous pouvez consulter lors de ce premier déploiement. Le module crée l'administrateur uniquement sur un site qui ne comporte aucun compte, et le code de connexion est envoyé à cette adresse.

2. La plateforme construit l'image Rallly dans Cloud Build, crée le mot de passe de la base de données et les secrets Rallly, exécute le job `db-init` (il crée le rôle et la base de données) et le job `rallly-first-admin` (il crée l'administrateur), puis démarre le service. Lors du premier démarrage, l'image applique les migrations Prisma de Rallly avant que le serveur n'écoute, de sorte que la première révision prend quelques minutes pour devenir prête. Les premiers déploiements prennent environ **20 à 35 minutes** (Cloud SQL et la construction de l'image dominent ; les deux sont ignorés lorsque `Services_GCP` fournit déjà la base de données et que l'image est mise en cache).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres indépendants des noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~rallly" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

La baseline avec les valeurs par défaut : 1 vCPU / 2 GiB, passage à l'échelle à zéro (`min_instance_count = 0`), une seule instance au maximum, facturation du processeur basée sur les requêtes, une sonde de démarrage TCP sur le port 3000 et aucune sonde de vivacité, le socket Cloud SQL monté à `/cloudsql`, pas de NFS, pas de Redis, trafic entrant public (`all`) et un bucket de la liste par défaut `storage_buckets`, `gcs-$SERVICE-data` (Rallly ne l'utilise pas), ainsi que le bucket de sauvegardes du socle.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant du tenant utilisé pour nommer les ressources. Partagé par tous les modules déployés sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par ex., prod, dev, t1) — la limite est imposée par la limite de 30 caractères des ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). Utilisée comme solution de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que la révision est prête (Ready) et que Rallly répond :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="value(status.latestReadyRevisionName,status.conditions[0].status)"     # <revision>  True
   curl -s -o /dev/null -w "%{http_code} -> %{redirect_url}\n" "$SERVICE_URL/"
   ```

   La sonde de démarrage est une simple vérification TCP sur le port 3000, de sorte qu'une révision prête (Ready) prouve seulement que le serveur écoute ; la réponse HTTP à `/` constitue un meilleur indicateur. Attendez-vous à un code `200` ou à une redirection vers les propres pages de Rallly — l'enregistrement du test a indiqué que le service traitait du trafic, mais n'a pas enregistré lequel. Aucun point de terminaison Rallly simple ne prouve à lui seul la connectivité à la base de données ; la création d'un sondage (étape 3) le permet.

2. Recherchez l'URL à laquelle Rallly estime se trouver et utilisez-la dans le navigateur :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('NEXT_PUBLIC_BASE_URL','NEXTAUTH_URL','SECRET_PASSWORD','NEXTAUTH_SECRET','SMTP_HOST','SMTP_USER','SMTP_PWD','NOREPLY_EMAIL','DB_HOST','DB_NAME','DB_USER')})"
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50 \
     | grep -E "cloud-entrypoint|NEXT_PUBLIC_BASE_URL|DATABASE host"
   ```

   Attendu : `NEXT_PUBLIC_BASE_URL` et `NEXTAUTH_URL` sont tous deux `https://<service>-<project-number>.<region>.run.app` — le wrapper calcule cette URL lorsque `base_url` est vide, car Rallly construirait autrement chaque lien de sondage à partir de `http://localhost:3000`. Sa forme peut différer de `$SERVICE_URL` ; les deux atteignent le même service, mais utilisez celle qui a été fournie à Rallly afin que ses liens et ses rappels de connexion concordent. `SECRET_PASSWORD`, `NEXTAUTH_SECRET` et `SMTP_PWD` sont des références de secrets ; `SMTP_HOST` vaut `smtp.gmail.com` et `SMTP_USER` est vide (la valeur par défaut qui ne peut pas envoyer) ; `NOREPLY_EMAIL` vaut `noreply@rallly.local` ; `DB_HOST` est le répertoire des sockets Cloud SQL ; `DB_NAME` et `DB_USER` sont les noms préfixés par le tenant créés par le socle (et non `rallly`). `DATABASE_URL` ne figure pas dans la révision : le point d'entrée le crée au démarrage et enregistre `Assembled DATABASE_URL (host=…,
   credentials redacted)`.

3. Ouvrez cette URL dans un navigateur et **créez un sondage en tant qu'invité** : donnez-lui un titre et deux ou trois dates candidates, puis ouvrez le lien participant fourni dans une fenêtre de navigation privée et votez. Le sondage et le vote sont des lignes dans PostgreSQL, ce qui prouve le bon fonctionnement du chemin vers la base de données de bout en bout. Essayez également la connexion (**Login**) avec l'adresse indiquée dans `admin_email` : Rallly lui envoie un code à usage unique qui, avec les paramètres SMTP par défaut, n'arrive jamais (le Lab 5 résout ce problème). L'inscription est fermée, de sorte qu'une adresse ne disposant pas de compte ne peut pas se connecter. *Les sondages pour invités de Rallly et la connexion par code envoyé par e-mail correspondent à leur comportement documenté ; aucun des deux n'a été testé dans l'enregistrement du test.*

4. Voyez ce que la baseline a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~rallly" --format="value(name)"
   # the DB password plus …-rallly-secret-password, …-rallly-nextauth-secret and …-rallly-smtp-password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # …-db-init, …-rallly-first-admin
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"         # data, backups
   ```

   **Ne faites jamais pivoter `SECRET_PASSWORD` ou `NEXTAUTH_SECRET` à la légère.** Ils signent les sessions de Rallly ; les remplacer déconnecte tout le monde.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Rallly sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · lire le fonctionnement de la barrière IAM-deny facultative et les raisons pour lesquelles elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** nul · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) ; un propriétaire (Owner) de projet ne peut pas l'activer seul.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant destinataires pour les alertes de surveillance et les notifications. (par ex., ['admin@example.com', 'ops@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. À utiliser pour appliquer les politiques de marquage organisationnelles telles que le centre de coûts, l'environnement ou l'équipe propriétaire. (par ex., &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié ne reçoit que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice versa. Utilisez-le pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut perturber une application qui dépendait des autorisations à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une politique de refus IAM ne permet qu'à son propre compte de service et aux fence_administrators d'y accéder, de sorte que le compte partagé du tenant perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes autorisées à accéder aux ressources isolées de cette application lorsque fence_enabled est activé : quiconque déploie l'application et les administrateurs d'urgence (break-glass). (par ex., ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "scheduling" } # lowercase keys/values
dedicated_service_account_id = "rallly-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: rallly-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~rallly-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Rallly still starts under the new identity (secrets and DB reachable): the new revision is Ready
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(status.conditions[0].status)"   # True
```

#### Pour aller plus loin {#explore-further}

- Comparer avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet aux secrets de chaque application du tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lire la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Barrière (procédure pas à pas en lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan sonde d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est absent, il **échoue au moment du plan (plan time)** avec un message indiquant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principals à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup redirige chaque job et le service ; effectuez cette modification au cours d'une période creuse. La vider ramène Rallly sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est lié au périmètre de l'application) ; le compte partagé du tenant ne l'est pas.
- `support_users` constituent de véritables attributions IAM sur le projet, et pas seulement des destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant avec le compte partagé ; le compte dédié est supprimé lors de l'apply.

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** versionner Rallly de manière délibérée, suivre un changement de version jusqu'à une nouvelle image et une nouvelle révision, et attribuer à Rallly votre propre URL publique.

**Vous allez :** épingler `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · voir où vont les champs de nommage · configurer `base_url` et le relire à partir de la révision.
**Durée :** 15 à 20 min · **Coût :** nul · **Prérequis / configuration externe :** `base_url` avec un domaine personnalisé nécessite un domaine que vous contrôlez et une route vers le service (Lab 10).

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"rallly"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le référentiel Artifact Registry et les secrets Secret Manager. Doit être en minuscules et ne contenir aucun espace. (par ex., 'rallly', 'rallly-prod') |
| `display_name` | `"Rallly Surveys"` | Oui | Nom convivial (humain) de l'application. Affiché dans l'interface de la plateforme, la console Cloud Run et les tableaux de bord de surveillance. (par ex., 'Rallly CMS', 'Rallly Production') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. Remplit le champ de description du service Cloud Run et la documentation de la plateforme. (par ex., 'Rallly - Open Source Headless CMS and Backend-as-a-Service') |
| `application_version` | `"latest"` | Oui | Balise de version appliquée à l'image conteneur et utilisée pour le suivi des déploiements. Incrémentez cette valeur pour déclencher un nouveau build d'image et une nouvelle révision. (par ex., 'latest', 'latest') |
| `admin_email` | `"admin@example.com"` | Oui | Adresse e-mail de l'administrateur du site. Rallly n'utilise pas de mots de passe : les utilisateurs se connectent à l'aide d'un code envoyé par e-mail. Utilisez donc une adresse que vous pouvez consulter et configurez un serveur de messagerie (smtp_host). Sur un site sans aucun compte, le module crée cet administrateur. (par ex., 'you@example.com') |
| `registration_open` | `false` | Oui | Indique si les visiteurs peuvent créer eux-mêmes un compte sur Rallly. Par défaut à false : seuls les comptes existants peuvent se connecter. Participer à un sondage ne nécessite aucun compte et fonctionne toujours. Définissez à true pour permettre aux utilisateurs de s'inscrire. |
| `base_url` | `""` | Oui | URL publique de l'instance Rallly (par ex. 'https://schedule.example.com'). Configure NEXT_PUBLIC_BASE_URL ainsi que les rappels / liens d'invitation NextAuth. Laissez vide pour utiliser par défaut l'URL Cloud Run déterministe propre à ce service. |

**What each setting really does in this module.**

- `application_version` est le tag `lukevella/rallly` à partir duquel l'image est construite (il devient l'argument de build `RALLLY_VERSION`, et non délibérément `APP_VERSION`, que la fondation écrase). La valeur par défaut `latest` suit l'amont (upstream).
- `base_url` définit `NEXT_PUBLIC_BASE_URL` et `NEXTAUTH_URL`. Une valeur vide indique l'URL `https://<service>-<project-number>.<region>.run.app` calculée par le wrapper. Rallly génère chaque lien de sondage, e-mail d'invitation et rappel de connexion à partir de celle-ci.
- `display_name` est transmis à la fondation comme nom d'affichage de l'application (tableaux de bord et vues de la plateforme) ; `description` est transmis à la fois comme description du service et comme description de l'application pour la fondation. Aucun des deux ne modifie quoi que ce soit à l'intérieur de Rallly. La valeur par défaut `description` indique toujours *"Open Source Survey and Experience Management"* ainsi que son exemple *"Headless CMS and Backend-as-a-Service"* — du texte provenant d'autres produits ; remplacez-le par le vôtre.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_version = "<a Rallly release tag>"         # a tag published for lukevella/rallly; was "latest"
description         = "Team scheduling polls (lab)"
# base_url          = "https://polls.<your-domain>"    # only once that host reaches this service
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** (Update) avec le mode avancé. Le changement de version exécute Cloud Build et crée une nouvelle révision ; lors de son premier démarrage, Rallly applique d'éventuelles nouvelles migrations Prisma. Rien n'est détruit. Une modification de `base_url` seule crée une nouvelle révision sans nécessiter de build.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The image the revision runs, and the build that produced it
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# The public URL Rallly was given
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "NEXT_PUBLIC_BASE_URL|NEXTAUTH_URL"
```

Attendez-vous à une nouvelle référence d'image (ou digest), à une nouvelle révision à 100 %, et à ce que le sondage de votre tâche 2 soit toujours présent : il réside dans Cloud SQL, et non dans la révision.

#### Pour aller plus loin {#explore-further-1}

- Réappliquez (re-apply) avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une reconstruction (rebuild) nécessite un changement de version.
- Avec `latest`, lisez le **digest** de l'image à partir de la révision plutôt que de vous fier au tag (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- **Autoriser une autre personne à s'inscrire.** Cela nécessite une messagerie fonctionnelle (Lab 5). L'inscription est fermée, ne l'ouvrez donc que le temps nécessaire :
  1. Définissez `registration_open = true` et appliquez avec **Update**.
  2. La personne ouvre Rallly, s'inscrit et saisit le code reçu par e-mail.
  3. Définissez `registration_open = false` et appliquez à nouveau. Le nouveau compte continue de fonctionner.

  Les invités n'ont pas besoin de compte pour répondre à un sondage.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un nouveau service, une nouvelle base de données et de nouveaux secrets tout en rendant les anciens orphelins — chaque sondage reste bloqué dans l'ancienne base de données.
- **Définissez `base_url` uniquement sur une URL qui accède déjà à ce service.** Les liens contenus dans toutes les invitations déjà envoyées conservent l'ancienne adresse.
- Une rétrogradation (downgrade) n'est pas prise en charge par les migrations Prisma ; effectuez une sauvegarde (Lab 7) avant de déplacer `application_version` dans un sens ou dans l'autre.

#### Rétablir {#revert-1}

```hcl
application_version = "latest"
base_url            = ""
description         = "<the default shown on the form>"
```

Le retour à `latest` déclenche un nouveau build.

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement Rallly, supprimer les démarrages à froid (cold starts) et déployer en toute sécurité avec le fractionnement du trafic.

**Vous allez :** augmenter le CPU/la mémoire · conserver une instance active · autoriser une seconde instance · taguer et fractionner le trafic entre révisions · voir quels champs runtime sont modifiables en cours d'exécution.
**Temps :** 30–40 min · **Coût :** oui — `min_instance_count = 1` maintient une instance facturée 24h/24 · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure dépendante (secrets, stockage, IAM) sans déployer le conteneur de l'application Rallly. Utile pour les déploiements par étapes ou les flux privilégiant l'infrastructure. |
| `container_image_source` | `"custom"` | **Non** | Détermine l'origine de l'image de conteneur. Utilisez 'custom' (par défaut) pour compiler une image Rallly modifiée à partir du code source avec Cloud Build (incluant les scripts de configuration), ou 'prebuilt' pour déployer directement l'image officielle. (ex. 'prebuilt' ou 'custom') |
| `container_image` | `""` | Oui | URI complet de l'image de conteneur à déployer sur Cloud Run. Lorsque container_image_source vaut 'custom', laissez vide pour utiliser l'image Rallly intégrée. À remplacer lors du déploiement d'une image personnalisée ou mise en miroir. (ex. 'us-docker.pkg.dev/my-project/my-repo/rallly:latest') |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build pour Cloud Build lorsque container_image_source vaut 'custom'. Spécifie l'emplacement du Dockerfile, le contexte de build, les arguments de build et le dépôt Artifact Registry cible. Définissez enabled = false pour ignorer l'étape de build. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = "rallly", build_args = &#123;}, artifact_repo_name = "" }. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. Spécifiée en millicores (ex. '1000m' = 1 vCPU) ou en nombres entiers (ex. '2'). Rallly nécessite un minimum de 1 vCPU pour un fonctionnement stable. (ex. '2000m') |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Spécifiée en Mi ou Gi (ex. '512Mi', '2Gi'). Rallly (Next.js 16) nécessite un minimum de 2Gi — 512Mi provoque des plantages OOM au démarrage. (ex. '2Gi') |
| `cpu_always_allocated` | `false` | Oui | Lorsque défini sur true, le CPU est alloué en permanence (cpu_idle=false, facturation basée sur l'instance). Défini par défaut sur false (facturation basée sur les requêtes) : Rallly sert les sondages et son tableau de bord à la demande ; son pipeline de réponse (e-mails de notification, webhooks, intégrations) ne s'exécute qu'après la réponse à un sondage. Définissez sur true si vous exécutez des sondages en direct nécessitant la livraison de notifications/webhooks en temps réel sans attendre la prochaine requête pour réveiller l'instance. |
| `min_instance_count` | `0` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en activité permanente. Définissez sur 0 pour activer la mise à l'échelle à zéro (les instances s'arrêtent en cas d'inactivité, ce qui réduit les coûts). Définissez sur 1 ou plus pour éliminer les démarrages à froid. (ex. 0, 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Sert de plafond budgétaire et prévient toute mise à l'échelle incontrôlée. Doit être supérieur ou égal à min_instance_count. (ex. 8, 20) |
| `container_port` | `3000` | Oui | Port TCP sur lequel l'application Rallly écoute à l'intérieur du conteneur. Cloud Run achemine le trafic HTTP entrant vers ce port. Doit correspondre au port sur lequel Rallly s'attache. Par défaut : 3000. (ex. 3000) |
| `execution_environment` | `"gen2"` | Oui | `gen2` est requis pour NFS et GCS Fuse ; `gen1` avec l'un ou l'autre est rejeté au plan. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes que Cloud Run autorise pour qu'une requête unique s'achève avant de renvoyer un délai d'attente (timeout) 504. Augmentez cette valeur pour les opérations Rallly de longue durée telles que les transferts de fichiers volumineux ou le traitement par lots. Plage valide : 0–3600. (ex. 300) |
| `enable_cloudsql_volume` | `true` | Oui | Monte l'instance Cloud SQL sur le service Cloud Run sous forme de volume exposant un socket de domaine Unix (au chemin cloudsql_volume_mount_path), permettant des connexions par socket sécurisées vers Cloud SQL. Requis lorsque l'application se connecte à Cloud SQL via un chemin de socket. Par défaut : true : avec une connexion TCP IP direct, le point d'entrée utilise sslmode=require, et le client actuel Rallly/Prisma(pg) VÉRIFIE désormais le certificat du serveur à cet endroit, ce qui échoue face à l'AC non sécurisée de Cloud SQL en IP privée (« unable to verify the first certificate » — chaque requête renvoie une erreur 500). Le socket du proxy d'authentification évite cela (le proxy gère le mTLS ; l'application utilise sslmode=disable). Désactivez uniquement pour une connexion TCP IP direct dont vous savez qu'elle présente un certificat vérifiable. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées de type Kubernetes appliquées à la ressource de service Cloud Run. À utiliser pour une configuration Cloud Run avancée non exposée en tant qu'attribut Terraform direct. (ex. &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource de service Cloud Run. Ceux-ci s'ajoutent à resource_labels et peuvent être utilisés pour l'imputation des coûts par service ou le regroupement opérationnel. (ex. &#123; category = "production", tier = "frontend" }) |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les révisions Cloud Run pour les déploiements canaris ou bleu-vert. Chaque entrée attribue un pourcentage de trafic à une révision spécifique ou à la révision la plus récente. Le total de toutes les entrées doit être exactement égal à 100. Laissez vide pour acheminer tout le trafic vers la révision la plus récente. Exemple : [&#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 90 }, &#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "app-00002", percent = 10 }]. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour HTTP/1.1 standard (par défaut pour la plupart des applications) ou 'h2c' pour HTTP/2 en clair lorsque l'application le prend en charge. (ex. 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix du proxy d'authentification Cloud SQL est monté. La configuration de la base de données de l'application doit faire référence à ce chemin lors de l'utilisation de connexions basées sur des sockets. Utilisé uniquement lorsque enable_cloudsql_volume est à true. (ex. '/cloudsql') |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur Rallly dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des récupérations dans les environnements de production. À désactiver uniquement si l'image est déjà disponible dans un registre privé. |

**Notes spécifiques au module.** `container_build_config` remplace les paramètres de build propres à la configuration de Rallly uniquement pour les clés dont vous définissez une valeur non vide ; la valeur par défaut (`enabled = true`) conserve le Dockerfile et le contexte du module. `container_image_source = "prebuilt"` déployerait l'image amont sans le point d'entrée de ce module, qui est ce qui assemble `DATABASE_URL` et l'URL de base — conservez `custom`. `container_port` doit rester `3000`. La description de `cpu_always_allocated` mentionne « survey responses », « webhooks » et « integrations » ; ce texte appartient à un autre produit. Rallly envoie ses e-mails tout en traitant la requête qui les déclenche, de sorte que la valeur par défaut basée sur les requêtes lui convient.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit          = "2000m"   # 2 vCPU: faster page renders and Prisma start-up
memory_limit       = "4Gi"     # headroom above the 2 GiB floor
min_instance_count = 1         # no cold starts for people opening a poll link
max_instance_count = 2         # a second instance during bursts or rollouts
timeout_seconds    = 600
service_labels     = { tier = "polls" }
service_annotations = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et à **une nouvelle révision**. Comptez environ 3 à 5 minutes, plus le temps de démarrage de Rallly.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '2'`,
`timeoutSeconds: 600`, ainsi que votre libellé et votre annotation. Confirmez ensuite qu'une instance reste active : attendez 20 minutes sans trafic et chronométrez une requête — elle doit répondre rapidement au lieu de subir un démarrage à froid Next.js.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
```

#### Pour aller plus loin {#explore-further-2}

- **Fractionnement du trafic / déploiement canari.** Listez les révisions, puis envoyez 10 % vers la plus récente et conservez 90 % sur la précédente, avec un tag stable pour chacune :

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
  chaque tag dispose de sa propre URL. Les entrées dont la somme n'est pas égale à 100, ou une entrée de type REVISION sans `revision`, font échouer le plan. Les liens et les callbacks de connexion de Rallly pointent vers `NEXTAUTH_URL`, de sorte que les connexions effectuées via l'URL d'un tag reviennent sur l'URL principale.
- `cpu_always_allocated = true` maintient le CPU entre les requêtes. Le module attribue cette valeur par défaut à `false` car Rallly sert ses pages à la demande ; activez-le uniquement si vous ajoutez un traitement qui doit s'exécuter sans requête.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `memory_limit` inférieur à 2 Gio : la propre description du module indique que 512 Mio font planter Rallly au démarrage. Conservez au moins `2Gi`. *Non mesuré ici.*
- `container_port` doit rester sur 3000 ; Rallly y écoute.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité du Lab 14 ; revenir à 0 le supprime.

#### Rétablir {#revert-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "2Gi"
min_instance_count  = 0
max_instance_count  = 1
timeout_seconds     = 300
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

La rétrogradation crée une révision supplémentaire et met fin à la facturation continue.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` de Rallly, exiger une connexion Google avant que quiconque ne voie Rallly, et doter Rallly d'un compte de messagerie qui envoie réellement ses codes de connexion.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · configurer SMTP et relire les paramètres injectés · lire (ou appliquer) IAP et voir les garde-fous au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour SMTP ; +15 min pour IAP · **Coût :** aucun ·
**Prérequis / configuration externe :** SMTP nécessite un compte de messagerie autorisant la soumission SMTP (pour Gmail, un mot de passe d'application ; ou les identifiants SMTP d'un fournisseur transactionnel). IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (API et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | `all`, `internal`, `internal-and-cloud-load-balancing`. Forcé au dernier choix lorsque Cloud Armor/CDN est activé (Lab 17). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | `PRIVATE_RANGES_ONLY` ou `ALL_TRAFFIC` via le VPC (et son Cloud NAT). |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à l'application Rallly. Utilise l'intégration IAP native de Cloud Run — aucun équilibreur de charge requis. Une fois activé, configurez iap_authorized_users et iap_authorized_groups pour accorder l'accès. Recommandé pour les déploiements internes ou réservés aux administrateurs. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs individuels ou comptes de service autorisés à accéder à l'application via IAP. Ne s'applique que lorsque enable_iap est défini sur true. Utilisez le format 'user:email@example.com' ou 'serviceAccount:sa@project.iam.gserviceaccount.com'. Les utilisateurs doivent posséder un compte Google. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Groupes Google autorisés à accéder à l'application via IAP. Ne s'applique que lorsque enable_iap est défini sur true. Utilisez le format 'group:name@example.com'. Préféré aux utilisateurs individuels pour la gestion des accès au niveau d'une équipe. Au moins l'un des paramètres iap_authorized_users ou iap_authorized_groups doit être spécifié lorsque IAP est activé. (ex. : ['group:engineering@example.com']) |
| `smtp_host` | `"smtp.gmail.com"` | Yes | Nom d'hôte du serveur SMTP utilisé pour les e-mails sortants (ex. 'smtp.gmail.com', 'smtp.sendgrid.net', 'smtp.mailgun.org'). Active les notifications par e-mail, les invitations d'utilisateurs et les alertes de réponse aux sondages ; une valeur non vide provisionne également le secret smtp-password et injecte les variables d'environnement SMTP_*. Définissez sur "" pour désactiver entièrement la fonctionnalité de messagerie. |
| `smtp_port` | `587` | Yes | Port TCP du serveur SMTP. Utilisez 587 pour STARTTLS (recommandé) ou 465 pour TLS implicite. Utilisé uniquement lorsque smtp_host est défini. |
| `smtp_user` | `""` | Yes | Nom d'utilisateur pour l'authentification SMTP. Souvent identique à l'adresse e-mail de l'expéditeur. Utilisé uniquement lorsque smtp_host est défini. |
| `smtp_password` | `""` | Yes | Mot de passe d'authentification SMTP. S'il est laissé vide, une valeur aléatoire générée automatiquement est stockée dans Secret Manager. Fournissez une valeur explicite pour utiliser des identifiants SMTP existants (par exemple, une clé API ou un mot de passe d'application). Traité comme sensible. |
| `smtp_secure_enabled` | `false` | Yes | Active le TLS implicite sur la connexion SMTP. Définissez sur true lorsque smtp_port est 465. Laissez false pour le port 587 (STARTTLS est négocié automatiquement). |
| `mail_from` | `""` | Yes | Adresse e-mail de l'expéditeur affichée dans tous les e-mails sortants de Rallly (ex. 'noreply@surveys.example.com'). Utilisé uniquement lorsque smtp_host est défini. |

**Ce que font réellement les paramètres SMTP dans ce module.** Tant que `smtp_host` n'est pas vide, la configuration de Rallly injecte `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` et `SMTP_SECURE`, et stocke `smtp_password` — ou, si vous le laissez vide, une **valeur aléatoire de 32 caractères** — dans un secret `…-rallly-smtp-password` livré en tant que `SMTP_PWD`. `mail_from` devient à la fois `NOREPLY_EMAIL` et `SUPPORT_EMAIL`, et ces deux éléments sont injectés **que** `smtp_host` soit défini ou non (valeur par défaut `noreply@rallly.local`), malgré la mention « Utilisé uniquement lorsque smtp_host est défini » de la description. Les valeurs par défaut — `smtp.gmail.com`, un utilisateur vide et un mot de passe aléatoire — semblent donc configurées mais ne peuvent pas s'authentifier, de sorte qu'aucun e-mail ne quitte Rallly. Définir `smtp_host = ""` supprime les variables SMTP et le secret.

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe requise) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise sur place, environ 2 minutes. Aucun nouveau changement de base de données ou de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `$SERVICE_URL/` répond comme à la tâche 2.

#### Pour aller plus loin {#explore-further-3}

- **E-mail fonctionnel** (nécessite un compte de messagerie) :

  ```hcl
  smtp_host           = "<your SMTP host>"        # e.g. smtp.gmail.com
  smtp_port           = 587                       # 465 with smtp_secure_enabled = true
  smtp_user           = "<your SMTP username>"
  smtp_password       = "<app password or API key>"
  smtp_secure_enabled = false
  mail_from           = "<an address that provider lets you send from>"
  ```

  Vérifiez les valeurs injectées à l'aide de la commande de la tâche 2, étape 2 (`SMTP_USER` et `NOREPLY_EMAIL` contiennent désormais vos valeurs ; `SMTP_PWD` reste une référence secrète), puis cliquez sur **Login** dans Rallly, entrez l'adresse dans `admin_email` et confirmez que le code arrive. Si ce n'est pas le cas, consultez les journaux du service pour y trouver l'erreur SMTP au moment de votre demande. *Le chemin de messagerie n'a pas été testé sur ce module ; il s'agit de la configuration câblée par le code, et non d'un résultat mesuré.*
- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : un `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` non authentifié renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à Rallly. `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique l'agent de service IAP comme invoker et aucun `allUsers`.
- **Garde-fous, sans marque :** définissez `enable_iap = true` sans utilisateurs, ou dans un projet sans écran de consentement. L'apply échoue avant que quoi que ce soit ne soit modifié. C'est voulu : activer IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Rallly injoignable par quiconque.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Rallly (y compris SMTP) via Cloud NAT. Vérifiez que le service répond toujours.

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ; page `Error 404 (Not Found)!!1` de Google = autorisation invoker manquante ; page 404 propre à Rallly = mauvais chemin.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec le `enable_cdn` du Lab 10.
- **IAP bloque également les participants aux sondages.** Toute personne ouvrant le lien d'un sondage doit franchir l'IAP, ce qui destine IAP à une instance d'équipe interne, et non à des sondages partagés avec des invités externes.
- De nombreux fournisseurs refusent une adresse `mail_from` que vous n'avez pas vérifiée auprès d'eux ; l'envoi échoue alors même que l'authentification a réussi.
- `smtp_host` décrit comme activant les « alertes de réponse aux sondages » est un texte provenant d'un autre produit ; Rallly utilise les e-mails pour les codes de connexion et les notifications de sondage.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

Désactiver IAP restaure la liaison invoker publique. Conservez vos paramètres SMTP s'ils fonctionnent — les valeurs par défaut ne peuvent pas envoyer d'e-mails.

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** acheminer la configuration et les identifiants vers le conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en texte clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en texte clair portant un nom d'identifiant en secret · ajouter une annotation de service personnalisée et des étiquettes de service.
**Durée :** 20–30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | voir `variables.tf` | Yes | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour la configuration non sensible de Rallly, telle que les paramètres SMTP, les indicateurs de fonctionnalités (feature flags) ou les points de terminaison d'API. Pour les valeurs sensibles, utilisez secret_environment_variables à la place. (ex. : &#123; EMAIL_SMTP_HOST = "smtp.example.com", EMAIL_SMTP_PORT = "587" &#125;) |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement dans la révision Cloud Run. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. La valeur du secret est résolue à l'exécution ; le texte clair n'est jamais stocké dans l'état Terraform. (ex. : &#123; API_KEY = "my-api-key-secret", DB_PASSWORD = "rallly-db-password" &#125;) |
| `protect_sensitive_environment_variables` | `true` | Yes | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation pour les secrets gérés par Secret Manager. Configure une notification Pub/Sub pour alerter lorsqu'une rotation est requise. Spécifié sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (ex. : '2592000s' pour 30 jours, '7776000s' pour 90 jours) |
| `secret_propagation_delay` | `30` | Yes | Temps d'attente en secondes après la création ou la mise à jour d'un secret avant de poursuivre les opérations dépendantes. Permet à la réplication globale de Secret Manager de se terminer avant que l'application n'essaie de lire la valeur du secret. Augmentez cette valeur si les déploiements échouent avec des erreurs de secret introuvable. Plage valide : 0–300. (ex. : 30) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les stratégies de restriction de localisation de l'organisation) :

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

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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

Rallly ignore les variables `LAB_*` et `API_KEY` ; elles illustrent uniquement le mécanisme. Les paramètres réels de Rallly vont dans les deux mêmes maps, mais pour SMTP, utilisez les champs dédiés du Groupe 5 (Lab 5).

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence secrète y figure — et pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`.

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (Lab 10), rien n'est soumis à une rotation.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, puis appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier les sauvegardes de base de données, en effectuer une à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier le planning et la rétention des sauvegardes · exécuter une sauvegarde à la demande et trouver le fichier · voir quel fichier une restauration lit réellement.
**Durée :** 20 à 30 min · **Coût :** faible (stockage dans un bucket) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron définissant l'heure d'exécution du job automatisé de sauvegarde de la base de données et du NFS. Utilise le format cron Unix standard en UTC. Laissez vide pour désactiver les sauvegardes planifiées. (ex. : '0 2 * * *' pour tous les jours à 02:00 UTC, '0 */6 * * *' toutes les 6 heures) |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-$SERVICE-backups` : une fois qu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes et conserve les trois plus récentes. Ne correspond pas à une règle de cycle de vie du bucket. |
| `enable_backup_import` | `false` | **Non** | Exécute `$SERVICE-backup-import` lors de l'apply pour restaurer `backup_file`. Avec `database_type = "NONE"`, il exécute `$SERVICE-files-import` à la place, ce qui restaure les fichiers d'un site disposant d'un dossier sur le disque partagé ou d'un bucket dédié, et est rejeté lors du plan lorsque le site ne possède ni l'un ni l'autre. |
| `backup_source` | `"gcs"` | **Non** | Système source à partir duquel le fichier de sauvegarde est récupéré pour l'importation. Utilisez 'gcs' pour importer depuis un chemin Cloud Storage, ou 'gdrive' pour importer depuis un ID de fichier Google Drive. GCS est recommandé pour la production en raison d'une meilleure sécurité et de performances accrues. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde à importer. Utilisez 'auto' pour détecter automatiquement le format à partir de l'extension du fichier. Pour les sources GCS, tous les formats sont pris en charge. Pour les sources Google Drive, utilisez 'sql', 'tar' ou 'zip'. Utilisé uniquement lorsque enable_backup_import est à true. (ex. : 'sql', 'gz', 'tar') |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à restaurer, situé dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, et non un URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true. (ex. : 'backup.sql', '2024-01-15-dump.sql.gz') |

**Quel fichier une restauration lit.** L'importation lit `backup_file`, un nom de fichier simple situé dans le bucket de sauvegardes du module (par défaut `backup.sql`) ; ainsi, `enable_backup_import = true` restaure `gs://gcs-$SERVICE-backups/<backup_file>`. Rien ne prépare ce fichier pour Rallly ; téléchargez d'abord votre dump sous ce nom (voir la section *Pour aller plus loin*). L'ancien champ `backup_uri` est masqué et inutilisé.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code Socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Attendez-vous au nouveau planning, à une unique règle de cycle de vie qui supprime uniquement `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : dès sa prochaine exécution, il supprime les archives dans `backups/` plus anciennes que cette période et conserve les trois plus récentes), ainsi qu'à un nouveau fichier de dump dans le bucket de sauvegardes après l'export.

#### Pour aller plus loin {#explore-further-5}

- Déclenchez le parcours planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restauration (lue à partir du code, non exécutée sur ce module).** Une sauvegarde ne s'injecte que dans une base de données **vide** ; sur un site contenant des données, l'importation s'arrête et ne modifie rien. Par conséquent, effectuez un second déploiement avec un autre `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`. Rallly applique toute migration Prisma plus récente lors de son prochain démarrage.

#### Points de vigilance {#watch-out-for-5}

- Un dump restauré dans un déploiement différent emporte les sondages et les utilisateurs, mais les sessions signées avec le `NEXTAUTH_SECRET` de l'ancien déploiement n'y sont pas valides ; tout le monde doit se reconnecter.
- Activer `enable_backup_import` sans avoir préalablement téléchargé `backup.sql` génère un job d'importation sans fichier à lire.

#### Rétablir {#revert-5}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer l'autorisation binaire pour le service, observer ses actions et ses limites, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer l'autorisation binaire et relire le paramètre depuis le service et ses éléments associés · observer une protection au moment du plan sur les options de Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur un push · *(externe)* promouvoir une version de dev vers staging puis prod.
**Durée :** 20 min (autorisation binaire) / 40+ min (CI/CD) · **Coût :** aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub sous votre contrôle et soit un jeton d'accès personnel (portée `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. L'autorisation binaire ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Crée une connexion GitHub Cloud Build v2 et un déclencheur (trigger) sur push. Nécessite `github_repository_url` (vérification au moment du plan) et un jeton ou un jeton enregistré existant. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui | Jeton d'accès personnel (PAT) GitHub utilisé pour authentifier Cloud Build auprès du dépôt GitHub. Requis lorsque enable_cicd_trigger est à true. Pour le générer : GitHub Settings → Developer settings → Personal access tokens → Generate new token (classic). Portées requises : repo, admin:repo_hook, workflow, read:user, user:email, read:org. Exclusif avec github_app_installation_id. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build, utilisé comme alternative à un jeton d'accès personnel pour s'authentifier auprès de GitHub. Pour le trouver : GitHub Settings → Applications → Configure Google Cloud Build → copiez l'ID depuis l'URL (ex. : .../installations/12345678). Exclusif avec github_token. Préféré pour les dépôts au niveau de l'organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `description`, `substitutions`. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer le pipeline CI/CD des déploiements Cloud Build directs vers un pipeline Google Cloud Deploy géré avec des étapes de promotion définies. Permet une livraison progressive contrôlée avec des approbations facultatives entre les étapes. Lorsqu'il est activé, Cloud Build crée automatiquement une version Cloud Deploy déployée sur dev ; la promotion vers staging et prod s'effectue via la console Cloud ou la commande 'gcloud deploy releases promote'. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Chaque étape crée une cible Cloud Deploy et un service Cloud Run associé. Les noms des étapes deviennent des noms de profil Skaffold et doivent être uniques. Définissez require_approval = true pour imposer une validation manuelle avant la promotion. Utilisé uniquement lorsque enable_cloud_deploy est à true. Pipeline par défaut : dev → staging → prod (prod nécessite une approbation). Exemple : [&#123; name = "dev", require_approval = false, auto_promote = true }, &#123; name = "prod", require_approval = true }]. La suppression d'une étape de la liste supprime la base de données et les buckets correspondants. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique d'autorisation binaire du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestations. La politique s'applique à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Autorisation binaire (sans configuration externe) :

```hcl
enable_binary_authorization = true
```

Ce module masque `binauthz_evaluation_mode` et ne le transmet pas ; par conséquent, la valeur par défaut du socle, `ALWAYS_ALLOW`, s'applique chaque fois que le module crée la politique lui-même.

CI/CD (externe — uniquement si vous disposez d'un dépôt et d'identifiants) :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$", ignored_files = ["**.md"] }
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour**. `enable_binary_authorization` n'est pas modifiable sans risque : le service est mis à jour avec une référence de politique d'autorisation binaire et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Socle ; cette étape n'a pas été réexécutée sur ce module.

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

Attendez-vous à un déclencheur dont le nom contient votre tenant et le nom de votre application, ainsi qu'à un nouveau build (et une nouvelle révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-6}

- **Protection.** Soumettez `enable_cloud_deploy = true` sans `enable_cicd_trigger` : le plan échoue avec un message explicite.
- **Cloud Deploy** *(externe)* : lorsque le déclencheur fonctionne, définissez `enable_cloud_deploy = true` et inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"`. Ce module ne déclare **pas** `cicd_enable_cloud_deploy`, la valeur par défaut du socle (`false`) s'applique donc : le pipeline de livraison est créé, mais les builds de la CI/CD n'y sont pas acheminés et ne créent aucune version. La promotion à travers les étapes ne peut par conséquent pas être pilotée depuis le formulaire de ce module. *Non testé sur ce module.*

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, toutes les images s'exécutent. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; ce paramètre se trouve dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière compris.
- Cloud Deploy constitue un **second parcours de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image à la manière du parcours direct.
- Le jeton GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false` et `enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données Rallly dans le cadre d'un déploiement.

**Vous allez :** stocker deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils se sont exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket pour les scripts. Ce lab utilise le bucket par défaut `gcs-$SERVICE-data` du module, qui existe tant que `create_cloud_storage` et la liste `storage_buckets` par défaut sont conservés.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute le job `$SERVICE-custom-sql`, en lançant chaque `.sql` sous le chemin dans l'ordre lexicographique. Nécessite un bucket, un chemin et une base de données (vérifications au moment du plan). |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL à exécuter sur la base de données (sans le préfixe gs://). Le compte de service Cloud Run doit disposer d'un accès en lecture à ce bucket. Requis lorsque enable_custom_sql_scripts est à true. (ex. : 'my-sql-scripts-bucket') |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Tous les fichiers .sql trouvés sous ce préfixe sont exécutés dans l'ordre lexicographique. Nommez les scripts avec des préfixes numériques pour contrôler l'ordre d'exécution (ex. : '001_schema.sql', '002_data.sql'). Requis lorsque enable_custom_sql_scripts est à true. (ex. : 'scripts/init/', 'migrations/v2/') |
| `custom_sql_scripts_use_root` | `false` | Oui | `true` s'exécute en tant qu'utilisateur root de l'instance au lieu de l'utilisateur de l'application. |
| `nfs_instance_name` | `""` | **Non** | Cible une VM NFS spécifique au lieu de recourir à la découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une VM NFS intégrée (inline) (mode autonome uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**`nfs_instance_name` et `nfs_instance_base_name`** se trouvent également dans ce groupe. Ils déterminent le serveur
NFS monté à `nfs_mount_path` : une VM existante par son nom, ou le nom de base pour celle que ce
déploiement crée lorsqu'aucune n'est trouvée. Ils n'ont d'importance que si vous activez `enable_nfs`
(Lab 11 ; il est désactivé par défaut ici). Laissez les deux vides sur un socle `Services_GCP`,
lequel fournit le serveur.

#### Étape 1 — Configurer {#step-1--configure-7}

Stocker deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre échoue de manière explicite.
Ils utilisent leur propre table et ne touchent pas aux tables de Rallly :

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-data/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-data"   # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sqlscripts"
custom_sql_scripts_use_root = false                  # prove the app user has enough privilege
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Crée et exécute le job `$SERVICE-custom-sql` (~2 à 3 min) ; l'apply échoue si un script échoue.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Attendez-vous à `Found 2 SQL script(s)`, puis à `01-create.sql` avant `02-insert.sql`, et à aucun `relation does not exist`.

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-ext.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et relancez avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait rien silencieusement).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- Ne modifiez pas les tables propres de Rallly de cette manière : ses migrations Prisma gèrent ce schéma.
- `use_root = true` exécute du SQL arbitraire avec des privilèges globaux à l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket et le chemin ; faites un apply. Supprimez les fichiers
stockés : `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. La table `lab_order` reste dans la base de données ; supprimez-la
depuis Cloud SQL Studio si vous le souhaitez.

---

### Lab 10 — Cloud Armor et CDN (Groupe 10) {#lab-10--cloud-armor--cdn-group-10}

> **Objectif :** placer un équilibreur de charge HTTPS global (Global HTTPS Load Balancer) doté d'un WAF Cloud Armor et d'un CDN en amont du service, et prouver que le WAF bloque les attaques.

**Vous allez :** voir la protection CDN-sans-Armor se déclencher · provisionner l'équilibreur de charge, la règle et un certificat nip.io sans configuration · confirmer que la règle est associée et que le CDN est activé · observer une sonde XSS se transformer en une erreur 403 · voir l'URL directe `run.app` fermée.
**Temps :** 30 à 40 min (l'émission du certificat prend 10 à 30 min) · **Coût :** **oui** — les règles de transfert, une IP globale et la règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun ; un domaine personnalisé est optionnel et nécessite le contrôle du DNS.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une règle de sécurité Cloud Armor WAF (Web Application Firewall) sur l'équilibreur de charge applicatif. Offre une protection contre les attaques web courantes, y compris les menaces du top 10 de l'OWASP, l'atténuation des attaques DDoS et des contrôles de listes d'autorisation/refus d'adresses IP. Nécessite qu'un équilibreur de charge soit configuré. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées à contourner certaines restrictions réseau pour l'accès administratif. À utiliser pour autoriser des plages IP de bureau ou de VPN pour un accès direct au service Cloud Run ou à Cloud SQL. (ex. : ['203.0.113.0/24', '198.51.100.0/24']) |
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Le module provisionne des certificats SSL gérés par Google pour chaque domaine. Le DNS doit être configuré pour pointer vers l'IP de l'équilibreur de charge avant que les certificats ne puissent être provisionnés. Utilisé uniquement lorsque enable_cloud_armor est à true. (ex. : ['app.example.com', 'www.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global pour mettre en cache les ressources statiques et les réponses d'API aux emplacements de périphérie (edge locations) de Google. Réduit la latence pour les utilisateurs finaux et décharge le trafic du service Cloud Run. Utilisé uniquement lorsque enable_cloud_armor est à true. |

#### Étape 1 — Configurer {#step-1--configure-8}

1. *(Vérification de la protection.)* Soumettez `enable_cdn = true` seul : le plan échoue — il n'y a pas d'équilibreur de charge auquel attacher le CDN.
2. Définissez :

```hcl
enable_cloud_armor = true
enable_cdn         = true
admin_ip_ranges    = ["203.0.113.0/24"]   # a SPECIFIC trusted range (documentation range here) — never 0.0.0.0/0
# application_domains = ["app.<your-domain>"]   # optional: then add a DNS A record to the LB IP
```

#### Étape 2 — Appliquer {#step-2--apply-8}

**Update**. Crée environ 17 ressources (~5 à 8 min). Le trafic entrant (ingress) du service change, l'URL `run.app` se ferme donc.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
export LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
export LB_HOST="${LB_IP//./-}.nip.io"
echo "https://$LB_HOST"

# 1. Policy exists and 2. is ATTACHED to the backend; 3. CDN is on
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="yaml(securityPolicy,enableCDN)"                         # expect …/$SERVICE-waf-policy, enableCDN: true
# 4. Rules: admin allow at 100, WAF 1000–1003, rate-based ban at 2000, default allow last
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules.priority,rules.action,rules.match.config.srcIpRanges)"

# Certificate status (PROVISIONING until it is ACTIVE)
gcloud compute ssl-certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.status)"

# Through the LB (once the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"   # expect the same answer as Task 2
curl -s -o /dev/null -w "direct run.app: %{http_code}\n" "$SERVICE_URL/"   # expect 404 (ingress)
```

Testez ensuite le WAF. Prévoyez **5 à 10 minutes après l'apply** pour que les règles prennent effet :

```bash
curl -s -o /dev/null -w "XSS:  %{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E"   # expect 403
curl -s -o /dev/null -w "SQLi: %{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27%3D%271"          # expect 403
curl -s -o /dev/null -w "OK:   %{http_code}\n" "https://$LB_HOST/"                                       # expect the Task 2 answer
```

Une page Rallly via l'équilibreur de charge prouve la chaîne — LB → Cloud Armor → NEG sans serveur (serverless NEG) → Cloud Run → Cloud SQL. Les sondes de santé (health checks) du backend ne sont pas prises en charge pour les NEG sans serveur, la réponse HTTP constitue donc le seul signal.

#### Pour aller plus loin {#explore-further-8}

- `curl -sI "http://$LB_HOST/"` renvoie une redirection vers `https://$LB_HOST/` — en préservant l'hôte. Un appel par IP nue provoque une non-concordance de certificat ; utilisez toujours l'hôte nip.io.
- Rallly construit ses liens de sondage et ses rappels de connexion à partir de `NEXT_PUBLIC_BASE_URL`/`NEXTAUTH_URL`,
  qui pointent toujours vers l'URL `run.app` que l'équilibreur de charge vient de fermer. Pour
  servir Rallly via l'équilibreur de charge, définissez `base_url` (Lab 3) sur `https://$LB_HOST` (ou votre
  domaine) lors de la même mise à jour ou d'une mise à jour ultérieure ; sinon, les liens de
  sondage et les connexions aboutiront à une adresse qui renvoie désormais une erreur 404.
- Derrière l'équilibreur de charge, `X-Forwarded-For` contient votre IP suivie de l'ajout de l'équilibreur de charge ; seule l'entrée **la plus à droite** est digne de confiance.
- Récupérez la même ressource statique deux fois (un chemin `/_next/static/…` issu de la source de la page) et cherchez un en-tête `Age` pour observer la mise en cache par le CDN ; les pages et les réponses d'API de Rallly sont dynamiques.

#### Points de vigilance {#watch-out-for-8}

- Ne laissez pas une requête vers l'URL directe `run.app` servir de signal de santé — elle est fermée par conception une fois que l'équilibreur de charge est activé.
- Le certificat d'un domaine personnalisé reste `PROVISIONING` tant que son enregistrement DNS A ne pointe pas vers `$LB_IP`.
- Ne placez jamais `0.0.0.0/0` dans `admin_ip_ranges` ; cela dispense tout le monde du WAF.

#### Rétablir {#revert-8}

```hcl
enable_cdn         = false
enable_cloud_armor = false
admin_ip_ranges    = []
```

L'équilibreur de charge, le certificat, l'IP et la règle sont détruits et le trafic entrant (ingress) revient à votre valeur `ingress_settings` (`all`), rouvrant l'URL `run.app`. Si vous avez utilisé un domaine personnalisé, supprimez vous-même son enregistrement DNS.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter des buckets et un point de montage GCS Fuse, et prouver qu'un fichier écrit dans le point de montage survit à une nouvelle révision.

**Vous allez :** ajouter un bucket et un point de montage GCS Fuse · y écrire un fichier · forcer une nouvelle révision et le relire.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées dans le test de référence.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Commutateur principal pour `storage_buckets`. |
| `storage_buckets` | see `variables.tf` | **Non** | Liste des buckets GCS à provisionner pour l'application. Chaque entrée définit un bucket avec un suffixe de nom (ajouté au nom du projet et de l'application), une classe de stockage, un versionnage, des règles de cycle de vie et des contrôles d'accès. Utilisé uniquement lorsque create_cloud_storage est défini sur true. Exemple : [&#123; name_suffix = "data", location = "US", storage_class = "STANDARD", force_destroy = true, versioning_enabled = false, public_access_prevention = "enforced" }]. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run en tant que volume persistant partagé. Rallly stocke tout son état dans PostgreSQL et n'a pas besoin de système de fichiers partagé, cette valeur est donc définie sur false par défaut. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Rallly lira et écrira les fichiers partagés à ce chemin. Utilisé uniquement lorsque enable_nfs est défini sur true. (par ex., '/mnt/nfs', '/mnt', '/data') |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes de système de fichiers à l'intérieur du conteneur à l'aide de GCS Fuse. Chaque entrée spécifie le nom du bucket, le chemin de montage dans le conteneur et des options de montage facultatives. Nécessite l'environnement d'exécution gen2. Exemple : [&#123; name = "assets", bucket_name = "my-assets-bucket", mount_path = "/rallly/uploads", readonly = false }]. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée le trousseau de clés CMEK du projet/`storage-key` s'il est absent et accorde au compte de service les droits de chiffrement/déchiffrement sur celui-ci. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé KMS Artifact Registry et l'accorde à l'identité de service du registre. **[Externe]** dans le sens où cela modifie l'état KMS du projet. |

**Où Rallly conserve ses données.** Dans PostgreSQL — sondages, participants, votes et utilisateurs. La configuration de Rallly ne demande aucun bucket ni aucun volume pour l'application (`module_storage_buckets` est vide), et `enable_nfs` a pour valeur par défaut `false`. La liste par défaut `storage_buckets` crée tout de même `gcs-$SERVICE-data`, que Rallly ne lit ni n'écrit jamais ; il est utile comme emplacement de staging (Lab 9). Redis est désactivé dans ce wrapper, donc activer NFS fournirait un partage et rien d'autre. Les buckets et les points de montage que vous ajoutez ici sont destinés à votre propre usage.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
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

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# expect gcs-$SERVICE-data, gcs-$SERVICE-media and gcs-$SERVICE-backups
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /mnt/gcs-media, and /cloudsql
```

**Écrire-redémarrer-lire.** Écrivez un objet dans le bucket, forcez une nouvelle révision et confirmez que l'objet est toujours présent et visible par le point de montage de la nouvelle révision :

```bash
echo "lab file $(date -u)" | gcloud storage cp - "gs://gcs-$SERVICE-media/lab.txt"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-media/lab.txt"     # the same text
```

Le point de montage est le bucket, le contenu survit donc à chaque révision. (La **Mise à jour** suivante supprime à nouveau la variable `LAB_RESTART` ; c'est sans conséquence.)

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- La suppression d'une entrée de `storage_buckets` (y compris la valeur par défaut `data`) supprime ce bucket et son contenu (`force_destroy` a pour valeur par défaut true). Transmettre la liste **remplace** la valeur par défaut, redéfinissez donc `data` si vous l'utilisez (ce que fait le Lab 9).
- `enable_nfs` n'est pas modifiable sans risque et n'a pas été testé sur ce module ; Rallly n'utilise pas de système de fichiers partagé, il n'y a donc aucune raison de l'activer pour Rallly lui-même.

#### Rvenir en arrière {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data", location = "" }]
gcs_volumes     = []
```

Cela supprime `gcs-$SERVICE-media` et le point de montage supplémentaire.

---

### Lab 12 — Backend de base de données (Group 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver l'identité de la base de données de Rallly, voir quels paramètres la nomment réellement, et faire pivoter son mot de passe automatiquement sans perturber Rallly.

**Vous allez :** lire le nom de la base de données, l'utilisateur et l'hôte à partir de la révision · confirmer quelles variables sont inertes · activer la rotation automatique des mots de passe et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `db_name` | `"rallly"` | Oui | Nom de la base de données PostgreSQL à créer au sein de l'instance Cloud SQL. Injecté dans l'application Rallly en tant que variable d'environnement DB_DATABASE. — le renommage nécessite une migration manuelle des données. (par ex., 'rallly', 'rallly_prod') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"rallly"` | Oui | Nom de l'utilisateur de base de données créé pour l'application Rallly. Injecté dans l'application en tant que variable d'environnement DB_USER. Le mot de passe est généré automatiquement, stocké dans Secret Manager et injecté en tant que DB_PASSWORD. (par ex., 'rallly', 'rallly_svc') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_type` | `"POSTGRES_15"` | **Non** | Type de base de données : MYSQL, POSTGRES, SQLSERVER (ou des versions spécifiques telles que MYSQL_8_0, POSTGRES_15). (par ex., 'MYSQL' ou 'POSTGRES') |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré (16–64). Le modifier sur un déploiement en cours d'exécution interrompt la connexion à la base de données — voir *Points de vigilance*. |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation des mots de passe de base de données à l'aide de Cloud Run et d'Eventarc. Lorsqu'il est activé, le mot de passe de la base de données pivote selon la planification définie par secret_rotation_period, et la nouvelle valeur est propagée à l'application via Secret Manager. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run pour récupérer la nouvelle valeur de secret. Permet à la réplication de Secret Manager de se terminer avant que l'application ne se reconnecte. (par ex., 90) |

**`db_name` et `db_user` ne nomment rien.** Leurs descriptions indiquent qu'ils sont injectés en tant que `DB_DATABASE` et `DB_USER`. Le socle crée toujours la base de données et l'utilisateur avec des noms dérivés du nom du service (`$SERVICE`, les tirets sont remplacés par des underscores) et les injecte en tant que `DB_NAME` et `DB_USER` ; le point d'entrée de Rallly construit `DATABASE_URL` à partir de ceux-ci (ses valeurs de repli `rallly` ne s'appliquent que lorsque ces variables sont absentes, ce qui ne se produit jamais ici). Laissez les deux sur leurs valeurs par défaut (`rallly`). Les variables d'alias `DB_*` (`db_host_env_var_name` et les autres) sont des variables de configuration de la plateforme dans ce module (Annexe), et non du formulaire ; Rallly n'en a pas besoin.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Ajoute le job de rotation, un service de répartition, un déclencheur Eventarc et un compte de service de rotation dédié (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The database identity the revision uses
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_NAME|DB_USER|DB_PASSWORD"
```

Attendez-vous à ce que `DB_HOST = /cloudsql/<project>:<region>:<instance>`, `DB_NAME` et `DB_USER` soient égaux au nom du service avec des underscores, et à ce que `DB_PASSWORD` soit une référence de secret.

Faites à présent pivoter le mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à voir une ligne de fin de rotation, une nouvelle version `ENABLED` et la précédente `DISABLED` (conservée pour le retour arrière). Les instances lisent le mot de passe au démarrage — le point d'entrée de Rallly le place dans `DATABASE_URL` une seule fois — forcez donc une nouvelle instance (effectuez une **Mise à jour** avec une modification inoffensive telle que `environment_variables = { ROTATION_CHECK = "1" }`), puis ouvrez le sondage de votre Tâche 2 : cette page lit la base de données. Vérifiez dans les journaux de révision s'il y a des erreurs de connexion Prisma :

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 | grep -i -E "prisma|P1000|P1001|authentication"
```

La rotation s'exécute également selon sa propre planification : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance=<instance> --project="$PROJECT"`) et `DB_NAME` reste inchangé.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager alors que la base de données contient toujours l'ancien. Réparez cela en réexécutant le job de base de données idempotent :
  `gcloud run jobs execute "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --wait`
  (il exécute `ALTER ROLE … PASSWORD` avec le secret actuel).
  Utilisez `enable_auto_password_rotation` pour changer les mots de passe.
- **Ne modifiez pas `database_type`.** Rallly s'exécute exclusivement sur PostgreSQL ; son point d'entrée construit une URL `postgresql://` et le job `db-init` utilise `psql`.
- Conservez `enable_cloudsql_volume = true` (Lab 4). La description du module indique que sur TCP via IP privée (où le point d'entrée utilise `sslmode=require`), le client Prisma de Rallly vérifie le certificat du serveur et échoue face à l'autorité de certification de Cloud SQL ; le socket évite cela. *Non mesuré ici.*

#### Revenir en arrière {#revert-10}

Définissez `enable_auto_password_rotation = false` et appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte de rotation sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs uniques et récurrents autour de Rallly sans perdre le
> job essentiel `db-init` du module.

**Vous allez :** enchaîner votre propre job après le job intégré `db-init` · ajouter un job planifié qui
vérifie les réponses Rallly · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Liste des jobs Cloud Run exécutés une seule fois pendant ou après le déploiement pour initialiser l'application. Les utilisations courantes incluent les migrations de schéma de base de données, le chargement de données de test (seed) et la compilation d'assets. Chaque job s'exécute séquentiellement dans l'ordre de la liste, sauf si depends_on_jobs est spécifié. Définissez execute_on_apply = true pour exécuter le job à chaque apply Terraform. Exemple : [&#123; name = "db-migrate", image = "rallly/rallly:latest", command = ["npx", "rallly", "database", "migrate:latest"], execute_on_apply = true }]. |
| `cron_jobs` | `[]` | Yes | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. Chaque entrée définit le conteneur du job, le planning au format cron, les limites de ressources et des montages de volume NFS ou GCS facultatifs. Définissez paused = true pour désactiver un job sans le supprimer. Exemple : [&#123; name = "cache-purge", schedule = "0 */4 * * *", image = "rallly/rallly:latest", command = ["npx", "rallly", "cache", "clear"] }]. |

Les jobs par défaut du module sont `db-init` (il crée ou met à jour le rôle, crée la base de données
et accorde les droits sur le schéma), récapitulés ci-dessous, et `rallly-first-admin` (il crée
l'administrateur sur un site sans comptes et ne fait rien sur les autres). Vos propres jobs s'exécutent en parallèle
avec eux ; un job portant le même nom en remplace un autre. Le schéma de Rallly lui-même provient de `prisma migrate deploy` au démarrage du
conteneur, et non d'un job.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # your job, chained after db-init
    name = "lab-marker", description = "Prove a chained init job runs"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab init job ran' && date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "rallly-ping", schedule = "17 * * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -fsS -o /dev/null <service-url>/ && echo rallly-ok"]   # paste $SERVICE_URL
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-rallly-ping` et son déclencheur scheduler, et exécute la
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

gcloud scheduler jobs describe "$SERVICE-rallly-ping-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-rallly-ping-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-rallly-ping\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # rallly-ok
```

Attendu : chaque job d'initialisation a réussi dans l'ordre de la chaîne (`lab-marker` se termine après `db-init`), le
scheduler est `ENABLED` avec votre cron, et l'exécution manuelle consigne dans les logs `rallly-ok` (`curl -f` échoue sur
une erreur 4xx/5xx, utilisez donc un chemin qui a répondu proprement lors de la tâche 2).

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et réappliquez : le job scheduler devient `PAUSED`.
- Le script `db-init` se termine en envoyant une requête POST `quitquitquit` à un proxy Cloud SQL sur
  `localhost:9091`, en effectuant 30 tentatives à intervalles de 2 secondes. Les jobs Cloud Run n'ont pas de tel proxy,
  de sorte que chaque exécution `db-init` passe environ une minute dans cette boucle après `DB Init complete.` avant de
  s'arrêter ; c'est normal, il ne s'agit pas d'un blocage.

#### Points de vigilance {#watch-out-for-11}

- Les jobs répertoriés dans `initialization_jobs` s'exécutent **en parallèle** des éléments intégrés `db-init` et `rallly-first-admin`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- `script_path` est relatif au répertoire du module, comme indiqué.
- Les jobs d'initialisation contournent le point d'entrée (entrypoint) du conteneur Rallly ; ce sont des conteneurs simples avec votre commande.
- Les jobs Cloud Run nécessitent au moins 1 vCPU / 512 Mo ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Le paramètre par défaut `db-init` du module revient ; vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** comprendre comment les sondes de Rallly sont configurées, obtenir un test de disponibilité (uptime check) qui vous alerte,
> et ajouter votre propre alerte sur métrique.

**Vous allez :** lire les sondes en direct · voir quelles variables de sonde sont actives · créer un test de disponibilité
sur un chemin qui répond 200 · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active (always-on) est requise — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Yes | Configuration de la sonde de démarrage (startup) Cloud Run, qui détermine quand le conteneur Rallly est prêt à recevoir du trafic après son démarrage. Cloud Run ne routera pas les requêtes vers l'instance tant que cette sonde n'aura pas réussi. Utilise le point de terminaison '/api/status' qui reflète l'état de préparation de l'application Rallly et de sa base de données. Exemple : &#123; enabled = true, path = "/api/status", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 20, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Yes | Configuration de la sonde de vivacité (liveness) Cloud Run, qui vérifie périodiquement si le conteneur Rallly en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. Utilise le point de terminaison '/api/status' qui reflète l'état de l'application en direct. Exemple : &#123; enabled = true, path = "/api/status", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Yes | Configuration de la sonde de démarrage standard App_CloudRun transmise directement au service Cloud Run. Contrôle la sonde de démarrage au niveau du service indépendamment de la variable spécifique à Rallly `startup_probe` (qui est transmise à Rallly_Common et configure la sonde du conteneur d'application). Ajustez `startup_probe` pour le comportement de la sonde spécifique à Rallly ; utilisez cette variable uniquement pour les surcharges de sonde du service Cloud Run de bas niveau. Exemple : &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 0, timeout_seconds = 240, period_seconds = 240, failure_threshold = 1 }. |
| `health_check_config` | voir `variables.tf` | Yes | Configuration de la sonde de vivacité (liveness) standard App_CloudRun transmise directement au service Cloud Run. Contrôle la sonde de vivacité au niveau du service indépendamment de la variable spécifique à Rallly `liveness_probe` (qui est transmise à Rallly_Common et configure la sonde du conteneur d'application). Ajustez `liveness_probe` pour le comportement de la sonde spécifique à Rallly ; utilisez cette variable uniquement pour les surcharges de sonde du service Cloud Run de bas niveau. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/status", initial_delay_seconds = 0, timeout_seconds = 1, period_seconds = 10, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **No** | Configuration d'un test de disponibilité (uptime check) Google Cloud Monitoring qui envoie périodiquement des requêtes HTTP à l'application Rallly à partir de plusieurs emplacements mondiaux. Déclenche une alerte si le point de terminaison devient injoignable. Les valeurs check_interval et timeout doivent être spécifiées en secondes avec un suffixe 's'. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (défaut `ALIGN_MEAN`). |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le service.
`startup_probe_config` et `health_check_config` ne sont **pas utilisés** : le socle récupère ses
sondes à partir de la configuration Rallly, qui contient `startup_probe` et `liveness_probe`. Les
valeurs par défaut sont intentionnelles et diffèrent de ce que disent les descriptions ci-dessus (elles mentionnent un contrôle
HTTP `/api/status`) : la sonde de démarrage est de type **TCP** sur le port 3000 — premier contrôle immédiat, puis
jusqu'à 230 échecs espacés de 1 seconde, de sorte que les migrations au premier démarrage disposent d'environ quatre minutes — et la
sonde de vivacité est **désactivée**. Les commentaires du code du module en donnent la raison : `/api/status`
ne renvoie un code 2xx qu'une fois que Rallly indique qu'il est pleinement opérationnel, si bien qu'une sonde de démarrage HTTP à cet endroit ne réussirait jamais et qu'une sonde de vivacité HTTP redémarrerait un conteneur sain. La valeur `path = "/api/status"` qui
subsiste à l'intérieur de l'objet de sonde TCP est ignorée. *Ces observations proviennent des commentaires du module, et non de ce lab.*

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "<a path that returned 200 in Task 2>", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "rallly-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre règle d'alerte.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : un `startupProbe` avec `tcpSocket` et sans `livenessProbe` ; un test de disponibilité
`$SERVICE-uptime-check` sur votre chemin par rapport à l'hôte du service (ou au nom d'hôte de l'équilibreur de charge (load-balancer) si
le Lab 10 est appliqué) ; une règle `$SERVICE-rallly-request-volume`. Dans la console,
**Monitoring → Uptime checks** (Tests de disponibilité) montre que le test réussit depuis plusieurs régions en quelques
minutes.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est intentionnel — un
  test sur un service passant à zéro instance (scale-to-zero) indique soit qu'il est arrêté pendant qu'il dort, soit le maintient actif
  et le facture tacitement comme étant toujours en marche.
- Modifiez `startup_probe_config` et observez l'absence de changement sur la révision — confirmant ainsi quels champs
  sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Le chemin de disponibilité par défaut est `/`. Aucun enregistrement n'indique ce que renvoie le point de terminaison `/` de Rallly ; si la tâche 2 a affiché une
  redirection à cet endroit, un test de disponibilité sur `/` échouera alors que Rallly est sain. Choisissez un chemin qui répond
  directement par 200.
- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal (front-end) de Cloud Run répond lui-même à ce chemin.
- N'activez pas la sonde de vivacité sur `/api/status` (voir ci-dessus).
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit détaillés et demander un périmètre VPC-SC tout en vérifiant honnêtement s'il a été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Temps :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume de Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. Lorsqu'elle est définie sur true, l'accès aux API GCP est restreint aux requêtes provenant de l'intérieur du périmètre VPC-SC configuré, ce qui empêche l'exfiltration de données. Nécessite un périmètre VPC-SC existant dans le projet. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR pour le niveau d'accès réseau ; vide = découverte des sous-réseaux du VPC. |
| `vpc_sc_dry_run` | `true` | Oui | Journalise les violations sans bloquer. Conservez `true` tant que les journaux ne contiennent pas d'erreurs. |
| `organization_id` | `""` | Oui | ID d'organisation numérique ; requis pour les projets imbriqués dans un dossier. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge dans le projet. Capture les événements DATA_READ, DATA_WRITE et ADMIN_READ en plus de l'événement ADMIN_WRITE par défaut. Recommandé pour les environnements soumis à des exigences de conformité. Augmente le volume des journaux et les coûts de stockage Cloud Logging associés. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 10 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update** (~3 à 5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides, **même si vous avez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement produit, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-13}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et recherchez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'apparaît que lorsque la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-13}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP est absente des niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré afin d'éviter de bloquer les administrateurs hors du système.

#### Rétablir {#revert-13}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée un réplica (masculine) immuable ; le trafic bascule vers le plus récent et le plus sain) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les entrées d'instances min/max et en cliquant sur **Update** sur la page de détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le Lab 4.

3. **Mettez à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page de détails du déploiement ; une nouvelle image est buildée ou mise en miroir et un nouveau réplica (masculine) est déployé. Voir le Lab 3.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancez un job de base de données** lorsque les identifiants et la base de données ne sont plus synchronisés (par exemple après une modification de la longueur du mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` sont également relancés à chaque **Update**.

6. **Effectuez une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrez une session de base de données** pour inspection ou maintenance. L'instance partagée utilise généralement uniquement une IP privée, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Surveillez les quotas régionaux.** Un service actif en permanence (always-on) monopolise le quota de processeur Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro réplica (masculine) tout en continuant à rapporter `Ready`.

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

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et consultez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module crée des règles d'alerte pour le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance active (Lab 14) ; confirmez qu'il est au vert sous Surveillance → Tests de disponibilité, et consultez Alertes → Règles.

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Explorateur de journaux** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Réplica (masculine) défectueux / le service ne répond pas :** inspectez le réplica (masculine) le plus récent et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. Un mauvais `container_port` ou une sonde de santé (readiness) sur un chemin que l'application ne dessert pas empêche le réplica (masculine) d'être prêt, tandis que le trafic reste sur le réplica (masculine) précédent.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreur 404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — erreur 404 de l'application, erreur 404 de Google (`run.invoker` manquant ou chemin géré par le front-end comme `/healthz`), ou erreur 404 de l'entrée (ingress) (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply ayant modifié `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. Une ligne `pg_hba.conf … no encryption` ultérieure correspond à la nouvelle tentative sans SSL de psql, et non à un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **Le code de connexion n'arrive jamais :** le serveur SMTP utilise sa valeur par défaut qui ne fonctionne pas (Lab 5) ; lisez les journaux du service pour trouver l'erreur SMTP.
- **Le test de disponibilité échoue sur un service sain :** il sonde `/healthz` via le front-end ; utilisez un chemin desservi par l'application (Lab 14). Aucun test de disponibilité du tout : le service est ramené à zéro réplica (masculine).
- **Données manquantes après un redémarrage :** prouvez où l'application écrit avec un test d'écriture-redémarrage-lecture (Lab 11) — un point de montage sur le mauvais chemin a l'air correct mais reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan (plan) échoue sur IAP, la barrière ou une combinaison de fonctionnalités :** lisez le message — ces mécanismes de protection se déclenchent avant toute modification (Labs 5, 2, 10).
- **Échec du build ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec sous Cloud Build → Historique.
- **Erreurs 403 / de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Lorsqu'une barrière est activée, toute identité extérieure à `fence_administrators` est bloquée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services actifs en permanence (always-on) ; réduisez la voilure des autres services avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Pièges de configuration* du guide de configuration pour connaître les spécificités propres à chaque paramètre.

---

## Tâche 6 — Suppression [Automatisée] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de **Corbeille** (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » le déploiement). Cela supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies dans le bucket partent avec le bucket) | supprimer localement |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la destruction échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP serverless du service — patientez 20 à 30 minutes et relancez **Delete** (Supprimer).

---

### Notes spécifiques à Rallly pour les Tâches 3 à 6 {#rallly-specific-notes-for-tasks-36}

- **Mise à niveau de Rallly.** Épinglez `application_version` à un tag de version (Lab 3). L'image est re-buildée à partir de ce tag et `./docker-start.sh` applique les migrations Prisma au premier démarrage de la nouvelle révision. Effectuez d'abord une sauvegarde (Lab 7) : une migration ne peut pas être annulée en faisant un retour arrière sur la révision.
- **Les secrets Rallly ne sont pas faits pour la rotation.** `SECRET_PASSWORD` et `NEXTAUTH_SECRET` signent les sessions et les tokens ; les remplacer déconnecte tout le monde (Tâche 2, étape 4). `SMTP_PWD` est votre mot de passe de messagerie — modifiez-le via `smtp_password` (Lab 5).
- **La révision ne devient jamais prête.** Lisez d'abord les logs de la révision. Le point d'entrée affiche l'hôte de la base de données et `NEXT_PUBLIC_BASE_URL` avant de passer la main ; une erreur de connexion Prisma après cette ligne pointe vers la base de données (un message concernant un certificat indique du TCP en IP privée : conservez `enable_cloudsql_volume = true` ; un message d'authentification signifie que le mot de passe du rôle et le secret ne correspondent pas — réexécutez `$SERVICE-db-init`, Lab 12). Une sortie pour dépassement de mémoire (out-of-memory) signifie que `memory_limit` est inférieur à 2 Gio.
- **Les liens de sondage ou de connexion pointent vers le mauvais hôte.** `NEXT_PUBLIC_BASE_URL`/`NEXTAUTH_URL` pointent vers un emplacement inaccessible par le navigateur — généralement après que le Lab 10 a fermé l'URL `run.app`. Définissez `base_url` (Lab 3). Les liens déjà envoyés conservent l'ancien hôte.
- **Personne ne peut se connecter.** Rallly connecte les utilisateurs via un code envoyé par e-mail, donc une configuration SMTP défectueuse bloque tous les comptes, y compris les administrateurs. Réparez le SMTP (Lab 5) avant de vous fier aux comptes ; les sondages pour invités continuent de fonctionner entre-temps. Si les e-mails fonctionnent, vérifiez que l'adresse possède un compte : l'inscription est fermée par défaut (Lab 3).
- **Suppression.** La suppression du déploiement supprime la base de données Rallly — chaque sondage, vote et utilisateur. Effectuez d'abord un export (Lab 7).

## Annexe — Variables de câblage de la plateforme du Groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Sécurisé en cas de mise à jour | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf si vous personnalisez le module. (ex. : « Rallly : Déployer la plateforme de données ouvertes Rallly sur Google Cloud Run avec PostgreSQL géré, intégration à Cloud Storage et migrations automatisées. ») |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affiché dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. (ex. : 'https://docs.radmodules.dev/docs/modules/Rallly_CloudRun') |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. (ex. : ['Services_GCP']) |
| `requires_services` | voir `variables.tf` | **Non** | Carte explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut des variables de Services_GCP. La plateforme lit cette carte (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés correspondent en miroir 1:1 aux noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. (ex. : ["Cloud Run", "Cloud SQL (PostgreSQL 15)", "Artifact Registry"]) |
| `credit_cost` | `75` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. (ex. : 100) |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde des crédits avant le déploiement. Si vrai (true), les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai (true) pour qu'il soit répertorié publiquement dans le catalogue ; faux (false) le réserve uniquement aux utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsqu'il est vrai (true), le déploiement échoue au moment de la planification avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir un support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. Remplacez cette valeur par un compte de service propre au projet pour les déploiements en production. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Les révisions plus anciennes dépassant cette limite sont automatiquement supprimées. Les révisions desservant activement du trafic ne sont jamais supprimées. Définissez sur 0 pour désactiver le nettoyage. (ex. : 7) Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'importation lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Modifier ceci ne change rien ; il est conservé pour que les configurations existantes puissent toujours être analysées. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour un verrouillage total. Utilisé uniquement lorsque enable_binary_authorization est vrai (true) et que Services_GCP n'a pas préconfiguré la politique. Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_redis` | `false` | Oui | Active Redis. Rallly stocke tout son état dans PostgreSQL et n'utilise pas Redis, cette option est donc désactivée et non transmise. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis utilisé par Rallly pour la mise en cache et la limitation du taux (rate limiting). Laissez vide pour utiliser par défaut l'IP du serveur NFS lorsque enable_redis est vrai (true). Remplacez par un hôte Redis externe tel qu'une instance Memorystore. (ex. : '10.0.0.5', 'redis.example.internal') |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis écoute. Doit correspondre au port configuré sur l'instance Redis. Rallly l'utilise pour se connecter pour les opérations de cache et de limitation du taux. (ex. : '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec l'authentification activée (AUTH), définissez ceci sur la chaîne d'authentification de l'instance. Masqué dans les plans et les logs, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à cet état. Définir une valeur MODIFIE également ce que le socle (Foundation) injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne soit jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de **l'IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry pour ce déploiement. Agit comme un filet de sécurité — les images dépassant ce nombre sont éligibles à la suppression par d'autres politiques de nettoyage, mais ne sont pas supprimées indépendamment. S'applique uniquement au référentiel créé de manière intégrée (inline) et est limité aux images de ce déploiement par nom de paquet. Définissez sur 0 pour désactiver la protection de rétention. (ex. : 7) Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `delete_untagged_images` | `true` | Oui | Lorsque vrai (true), supprime automatiquement les images de conteneur sans tag (couches orphelines et artefacts de build intermédiaires) du référentiel Artifact Registry créé de manière intégrée. N'affecte que les images associées au nom de l'application de ce déploiement — les autres images du même référentiel ne sont pas touchées. (ex. : true) Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée. Dans un déploiement de socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : configurer 7 jours a laissé la politique du référentiel à 30 jours (la valeur de Services_GCP). |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur sont éligibles à la suppression du référentiel Artifact Registry créé de manière intégrée. Les images comprises dans le décompte max_images_to_retain sont toujours conservées quel que soit leur âge. N'affecte que les images associées au nom de l'application de ce déploiement — les autres images du même référentiel ne sont pas touchées. Définissez sur 0 pour désactiver la suppression basée sur l'âge. (ex. : 30) Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée. Dans un déploiement de socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : configurer 7 jours a laissé la politique du référentiel à 30 jours (la valeur de Services_GCP). |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod) ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service Cloud Run ne peut pas acheminer, par ex. une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (trafic entrant) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par ex. pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Oui | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal en tant que `<NAME>_URL` (ou `output_env_var_name`). Le trafic entrant par défaut est strictement interne (internal-only). |
| `application_database_name` | `"crappdb"` | Oui | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont convertis en underscores). |
| `application_database_user` | `"crappuser"` | Oui | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Oui | Nom lisible par l'homme pour l'interface utilisateur de la plateforme et les tableaux de bord. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire (facultatif `cpu_request`, `mem_request`). |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (le même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir d'images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécutant Terraform (runner) n'a pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécutant. (ex. : 'deployer@my-project.iam.gserviceaccount.com') |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données termine son exécution avant d'annuler l'opération. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer rapidement l'apply au lieu de se suspendre jusqu'à l'expiration du délai global du build. Définissez cette valeur au moins égale aux multiples du délai d'expiration propre au job (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les scripts post-installation écrivent des valeurs dans Secret Manager. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité du plugin pour votre version spécifique de MySQL dans Cloud SQL avant de l'activer. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lorsqu'il est appelé depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lorsqu'il est appelé depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (inline, mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des étiquettes de coût, et exécuter Rallly avec son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Épingler `application_version` et suivre la nouvelle image et la révision qu'elle produit, puis pointer l'URL publique de Rallly vers votre propre domaine |
| Lab 4 — Exécution et mise à l'échelle | Dimensionner le processeur et la mémoire, éliminer les démarrages à froid et répartir le trafic entre les révisions |
| Lab 5 — Ingrès, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app`, placer l'authentification Google devant Rallly et fournir à Rallly un compte SMTP fonctionnel pour que les e-mails de connexion arrivent |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et issues de Secret Manager, observer le déplacement automatique d'une variable nommée d'après ses identifiants vers Secret Manager, et étiqueter/annoter le service |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et identifier le fichier réellement lu lors d'une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Disposer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de Rallly |
| Lab 10 — Cloud Armor et CDN | Placer un load balancer HTTPS global, Cloud Armor WAF et un CDN devant le service, et observer le blocage d'une sonde XSS |
| Lab 11 — Cloud Storage et NFS | Ajouter des buckets et un montage GCS Fuse, et prouver qu'un fichier qui y est écrit survit à une nouvelle révision |
| Lab 12 — Backend de base de données | Trouver la base de données et les identifiants de Rallly, identifier les paramètres qui les nomment réellement et exécuter une rotation automatique des mots de passe de bout en bout |
| Lab 13 — Jobs et tâches planifiées | Ajouter votre propre job d'initialisation chaîné et un job planifié qui vérifie les réponses de Rallly |
| Lab 14 — Observabilité et santé | Lire la sonde de démarrage TCP et la sonde de vivacité désactivée de Rallly, créer un test de disponibilité et ajouter une politique d'alerte personnalisée |
| Lab 22 — VPC Service Controls et journalisation d'audit | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé |
