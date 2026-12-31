---
title: "SparkyFitness sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer SparkyFitness sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/SparkyFitness_CloudRun.md @ ce7fdd13 sha256:0950943a894c -->

# SparkyFitness sur Cloud Run — Guide de lab {#sparkyfitness-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/SparkyFitness_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 40 à 50 minutes, dont une grande partie passée à attendre le premier déploiement et le build de l'image du backend ; chaque lab de fonctionnalité prend 10 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 7 à 8 heures.

SparkyFitness est un outil auto-hébergé de suivi familial des repas, de la condition physique, de l'eau et de la santé : une application web React servie par nginx devant une API Node.js/Express connectée à PostgreSQL. Le module **SparkyFitness on Cloud Run** exécute ces deux composants au sein d'**un seul service Cloud Run v2 multi-conteneur** (gen2) :

- le **frontend** (`codewithcj/sparkyfitness:<application_version>`, préconstruit et mis en miroir dans Artifact Registry) est le conteneur d'entrée (ingress) principal sur le port 80. Son serveur nginx dessert l'application web et effectue un reverse proxy vers `/api`, `/uploads`, `/mcp` et `/health-data` pour atteindre le backend ;
- le **backend** s'exécute en tant que **sidecar** au sein du même pod sur le port 3010, joint par nginx à l'adresse `http://127.0.0.1:3010`. Son image est un build personnalisé minimal `FROM
  codewithcj/sparkyfitness_server` qui ajoute le chiffrement TLS aux trois pools de connexion PostgreSQL de l'application, car sur Cloud Run, le backend accède à Cloud SQL via l'IP privée et Cloud SQL y refuse le TCP non chiffré. Les sidecars Cloud Run ne disposent pas de pipeline de build Foundation ; par conséquent, le wrapper construit lui-même cette image avec Cloud Build, sous un tag dérivé du Dockerfile et de `application_version`.

Les éléments spécifiques à SparkyFitness proviennent de la configuration partagée de l'application SparkyFitness : l'environnement du backend (`SPARKY_FITNESS_*`), le job `db-init` qui crée le rôle de base de données administrateur avec `CREATEDB CREATEROLE` et la base de données, ainsi que trois secrets générés — `SPARKY_FITNESS_API_ENCRYPTION_KEY`, `BETTER_AUTH_SECRET` et `SPARKY_FITNESS_APP_DB_PASSWORD`.
Le backend applique ses propres migrations de base de données à chaque démarrage et crée lui-même un second rôle aux privilèges restreints (`app_db_user`). Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun. Tout l'état de SparkyFitness persisté par le module réside dans PostgreSQL.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de suivi de SparkyFitness. C'est un méli-mélo de labs en un seul : tout le monde déploie et vérifie une référence (baseline), puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 et 2).** Déployer une référence avec les valeurs par défaut et la vérifier, incluant la première connexion. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Les groupes de ce module ne suivent pas la numérotation du socle : les groupes 5 et 7 correspondent aux paramètres propres à SparkyFitness (options de l'application et SMTP). Après la référence, les labs sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun précise son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes configurer → apply → vérifier → explorer → restaurer.
- **Partie 3 — Exploiter, observer, dépanner et supprimer (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer SparkyFitness avec les valeurs par défaut, se connecter et identifier chaque ressource créée | 40–50 min | Référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter SparkyFitness sous son propre compte de service au lieu de celui partagé par le locataire | 20–25 min | Non | Cloisonnement uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le tableau de bord et la description du service, et basculer les deux images SparkyFitness vers une version épinglée (pinned), en traçant la reconstruction du backend et la nouvelle révision | 15–20 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner la mémoire du backend, éliminer les démarrages à froid (cold starts), répartir le trafic entre les révisions et identifier les champs de dimensionnement ignorés par le wrapper | 30–40 min | Oui (instance always-on) | Aucune |
| [Lab 5](#lab-5--module-settings-group-5) | 5 | Fermer l'auto-inscription, nommer un administrateur et configurer le niveau de journalisation et le fuseau horaire du backend | 15–20 min | Non | Aucune |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et depuis Secret Manager, observer le déplacement automatique d'une variable nommée comme un identifiant vers Secret Manager, et ajouter des libellés et des annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--module-settings-group-7) | 7 | Envoyer les e-mails de réinitialisation de mot de passe et de notification via votre fournisseur SMTP, avec le mot de passe stocké dans Secret Manager | 20 min | Non | **[Configuration externe requise]** un compte SMTP |
| [Lab 8](#lab-8--ingress-vpc--iap-group-8) | 8 | Contrôler qui peut accéder à l'URL `run.app` et protéger SparkyFitness derrière une authentification Google sign-in | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 9](#lab-9--backup--maintenance-group-9) | 9 | Modifier la planification de la sauvegarde de la base de données, en effectuer une à la demande et observer le fonctionnement d'une restauration | 20–30 min | Faible | Aucune |
| [Lab 10](#lab-10--cicd--github-integration-group-10) | 10 | Activer Binary Authorization et relire la politique associée ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : un dépôt GitHub + un jeton ou une installation d'App |
| [Lab 11](#lab-11--custom-initialisation--sql-group-11) | 11 | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données SparkyFitness | 20–30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 12](#lab-12--cloud-storage--nfs-group-12) | 12 | Ajouter un bucket et un point de montage GCS Fuse, identifier le conteneur destinataire et découvrir ce que SparkyFitness conserve en dehors de PostgreSQL | 25 min | Faible | Options CMEK : un anneau de clés KMS (créé automatiquement) |
| [Lab 13](#lab-13--database-backend-group-13) | 13 | Localiser la base de données et les identifiants de SparkyFitness, identifier les paramètres qui les définissent réellement et exécuter une rotation automatique des mots de passe de bout en bout | 30–40 min | Low | Aucune |
| [Lab 14](#lab-14--cloud-armor-domains--artifact-registry-group-14) | 14 | Placer SparkyFitness derrière un équilibreur de charge HTTPS global, un WAF et un CDN, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS sous votre contrôle |
| [Lab 15](#lab-15--initialization-jobs--health-checks-group-15) | 15 | Lire le job `db-init` de SparkyFitness, ajouter votre propre job et vérifier qu'il s'exécute en parallèle de `db-init` | 20–25 min | Négligeable | Aucune |
| [Lab 16](#lab-16--observability--health-group-16) | 16 | Consulter les sondes (probes) corrigées par le wrapper sur les deux conteneurs, créer un test de disponibilité (uptime check) sur `/` et ajouter une politique d'alerte personnalisée | 20 min | Faible | Aucune |
| [Lab 17](#lab-17--redis-cache-group-17) | 17 | Identifier précisément les variables Redis injectées par le module (SparkyFitness ne les utilise pas) et observer l'impact de la configuration de `redis_auth` sur ces dernières | 15 min | Non | Aucune |
| [Lab 18](#lab-18--vpc-service-controls--audit-logging-group-18) | 18 | Activer la journalisation d'audit détaillée, tenter de configurer un périmètre VPC-SC et vérifier s'il a effectivement été créé | 20–30 min | Oui (volume de logs) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer SparkyFitness depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser chaque ressource qu'il provisionne, y compris le conteneur secondaire (*sidecar*) du backend et l'image que le module construit pour lui.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en interrogeant le service, le job, le bucket, le secret ou la politique déployés.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas, et identifier lequel des deux conteneurs reçoit un paramètre donné.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable : la plateforme détecte automatiquement si le projet cible existe déjà et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Les rôles IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Toute autre saisie — y compris tout ce qui concerne les labs de fonctionnalités — se modifie ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL`, `DB_SECRET` et `SQL_INSTANCE`.

Un utilitaire utilisé dans plusieurs labs affiche l'environnement des **deux** conteneurs, car le frontend et le backend reçoivent des variables différentes :

```bash
show_env() {   # usage: show_env NAME_REGEX
  gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "
import json,re,sys
pat=re.compile(sys.argv[1])
for c in json.load(sys.stdin)['spec']['template']['spec']['containers']:
    print('--', c.get('name','(main)'), c['image'])
    for e in c.get('env',[]):
        if pat.search(e['name']):
            print('  ', e['name'], '=', e.get('value','<secret ref>'))
" "$1"
}
```

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour en mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les saisies indiquées par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs marqués comme sûrs pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non marqué** génère un avertissement indiquant que le changement risque de détruire ou de remplacer des ressources (par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge). Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non marqués sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison non valide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié : c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis effectuez un **Revert** avant de commencer le lab suivant, sauf si un lab indique qu'un lab ultérieur s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module sont conservés, sauf si vous attribuez le même nom à une nouvelle entrée.
- **Vérifier en lisant l'objet déployé.** Un apply réussi indique seulement que Terraform a terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la politique en direct, ou teste l'end point. Des tests de groupe sur ce module ont révélé que plusieurs paramètres s'étaient appliqués correctement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[appendice](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **SparkyFitness (Cloud Run)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue de confirmation du déploiement (**Deployment Confirmation**) et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis met en miroir l'image du frontend dans Artifact Registry, construit l'image du backend avec Cloud Build (`sparkyfitness-backend:<hash>` dans le dépôt partagé ; ignoré si une image avec ce tag existe déjà), crée le mot de passe de la base de données et les trois secrets SparkyFitness, et exécute les jobs ponctuels : `db-create` du socle, puis `db-init` de SparkyFitness (il crée le rôle administrateur avec `CREATEDB CREATEROLE` et la base de données). Les jobs Cloud Run se terminent avant la création du service. Enfin, le service démarre : le conteneur secondaire du backend en premier (le frontend attend que le port 3010 accepte les connexions), et lors de ce premier démarrage, le backend applique ses migrations et crée le rôle à privilèges limités `<database user>_app`. Les premiers déploiements prennent environ **20 à 35 minutes** ; la création de Cloud SQL pèse lourdement lorsque `Services_GCP` est également créé.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant au nom, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~sparkyfitness" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"; echo "SQL: $SQL_INSTANCE"
   ```

   Si vous avez modifié `application_name`, filtrez sur ce nom au lieu de `sparkyfitness`.

La configuration de base avec les valeurs par défaut : un service, passage à zéro (`min_instance_count = 0`), au maximum deux instances, facturation du processeur basée sur les requêtes. Le conteneur frontend est fixé à 0,5 vCPU / 512 Mo avec une sonde de démarrage TCP sur le port 80 et aucune sonde de vivacité ; le conteneur secondaire du backend dispose de 1 vCPU et de `memory_limit` (1 Go) avec une sonde de démarrage TCP sur le port 3010. Le socket Cloud SQL est monté sur `/cloudsql` uniquement sur le conteneur frontend, qui ne l'utilise pas (voir le lab 4). Le partage NFS est monté sur `/mnt/nfs` (`enable_nfs = true`) sur les deux conteneurs ; le backend y conserve les photos (voir le lab 12). Aucun bucket d'application n'est créé (`storage_buckets = []`) ; le bucket `gcs-$SERVICE-backups` du socle contient les exports de base de données. Redis est désactivé.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(requis)* | **No** | L'identifiant du projet Google Cloud dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant de tenant utilisé pour nommer les ressources. Partagé par tous les modules déployés sur le même tenant dans ce projet : réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères des identifiants de compte de service GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que l'application Web est servie. `/` est le serveur nginx du frontend et ne nécessite aucune connexion :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # expect 200
   ```

   Dans l'enregistrement du 2026-09-08, le frontend a répondu **200** avec le balisage de la vraie application, tandis que l'API backend a répondu **401** sur `/` — le backend n'est pas conçu pour être ouvert dans un navigateur. Un code 200 ici prouve seulement que nginx est démarré. L'endpoint de santé propre au backend est `/api/health` (le chemin utilisé par la sonde de santé de son image et les valeurs par défaut des sondes du module), et nginx transfère `/api` au sidecar ; les enregistrements de test n'indiquent pas ce que ce chemin a renvoyé via l'URL publique, considérez-le donc comme une vérification à tester plutôt que comme un résultat connu. La première connexion ci-dessous est l'étape qui prouve que le backend et la base de données fonctionnent.

2. Affichez les deux conteneurs et les informations qui leur ont été transmises (les valeurs secrètes sont affichées uniquement sous forme de références) :

   ```bash
   show_env 'SPARKY_FITNESS_(SERVER|FRONTEND|DB_|APP_DB|DISABLE|ADMIN)|BETTER_AUTH|NGINX|^DB_HOST$'
   ```

   Attendu, en deux blocs. Le frontend (la copie Artifact Registry de `codewithcj/sparkyfitness`) possède `SPARKY_FITNESS_SERVER_HOST = 127.0.0.1`, `SPARKY_FITNESS_SERVER_PORT = 3010`, `NGINX_RATE_LIMIT = 5r/s` et `SPARKY_FITNESS_FRONTEND_URL = https://<service>-<project-number>.<region>.run.app` — le wrapper calcule cette URL au moment du plan, car Cloud Run ne substitue pas les variables dans les valeurs de variables d'environnement. Le sidecar (`…/sparkyfitness-backend:<hash>`) possède les mêmes `SPARKY_FITNESS_FRONTEND_URL`, `SPARKY_FITNESS_DB_HOST` = **l'IP privée** Cloud SQL (et non la socket — c'est le correctif TLS dans son image qui permet à cette connexion de réussir), `SPARKY_FITNESS_DB_NAME` et `SPARKY_FITNESS_DB_USER` égal au nom du service avec des traits de soulignement à la place des tirets (et non `sparkyfitness_db`/`sparky`), `SPARKY_FITNESS_APP_DB_USER` vide (le script de démarrage le remplit), `SPARKY_FITNESS_DISABLE_SIGNUP = false`, ainsi que `SPARKY_FITNESS_DB_PASSWORD`, `SPARKY_FITNESS_APP_DB_PASSWORD`, `BETTER_AUTH_SECRET` en tant que références de secrets.

3. Ouvrez `$SERVICE_URL` dans un navigateur et **connectez-vous** en tant que `admin@example.com` (ou votre `admin_email`) avec le mot de passe généré :

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~sparkyfitness.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Il s'agit de la vériﬁcation de bout en bout réelle, car elle passe par nginx pour atteindre le backend et PostgreSQL. Modifiez le mot de passe, enregistrez une entrée (un journal de consommation d'eau ou de nourriture) et rechargez la page pour la voir réapparaître. Le compte est un administrateur.

   **L'inscription est fermée sur un nouveau site.** Pour permettre à d'autres personnes de s'inscrire, définissez `registration = "open"` (Lab 5).

4. Découvrez ce que le socle a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~sparkyfitness OR name~$SERVICE" --format="value(name)"
   # the DB password plus …-sparkyfitness-api-encryption-key, …-better-auth-secret, …-app-db-password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"   # gcs-$SERVICE-backups
   gcloud artifacts docker images list "$(gcloud artifacts repositories list --project="$PROJECT" \
     --format='value(name)' --limit=1)" --include-tags 2>/dev/null | grep -i sparkyfitness
   ```

   **Ne faites jamais pivoter `SPARKY_FITNESS_API_ENCRYPTION_KEY` ou `BETTER_AUTH_SECRET` à la légère.** La première est la clé avec laquelle SparkyFitness chiffre les identifiants d'intégration stockés ; la seconde signe les sessions. Remplacer la première rend ces valeurs stockées illisibles ; remplacer la seconde déconnecte tout le monde.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le rapport des coûts et exécuter SparkyFitness sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20–25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — le seul propriétaire d'un projet ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs disposant d'un accès IAM et des notifications d'alerte de surveillance. |
| `resource_labels` | `{}` | Yes | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous SON PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé du tenant cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement les rôles réseau, client Cloud SQL et de journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et que celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application qui exécute des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours d'exécution peut casser une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, son service et ses jobs sont étiquetés, et une politique de refus IAM (deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé du tenant perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes qui peuvent toujours accéder aux ressources cloisonnées de cette application lorsque fence_enabled est activé : quiconque déploie l'application, ainsi que les administrateurs de secours (break-glass). (par ex., ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "fitness" } # lowercase keys/values
dedicated_service_account_id = "sparkyfitness-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles attributions IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: sparkyfitness-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~sparkyfitness-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# SparkyFitness still starts under the new identity: a new revision becomes ready only once the
# backend has read its secrets and reached the database, then sign in again in the browser
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(status.conditions[0].status)"   # True
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application du tenant ; le compte dédié est limité aux secrets de cette application, de sorte qu'il ne peut pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret : `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan sonde d'abord les permissions de l'identité qui procède au déploiement ; si `iam.denyAdmin` ou `tagAdmin` est manquant, **l'opération échoue au moment du plan** avec un message indiquant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne chaque job et le service ; effectuez cette opération lors d'une période calme. Effacer cette valeur replace SparkyFitness sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (le compte est rattaché à l'application) ; ce n'est pas le cas du compte partagé du tenant.
- `support_users` sont de véritables attributions IAM sur le projet, et non de simples destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

La réversion du compte crée une nouvelle révision s'exécutant sous l'identité du compte partagé ; le compte dédié est supprimé par l'apply.

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre le passage à une nouvelle version jusqu'à la création d'une nouvelle image et d'une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"sparkyfitness"` | **Non** | Identifiant interne de l'application. Doit être en minuscules et sans espaces (par ex., 'sparkyfitness'). |
| `display_name` | `"SparkyFitness"` | Oui | Nom lisible par l'homme affiché dans l'interface de la plateforme. |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. |
| `application_version` | `"latest"` | Oui | Version (release) de SparkyFitness à exécuter, sous forme de tag exact de son image. 'latest' désigne la version testée 'v1.14.1', afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. Le même tag est utilisé pour l'image du frontend et du backend ; les tags commencent par 'v'. |

**Ce que chaque paramètre fait réellement dans ce module.**

- `application_version` est le tag des **deux** images amont : le frontend est déployé en tant
  que `codewithcj/sparkyfitness:<version>` (mis en miroir dans Artifact Registry), et le sidecar
  backend est construit `FROM codewithcj/sparkyfitness_server:<version>` (l'argument de build
  `SPARKYFITNESS_SERVER_VERSION`). Une modification attribue au backend un nouveau tag dérivé du contenu, de sorte que le wrapper exécute un
  nouveau Cloud Build et que Cloud Run crée une nouvelle révision.
- `display_name` devient le titre du tableau de bord de surveillance ; `description` est écrit dans la
  description du service Cloud Run. Aucun des deux ne modifie le nom d'une ressource.
- `application_name` fait partie du nom de chaque ressource (service, jobs, secrets, buckets) ; elle n'est pas
  définie comme update-safe pour cette raison.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "SparkyFitness (lab)"                 # dashboard title
description         = "SparkyFitness lab deployment"       # Cloud Run service description
application_version = "<a release tag published for both images>"   # was "latest"; v-prefixed upstream
```

Choisissez un tag qui existe pour **à la fois** `codewithcj/sparkyfitness` et
`codewithcj/sparkyfitness_server` sur Docker Hub ; la description de la variable indique que les tags
commencent par `v` ; un simple `X.Y.Z` n'existe pas.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** avec le mode avancé. L'image du frontend est mise en miroir avec le nouveau tag, l'image du backend
est reconstruite par Cloud Build (plusieurs minutes) sous un nouveau tag, et une nouvelle révision est déployée. Lors de son
premier démarrage, le backend applique les éventuelles nouvelles migrations. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Both container images follow application_version (the backend through its new hash tag)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; [print(c.get('name','(main)'), c['image']) for c in json.load(sys.stdin)['spec']['template']['spec']['containers']]"

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description on the service, title on the dashboard
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep -i "SparkyFitness (lab)"

# The backend build the wrapper ran
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Reconnectez-vous ensuite : votre compte et l'entrée de la Tâche 2 sont toujours là, car ils résident dans
Cloud SQL, et non dans l'un ou l'autre conteneur.

#### Pour aller plus loin {#explore-further-1}

- Relancez l'apply avec la *même* version : le tag du backend est inchangé, le wrapper ignore donc le build
  ("Backend sidecar image already present") et aucune modification du backend n'est déployée.
- Avec `latest`, les deux images utilisent la version testée `v1.14.1`. Pour confirmer ce qui s'exécute,
  lisez le condensé (digest) de la révision (`gcloud run revisions describe <rev> --project="$PROJECT" --region="$REGION" --format=yaml | grep -i digest`).

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement.** Toutes deux sont intégrées dans
  le nom de chaque ressource ; une modification crée un nouveau service, une nouvelle base de données et de nouveaux secrets — incluant un nouveau
  `SPARKY_FITNESS_API_ENCRYPTION_KEY` — et rend les anciens orphelins.
- Un tag qui n'existe que pour l'une des deux images provoque l'échec de la mise en miroir ou du build du backend ; la
  révision en cours d'exécution continue de desservir le trafic.
- Les migrations du backend ne rétrogradent pas ; effectuez un export (Lab 9) avant de modifier la
  version.

#### Rétablir {#revert-1}

```hcl
display_name        = "SparkyFitness"
description         = "SparkyFitness - self-hosted family food, fitness, water, and health tracker"
application_version = "latest"     # triggers another backend build
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner les deux conteneurs SparkyFitness, éliminer les démarrages à froid (cold starts) et déployer en toute sécurité
> avec la répartition du trafic — et apprendre quels champs d'exécution (runtime) ce module n'utilise pas.

**Vous allez :** augmenter la mémoire du backend · maintenir une instance active · autoriser une troisième instance · taguer
et répartir le trafic entre les révisions · confirmer que `cpu_limit` ne change rien.
**Temps :** 30–40 min · **Coût :** oui — `min_instance_count = 1` maintient une instance (1,5 vCPU au total
pour les deux conteneurs) active 24h/24, et avec `cpu_always_allocated = true`, elle est facturée
comme étant toujours active (always-on) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si les services Cloud Run sont déployés. Définissez sur false pour provisionner uniquement l'infrastructure de support. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU pour le conteneur backend de SparkyFitness. (par ex., '1000m') |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire pour le conteneur backend de SparkyFitness. (par ex., '1Gi', '2Gi') |
| `cpu_always_allocated` | `false` | Oui | Si défini sur true, le conteneur conserve son CPU entre les requêtes (facturation basée sur l'instance). Valeur par défaut : false (le CPU n'est facturé que pendant le traitement d'une requête, ce qui coûte moins cher). SparkyFitness exécute des jobs planifiés à l'intérieur du conteneur ; avec la valeur par défaut, ils se mettent en pause entre les requêtes et s'exécutent en retard ou pas du tout. Pour que les traitements s'exécutent à l'heure, définissez cette valeur sur true et min_instance_count sur 1 ; cela implique le coût d'un conteneur toujours actif. |
| `min_instance_count` | `0` | Oui | Nombre minimal d'instances. 0 réduit à zéro en cas d'inactivité (par défaut). |
| `max_instance_count` | `2` | Oui | Nombre maximal d'instances. (par ex., 2) |
| `container_port` | `3010` | Oui | Port TCP sur lequel le backend SparkyFitness (codewithcj/sparkyfitness_server) écoute à l'intérieur de son conteneur sidecar dans le pod. Par défaut à 3010 — ne pas modifier sauf si l'image amont le change. |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé). |
| `timeout_seconds` | `3600` | Oui | Durée maximale d'une requête en secondes. À augmenter pour les opérations d'export longues. Plage valide : 0–3600. |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un sidecar Cloud SQL Auth Proxy permettant les connexions par socket Unix vers Cloud SQL. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource de service Cloud Run. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir les images de conteneurs dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Le frontend nginx intégré à SparkyFitness gère du HTTP/1.1 standard, utilisez donc 'http1'. 'h2c' envoie du HTTP/2 au conteneur, ce que le nginx HTTP/1.1 rejette. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin à l'intérieur du conteneur pour le socket du Cloud SQL Auth Proxy. |
| `traffic_split` | `[]` | Oui | Allocation du trafic entre les révisions Cloud Run pour les déploiements canaris (canary). Le total de toutes les entrées doit être égal à 100. Laissez vide pour la dernière révision uniquement. |

**Ce que chaque paramètre fait réellement dans ce module.** Le service comporte deux conteneurs, et le
wrapper définit lui-même la majeure partie de leur dimensionnement :

- `cpu_limit` n'est **pas utilisé.** Le frontend est fixé à `500m` / `512Mi` dans le wrapper, et le
  CPU du sidecar backend est fixé à `1000m` ; la valeur passée à la
  configuration SparkyFitness est écrasée avant d'atteindre l'un ou l'autre conteneur.
- `memory_limit` **correspond** à la mémoire du sidecar backend.
- `min_instance_count`, `max_instance_count`, `cpu_always_allocated`, `timeout_seconds`,
  `execution_environment`, `traffic_split`, `service_labels` et `service_annotations` s'appliquent à
  l'ensemble du service comme d'habitude.
- `container_port` est uniquement le port de la sonde de démarrage TCP du backend. nginx est relié à
  `127.0.0.1:3010` par un paramètre fixe `SPARKY_FITNESS_SERVER_PORT = 3010`, modifier ce champ ne déplace donc pas
  le backend ; cela pointe simplement la sonde vers un port où rien n'écoute.
- `enable_cloudsql_volume` et `cloudsql_volume_mount_path` montent le socket Cloud SQL dans le
  conteneur **frontend**, qui n'ouvre jamais de connexion à la base de données. Le backend se connecte toujours
  à l'IP privée de l'instance (`SPARKY_FITNESS_DB_HOST`) avec TLS, ces deux champs n'ont donc
  aucun effet sur SparkyFitness.
- `enable_image_mirroring` met en miroir l'image du frontend dans Artifact Registry. L'image du backend
  est construite dans Artifact Registry dans tous les cas.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"   # deliberately changed: see Verify (nothing moves)
memory_limit         = "2Gi"     # the backend sidecar's memory
min_instance_count   = 1         # no cold start for the first visitor
max_instance_count   = 3
service_labels       = { tier = "fitness" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et à **une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "
import json,sys; s=json.load(sys.stdin)
a=s['spec']['template']['metadata'].get('annotations',{})
print('minScale', a.get('autoscaling.knative.dev/minScale'), 'maxScale', a.get('autoscaling.knative.dev/maxScale'))
for c in s['spec']['template']['spec']['containers']:
    print(c.get('name','(main)'), c['resources']['limits'])"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export | grep -E "tier:|lab/owner"
```

Attendu : `minScale 1`, `maxScale 3` ; le frontend toujours sur `cpu 500m, memory 512Mi` ; le backend
sur `memory 2Gi` mais **`cpu 1000m`** — la modification de `cpu_limit` n'a eu aucun effet, bien que l'apply se soit
déroulé avec succès (vert). Confirmez ensuite qu'une instance reste active : attendez 20 minutes sans trafic et chronométrez une requête.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
```

#### Pour aller plus loin {#explore-further-2}

- **Répartition du trafic / canary.** Listez les révisions, puis envoyez 10 % du trafic vers la plus récente et maintenez 90 % sur
  la précédente, avec un tag stable pour chacune :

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
  chaque tag obtient sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une
  entrée REVISION sans `revision`, font échouer le plan. Notez que l'URL
  `SPARKY_FITNESS_FRONTEND_URL` propre à SparkyFitness reste l'URL `run.app` principale, connectez-vous donc via celle-ci.
- Essayez `min_instance_count = 4` avec `max_instance_count = 3` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- SparkyFitness exécute des jobs planifiés à l'intérieur du conteneur. Avec `cpu_always_allocated = false` (la
  valeur par défaut), ils se mettent en pause entre les requêtes et s'exécutent en retard ou pas du tout. Pour que les traitements s'exécutent à l'heure, définissez ce paramètre sur
  `true` **et** conservez `min_instance_count = 1` ; cela implique le coût d'un conteneur toujours actif.
- L'environnement gen2 impose un seuil minimal de 512 MiB ; maintenez `memory_limit` à 512Mi ou plus.
- Ne modifiez pas `container_port` — voir ci-dessus ; la révision échouerait à sa sonde de démarrage.
- `min_instance_count = 1` est ce qui rend un test de disponibilité (uptime check) possible (Lab 16) ; repasser à 0
  le supprime.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "1000m"
memory_limit         = "1Gi"
min_instance_count   = 0
max_instance_count   = 2
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Le retour arrière (revert) crée une révision supplémentaire et arrête la facturation en continu.

---

### Lab 5 — Paramètres du module (Groupe 5) {#lab-5--module-settings-group-5}

> **Objectif :** exécuter SparkyFitness tel que vous prévoyez de l'exploiter — inscription fermée, administrateur désigné, bon niveau de journalisation et fuseau horaire adéquat — et relire chaque paramètre depuis le conteneur backend.

**Vous allez :** fermer l'auto-inscription · attribuer les droits d'administrateur à votre compte · augmenter le niveau de journalisation et définir le fuseau horaire · voir où chaque valeur atterrit et quel conteneur la reçoit.
**Durée :** 15–20 min · **Coût :** aucun · **Prérequis / configuration externe :** le compte de la tâche 2 (son adresse e-mail va dans `admin_email`).

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `app_db_user` | `""` | Yes | Nom du rôle de base de données restreint avec lequel le site fonctionne. Laissez vide : chaque site obtient son propre rôle, nommé d'après son utilisateur de base de données. Un site qui utilise déjà sparky_app le conserve. Le backend crée le rôle au démarrage ; son mot de passe est généré. |
| `registration` | `"auto"` | Yes | Qui peut créer un compte. 'auto' : fermé sur un nouveau site ; un site existant conserve son paramètre. 'closed' : personne ne s'inscrit. 'open' : toute personne connaissant l'adresse peut s'inscrire. |
| `disable_signup` | `false` | Yes | Lorsque cette option est activée (true), personne ne peut s'inscrire, quel que soit le paramètre 'registration'. |
| `admin_email` | `""` | Yes | Premier administrateur d'un nouveau site (admin@example.com s'il est vide). Sur un site existant, le compte possédant cette adresse devient administrateur à chaque démarrage ; ne le définissez qu'après la création de ce compte. |
| `public_api_docs` | `false` | Yes | Lorsque cette option est activée (true), rend la documentation de l'API Swagger (/api/api-docs) accessible publiquement sans connexion (SPARKY_FITNESS_PUBLIC_API_DOCS). |
| `allow_private_network_cors` | `false` | Yes | Autoriser les requêtes CORS provenant de plages d'adresses de réseaux privés (ALLOW_PRIVATE_NETWORK_CORS). À activer uniquement sur un réseau privé/auto-hébergé — jamais sur un hébergement partagé/public. |
| `log_level` | `"ERROR"` | Yes | Niveau de journalisation du backend (SPARKY_FITNESS_LOG_LEVEL). L'une des valeurs DEBUG, INFO, WARN, ERROR. |
| `timezone` | `"Etc/UTC"` | Yes | Fuseau horaire du backend (TZ), un nom de base de données TZ. (par ex. 'America/New_York', 'Etc/UTC') |

**Où vont ces paramètres.** Chaque paramètre de ce groupe devient une simple variable d'environnement du **sidecar backend** uniquement (les noms figurent dans le tableau) ; le conteneur frontend n'en reçoit aucun. Ils sont lus au démarrage du backend, de sorte que chaque modification prend effet via la nouvelle révision créée par l'apply. `app_db_user` nomme un rôle que le **backend** crée dans la base de données au démarrage ; le `db-init` du socle ne le crée pas. Contrairement au rôle de base de données principal, ce nom est utilisé exactement tel quel — il n'est pas préfixé par le nom du tenant ou du service.

#### Étape 1 — Configurer {#step-1--configure-3}

```hcl
registration    = "closed"                    # "open" lets everybody register
admin_email     = "<the address of your account>"
log_level       = "INFO"                      # ERROR by default; INFO shows request handling
timezone        = "Europe/London"             # any TZ database name
public_api_docs = false                       # leave the API docs behind login
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Mise à jour**. Une nouvelle révision ; le backend redémarre avec le nouvel environnement et, au démarrage, accorde les droits d'administrateur à `admin_email`. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Code uniquement* — ce groupe relève de la configuration propre de SparkyFitness et aucun module de référence ne l'exerce ; la transmission dans le conteneur emprunte le même chemin de variables d'environnement simples vérifié sur `App_CloudRun`.

```bash
show_env 'SPARKY_FITNESS_(DISABLE_SIGNUP|ADMIN_EMAIL|LOG_LEVEL|PUBLIC_API_DOCS|APP_DB_USER)|^TZ$|ALLOW_PRIVATE'
```

Attendez-vous à trouver les nouvelles valeurs dans le bloc **backend** et aucun de ces noms dans le bloc frontend.
Vérifiez ensuite le comportement, et pas seulement la variable :

- Dans une fenêtre de navigation privée, essayez d'enregistrer un deuxième compte : l'inscription est refusée.
- Connectez-vous avec le compte `admin_email` : les paramètres d'administrateur y sont désormais accessibles.
- Avec `log_level = "INFO"`, le backend écrit plus de lignes par requête ; lisez-les avec `gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50`.

Ces comportements proviennent de SparkyFitness lui-même et n'ont pas été mesurés sur ce module.

#### Pour aller plus loin {#explore-further-3}

- Définissez `public_api_docs = true` et ouvrez `$SERVICE_URL/api/api-docs` déconnecté, puis remettez-le en place ensuite — la référence de l'API est alors lisible par toute personne disposant de l'URL.
- Listez les rôles de base de données dans **Cloud SQL Studio** (Lab 13) : vous y trouverez à la fois le rôle du socle (nommé d'après le service) et le rôle `<database user>_app` créé par le backend.

#### Points de vigilance {#watch-out-for-3}

- **Sur un site qui possède déjà des comptes, `admin_email` doit en désigner un qui existe déjà.** Ce n'est que sur un nouveau site que le script de démarrage en crée un (`admin@example.com` si le champ est vide). Laisser ce champ à `""` émet tout de même `SPARKY_FITNESS_ADMIN_EMAIL` en tant que variable vide.
- **Laissez `app_db_user` vide.** Les rôles dans Cloud SQL appartiennent à l'instance entière, de sorte que chaque site obtient un rôle nommé d'après son propre utilisateur de base de données. Deux sites portant le même nom ne peuvent pas le partager : le second ne démarre pas.
- Ne renommez pas `app_db_user` sur un déploiement en cours d'exécution : le backend démarre en utilisant un nouveau rôle et l'ancien est abandonné dans la base de données.
- `allow_private_network_cors = true` est destiné aux réseaux privés auto-hébergés ; sur une URL publique `run.app`, cela ne fait qu'élargir ce que les navigateurs sont autorisés à appeler.

#### Rétablir {#revert-3}

```hcl
registration    = "auto"      # stays closed on a site made with this version
admin_email     = ""
log_level       = "ERROR"
timezone        = "Etc/UTC"
public_api_docs = false
```

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre correctement la configuration et les identifiants au conteneur, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter de simples variables d'environnement · référencer un secret Secret Manager existant · observer la conversion d'une variable simple portant un nom d'identifiant en secret · ajouter une annotation de service personnalisée et des étiquettes de service.
**Durée :** 20–30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement en texte clair injectées dans la révision Cloud Run. À utiliser pour la configuration SparkyFitness non sensible. |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Yes | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte sous forme de secret portant le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Yes | Nombre de secondes à attendre après la création d'un secret avant de continuer. Plage valide : 0–300. |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation pour les secrets gérés par Secret Manager. (par ex. '2592000s' for 30 days) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les règles d'organisation restreignant l'emplacement) :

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

**Mise à jour**. Crée un nouveau secret pour `LAB_PASSWORD`, des attributions IAM sur les deux secrets et une nouvelle révision (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Plain vs secret-backed variables on the live revision
show_env '^(LOG_LEVEL|LAB_PASSWORD|API_KEY)$'
# frontend: LOG_LEVEL plain; LAB_PASSWORD and API_KEY as <secret ref>
# backend:  LOG_LEVEL plain; API_KEY as <secret ref>; LAB_PASSWORD in PLAIN TEXT (see below)

# The secret the module created for LAB_PASSWORD
gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())"

# The service account was granted access to your secret
gcloud secrets get-iam-policy lab-api-key --project="$PROJECT" --format="table(bindings.role,bindings.members)"

# Annotation and labels
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(metadata.annotations,metadata.labels)" | grep -E "lab.example.com|tier"
```

Sur le conteneur **frontend**, `LAB_PASSWORD` est devenu une référence de secret, comme sur tous les modules. Sur le **sidecar backend**, cela n'a pas été le cas : ce wrapper transmet au backend sa propre copie de `environment_variables` sous forme de simples valeurs de sidecar, ce qui contourne l'étape de détection des identifiants du socle. Par conséquent, `LAB_PASSWORD = not-a-real-secret` est lisible par quiconque peut décrire le service. **Sur ce module, placez chaque identifiant dans `secret_environment_variables`** — ceux-ci atteignent les deux conteneurs sous forme de références de secret. Les deux variables de `environment_variables` atteignent les deux conteneurs ; SparkyFitness ne lit que celle du backend.

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et observez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` provoque l'échec de l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'affecte pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` programme uniquement une notification. Sans `enable_auto_password_rotation` (Lab 13), rien n'est soumis à rotation.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, puis lancez un apply. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret créé par le module `LAB_PASSWORD` est supprimé par l'apply.

### Lab 7 — Paramètres du module (Groupe 7) {#lab-7--module-settings-group-7}

> **Objectif :** permettre à SparkyFitness d'envoyer des e-mails (réinitialisations de mot de passe et notifications) via votre fournisseur SMTP, le mot de passe étant conservé dans Secret Manager.

**Vous allez :** stocker le mot de passe SMTP en tant que secret · activer le SMTP et le pointer vers votre fournisseur · lire les variables `SPARKY_FITNESS_EMAIL_*` depuis le backend · envoyer un e-mail de test de réinitialisation de mot de passe.
**Durée :** 20 min · **Coût :** aucun sur Google Cloud (votre fournisseur peut facturer) · **Prérequis / configuration externe :** **[Configuration externe requise]** un compte SMTP (hôte, port, nom d'utilisateur, mot de passe et adresse d'expéditeur autorisée).

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `smtp_enabled` | `false` | Oui | Active l'envoi d'e-mails par SMTP pour les réinitialisations de mot de passe et les notifications. Lorsque défini sur true, configure smtp_host/port/user/from et fournit SPARKY_FITNESS_EMAIL_PASS via secret_environment_variables. |
| `smtp_from` | `""` | Oui | Adresse e-mail de l'expéditeur par défaut (SPARKY_FITNESS_EMAIL_FROM). (par ex., 'noreply@example.com') |
| `smtp_host` | `""` | Oui | Nom d'hôte du serveur SMTP (SPARKY_FITNESS_EMAIL_HOST). (par ex., 'smtp.sendgrid.net') |
| `smtp_port` | `587` | Oui | Port du serveur SMTP (SPARKY_FITNESS_EMAIL_PORT). (par ex., 587 pour STARTTLS, 465 pour TLS implicite) |
| `smtp_user` | `""` | Oui | Nom d'utilisateur pour l'authentification SMTP (SPARKY_FITNESS_EMAIL_USER). |
| `smtp_secure` | `true` | Oui | Utilise le TLS implicite pour la connexion SMTP (SPARKY_FITNESS_EMAIL_SECURE). |

**Fonctionnement.** Avec `smtp_enabled = false`, aucune des variables `SPARKY_FITNESS_EMAIL_*` n'existe. Avec `true`, le module ajoute `SPARKY_FITNESS_EMAIL_HOST`, `_PORT`, `_SECURE`, `_USER` et `_FROM` à l'environnement du sidecar backend. Le module ne comporte **aucun champ de mot de passe** : vous fournissez vous-même `SPARKY_FITNESS_EMAIL_PASS` via `secret_environment_variables` (Groupe 6), que le sidecar backend hérite sous forme de référence secrète. `smtp_secure` correspond au TLS implicite — utilisez `true` avec le port 465 et `false` avec le port 587 (STARTTLS). Les valeurs par défaut associent `smtp_secure = true` à `smtp_port = 587`, ce qui contredit cette association ; configurez les deux de manière délibérée.

#### Étape 1 — Configurer {#step-1--configure-5}

Créez le secret du mot de passe (un réplica géré par l'utilisateur dans votre région) :

```bash
printf '%s' '<your-smtp-password>' | gcloud secrets create sparkyfitness-smtp-pass --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
smtp_enabled = true
smtp_host    = "<smtp.your-provider.example>"
smtp_port    = 587
smtp_secure  = false                       # STARTTLS on 587; use true with 465
smtp_user    = "<your-smtp-username>"
smtp_from    = "<noreply@your-domain>"
secret_environment_variables = { SPARKY_FITNESS_EMAIL_PASS = "sparkyfitness-smtp-pass" }   # Group 6
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Le compte de service sevoit accorder l'accès à votre secret et une nouvelle révision est déployée (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

*Code uniquement* — Le SMTP n'a été testé ni par les enregistrements de test ni par un module de référence ; la livraison du secret sur laquelle il s'appuie est vérifiée sur `App_CloudRun`, au Groupe 5.

```bash
show_env 'SPARKY_FITNESS_EMAIL_'
```

Attendez-vous aux cinq valeurs simples `SPARKY_FITNESS_EMAIL_*` et à `SPARKY_FITNESS_EMAIL_PASS = <secret ref>` dans le bloc **backend**. Déconnectez-vous ensuite, utilisez **Forgot password** (Mot de passe oublié) sur la page de connexion avec l'adresse de votre compte, et vérifiez la boîte de réception ; les échecs apparaissent dans les logs du backend :

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 | grep -i -E "mail|smtp"
```

#### Pour aller plus loin {#explore-further-5}

- Augmentez `log_level` à `DEBUG` (Lab 5) pendant les tests, puis remettez-le en l'état.

#### Points de vigilance {#watch-out-for-5}

- Ne placez pas le mot de passe SMTP dans `environment_variables` : sur ce module, le backend reçoit cette table de correspondances en **texte clair** (voir le Lab 6).
- De nombreux fournisseurs bloquent le port sortant 25 ; utilisez 587 ou 465.

#### Rétablir {#revert-5}

```hcl
smtp_enabled                 = false
secret_environment_variables = {}
```

Supprimez ensuite le secret : `gcloud secrets delete sparkyfitness-smtp-pass --project="$PROJECT"`.

---

### Lab 8 — Trafic entrant (Ingress), VPC et IAP (Groupe 8) {#lab-8--ingress-vpc--iap-group-8}

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` de SparkyFitness et exiger une connexion Google avant que quiconque n'aperçoive la page de connexion de SparkyFitness.

**Vous allez :** restreindre le trafic entrant (ingress) et observer l'erreur 404 distincte · choisir un mode de trafic sortant (egress) · lire (ou appliquer) IAP et examiner les garde-fous au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut plus être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic atteignent le service Cloud Run. Utilisez 'all' pour un accès public. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle le routage du trafic sortant à travers le VPC. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs ou comptes de service autorisés à accéder via IAP. |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder via IAP. |

#### Étape 1 — Configurer {#step-1--configure-6}

Commencez par le trafic entrant (aucune configuration externe) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-6}

Mise à jour sur place, environ 2 minutes. Aucun nouveau changement de base de données ou de stockage.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite `ingress_settings = "all"` à nouveau et confirmez que `/` renvoie 200.

#### Pour aller plus loin {#explore-further-6}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une URL `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` non authentifiée renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de SparkyFitness. `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique l'agent de service IAP comme invoqueur et aucun `allUsers`.
- **Garde-fous, sans marque :** configurez `enable_iap = true` sans utilisateurs, ou dans un projet sans écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est délibéré : l'activation d'IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait SparkyFitness joignable par personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de SparkyFitness (SMTP et tout service externe appelé par le backend) via Cloud NAT. Vérifiez que le service sert toujours du 200.

#### Points de vigilance {#watch-out-for-6}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic entrant interne ; la page `Error 404 (Not Found)!!1` de Google = permission d'invoqueur manquante ; une page servie par le nginx de SparkyFitness = la requête a atteint l'application.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec `enable_cdn` du Lab 10.
- IAP ajoute une connexion en amont de SparkyFitness ; SparkyFitness exige toujours sa propre authentification derrière celle-ci.
- Lorsque IAP est activé, l'inscription libre (`registration = "open"`, Lab 5) n'est accessible que par les utilisateurs que vous autorisez.

#### Rétablir {#revert-6}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation d'IAP restaure la liaison d'invocation publique.

---

### Lab 9 — Sauvegarde et maintenance (Groupe 9) {#lab-9--backup--maintenance-group-9}

> **Objectif :** planifier des sauvegardes de base de données, en effectuer une à la demande et savoir comment en restaurer une.

**Vous allez :** modifier le calendrier et la rétention des sauvegardes · exécuter une sauvegarde à la demande et trouver le fichier · comprendre le fonctionnement d'une restauration et la clé requise.
**Durée :** 20 à 30 min · **Coût :** faible (stockage de bucket) · **Prérequis / configuration externe :** aucun. Une restauration (Étape 4) nécessite un second déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour la sauvegarde automatisée de la base de données. (par ex., '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (par ex., 7) |
| `enable_backup_import` | `false` | **Non** | Exécute le job `$SERVICE-backup-import` pendant l'apply, en restaurant `backup_file` dans une base de données **vide**. L'opération refuse une base de données contenant déjà des tables. |
| `backup_source` | `"gcs"` | **Non** | Source pour l'importation de sauvegarde : 'gcs' ou 'gdrive'. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. (par ex., 'sql') |
| `backup_file` | `"backup.sql"` | **Non** | Nom de fichier de la sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true. (par ex., 'backup.sql', '2024-01-15-dump.sql.gz') |

**Ce que lit une restauration.** Ce wrapper transmet correctement `backup_file` : l'importation lit `gs://gcs-$SERVICE-backups/<backup_file>`. Rien ne prépare de dump d'exemple pour SparkyFitness (le propre `backup.sql` du socle est livré uniquement avec son application d'exemple), le fichier doit donc être celui que vous y avez placé. Le champ `backup_uri` affiché dans les configurations plus anciennes n'est pas utilisé (Annexe).

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"
```

Attendez-vous à `30 4 * * *`, une règle de cycle de vie unique qui efface uniquement `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : à partir de sa prochaine exécution, il supprime les archives dans `backups/` plus anciennes que cela et conserve les trois plus récentes), ainsi qu'un nouveau fichier de dump dans le bucket de sauvegardes.

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde effectuée par ce module contient la base de données **ainsi que** le disque partagé contenant les photos importées. Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site contenant déjà des données, l'importation s'arrête et ne modifie rien. Restaurez donc dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

**La clé ne se trouve pas dans la sauvegarde.** SparkyFitness stocke les identifiants des services connectés (fournisseurs d'IA et de données alimentaires, comptes d'appareils) sous la clé `SPARKY_FITNESS_API_ENCRYPTION_KEY`. Le nouveau site doit l'obtenir lors de son **premier** déploiement ; sur un site existant, le paramètre ne modifie rien. Avec une autre clé, l'importation s'arrête avant de modifier quoi que ce soit. La sortie `data_key_secrets` de l'ancien déploiement nomme le secret ; lisez la valeur avec `gcloud secrets versions access latest --secret="<name>" --project="$PROJECT"`.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un second déploiement avec **un autre `application_name`**, le `application_version` de l'ancien site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais ne démarre pas SparkyFitness.
   Fournissez-lui l'ancienne clé dès maintenant :

   ```hcl
   restore_data_keys = { SPARKY_FITNESS_API_ENCRYPTION_KEY = "<the old key>" }
   ```

3. Copiez le fichier d'un bucket à l'autre (de cette façon, il conserve sa note concernant la clé). `<NEW_SERVICE>` est le nom de service du nouveau déploiement :
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-backup-import` restaure la sauvegarde avant le démarrage de SparkyFitness :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l'**ancien** site, et vérifiez vos entrées ainsi qu'une photo. Les mots de passe de l'ancien site s'appliquent, de même que celui de l'administrateur ; le mot de passe du secret du nouveau site ne s'applique pas.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

*Ces étapes sont lues à partir du code ; la restauration n'a pas été exécutée sur SparkyFitness.*

#### Pour aller plus loin {#explore-further-7}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et listez son contenu (`tar tzf <file>`) : `database.sql`, et les photos sous `nfs_files/uploads/`.
- Déclenchez le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.

#### Points de vigilance {#watch-out-for-7}

- Une importation ne remplace jamais les données d'un site en cours d'exécution : elle s'arrête avec le message *"already has … tables, so the backup was not restored"* (contient déjà ... tables, la sauvegarde n'a donc pas été restaurée), et l'apply échoue. Définissez `enable_backup_import = false` et mettez à jour à nouveau.
- `backup_file` est un nom de fichier, pas une URI. Un fichier manquant fait échouer le job d'importation, et par conséquent l'apply.
- La sauvegarde contient la base de données et le disque partagé, les photos importées y figurent donc (Lab 12).
- Une importation qui échoue avec `password authentication failed` signifie généralement que le mot de passe de la base de données et le secret ont divergé (Lab 13, `database_password_length`) ; réexécutez `$SERVICE-db-create`.

#### Rétablir {#revert-7}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 10 — CI/CD et intégration GitHub (Groupe 10) {#lab-10--cicd--github-integration-group-10}

> **Objectif :** activer Binary Authorization pour le service, observer ce qu'elle fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion via Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses équivalents · observer une règle de validation (guard rail) au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur un push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Temps :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Cost** (Coût) : aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portée `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un trigger Cloud Build pour les déploiements automatisés. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub. (ex. : 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Oui | Personal Access Token GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée du trigger Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer la CI/CD vers un pipeline Google Cloud Deploy géré. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes du pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique l'exige via des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-8}

Binary Authorization (aucune configuration externe) :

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

#### Étape 2 — Appliquer {#step-2--apply-8}

**Update**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le trigger (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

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

Attendez-vous à un trigger dont le nom contient votre tenant et le nom de l'application, ainsi qu'un nouveau build (et une nouvelle révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-8}

- **Règles de validation (Guard rails).** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le trigger opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-8}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, y compris pour les retours arrière.
- Cloud Deploy constitue un **second chemin d'exécution** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement pré-intégré Cloud Deploy met en miroir son image comme le chemin direct.
- Le token GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-8}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le trigger et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 11 — Initialisation personnalisée et SQL (Groupe 11) {#lab-11--custom-initialisation--sql-group-11}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont été exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Temps :** 20–30 min · **Cost** (Coût) : aucun · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql` — ce lab utilise le bucket `gcs-$SERVICE-media` du Lab 12 ; recréez-le à partir de l'étape 1 du Lab 12 si vous avez effectué un retour arrière, ou utilisez n'importe quel bucket du projet.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS pendant le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL en tant qu'utilisateur root de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-9}

Préparez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre provoque un échec explicite :

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-media/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-media"   # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sqlscripts"
custom_sql_scripts_use_root = false                    # prove the app user has enough privilege
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Update**. Crée et exécute le job (~2–3 min).

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Attendez-vous à `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`.

#### Pour aller plus loin {#explore-further-9}

- Ajoutez `03-grant.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et réexécutez avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait rien silencieusement).

#### Points de vigilance {#watch-out-for-9}

- Chaque `.sql` situé sous le préfixe s'exécute à chaque apply où le job est exécuté — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec les privilèges de l'ensemble de l'instance sur une instance **partagée**.
- Ne créez pas de tables que les migrations de SparkyFitness utiliseront par la suite : le backend migre son schéma à chaque démarrage. Conservez les objets du lab dans des tables clairement nommées telles que `lab_order`.

#### Rétablir {#revert-9}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites un apply. Supprimez les fichiers préparés : `gcloud storage rm "gs://gcs-$SERVICE-media/sqlscripts/**"`. La table `lab_order` reste dans la base de données.

---

### Lab 12 — Cloud Storage et NFS (Groupe 12) {#lab-12--cloud-storage--nfs-group-12}

> **Objectif :** ajouter des buckets et un point de montage GCS FUSE, voir dans quel conteneur les montages atterrissent et comprendre ce que SparkyFitness conserve réellement en dehors de PostgreSQL.

**Vous allez :** ajouter un bucket et le monter · vérifier quel conteneur a reçu les montages · effectuer une opération écriture-redémarrage-lecture sur le point de montage · comprendre pourquoi le partage NFS par défaut ne contient rien qui appartienne à SparkyFitness.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés KMS et des clés ; aucun test de référence ne les a exécutés sur ce module.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation des mots de passe de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après la rotation du mot de passe de la base de données avant de redémarrer le service. |
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS d'application supplémentaires. |
| `storage_buckets` | `[]` | **Non** | Buckets GCS supplémentaires à provisionner pour l'application. |
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) pour le stockage partagé. Requis lorsqu'aucun redis_host externe n'est fourni. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du conteneur pour le montage NFS (par exemple, '/mnt/nfs'). |
| `nfs_instance_name` | `""` | **Non** | Nom de la machine virtuelle GCE NFS existante. Laissez vide pour la découvrir automatiquement ou en créer une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base de la machine virtuelle GCE NFS lors de la création automatique. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **Non** | Montages de volumes GCS FUSE à l'intérieur du conteneur. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée un trousseau de clés KMS CMEK et active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Active le chiffrement CMEK des images de conteneurs dans Artifact Registry. |

**Ce que fait ce groupe dans ce module.**

- **Les deux paramètres de rotation sont associés à la base de données** — il s'agit de la rotation automatique des mots de passe du socle, placée dans ce groupe sur le formulaire de ce module. Le Lab 13 les exécute de bout en bout.
- **Les montages GCS atterrissent uniquement sur le conteneur front-end.** Le conteneur d'accompagnement (sidecar) du back-end, où s'exécute le code de SparkyFitness, reçoit le partage NFS mais aucun montage GCS.
- **Le disque partagé contient les fichiers importés.** Les photos se trouvent dans `/mnt/nfs/uploads`, et les sauvegardes effectuées au sein de l'application dans `/mnt/nfs/app-backups`. Tout le reste (aliments, journaux, mesures) se trouve dans PostgreSQL. Avec `enable_nfs = false`, ces fichiers restent à l'intérieur du conteneur et sont perdus à chaque redémarrage ; le plan affiche un avertissement.

#### Étape 1 — Configurer {#step-1--configure-10}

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

#### Étape 2 — Appliquer {#step-2--apply-10}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# Which container has which mount
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "
import json,sys
for c in json.load(sys.stdin)['spec']['template']['spec']['containers']:
    print(c.get('name','(main)'), [(m['name'], m['mountPath']) for m in c.get('volumeMounts',[])])"
```

Attendez-vous à ce que le front-end liste `/mnt/gcs-media`, le volume NFS sur `/mnt/nfs` et `/cloudsql`, et que le back-end n'en liste aucun.

**Écriture-redémarrage-lecture sur le point de montage.** Cloud Run ne disposant pas de terminal, écrivez par l'intermédiaire du bucket et lisez après une nouvelle révision :

```bash
echo "lab $(date)" | gcloud storage cp - "gs://gcs-$SERVICE-media/lab.txt"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-media/lab.txt"
```

L'objet survit à la nouvelle révision car il réside dans le bucket. Cela prouve le fonctionnement du montage et du bucket, mais pas de SparkyFitness : SparkyFitness n'utilise pas ce chemin. (L'étape **Update** suivante supprime à nouveau la variable `LAB_RESTART` ; c'est sans conséquence.)

#### Pour aller plus loin {#explore-further-10}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-10}

- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy` est défini sur Vrai par défaut).
- Ne désactivez pas `enable_nfs` sur un site en cours d'utilisation : les photos restent sur le disque partagé et les nouvelles sont perdues à chaque redémarrage.

#### Rétablir {#revert-10}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` et son objet.

---

### Lab 13 — Backend de base de données (Group 13) {#lab-13--database-backend-group-13}

> **Objectif :** trouver la base de données et les identifiants de SparkyFitness, identifier les paramètres qui les nomment réellement et faire pivoter le mot de passe de la base de données automatiquement sans perturber l'application.

**Vous allez :** lire les variables `SPARKY_FITNESS_DB_*` avec lesquelles le back-end se connecte · confirmer que `db_name` et `db_user` ne nomment rien · activer la rotation automatique du mot de passe (champs du groupe 12) et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. SparkyFitness requiert PostgreSQL. |
| `db_name` | `"sparkyfitness_db"` | Oui | Nom de la base de données PostgreSQL à créer. Mappé à SPARKY_FITNESS_DB_NAME (par exemple, 'sparkyfitness_db'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"sparky"` | Oui | Utilisateur administrateur/de migration PostgreSQL. La documentation en amont décrit ce rôle comme le « super utilisateur pour l'initialisation et les migrations de la base de données » — le back-end s'y connecte à chaque démarrage pour exécuter ses propres migrations. Mappé à SPARKY_FITNESS_DB_USER (par exemple, 'sparky'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré. Plage valide : 16–64. AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données conserve toujours l'ancienne, et l'ancienne version est détruite, il n'y a donc pas de retour arrière possible. Toute connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même mécanisme que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de la longueur ne comporte aucune étape de propagation. Définissez-la une seule fois, lors du premier déploiement. |

**Ce que fait réellement chaque paramètre dans ce module.**

- La base de données et son rôle administrateur sont nommés par le socle d'après le service (`$SERVICE` avec des tirets bas à la place des traits d'union), et c'est ce que le back-end reçoit sous les noms de `SPARKY_FITNESS_DB_NAME` et `SPARKY_FITNESS_DB_USER`. **`db_name` et `db_user` ne sont pas utilisés** — malgré leurs descriptions, aucune base de données `sparkyfitness_db` ni aucun rôle `sparky` n'est créé.
- Le wrapper définit lui-même les noms d'alias du socle (`SPARKY_FITNESS_DB_HOST`, `_PORT`, `_NAME`, `_USER`, `_PASSWORD`), car ce sont les noms que lit SparkyFitness. Les champs `db_*_env_var_name` du socle sont par conséquent figés sur ce module (Annexe) ; vous ne pouvez pas ajouter vos propres alias.
- `SPARKY_FITNESS_DB_HOST` correspond toujours à **l'adresse IP privée** de l'instance. Sur Cloud Run, l'alias d'hôte du socle ne comporte jamais le chemin de la socket, ce qui explique pourquoi l'image du back-end intègre le protocole TLS dans ses pools de connexions.
- `database_type` doit impérativement rester PostgreSQL ; le script `db-init` et le back-end sont exclusivement compatibles avec PostgreSQL.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_auto_password_rotation  = true    # Group 12 on this module's form
rotation_propagation_delay_sec = 90      # Group 12
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update**. Ajoute le job de rotation, le service de répartition (dispatcher), le déclencheur Eventarc et un compte de service dédié au rotateur (~4 min). Aucune nouvelle révision de SparkyFitness n'est nécessaire.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# What the backend connects with
show_env 'SPARKY_FITNESS_DB_|^DB_(HOST|IP|NAME|USER)$'
gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)" | grep -i sparky
```

Attendez-vous à ce que `SPARKY_FITNESS_DB_HOST` soit égal à `DB_IP` (une adresse privée), que `SPARKY_FITNESS_DB_NAME` et `SPARKY_FITNESS_DB_USER` soient égaux au nom du service avec des tirets bas, et que `SPARKY_FITNESS_DB_PASSWORD` soit une référence de secret. La liste des bases de données affiche la base de données nommée d'après le service et aucune base `sparkyfitness_db`.

Procédez maintenant à la rotation du mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à voir `=== Rotation complete. New=… Old=… ===` ainsi qu'une nouvelle version de `ENABLED`, l'ancienne étant `DISABLED`. Les instances lisent le mot de passe au démarrage, prouvez donc qu'une instance **fraîche** utilise le nouveau : appliquez une **Update** comportant une modification bénigne (par exemple `environment_variables = { ROTATION_CHECK = "1" }`), puis connectez-vous à SparkyFitness et saisissez une entrée. Une connexion réussie après le démarrage de la nouvelle révision constitue la preuve de bout en bout ; un back-end qui ne parvient pas à s'authentifier échoue à son démarrage et la révision ne devient jamais prête.

Seul le rôle administrateur du socle subit la rotation. Le mot de passe du rôle restreint provient du secret distinct `SPARKY_FITNESS_APP_DB_PASSWORD`, que cette rotation ne touche pas.

#### Pour aller plus loin {#explore-further-11}

- La rotation s'exécute également selon son propre calendrier : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.
- Ouvrez **Cloud SQL → votre instance → Cloud SQL Studio**, connectez-vous à la base de données nommée d'après le service en tant qu'utilisateur nommé d'après le service avec le mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`, et listez les tables créées par les migrations du back-end ainsi que les rôles dans `pg_roles`.

#### Points de vigilance {#watch-out-for-11}

- **`database_password_length` rompt la connexion en cas de modification sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager et détruit l'ancienne version alors que la base de données conserve encore l'ancien mot de passe. Récupérez la situation en réexécutant le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour changer les mots de passe.
- **Ne modifiez pas `database_type` sur un déploiement en cours d'exécution.** `NONE` supprime la base de données sans laquelle le back-end ne peut pas fonctionner.
- Le back-end a besoin de son rôle administrateur pour conserver `CREATEROLE` (accordé par `db-init`) : il crée lui-même le rôle restreint à chaque démarrage, et sans cet attribut, chaque démarrage échoue avec l'erreur `permission denied to create role`.

#### Rétablir {#revert-11}

```hcl
enable_auto_password_rotation  = false
rotation_propagation_delay_sec = 90
```

Le job de rotation, le répartiteur (dispatcher), le déclencheur et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

### Lab 14 — Cloud Armor, domaines et Artifact Registry (Groupe 14) {#lab-14--cloud-armor-domains--artifact-registry-group-14}

> **Objectif :** placer SparkyFitness derrière un équilibreur de charge HTTPS mondial doté d'un pare-feu
> d'applications web, d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · joindre
SparkyFitness sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une
règle de transfert globale, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis /
configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active le WAF Cloud Armor derrière un équilibreur de charge HTTPS mondial. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR IP autorisées pour l'accès administratif. |
| `application_domains` | `[]` | Oui | Noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. 0 pour désactiver. |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. 0 pour désactiver.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Attendez-vous à environ 15 à 17 nouvelles ressources (politique de sécurité, NEG, service backend, mappage d'URL, IP globale,
certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant sur le service. L'apply prend
5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes
de plus.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# SparkyFitness through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE et un blocage basé sur le taux, et les deux
URL de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-12}

- **Domaine personnalisé :** créez un enregistrement `A` pour `fitness.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["fitness.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le HTTP sur le port 80 redirige vers le HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez le comportement du CDN avec `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` sur des
  requêtes répétées ; ce que nginx marque comme pouvant être mis en cache détermine ce que le CDN conserve.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-12}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la politique ne fonctionne pas.
- **SparkyFitness pense toujours qu'il réside à l'URL `run.app`.** `SPARKY_FITNESS_FRONTEND_URL` est
  corrigé par le wrapper vers l'adresse calculée `run.app` et n'est pas modifié par Cloud Armor ou
  `application_domains` ; le backend l'utilise comme sa propre adresse publique (par exemple dans les liens qu'il
  génère et les origines qu'il approuve). Il n'a pas été testé si la connexion via le nom d'hôte de l'équilibreur de charge fonctionne
  avec cette valeur. Le paramètre `SPARKY_FITNESS_EXTRA_TRUSTED_ORIGINS` du backend (vide par
  défaut) peut être défini via `environment_variables` si ce n'est pas le cas.
- Le test de disponibilité (Lab 16) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est activé.
- Ne combinez pas le CDN avec IAP (Lab 8).

#### Rétablir {#revert-12}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière supprime l'équilibreur de charge, la politique, le certificat et l'IP, et rétablit le trafic entrant à votre
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 15 — Jobs d'initialisation et contrôles de santé (Groupe 15) {#lab-15--initialization-jobs--health-checks-group-15}

> **Objectif :** voir ce qui s'exécute avant le démarrage de SparkyFitness, ajouter votre propre job et constater qu'il s'exécute aux côtés du propre job `db-init` de SparkyFitness.

**Vous allez :** lire le job `db-init` déployé et son script · ajouter votre propre job et le voir s'exécuter
avant le service · voir ce que la liste remplace · restaurer la valeur par défaut.
**Durée :** 20 à 25 min · **Coût :** négligeable · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Cloud Run exécutés pendant le déploiement pour initialiser l'application. Par défaut, un seul job db-init (crée le rôle/la base de données admin) — le backend de SparkyFitness exécute ses propres migrations (et auto-Répare le rôle à privilèges limités app_db_user) à chaque démarrage, aucun job de migration séparé n'est donc nécessaire. |

**Comment fonctionne la liste sur ce module.** Vide (valeur par défaut) signifie le propre job `db-init` de la
configuration de SparkyFitness : `postgres:15-alpine` exécutant `db-init.sh` de SparkyFitness,
lequel crée le rôle admin avec `CREATEDB CREATEROLE`, la base de données et les attributions de schémas.
Le job `db-create` de la fondation s'exécute également. **Vos propres jobs s'exécutent à ses côtés.** Seul un job
nommé lui-même `db-init` le remplace, choisissez donc un autre nom : un nouveau site manquerait sinon
du rôle admin dont il a besoin. Les sondes, le test de disponibilité et les alertes se trouvent dans le groupe 16 sur ce module (Lab 16).

#### Step 1 — Read what runs today {#step-1--read-what-runs-today}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
gcloud run jobs describe "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; c=json.load(sys.stdin)['spec']['template']['spec']['template']['spec']['containers'][0]; print(c['image']); print(' '.join(c.get('args',[]))[:400])"
```

Attendez-vous à `postgres:15-alpine` et à un script contenant `ALTER ROLE … CREATEDB CREATEROLE`. La lecture
du job déployé est la seule vérification fiable ici : un job portant le même nom mais contenant l'exemple de
la fondation planifierait et s'appliquerait tout aussi proprement.

#### Étape 2 — Configurer {#step-2--configure}

```hcl
initialization_jobs = [
  { name = "lab-hello", image = "busybox:1.36", command = ["sh", "-c"],
    args = ["echo lab-hello ran"], execute_on_apply = true },
]
```

#### Étape 3 — Appliquer {#step-3--apply}

**Mise à jour**. `lab-hello` est créé à côté de `db-init` et exécuté avant que le service ne soit
mis à jour (~3 min).

#### Étape 4 — Vérifier {#step-4--verify}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-lab-hello\"" \
  --project="$PROJECT" --limit=5 --format="value(textPayload)"          # expect: lab-hello ran
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                # still 200
```

Attendez-vous à `$SERVICE-lab-hello` à côté de `$SERVICE-db-init`.

#### Pour aller plus loin {#explore-further-13}

- Définissez `execute_on_apply = false` sur `lab-hello` : le job est toujours créé, mais l'apply ne
  l'exécute plus ; exécutez-le vous-même avec `gcloud run jobs execute "$SERVICE-lab-hello" --project="$PROJECT" --region="$REGION" --wait`.

#### Points de vigilance {#watch-out-for-13}

- **Ne nommez jamais l'un de vos jobs `db-init`.** Sans
  le `db-init` de SparkyFitness, le rôle admin manque de `CREATEROLE`, et le backend échoue à chaque démarrage
  avec `permission denied to create role`.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512 Mio ; les jobs d'initialisation se terminent avant que le service ne soit mis à jour
  sur Cloud Run.

#### Rétablir {#revert-13}

```hcl
initialization_jobs = []
```

Le job `lab-hello` est supprimé ; le `db-init` de SparkyFitness demeure.

### Lab 16 — Observabilité et santé (Groupe 16) {#lab-16--observability--health-group-16}

> **Objectif :** lire les sondes qu'utilise réellement SparkyFitness, configurer un test de disponibilité (uptime check) qui vous alerte, et ajouter votre propre alerte sur métrique — tout en constatant que les quatre champs de sonde de ce groupe ne modifient rien.

**Vous allez :** lire les sondes actives sur les deux conteneurs · modifier un champ de sonde et constater qu'aucun changement n'a lieu · créer un test de disponibilité sur `/` · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir ci-dessous) · **Prérequis :** `min_instance_count >= 1` (lab 4) pour le test de disponibilité, et `support_users` (lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Sonde de démarrage (startup probe) pour le backend SparkyFitness (port 3010). Le HEALTHCHECK du Dockerfile du backend confirme l'existence d'un véritable endpoint HTTP GET /api/health non authentifié — cette sonde cible le conteneur secondaire (sidecar) du backend (via le câblage startup_tcp_port/inherit_app_env dans sparkyfitness.tf) ; le conteneur principal du frontend dispose de sa propre surcharge de sonde TCP dans sparkyfitness.tf. |
| `liveness_probe` | voir `variables.tf` | Oui | Sonde de vivacité (liveness probe) pour le backend SparkyFitness (port 3010, /api/health). |
| `startup_probe_config` | voir `variables.tf` | Oui | Autre configuration de sonde de démarrage. Elle a priorité sur startup_probe lorsque les deux sont définies. |
| `health_check_config` | voir `variables.tf` | Oui | Autre configuration de sonde de vivacité. Elle a priorité sur liveness_probe lorsque les deux sont définies. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check) Google Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Politiques d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Ce que font réellement les champs de sonde dans ce module : rien.** Le wrapper remplace les sondes du frontend par ses propres valeurs fixes — une sonde de démarrage TCP sur le port 80 (toutes les 5 s, jusqu'à 20 échecs) et aucune sonde de vivacité —, de sorte qu'nginx est prêt dès qu'il écoute, que le backend soit encore en train de migrer ou non. Le conteneur secondaire du backend reçoit la sonde de démarrage TCP fixe du socle sur `container_port` (3010) ; le frontend ne démarre qu'après le succès de cette sonde. Ni `startup_probe`, ni `liveness_probe`, ni `startup_probe_config`, ni `health_check_config` ne parviennent à l'un ou l'autre des conteneurs, quelles que soient leurs descriptions, et il n'y a aucune sonde HTTP `/api/health` nulle part dans la révision. `uptime_check_config` et `alert_policies` sont actifs.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "sparkyfitness-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {           # deliberately changed: see Verify (nothing moves)
  enabled = true, type = "HTTP", path = "/api/health"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

Le test de disponibilité utilise `/` car l'enregistrement du 2026-09-08 a mesuré que le frontend y répondait par 200. Le chemin par défaut de la variable, `/api/health`, est le point de terminaison de santé du backend atteint via nginx ; le fait qu'il réponde par 200 via l'URL publique n'a pas été enregistré.

#### Étape 2 — Appliquer {#step-2--apply-13}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre politique d'alerte.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The probes on each container — unchanged by the liveness_probe edit
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "
import json,sys
for c in json.load(sys.stdin)['spec']['template']['spec']['containers']:
    print(c.get('name','(main)'), 'startup=', c.get('startupProbe'), 'liveness=', c.get('livenessProbe'))"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : le frontend possède une sonde de démarrage `tcpSocket` sur le port 80 et `liveness= None` ; le backend possède une sonde de démarrage `tcpSocket` sur le port 3010 et aucune sonde de vivacité ; un test de disponibilité `$SERVICE-uptime-check` sur `/` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le lab 14 est appliqué) ; une politique `$SERVICE-sparkyfitness-request-volume`. Dans la console, **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit en quelques minutes.

#### Pour aller plus loin {#explore-further-14}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est voulu — un test ciblant un service à mise à l'échelle à zéro (scale-to-zero) signale soit qu'il est arrêté pendant son sommeil, soit le maintient actif et le facture silencieusement comme toujours allumé.
- Pointez le test de disponibilité sur `/api/health` et observez s'il réussit ; cela répond à la question ouverte ci-dessus pour votre déploiement.

#### Points de vigilance {#watch-out-for-14}

- Ne pointez pas un test de disponibilité sur `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte qu'un test externe échouerait indéfiniment alors que le service est sain.
- Un test de disponibilité réussi sur `/` prouve uniquement qu'nginx répond ; il ne prouve pas que le backend ou la base de données est opérationnel.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-14}

```hcl
uptime_check_config = { enabled = false, path = "/api/health" }
alert_policies      = []
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

Rétablissez également `liveness_probe` à sa valeur par défaut par souci de propreté — cela n'a aucun effet dans les deux cas.

---

### Lab 17 — Cache Redis (Groupe 17) {#lab-17--redis-cache-group-17}

> **Objectif :** voir exactement ce que le module indique à l'application concernant Redis, et comment la définition d'un mot de passe modifie ce comportement.

**Vous allez :** lire les variables Redis injectées · modifier le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active le câblage Redis générique du socle (variables d'environnement REDIS_HOST/PORT/URL). SparkyFitness n'utilise pas nativement Redis — cette option est laissée disponible en tant que fonctionnalité générique du socle pour les futures versions du backend. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS (valeur par défaut). Utilisez une instance Memorystore pour la production. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis (par exemple « 6379 »). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide pour les instances non authentifiées. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et CESSE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

Lisez les variables avant et après :

```bash
show_env '^REDIS_|^NFS_SERVER_IP$' 
```

| `redis_auth` | Injecté |
|---|---|
| `""` (référence de base) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379` |
| défini | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` en tant que référence de secret — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.

#### Pour aller plus loin {#explore-further-15}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a pas d'hôte sur lequel se replier.

#### Points de vigilance {#watch-out-for-15}

- Une application qui ne lit que `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire l'URL elle-même à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Des valeurs erronées entraînent l'incapacité de l'application à se connecter tandis que le déploiement réussit.
- **SparkyFitness n'utilise pas Redis.** Avec `enable_redis = true`, les variables sont injectées dans les deux conteneurs (le backend hérite des variables d'infrastructure du socle), et rien ne les lit. Conservez `enable_redis = false` ; n'exécutez ce lab que pour observer le comportement du socle.

#### Rétablir {#revert-15}

```hcl
redis_port = "6379"
redis_auth = ""
```

`REDIS_URL` réapparaît et le secret d'authentification est supprimé.

---

### Lab 18 — VPC Service Controls et journalisation d'audit (Groupe 18) {#lab-18--vpc-service-controls--audit-logging-group-18}

> **Objectif :** activer les journaux d'audit détaillés et demander un périmètre VPC-SC tout en vérifiant honnêtement s'il a bien été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Temps :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur vrai (true), les violations VPC-SC sont consignées mais pas bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la règle Access Context Manager VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active Cloud Audit Logs détaillés pour tous les services GCP du projet. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 14 on this form; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update** (~3 à 5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le log affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **bien que vous ayez défini `enable_vpc_sc = true`** — le module indique ce qui s'est réellement passé, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, pas à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-16}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et recherchez l'entrée DATA_READ correspondante dans Logs Explorer — elle n'existe qu'avec la journalisation d'audit activée.

#### Points de vigilance {#watch-out-for-16}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Avec un `admin_ip_ranges` vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-16}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle (scale)** en modifiant les entrées d'instances min/max et en cliquant sur **Update** sur la page de détails du déploiement —
   le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, pas une
   modification manuelle `gcloud` (une modification manuelle serait annulée au prochain apply). Voir le Lab 4.

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page de détails du déploiement ; l'image front-end est mise en miroir avec le nouveau tag, l'image back-end est reconstruite et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancer un job de base de données** lorsque les identifiants et la base de données divergent (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` sont également relancés à chaque **Update**.

6. **Effectuer une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 9).

7. **Ouvrir une session de base de données** à des fins d'inspection ou de maintenance. L'instance partagée n'utilise généralement que des IP privées, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe issu de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Attention aux quotas régionaux.** Un service permanent (always-on) monopolise le quota de CPU Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant à rapporter `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (logs)** — depuis la CLI ou Logs Explorer :

   Les deux conteneurs écrivent dans le même service ; filtrez sur `labels.container_name` dans Logs Explorer
   pour séparer le journal d'accès d'nginx des lignes propres au back-end.

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres Logs Explorer :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance (monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre
   de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation
   du CPU et de la mémoire. Le module crée des règles d'alerte CPU et mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité (uptime check)** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance active (Lab 16) ; vérifiez qu'il est au vert dans Monitoring → Uptime checks, et examinez Alerting → Policies.

3. **Piste d'audit (audit trail)** — avec `enable_audit_logging = true` (Lab 18), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de
diagnostiques au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur
du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses
  journaux pour y détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. Un `container_port` erroné ou une sonde de santé (probe) sur un chemin que l'application ne dessert pas empêche la révision d'être jamais prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 8) — 404 de l'application, 404 de Google (`run.invoker` manquant ou chemin géré par le front-end tel que `/healthz`), ou 404 de l'ingress (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **200 mais l'application est cassée :** `/` reçoit un retour positif de la part d'nginx du front-end et reste à 200 alors que le back-end est en échec. Connectez-vous, ou lisez les lignes de journaux du back-end, avant de déclarer le déploiement sain.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que
  le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply ayant touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. Une ligne `pg_hba.conf … no encryption` suivante correspond à la nouvelle tentative sans SSL de psql, et non à un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si un job personnel est nommé `db-init`, il a remplacé le job intégré.
- **Échec du test de disponibilité sur un service sain :** il sonde `/healthz` via le front-end ; utilisez `/` (Lab 16). Pas de test de disponibilité du tout : le service passe à zéro instance.
- **Fichiers importés manquants après un redémarrage :** vérifiez que `enable_nfs = true` (Lab 12). Les versions de ce module antérieures à ce correctif les conservaient à l'intérieur du conteneur, où chaque redémarrage les effaçait ; ces fichiers ne peuvent pas être récupérés. Les entrées dans PostgreSQL ne sont pas affectées.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour devenir effectives après l'apply (Lab 14).
- **Échec du plan sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces protections se déclenchent avant toute modification (Labs 8, 2, 14).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique Cloud Build pour le journal du build
  en échec sous Cloud Build → History.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et
  assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière active, une identité située en dehors de `fence_administrators` se voit refuser l'accès par conception.
- **Le back-end échoue à chaque démarrage avec `pg_hba.conf rejects connection … no encryption` :** le back-end
  exécute une image dépourvue du correctif TLS du module — par exemple une image amont poussée manuellement.
  Le wrapper construit l'image corrigée sous un tag dérivé de son Dockerfile et de
  `application_version` ; vérifiez l'image du sidecar à l'étape Verify du Lab 3.
- **Le back-end échoue à chaque démarrage avec `permission denied to create role` :** le rôle administrateur n'a pas
  `CREATEROLE`. Relancez `db-init` de SparkyFitness
  (`gcloud run jobs execute "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --wait`) ;
  si ce job n'existe pas, vous avez fourni `initialization_jobs` (Lab 15).
- **La nouvelle révision n'est jamais prête et le front-end ne démarre jamais :** le front-end attend
  la sonde TCP du back-end sur `container_port`. Lisez les lignes de journaux du back-end pour identifier une erreur de migration ou
  de base de données, et vérifiez que `container_port` est toujours `3010` (Lab 4).
- **Échec du build du back-end :** le Cloud Build propre au wrapper (`sparkyfitness-backend`) s'exécute pendant
  l'apply ; consultez-le sous Cloud Build → History. Un tag qui existe pour le front-end mais pas pour
  `codewithcj/sparkyfitness_server` échoue ici.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid :** le quota de CPU Cloud Run régional est saturé par les services permanents ; réduisez la voilure des autres avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges
spécifiques à chaque paramètre.

## Task 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments** (déploiements), ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete** (supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (dans la même boîte de dialogue **Delete** (supprimer)) : cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD oublie ainsi le déploiement). Cela supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser des éléments que le module ne possède pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 7 | Le secret `sparkyfitness-smtp-pass` que vous avez créé | `gcloud secrets delete sparkyfitness-smtp-pass --project="$PROJECT"` |
| Lab 11 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket partent avec le bucket) | supprimer localement |
| Lab 8 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 14 | Enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 10 | Attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagé ; à conserver ou à supprimer délibérément |
| Tâche 1 | Images `sparkyfitness-backend:<hash>` dans le dépôt Artifact Registry **partagé** (construit par le wrapper, non suivi en tant qu'images de module) | `gcloud artifacts docker images delete` pour chaque tag, si vous souhaitez les supprimer |
| Lab 18 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartenant à l'organisation ; non supprimée |

Si la destruction échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP libère encore les réservations IP serverless du service — patientez 20 à 30 minutes et relancez **Delete** (supprimer).

---

**SparkyFitness et suppression.** La suppression retire la base de données nommée d'après le service et son rôle administrateur, mais le rôle `<database user>_app` est créé par le backend, et non par Terraform, et s'applique à l'ensemble de l'instance, il peut donc rester sur l'instance Cloud SQL partagée. Effectuez d'abord un export (Lab 9) si vous souhaitez conserver les données.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Elles ne s'affichent jamais dans le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface. Ne pas modifier, sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Carte explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette carte (et non module_services, qui est une liste lisible par l'humain pour l'interface de confirmation de déploiement) pour déterminer quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent les noms de variables booléennes de Services_GCP 1:1. create_redis et create_filestore_nfs doivent rester false pour le chemin de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est obtenue par chaque déploiement automatisé ; passer à Cloud Memorystore / Filestore géré est une optimisation manuelle post-déploiement, jamais demandée d'elle-même par une chaîne de dépendances automatisée. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `75` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. (ex. : 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel aux API GCP depuis des scripts shell. Laisser vide pour utiliser les propres identifiants de l'exécuteur. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier simple dans le bucket de sauvegardes. Modifier ceci ne change rien ; l'option est conservée pour que les configurations existantes puissent toujours être analysées. |
| `cron_jobs` | `[]` | Oui | **Inerte.** Déclaré mais non transmis par ce wrapper. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR dans le pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts de additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/boucle locale (loopback) que la communication de service à service Cloud Run ne peut pas acheminer, ex. : un MongoDB auquel l'application se connecte sur 127.0.0.1:27017. **Inerte ici :** le wrapper transmet sa propre liste (le backend SparkyFitness) et ignore cette variable. |
| `additional_services` | `[]` | Oui | **Inerte.** Le wrapper transmet une liste vide et ignore cette variable. |
| `application_database_name` | `"crappdb"` | Oui | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les traits d'union sont convertis en underscores). |
| `application_database_user` | `"crappuser"` | Oui | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | **Inerte.** Non transmis ; la description du service provient de `description` (Lab 3). |
| `application_display_name` | `"App_CloudRun Application"` | Oui | **Inerte.** Non transmis ; le titre du tableau de bord provient de `display_name` (Lab 3). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY` (uniquement lorsque `Services_GCP` n'a pas configuré la politique). |
| `container_build_config` | voir `variables.tf` | Oui | **Inerte.** Non transmis ; le build du backend utilise `SparkyFitness_Common/scripts/Dockerfile`. |
| `container_image` | `""` | Oui | **Inerte.** L'image du frontend est fixée à `codewithcj/sparkyfitness:<application_version>`. |
| `container_image_source` | `"custom"` | Oui | **Inerte.** Le wrapper transmet toujours `prebuilt` pour le frontend ; l'image du backend est construite par le wrapper lui-même. |
| `container_resources` | voir `variables.tf` | Oui | **Inerte.** Non transmis ; le frontend est fixé à 500m/512Mi et le backend utilise `memory_limit` (Lab 4). |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer le secret du mot de passe de la base de données en plus du DB_PASSWORD standard. Le main.tf de ce module code en dur SPARKY_FITNESS_DB_PASSWORD (le backend attend ce nom exact) au lieu de transmettre cette variable — déclarée ici uniquement pour satisfaire la mise en miroir des variables du socle. (ex. : 'WORDPRESS_DB_PASSWORD') |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'hôte de base de données résolu en plus du DB_HOST standard. Le main.tf de ce module code en dur SPARKY_FITNESS_DB_HOST — déclarée ici uniquement pour satisfaire la mise en miroir des variables du socle. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'utilisateur de base de données résolu en plus du DB_USER standard. Le main.tf de ce module code en dur SPARKY_FITNESS_DB_USER — déclarée ici uniquement pour satisfaire la mise en miroir des variables du socle. |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer le nom de base de données résolu en plus du DB_NAME standard. Le main.tf de ce module code en dur SPARKY_FITNESS_DB_NAME — déclarée ici uniquement pour satisfaire la mise en miroir des variables du socle. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer le port de base de données résolu en plus du DB_PORT standard. Le main.tf de ce module code en dur SPARKY_FITNESS_DB_PORT — déclarée ici uniquement pour satisfaire la mise en miroir des variables du socle. |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant de s'interrompre. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se bloquer jusqu'au délai d'attente global du build. Définissez cette valeur au moins sur le temps d'exécution propre au job (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID de secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks post-installation écrivent des valeurs dans Secret Manager. Laisser vide en cas de déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (renforcement de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) en cas d'appel depuis un module wrapper, et non directement de cette variable. Définir cette variable lors d'un déploiement autonome d'App_CloudRun n'a aucun effet. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle de trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) en cas d'appel depuis un module wrapper, et non directement de cette variable. Définir cette variable lors d'un déploiement autonome d'App_CloudRun n'a aucun effet. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR de sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cibler une instance spécifique au lieu d'effectuer une découverte. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des labels de coût, et exécuter SparkyFitness avec son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Renommer le tableau de bord et la description du service, déplacer les deux images SparkyFitness vers une version épinglée, et observer la reconstruction du backend ainsi que la nouvelle révision |
| Lab 4 — Exécution et mise à l'échelle | Dimensionner la mémoire du backend, supprimer les démarrages à froid (cold starts), répartir le trafic entre les révisions et identifier les champs de dimensionnement ignorés par le wrapper |
| Lab 5 — Paramètres du module | Fermer l'inscription libre, nommer un administrateur et configurer le niveau de journalisation et le fuseau horaire du backend |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et depuis Secret Manager, observer le déplacement automatique d'une variable nommée avec un identifiant vers Secret Manager, et ajouter des labels et des annotations au service |
| Lab 7 — Paramètres du module | Envoyer les e-mails de réinitialisation de mot de passe et de notification via votre fournisseur SMTP, avec le mot de passe stocké dans Secret Manager |
| Lab 8 — Ingress, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app` et placer une authentification Google devant SparkyFitness |
| Lab 9 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et comprendre le fonctionnement d'une restauration |
| Lab 10 — CI/CD et intégration GitHub | Activer l'autorisation binaire (Binary Authorization) et consulter la règle associée ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 11 — Initialisation personnalisée et SQL | Disposer des scripts SQL ordonnés dans un bucket et configurer le module pour qu'il les exécute sur la base de données SparkyFitness |
| Lab 12 — Cloud Storage et NFS | Ajouter un bucket et un point de montage GCS Fuse, identifier le conteneur qui en bénéficie et apprendre ce que SparkyFitness conserve en dehors de PostgreSQL |
| Lab 13 — Backend de base de données | Trouver la base de données et les identifiants de SparkyFitness, identifier les paramètres qui les nomment réellement, et exécuter une rotation automatique complète des mots de passe |
| Lab 14 — Cloud Armor, domaines et Artifact Registry | Placer SparkyFitness derrière un équilibreur de charge HTTPS global, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 15 — Jobs d'initialisation et tests de santé | Lire le job `db-init` de SparkyFitness, ajouter votre propre job et vérifier qu'il s'exécute aux côtés de `db-init` |
| Lab 16 — Observabilité et santé | Lire les sondes corrigées par le wrapper sur les deux conteneurs, créer un test de disponibilité sur `/` et ajouter une règle d'alerte personnalisée |
| Lab 17 — Cache Redis | Examiner précisément les variables Redis injectées par le module (SparkyFitness ne les utilise pas) et observer l'impact de la configuration de `redis_auth` sur celles-ci |
| Lab 18 — Contrôles de service VPC et journalisation d'audit | Activer la journalisation d'audit détaillée, tenter de configurer un périmètre VPC-SC et vérifier s'il a bien été créé |
