---
title: "OnlyOffice sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer OnlyOffice sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/OnlyOffice_CloudRun.md @ ce7fdd13 sha256:c9fbdd92d0b2 -->

# OnlyOffice sur Cloud Run — Guide de lab {#onlyoffice-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/OnlyOffice_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** parcours principal (tâches 1 à 2) environ 45 à 60 minutes, dont une grande partie consacrée à l'attente du build de l'image, au premier déploiement et au premier démarrage lent de Document Server ; chaque lab de fonctionnalité prend 10 à 45 minutes ; l'ensemble des labs de bout en bout prend environ 8 à 9 heures.

ONLYOFFICE Document Server est le moteur open source d'édition et de conversion qui alimente ONLYOFFICE Docs : il affiche et permet la co-édition de documents Word, Excel et PowerPoint dans le navigateur et convertit les formats entre eux, pour le compte d'une **application hôte** (Nextcloud, Seafile, un système de gestion de documents ou votre propre code) qui possède les fichiers et les utilisateurs. Il ne dispose d'**aucun compte utilisateur ni d'interface d'administration propre** ; les intégrateurs communiquent avec lui via HTTP et signent chaque requête à l'aide d'un secret JWT partagé.

Le module **OnlyOffice on Cloud Run** le déploie en tant que service Cloud Run v2 (gen2) sur le port **80** (le serveur nginx fourni avec l'image), adossé à Cloud SQL for PostgreSQL 15 via la socket Cloud SQL à l'adresse `/cloudsql`, avec Redis sur le serveur NFS partagé et le partage NFS monté sur `/opt/onlyoffice/storage`. C'est un wrapper léger : les composants de Document Server proviennent de la configuration de l'application OnlyOffice partagée —

- une **image personnalisée** construite avec Cloud Build `FROM onlyoffice/documentserver:<tag>` (l'argument de build `ONLYOFFICE_VERSION` ; `application_version = "latest"` est épinglé à `8.3.3`), qui ajoute un script de démarrage et corrige la routine d'attente de la base de données du lanceur d'origine afin qu'il accepte le répertoire de sockets Cloud SQL ;
- le script de démarrage (`cloud-entrypoint.sh`), qui associe le paramètre `DB_PASSWORD` de la plateforme aux paramètres `DB_PWD` de Document Server et les paramètres `REDIS_HOST`/`REDIS_PORT`/`REDIS_AUTH` aux paramètres `REDIS_SERVER_HOST`/`REDIS_SERVER_PORT`/`REDIS_SERVER_PASS`, pointe le stockage de fichiers de Document Server vers le partage NFS lorsqu'un partage est monté (`OO_STORAGE_DIR`), puis délègue l'exécution au script `run-document-server.sh` de l'image — lequel crée le schéma de base de données au premier démarrage et lance nginx, les services de documents et de conversion ainsi qu'un RabbitMQ interne sous supervisord ;
- le job `db-init`, qui crée le rôle et la base de données PostgreSQL ;
- un secret généré, le **secret JWT** (`secret-<tenant><hash>-onlyoffice-jwt-secret`), avec `JWT_ENABLED=true`, `JWT_HEADER=Authorization`, `JWT_IN_BODY=true` et `WOPI_ENABLED=false`.

Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun. Le module crée également un bucket `gcs-<service>-storage` (et le bucket `data` par défaut), mais aucun d'eux n'est monté ; les fichiers de Document Server vont sur le partage NFS.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités d'édition d'ONLYOFFICE. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1–2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris la récupération du secret JWT et l'exécution d'une requête signée. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer OnlyOffice avec les valeurs par défaut, récupérer le secret JWT, effectuer une requête signée et identifier chaque ressource créée | 45–60 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Document Server sous son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Isolation uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Fixer la version de Document Server et tracer la nouvelle image et révision produites | 15–20 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur et la mémoire, supprimer le démarrage à froid lent de Document Server et comprendre pourquoi plusieurs instances nécessitent une attention particulière | 30–40 min | Oui (instance toujours active) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et comprendre pourquoi IAP ne convient pas à un service d'édition | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et gérées par Secret Manager, et voir les valeurs nommées comme des secrets migrées automatiquement vers Secret Manager | 20 min | Négligeable | Aucun |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir quel fichier une restauration lit réellement | 20–30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de l'application | 20–30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer Document Server derrière un équilibreur de charge HTTPS global, un WAF et un CDN, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Découvrir où Document Server stocke ses fichiers et prouver que l'espace de conversion sur NFS survit à une nouvelle révision | 25 min | Faible | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de Document Server, identifier les paramètres qui les définissent réellement et exécuter une rotation automatique des mots de passe de bout en bout | 30–40 min | Faible | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation chaîné (en conservant `db-init`) et un job planifié qui indique la taille du stockage de fichiers partagé | 25 min | Faible | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes `/healthcheck` de Document Server, créer un test de disponibilité et une règle d'alerte personnalisée | 20 min | Faible | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Découvrir quelles variables Redis le module injecte, comment le script de démarrage les renomme pour Document Server et pourquoi cette édition ne les utilise pas | 15 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer ONLYOFFICE Document Server depuis la plateforme RAD, récupérer son secret JWT et prouver qu'il convertit un document pour un appelant authentifié par signature et refuse un appelant non signé.
- Localiser chaque ressource provisionnée par le module et savoir où Document Server conserve ses fichiers.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Reconnaître les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Redis, Artifact Registry et les
  comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer
  vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà
  dans le projet cible et, sinon, le provisionne avant ce module (voir
  la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre station de travail (la tâche 2 signe une requête avec la bibliothèque standard de Python), et l'URL de tout petit fichier `.docx` accessible depuis Internet, pour le test de conversion.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL`, `DB_SECRET` et `JWT_SECRET_NAME`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérification par relecture de l'objet déployé.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **OnlyOffice (Cloud Run)** dans la liste des **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'onglet **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut, et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme build l'image de wrapper dans Cloud Build (`FROM onlyoffice/documentserver:8.3.3` pour le `latest` par défaut), crée le mot de passe de la base de données et le secret JWT, exécute le job `db-init` (il crée le rôle et la base de données et accorde au rôle les droits sur le schéma `public`), et démarre le service. Document Server est lourd — il démarre nginx, ses services de documents et de conversion ainsi que RabbitMQ sous supervisord, et crée son schéma au premier démarrage — donc la sonde de démarrage (startup) s'interroge toutes les 5 secondes et accorde 10 minutes avant d'abandonner. Les premiers apply prennent environ **25–40 minutes** (Cloud SQL et le build de l'image dominent ; les deux sont ignorés lorsque `Services_GCP` fournit déjà la base de données et que l'image est mise en cache).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~onlyoffice" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   JWT_SECRET_NAME=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~onlyoffice-jwt-secret" --format="value(name.basename())" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   echo "DB secret: $DB_SECRET"; echo "JWT secret: $JWT_SECRET_NAME"
   ```

   Le secret JWT est nommé d'après le préfixe du **tenant**, et non d'après le nom du service (`secret-<tenant><hash>-onlyoffice-jwt-secret`), filtrez donc sur son suffixe comme indiqué.

La configuration de base avec les valeurs par défaut : 2 vCPU / 4 GiB, mise à l'échelle à zéro (`min_instance_count = 0`), au plus un réplica (`max_instance_count = 1`), facturation du CPU basée sur les requêtes, sondes de démarrage et de vivacité HTTP sur `/healthcheck`, socket Cloud SQL monté sur `/cloudsql`, partage NFS monté sur `/opt/onlyoffice/storage` (`enable_nfs = true`) et utilisé comme stockage de fichiers de Document Server, Redis sur le serveur NFS (`enable_redis = true`), et trois buckets — `gcs-$SERVICE-data` (provenant de `storage_buckets`), `gcs-$SERVICE-storage` (ajouté par la configuration OnlyOffice) et le bucket `gcs-$SERVICE-backups` du socle.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

Document Server n'a pas de page de connexion ni d'administrateur à créer. Les étapes du premier lancement sont les suivantes : confirmer qu'il est sain, récupérer le secret JWT que chaque appelant doit partager, et prouver qu'une requête signée fonctionne tandis qu'une requête non signée est refusée.

1. **Santé.** `/healthcheck` est le chemin des deux sondes :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthcheck"   # expect 200
   ```

   Avec le `min_instance_count = 0` par défaut, la première requête après une période d'inactivité démarre une instance à froid, et Document Server met des minutes, et non des secondes, à être prêt ; la requête attend ou expire entre-temps. Réessayez jusqu'à ce qu'il réponde 200. Le lab 4 montre comment maintenir une instance chaude.

2. **Vérifiez ce qui a été transmis à Document Server** (noms des secrets uniquement) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DB_TYPE','DB_HOST','DB_NAME','DB_USER','DB_PASSWORD','JWT_ENABLED','JWT_HEADER','JWT_IN_BODY','JWT_SECRET','WOPI_ENABLED','REDIS_HOST','REDIS_PORT','NFS_SERVER_IP','OO_STORAGE_DIR')})"
   ```

   Attendu : `DB_TYPE=postgres` ; `DB_HOST` le répertoire des sockets `/cloudsql/<project>:<region>:<instance>` ; `DB_NAME` et `DB_USER` les noms préfixés par le tenant créés par le socle (et non `onlyoffice`) ; les références de secrets `DB_PASSWORD` et `JWT_SECRET` ; `JWT_ENABLED=true`, `WOPI_ENABLED=false` ; `REDIS_HOST` égal à `NFS_SERVER_IP` ; et `OO_STORAGE_DIR=/opt/onlyoffice/storage`. `DB_PWD` et `REDIS_SERVER_HOST`, les noms lus par Document Server, ne se trouvent pas dans la révision : le script de démarrage les dérive au démarrage du conteneur et les affiche (sans le mot de passe) dans les logs :

   ```bash
   gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"cloud-entrypoint\"" \
     --project="$PROJECT" --limit=20 --format="value(textPayload)"
   ```

   Attendez-vous à `Using external Redis at <ip>:6379`, et `…/App_Data/cache/files ->
   /opt/onlyoffice/storage (shared, durable)`.
   *`REDIS_SERVER_HOST` défini sur l'IP du serveur NFS a été observé dans la configuration de référence du 2026-09-10.*

3. **Récupérez le secret JWT.** Chaque application hôte que vous connectez (Nextcloud, Seafile, la votre) doit être configurée avec cette valeur et avec `$SERVICE_URL` comme adresse de Document Server :

   ```bash
   export OO_JWT=$(gcloud secrets versions access latest --secret="$JWT_SECRET_NAME" --project="$PROJECT")
   echo "${#OO_JWT} characters"   # 48: the module generates it once and keeps it across revisions
   ```

4. **Prouvez que le JWT est appliqué.** Demandez à Document Server de convertir un fichier `.docx` public en PDF, d'abord sans jeton, puis signé avec le secret (HS256 sur `{"payload": <request>}`, envoyé dans l'en-tête `Authorization` que `JWT_HEADER` nomme) :

   ```bash
   export DOCX_URL="<a-public-docx-url>"
   python3 - <<'PY'
   import base64, hashlib, hmac, json, os, time, urllib.request
   b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()
   body = {"async": False, "filetype": "docx", "outputtype": "pdf",
           "key": "lab-%d" % int(time.time()), "title": "lab.docx", "url": os.environ["DOCX_URL"]}
   def call(headers):
       req = urllib.request.Request(os.environ["SERVICE_URL"] + "/ConvertService.ashx",
                                    data=json.dumps(body).encode(), method="POST",
                                    headers={"Content-Type": "application/json", "Accept": "application/json", **headers})
       return urllib.request.urlopen(req, timeout=120).read().decode()
   print("unsigned:", call({}))
   head = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
   claims = b64(json.dumps({"payload": body}).encode())
   sig = b64(hmac.new(os.environ["OO_JWT"].encode(), (head + "." + claims).encode(), hashlib.sha256).digest())
   print("signed:  ", call({"Authorization": "Bearer " + head + "." + claims + "." + sig}))
   PY
   ```

   (Exportez d'abord `SERVICE_URL` si votre shell ne l'a pas fait : `export SERVICE_URL`.) Attendu : l'appel non signé renvoie un objet d'erreur avec le code `-8` (jeton invalide) ; l'appel signé renvoie `endConvert: true` et un `fileUrl` pointant vers ce service. *Une requête non signée rejetée avec `Error -8`, et une conversion signée `docx → pdf` renvoyant un PDF de 169 106 octets, ont été observées dans la configuration de référence du 2026-09-10 ; la requête exacte utilisée à ce moment-là n'étant pas enregistrée, ce script constitue l'API de conversion ONLYOFFICE documentée plutôt qu'un rejeu.* Téléchargez rapidement le PDF depuis `fileUrl` — voir la note `secretString` de la tâche 5.

5. **Consultez ce que la configuration de référence a provisionné :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE OR name~onlyoffice-jwt" --format="value(name)"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
     | grep -E "mountPath|path: /|server:"
   ```

   Attendez-vous au mot de passe de la base de données et au secret JWT ; au job `db-init` (ainsi qu'aux jobs de base de données et de sauvegarde du socle) ; aux trois buckets de la tâche 1 ; et à deux montages de volumes, `/cloudsql` et le partage NFS sur `/opt/onlyoffice/storage`.

**Ne faites jamais pivoter le secret JWT à la légère.** Chaque application hôte connectée en possède une copie ; une nouvelle valeur rompt chaque intégration jusqu'à ce que chaque hôte soit mis à jour.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts, et exécuter Document Server sous son propre compte de service à moindre privilège au sein d'un projet partagé.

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
resource_labels              = { environment = "lab", team = "documents" } # lowercase keys/values
dedicated_service_account_id = "onlyoffice-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications de libellés sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: onlyoffice-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~onlyoffice-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Document Server still starts under the new identity (JWT secret, DB and NFS all reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthcheck"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la règle IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$JWT_SECRET_NAME" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` a posteriori réaffecte chaque job et le service ; effectuez cette opération lors d'une période calme. Effacer cette valeur ramène Document Server sur le compte partagé.
- Le secret JWT est nommé d'après le tenant, et non d'après le service, mais il reste le secret de cette application : le compte dédié y a accès tout comme au mot de passe de la base de données.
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

> **Objectif :** versionner délibérément Document Server, suivre un changement de version jusqu'à l'obtention d'une nouvelle image et d'une nouvelle révision, et observer l'impact des deux champs de nommage.

**Vous allez :** épingler `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · définir un nom d'affichage et une description puis les relire · identifier le nom qui ne doit jamais changer.
**Temps :** 15 à 20 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"onlyoffice"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run et les secrets Secret Manager (ex. : 'onlyoffice'). |
| `display_name` | `"ONLYOFFICE Document Server"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme (ex. : 'ONLYOFFICE Document Server'). |
| `description` | voir `variables.tf` | Oui | Brève description de l'objet de l'application (ex. : 'ONLYOFFICE Document Server on Cloud Run'). |
| `application_version` | `"latest"` | Oui | Tag de l'image ONLYOFFICE Document Server. À incrémenter pour déclencher le build d'une nouvelle image et une révision. 'latest' est épinglé sur un tag cohérent au moment du build (ex. : '8.3.3'). |

**Ce que chaque paramètre fait réellement dans ce module.**

- `application_version` est le tag `onlyoffice/documentserver` à partir duquel l'image du wrapper est construite :
  il devient l'argument de build `ONLYOFFICE_VERSION`, et non `APP_VERSION` (que le socle
  injecte lui-même et écraserait). Le `latest` par défaut est **épinglé à `8.3.3`** par la
  configuration OnlyOffice, ce qui fait que "latest" ici ne suit pas l'amont ; définissez un tag explicite pour
  changer de version.
- `display_name` devient le nom d'affichage de l'application utilisé par le socle (tableaux de bord et
  interface utilisateur de la plateforme) ; `description` devient la description du service Cloud Run. Les champs `application_display_name`
  et `application_description` du Groupe 0 ne sont pas transmis par ce
  wrapper (voir l'annexe).

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_version = "<an onlyoffice/documentserver tag>"   # e.g. a published 8.x tag; was "latest" (= 8.3.3)
display_name        = "ONLYOFFICE (lab)"
description         = "Document Server lab deployment"
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update** en mode avancé. Le changement de version lance Cloud Build (plusieurs minutes — l'image de base
est volumineuse) et crée une nouvelle révision, dont le premier démarrage prend le temps habituel
de Document Server, soit quelques minutes. Les champs de nom mettent à jour le service sur place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The image the revision runs, and the build that produced it
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description
```

Attendez-vous à une nouvelle référence d'image (ou digest), à une nouvelle révision à 100 %, à la nouvelle description et à
`/healthcheck` répondant toujours 200 une fois la révision prête. Le journal de build montre que
`FROM onlyoffice/documentserver:<your tag>` et le test `grep -q` du correctif `sed` réussissent.

#### Pour aller plus loin {#explore-further-1}

- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une reconstruction nécessite un changement de version.
- Avec `latest`, lisez l'**empreinte** (digest) de l'image à partir du réplica plutôt que de faire confiance au tag
  (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- **Le build protège le correctif du lanceur.** Le Dockerfile applique un correctif au
  `run-document-server.sh` tiers pour que son attente de la base de données accepte le répertoire de sockets Cloud SQL, puis exécute
  `grep -q` sur le résultat. Si un futur tag modifie la formulation de ce script, le **build échoue**
  au lieu de livrer une image qui attendrait la base de données indéfiniment.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le
  formulaire n'émet aucun avertissement. Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un nouveau service,
  une nouvelle base de données et de nouveaux secrets — y compris un nouveau secret JWT, ce qui rompt la connexion de tous les hôtes reliés — et
  laisse les anciens orphelins.
- Un tag qui n'existe pas fait échouer le build, et le service conserve la révision précédente.
- Effectuez une sauvegarde de la base de données (lab 7) avant de déplacer `application_version` dans un sens ou dans l'autre ;
  les rétrogradations n'ont pas été testées.

#### Rétablir {#revert-1}

```hcl
application_version = "latest"
display_name        = "ONLYOFFICE Document Server"
description         = "ONLYOFFICE Document Server - collaborative online office document editing"
```

Revenir à `latest` déclenche un autre build (de `8.3.3`).

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement Document Server, supprimer son démarrage à froid lent et comprendre pourquoi
> l'exécution de plus d'une instance demande de la précaution.

**Vous allez :** augmenter le CPU et la mémoire · conserver une instance chaude avec un CPU toujours alloué · taguer et répartir
le trafic entre les révisions · identifier les champs d'exécution dynamiques et ceux qui ne doivent pas changer.
**Temps :** 30 à 40 min · **Coût :** oui — `min_instance_count = 1` avec un CPU toujours alloué facture
une instance 24h/24 (avec 2 vCPU / 4 Go, c'est le coût principal du déploiement) ·
**Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `"custom"` | Oui | Détermine la source de l'image de conteneur. Utilisez « prebuilt » pour déployer directement une image existante, ou « custom » pour builder une image modifiée à partir du code source à l'aide de Cloud Build. |
| `container_image` | `""` | Oui | URI complète de l'image de conteneur à déployer. Laissez vide pour utiliser l'image ONLYOFFICE Document Server par défaut. |
| `cpu_limit` | `"2000m"` | Yes | Limite de processeur allouée à chaque instance de conteneur. (par ex., '2000m') |
| `memory_limit` | `"4Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Document Server regroupe Postgres, Redis, RabbitMQ, nginx et les convertisseurs, et nécessite au moins 4 Go pour un fonctionnement fiable (ex. : '4Gi'). |
| `cpu_always_allocated` | `true` | Oui | Lorsque défini sur vrai, le conteneur dispose de temps de calcul tant qu'il tourne (cpu_idle=false, facturation basée sur l'instance). Activé par défaut (TRUE) pour ce module : Document Server sauvegarde un document quelques secondes après sa fermeture par la dernière personne, lorsqu'aucune requête n'est plus active. Avec false, cette sauvegarde attend que le conteneur obtienne à nouveau du temps de calcul (103 secondes dans notre test) et est perdue si le conteneur s'arrête brusquement avant. Le conteneur passe toujours à zéro avec min_instance_count = 0 ; Google supprime une instance inactive au bout de 15 minutes environ, et ce temps est facturé. |
| `container_resources` | `null` | Yes | Limites de ressources processeur et mémoire allouées à chaque instance de conteneur. cpu_limit est spécifié en millicores (par ex., '2000m'). memory_limit est spécifié en Mo ou Go (par ex., '4Gi'). Lorsqu'il est défini, remplace cpu_limit et memory_limit. |
| `min_instance_count` | `0` | Oui | Nombre minimal d'instances de conteneurs Cloud Run à maintenir en activité. Définissez sur 0 pour activer le passage à zéro. Définissez sur 1 ou plus pour éliminer les démarrages à froid (ex. : 1). |
| `max_instance_count` | `1` | Oui | Nombre maximal de conteneurs. Conservez 1 : les utilisateurs d'un même document doivent se trouver dans le même conteneur. |
| `container_port` | `80` | Oui | Port TCP sur lequel écoute ONLYOFFICE Document Server (nginx) à l'intérieur du conteneur. Valeur par défaut : 80. |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez « gen2 » (recommandé). |
| `timeout_seconds` | `300` | Yes | Durée maximale d'une requête en secondes avant que Cloud Run ne renvoie une erreur 504. (par ex., 300) |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un proxy d'authentification Cloud SQL en sidecar pour des connexions sécurisées via socket Unix à PostgreSQL. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées à la ressource de service Cloud Run. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur dans Artifact Registry avant le déploiement. Toujours vrai pour OnlyOffice (image Docker Hub). |
| `traffic_split` | `[]` | Yes | Allocation du trafic entre les réplicas Cloud Run pour les déploiements canaris. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. (par ex., 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers pour le socket Unix Cloud SQL Auth Proxy. (par ex., '/cloudsql') |

**Remarques spécifiques au module.**

- `cpu_limit` et `memory_limit` définissent la taille du conteneur ; `container_resources`, lorsqu'il est défini, remplace
  les deux. Document Server exécute nginx, ses services de documents et de conversion ainsi que RabbitMQ dans un seul
  conteneur, et la description propre du module fixe **4 Go comme plancher** pour un fonctionnement
  fiable.
- `container_image_source` doit rester `custom` : `prebuilt` déploierait l'image en amont (upstream)
  sans le script de démarrage (donc pas de `DB_PWD`, pas de `REDIS_SERVER_HOST`, pas de stockage de fichiers NFS)
  et sans le correctif du lanceur, et la révision attendrait indéfiniment un hôte de base de données qu'elle ne
  peut jamais atteindre via un chemin de socket. `container_image` est réservé à une image `prebuilt`.
- `container_port` doit rester `80`, là où le nginx groupé écoute.
- Conservez `enable_cloudsql_volume = true`. Avec cette option, `DB_HOST` est le répertoire des sockets et le
  proxy gère le protocole TLS. Si elle est désactivée, `DB_HOST` devient l'IP privée sur TCP en clair,
  et rien dans la configuration d'OnlyOffice ne définit de mode SSL pour le client de base de données du Document Server ;
  ce chemin n'a jamais été testé.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "4000m"   # conversions are CPU-bound
memory_limit         = "8Gi"     # headroom above the 4 GiB floor
cpu_always_allocated = true      # keep the services under supervisord running between requests
min_instance_count   = 1         # no multi-minute cold start for the first editor of the day
max_instance_count   = 1         # the default, one instance: see "Why one instance" below
timeout_seconds      = 600       # large conversions
service_labels       = { tier = "documents" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et à **une nouvelle révision**, qui nécessite ensuite le temps de démarrage du Document Server avant de traiter du trafic. Comptez environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 4000m` (ou `'4'`), `memory: 8Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'false'` (toujours alloué), `timeoutSeconds: 600`, ainsi que votre label et
votre annotation. Vérifiez ensuite qu'une instance reste active (warm) : attendez 20 minutes sans trafic et chronométrez une
requête — elle doit répondre rapidement au lieu de subir un démarrage à froid (cold start).

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthcheck"
```

**Pourquoi un seul conteneur.** L'édition communautaire conserve un document ouvert, ainsi que la liste des participants, en mémoire dans un
seul conteneur, et chaque conteneur signe les liens de téléchargement avec son propre secret. Mesuré sur Cloud Run le
27-12-2026 : avec deux conteneurs utilisés, l'ouverture du document se soldait par « Download failed » (403) ; avec
un seul, six navigateurs ont édité le même document et ont vu le texte des uns et des autres. Redis n'aide pas : cette
édition ne l'utilise pas.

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

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"` ;
  chaque tag obtient sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une
  entrée REVISION sans `revision`, entraînent l'échec du plan. Une division (split) exécute également deux révisions en même temps, avec
  les mêmes réserves que pour deux instances.
- **CPU basé sur les requêtes avec une instance active.** Définissez `cpu_always_allocated = false` mais conservez
  `min_instance_count = 1` : l'instance reste active, mais le CPU est bridé entre les requêtes. Par conséquent,
  les services internes et la file d'attente de conversion s'exécutent lentement lorsqu'aucune requête n'est en cours. La
  description du module signale ce compromis ; son effet sur le Document Server n'a pas
  été mesuré.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `memory_limit` en dessous de `4Gi` : la description du module indique 4 Gio comme minimum.
- `container_port` doit rester 80, et `execution_environment = "gen1"` est refusé lors de la phase de plan
  pendant que le NFS est activé.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité du Lab 14 ; revenir à 0
  le supprime.
- Chaque nouvelle révision ou instance génère un nouveau `secretString`, de sorte que les liens de téléchargement émis avant
  un déploiement cessent de fonctionner après celui-ci ; l'application hôte demande simplement la conversion à nouveau.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "2000m"
memory_limit         = "4Gi"
cpu_always_allocated = true
min_instance_count   = 0
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Le retour arrière (rollback) crée une révision supplémentaire et arrête la facturation continue (always-on).

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` du Document Server, et comprendre pourquoi
> la connexion Google (IAP) placée devant un moteur d'édition perturbe les applications hôtes qui l'appellent.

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

Mise à jour sur place (in-place), environ 2 minutes. Pas de nouvelle base de données ni de modifications de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/healthcheck" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/healthcheck` renvoie 200.

**Qui doit pouvoir atteindre le Document Server.** Deux types d'appelants : les **navigateurs** des personnes qui éditent
(la page de l'éditeur charge les scripts du Document Server et maintient une connexion active avec lui), et le
**serveur de l'application hôte** (requêtes de conversion et callbacks du Document Server vers
l'hôte lorsqu'un document est enregistré). L'entrée `internal` ne convient qu'à un hôte s'exécutant dans le même
VPC *et* dont les utilisateurs accèdent au Document Server par un autre moyen, tel que l'équilibreur de charge
du Lab 10.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : une requête `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthcheck"` non authentifiée
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé y accède. *Code spécifique à
  ce module.* Notez ce que cela implique : le **serveur** de l'application hôte n'est pas un
  navigateur connecté, ses requêtes de conversion et d'éditeur sont donc également refusées à moins qu'il ne présente un jeton
  IAP. IAP ne protège donc le Document Server que lorsque l'hôte est conçu pour s'authentifier auprès
  d'IAP ; pour les intégrations classiques, privilégiez le secret JWT.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoqueur et aucun `allUsers`.
- **Barrières de sécurité, sans marque :** configurez `enable_iap = true` sans utilisateurs, ou dans un projet sans
  écran de consentement. Le plan échoue avant qu'aucun changement ne soit effectué. C'est voulu : activer IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait le Document Server
  inaccessible à tout le monde.
- `vpc_egress_setting = "ALL_TRAFFIC"`chemine les appels sortants du Document Server — la récupération du
  document source depuis l'hôte et l'envoi du callback d'enregistrement — via le VPC et Cloud NAT.
  Utilisez cette option lorsque l'hôte n'est accessible que sur une adresse privée ; avec l'option par défaut
  `PRIVATE_RANGES_ONLY`, les adresses privées passent déjà par le VPC et les publiques directement
  vers l'extérieur. Vérifiez que le service renvoie toujours 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = entrée interne ;
  la page `Error 404 (Not Found)!!1` de Google = autorisation d'appel manquante ; 404 de nginx provenant de l'intérieur
  du conteneur = mauvais chemin.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- Le secret JWT, et non le réseau, est ce qui empêche des inconnus d'utiliser votre Document Server : avec
  l'option par défaut `ingress_settings = "all"`, n'importe qui peut accéder à l'URL et à ses pages statiques, mais seules
  les requêtes signées pour ouvrir ou convertir un document sont honorées.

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

> **Objectif :** transmettre des configurations et des identifiants au Document Server en toute sécurité, et voir le
> module empêcher l'affichage de valeurs d'identifiants en clair.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion automatique d'une variable au nom d'identifiant en secret.
**Temps :** 20 min · **Coût :** négligeable (un ou deux secrets) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en clair injectées dans la révision Cloud Run. À utiliser pour la configuration non sensible d'ONLYOFFICE Document Server (par ex., &#123; WOPI_ENABLED = "false" &#125;) |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `explicit_secret_values` | `{}` | Yes | Valeurs sensibles brutes écrites directement dans Secret Manager lors du déploiement. À utiliser lorsque la valeur du secret est connue au moment du plan et doit être injectée sans référencer un secret existant. Toutes les valeurs sont traitées comme sensibles. (ex. : &#123; MY_API_KEY = "secret-value" }) |
| `secret_propagation_delay` | `30` | Yes | Secondes à attendre après la création d'un secret avant de continuer. (ex. : 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets dans Secret Manager. (ex. : '2592000s' pour 30 jours) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que vous allez référencer (épinglé à votre région, ce qui est requis pour les projets gérés par RAD) :

```bash
printf 'lab-secret-value' | gcloud secrets create oo-lab-marker --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  TZ                = "UTC"
  OO_LAB_MARKER     = "group-6"
  LAB_PASSWORD      = "not-a-real-password"   # credential-named: will be moved to Secret Manager
}
secret_environment_variables            = { OO_LAB_SECRET = "oo-lab-marker" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Prévoir un nouveau secret (pour `LAB_PASSWORD`), des attributions IAM sur les secrets et une nouvelle révision.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (TZ|OO_LAB_MARKER|OO_LAB_SECRET|LAB_PASSWORD|JWT_SECRET)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-lab-password"
```

Attendu : `TZ` et `OO_LAB_MARKER` comportent des lignes en clair `value:` ; `OO_LAB_SECRET`, `LAB_PASSWORD`
et les propres `JWT_SECRET` du module comportent des blocs `secretKeyRef` (pas de texte en clair) ; un secret nommé
`secret-$SERVICE-env-lab-password-...` existe. Document Server ignore les variables `*LAB*` ;
elles montrent seulement le mécanisme.

#### Pour aller plus loin {#explore-further-4}

- Définissez `protect_sensitive_environment_variables = false` et relancez l'apply : `LAB_PASSWORD` s'affiche
  désormais en clair pour toute personne ayant un accès en lecture au service — c'est la raison pour laquelle la valeur par défaut est `true`.
- Référencez un secret qui n'existe pas : le plan affiche un avertissement le mentionnant (il n'échoue pas),
  et la révision échoue ensuite à démarrer car le secret ne peut pas être résolu.
- **Les paramètres réels de Document Server vont dans la même map** et écrasent les valeurs propres du module,
  car `environment_variables` est fusionné en dernier. Par exemple, `WOPI_ENABLED = "true"` activerait
  le protocole WOPI (`/hosting/discovery` renvoyait 404 dans la version de base car il est désactivé).
  *Code uniquement* — non exécuté sur ce module ; n'activez WOPI que pour un hôte qui le prend en charge.

#### Points de vigilance {#watch-out-for-4}

- Les secrets sont lus au démarrage d'une instance. L'ajout d'une nouvelle version d'un secret référencé n'est pris en compte par
  Document Server qu'au moment de la révision suivante ou du redémarrage de l'instance.
- Dans un projet géré par RAD, les secrets doivent être épinglés à la région de déploiement ; un secret avec réplication automatique (globale) est refusé par la politique d'emplacement.

#### Rétablir {#revert-4}

```hcl
environment_variables                   = {}
secret_environment_variables            = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

Supprimez ensuite le secret que vous avez créé : `gcloud secrets delete oo-lab-marker --project="$PROJECT" --quiet`.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier les sauvegardes de base de données, en lancer une à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier le planning et la durée de rétention des sauvegardes · exécuter une sauvegarde à la demande et trouver le fichier · voir quel fichier une restauration lit réellement.
**Durée :** 20 à 30 min · **Coût :** faible (stockage Cloud Storage) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour la sauvegarde automatisée de la base de données. (ex. : '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (ex. : 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de base de données ponctuel lors du déploiement. |
| `backup_source` | `"gcs"` | **Non** | Source pour l'import de la sauvegarde : 'gcs' ou 'gdrive'. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à importer. Pour une source GCS, indiquez le nom du fichier dans le bucket de sauvegardes (ex. : 'backup.sql'). Pour une source Google Drive, indiquez l'ID du fichier. Utilisé uniquement lorsque enable_backup_import est défini sur true. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. (ex. : 'sql', 'gz') |

**Ce qui vaut la peine d'être sauvegardé ici.** La base de données de Document Server contient l'état des sessions d'édition,
pas vos documents : les documents résident dans l'application hôte, et Document Server ne conserve que
les copies de travail, son cache de conversion et le stockage `forgotten` sur le partage NFS. La sauvegarde
vaut tout de même la peine d'être effectuée — c'est elle qui permet à un déploiement restauré de reprendre des sessions interrompues —, mais ce
n'est pas une sauvegarde des fichiers des utilisateurs.

**`backup_file` est un nom de fichier simple** dans `gs://gcs-$SERVICE-backups/`, avec `backup.sql` comme valeur par défaut.
Contrairement à l'application d'exemple du socle, la configuration d'OnlyOffice ne fournit **aucun** `backup.sql`, de sorte que
`enable_backup_import = true` n'a rien à lire tant que vous n'avez pas importé un dump sous ce nom.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Attendez-vous au nouveau planning, à une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : dès sa prochaine exécution, il supprime les archives dans `backups/` plus anciennes que cette durée et conserve les trois plus récentes), ainsi qu'à un nouveau fichier de dump dans le bucket de sauvegardes après l'export.

#### Pour aller plus loin {#explore-further-5}

- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restauration (lue à partir du code, non exécutée sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site contenant des données, l'import s'arrête et ne modifie rien. Effectuez donc un second déploiement avec d'autres `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`.

#### Points de vigilance {#watch-out-for-5}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- `backup_file` est un nom de fichier, et non un URI. Un nom incorrect fait échouer le job d'importation, ainsi que l'apply
  qui l'utilise.
- Une importation qui échoue avec `password authentication failed` signifie généralement que le mot de passe de la base de données
  et le secret ont divergé (Lab 12) ; réexécutez `$SERVICE-db-create`, puis `$SERVICE-db-init`.

#### Rétablir {#revert-5}

```hcl
backup_schedule       = "0 2 * * *"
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

`binauthz_evaluation_mode` ne figure pas sur le formulaire de ce module et n'est pas transmis (Annexe) : le
mode de stratégie correspond à ce qu'indique déjà la politique Binary Authorization du projet, et
`ALWAYS_ALLOW` lors de sa création par le socle.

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

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image à la manière du chemin direct.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false` et `enable_cloud_deploy = false` si vous les avez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de Document Server dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont été exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** nul · **Prérequis / configuration externe :** un bucket pour les scripts. Ce lab utilise le bucket `gcs-$SERVICE-data` par défaut du module, qui existe toujours tant que `create_cloud_storage = true`.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre provoquerait un échec explicite.
Ils utilisent leur propre table et ne touchent pas aux tables de Document Server :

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

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- Ne modifiez pas les tables de Document Server de cette manière : il crée et gère lui-même ce schéma lors
  du premier démarrage.
- `use_root = true` exécute du SQL arbitraire avec les privilèges globaux de l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites un apply. Supprimez les fichiers préparés : `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. La table `lab_order` reste dans la base de données.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Document Server derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application Web,
> d'un CDN facultatif et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder à
Document Server sur un nom d'hôte `nip.io` automatique · prouver que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transmission globale, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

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

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Document Server through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/healthcheck"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/healthcheck?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/healthcheck?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthcheck"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
comprennent votre plage administrative, les règles préconfigurées SQLi/XSS/LFI/RCE et un blocage basé sur le taux, et les deux URL de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `docs.<your-domain>` pointant vers `LB_IP`, puis configurez
  `application_domains = ["docs.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/healthcheck" | grep -i location`.
- Vérifiez les accès au CDN sur les scripts statiques de l'éditeur — l'hôte du script d'intégration que les applications hôtes
  chargent est `/web-apps/apps/api/documents/api.js` — à l'aide de
  `curl -sI "https://$LB_HOST/web-apps/apps/api/documents/api.js" | grep -i -E "age|cache"` lors de
  requêtes répétées. Les requêtes de conversion et d'édition sont dynamiques et ne sont pas mises en cache.
- Relancez la conversion signée de la tâche 2 vers `https://$LB_HOST` et observez l'hôte dans l'en-tête `fileUrl`
  renvoyé. *Non mesuré sur ce module* : si les règles préconfigurées du WAF signalent une
  requête de document, l'éditeur échoue derrière l'équilibreur de charge tout en fonctionnant sur `run.app` — lisez les
  journaux de la politique avant d'assouplir quoi que ce soit.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- **Reconfigurez chaque application hôte** pour utiliser `https://$LB_HOST` (ou votre domaine) comme
  adresse de Document Server une fois que Cloud Armor est actif : l'URL `run.app` qu'elle utilisait est désormais fermée.
- Les sessions d'édition maintiennent une connexion de longue durée avec Document Server. Sur Cloud Run, une telle
  connexion est une requête comme une autre et est coupée à `timeout_seconds` (Lab 4, 300 s par défaut) ;
  l'éditeur doit se reconnecter à chaque fois. Le comportement de l'éditeur lors de cette coupure n'a pas été mesuré.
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

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** voir où Document Server conserve ses fichiers, ajouter un bucket et un point de montage GCS Fuse
> en toute sécurité, et prouver que le stockage de conversion sur NFS survit à une nouvelle révision.

**Vous allez :** lire le stockage de fichiers basé sur NFS configuré par le script de démarrage · ajouter un bucket et un
point de montage GCS Fuse · effectuer une opération écriture–redémarrage–lecture sur le partage.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK
créent un anneau de clés et des clés KMS ; elles n'ont pas été testées lors du test de référence.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Liste des buckets GCS à provisionner pour l'application. |
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) pour le stockage des pièces jointes OnlyOffice. |
| `nfs_mount_path` | `"/opt/onlyoffice/storage"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté (par ex. '/opt/onlyoffice/storage'). |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés CMEK KMS et active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK sur le dépôt Artifact Registry. |

**Ce que chaque paramètre fait réellement dans ce module.**

- `enable_nfs` monte le répertoire par application du serveur NFS partagé sur `nfs_mount_path` et joue **un double rôle structurel**. Le wrapper transmet ce même chemin au conteneur sous le nom de `OO_STORAGE_DIR`, et le script de démarrage fait du dossier de travail de Document Server (`App_Data/cache/files`) un lien vers celui-ci — c'est là que vont les conversions et le magasin `forgotten` (documents dont la session d'édition s'est terminée sans être sauvegardée). Et lorsque `redis_host` est vide, le serveur NFS fait également office de serveur Redis (lab 21) ; une vérification au moment du plan refuse `enable_nfs = false` si vous ne fournissez pas de `redis_host`. Sa description indique « Cloud Filestore » ; en pratique, il s'agit de la VM NFS partagée que fournit `Services_GCP`.
- `nfs_mount_path` déplace le point de montage **et** le magasin de fichiers en même temps, car tous deux lisent la même variable. Les fichiers déjà présents sur le partage restent sous l'ancienne disposition.
- `storage_buckets` utilise par défaut un bucket `data` ; la configuration d'OnlyOffice y ajoute un bucket `storage` par-dessus, qui reste tel que vous l'avez défini dans la liste. **Aucun des deux n'est monté ou utilisé par Document Server.** `gcs_volumes` est vide par défaut, donc l'en ajouter un ne supprime rien.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the extra mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry with the same name
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. Comptez 5 à 10 minutes, y compris le démarrage de Document Server.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /mnt/gcs-media, the NFS volume at /opt/onlyoffice/storage, and /cloudsql
```

**Écriture–redémarrage–lecture sur le magasin de fichiers.** Exécutez la conversion signée de la tâche 2, étape 4 (utilisez un nouveau `key`), puis forcez une nouvelle révision et listez le partage à partir d'un job — le job `share-size` du lab 13 monte le même répertoire :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud run jobs execute "$SERVICE-share-size" --project="$PROJECT" --region="$REGION" --wait   # after Lab 13
gcloud logging read "resource.labels.job_name=\"$SERVICE-share-size\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)"
```

Attendez-vous à voir `data/conv_<your key>…` et `forgotten/` sur le partage, appartenant à l'uid 105, après le changement de révision. *Une conversion atterrissant dans `data/conv_…/output.pdf` sur le partage, appartenant à l'uid 105, avec `forgotten/` à côté, a été observée sur Cloud Run dans la référence de base de 2026-09-10.* (La **Mise à jour** suivante supprime à nouveau la variable `LAB_RESTART`, ce qui est sans conséquence.)

#### Pour aller plus loin {#explore-further-9}

- Lisez la ligne des journaux de démarrage qui prouve que le magasin a été déplacé :
  `…/App_Data/cache/files -> /opt/onlyoffice/storage (shared, durable)` (tâche 2, étape 2). Avec
  `enable_nfs = false` *et* un `redis_host`, la ligne indique `OO_STORAGE_DIR unset/not writable;
  documents in work stay on this container's own disk`, et chaque conversion et document non sauvegardé ne vit que le temps de l'instance.
- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- **Un montage sur le partage ne prouve pas qu'il est utilisé.** Avant un correctif récent, ce module montait le même partage et n'y écrivait rien. Prouvez-le avec un test d'écriture–redémarrage–lecture, comme ci-dessus.
- La suppression d'une entrée de `storage_buckets` (y compris la valeur par défaut `data`) supprime ce bucket ainsi que son contenu (`force_destroy` vaut true par défaut).
- Ne désactivez pas `enable_nfs` : cela supprime à la fois le magasin de fichiers persistant et, sauf si vous définissez `redis_host`, Redis.

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

Cela supprime `gcs-$SERVICE-media` et retire le point de montage.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver l'identité de la base de données de Document Server, voir quels paramètres la nomment réellement et faire pivoter son mot de passe automatiquement sans perturber le service.

**Vous allez :** lire le nom de la base de données, l'utilisateur et l'hôte à partir de la révision · confirmer les variables qui sont inertes · activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service répartiteur) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. OnlyOffice nécessite PostgreSQL (par ex. 'POSTGRES_15'). |
| `db_name` | `"onlyoffice"` | Oui | Nom de la base de données PostgreSQL pour OnlyOffice (par ex. 'onlyoffice'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"onlyoffice"` | Oui | Nom d'utilisateur de la base de données PostgreSQL pour OnlyOffice (par ex. 'onlyoffice'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré aléatoirement pour l'utilisateur de la base de données. Plage valide : 16-64. (par ex., 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe avant de redémarrer le service Cloud Run. (par ex., 90) |

**`db_name` et `db_user` ne nomment rien.** Le module socle crée toujours la base de données et l'utilisateur sous des noms dérivés du nom du service (`$SERVICE`, les tirets devenant des underscores) et les injecte en tant que `DB_NAME` et `DB_USER` ; le job `db-init` et Document Server les lisent tous les deux. Conservez les valeurs par défaut pour les deux. `database_type` doit rester une version de PostgreSQL : une vérification au moment du plan refuse MySQL. Les variables d'alias `DB_*` (`db_host_env_var_name` et consorts) sont des variables de câblage de la plateforme dans ce module (Annexe), et non du formulaire ; Document Server n'en a pas besoin — le script de démarrage associe déjà `DB_PASSWORD` au `DB_PWD` qu'il lit.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Ajoute le job de rotation, un service répartiteur, un déclencheur Eventarc et un compte de service dédié au rotateur (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The database identity the revision uses
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_NAME|DB_USER|DB_PASSWORD"
```

Attendez-vous à ce que `DB_HOST = /cloudsql/<project>:<region>:<instance>`, `DB_NAME` et `DB_USER` soient égaux au nom du service avec des underscores, et `DB_PASSWORD` en tant que référence de secret.

À présent, effectuez une rotation du mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à une ligne indiquant que la rotation est terminée, à une nouvelle version de `ENABLED` et à la précédente `DISABLED` (conservée pour le retour arrière). Les instances lisent le mot de passe au démarrage — le script de démarrage le copie une fois dans `DB_PWD` — alors forcez une nouvelle instance (appliquez une **Mise à jour** avec une modification sans conséquence telle que `environment_variables = { ROTATION_CHECK = "1" }`), attendez que `/healthcheck` réponde 200 et répétez la conversion signée de la tâche 2, qui nécessite la base de données. Vérifiez les journaux de révision pour détecter d'éventuelles erreurs de connexion :

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 | grep -i -E "password authentication|ECONNREFUSED|database"
```

La rotation s'exécute également selon sa propre planification : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance=<instance> --project="$PROJECT"`) et `DB_NAME` reste inchangé.
- Soumettez `database_type = "MYSQL_8_0"` et lisez l'erreur du plan : OnlyOffice ne prend en charge que PostgreSQL.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager alors que la base de données conserve l'ancien. Pour rétablir la situation, réexécutez les jobs de base de données idempotents :
  `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`,
  puis `"$SERVICE-db-init"` (qui réinitialise également le mot de passe du rôle). Utilisez
  `enable_auto_password_rotation` pour modifier les mots de passe.
- **Ne modifiez pas `database_type`** sur un déploiement en cours d'exécution, pas même entre des versions de PostgreSQL : le formulaire le permet, mais le schéma créé par Document Server réside dans la base de données actuelle.
- Conservez `enable_cloudsql_volume = true` (lab 4).

#### Rétablir {#revert-10}

Définissez `enable_auto_password_rotation = false` et appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et périodiques autour de Document Server sans perdre le job `db-init` essentiel du module.

**Vous allez :** enchaîner votre propre job après le job intégré `db-init` · ajouter un job nocturne qui rapporte la taille du magasin de fichiers partagé · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés pendant le déploiement pour initialiser OnlyOffice. |
| `cron_jobs` | `[]` | Yes | Liste des tâches planifiées récurrentes pour la maintenance d'OnlyOffice. |

**Comment le propre job du module est remplacé.** Vos jobs s'exécutent parallèlement au propre `db-init` d'OnlyOffice ; les jobs sont fusionnés par nom. Seul un job de votre part nommé `db-init` le remplace, et il doit alors effectuer le même travail, comme décrit ci-dessous.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # your job, chained after db-init
    name = "lab-marker", description = "Write a marker to the NFS share"
    image = "alpine:3.19", mount_nfs = true, depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["date -u > /opt/onlyoffice/storage/lab-marker.txt && echo 'lab init job ran' && cat /opt/onlyoffice/storage/lab-marker.txt"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "share-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /opt/onlyoffice/storage && ls -lnR /opt/onlyoffice/storage | head -60"]
  mount_nfs = true, cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-share-size` et le déclencheur du planificateur (scheduler), et exécute la chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-share-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-share-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-share-size\"" --project="$PROJECT" \
  --limit=60 --format="value(textPayload)"                       # size, then the listing
```

Attendu : chaque job d'initialisation a réussi dans l'ordre de la chaîne (`lab-marker` se termine après `db-init`), le planificateur est `ENABLED` avec votre expression cron, et l'exécution manuelle enregistre la taille du partage et liste `lab-marker.txt` à côté des répertoires `data/` et `forgotten/` de Document Server (une fois qu'une conversion a eu lieu).

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- Comptez les entrées `forgotten/` au fil du temps avec le même job : ce sont des documents dont la session d'édition s'est fermée sans que l'hôte ne les sauvegarde, que l'hôte peut toujours récupérer.

#### Points de vigilance {#watch-out-for-11}

- Les jobs répertoriés dans `initialization_jobs` s'exécutent **en plus** du job intégré `db-init`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- Un chemin relatif `script_path` est résolu à partir du répertoire du **socle** (`modules/App_CloudRun`), c'est pourquoi le job de l'exemple accède au script OnlyOffice via `../OnlyOffice_Common/`.
- Les jobs d'initialisation contournent le point d'entrée (entrypoint) de l'image ; ce sont de simples conteneurs exécutant votre commande.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.
- Ne supprimez jamais sous `data/` ou `forgotten/` à partir d'un job lorsque des éditeurs sont ouverts.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Le paramètre `db-init` par défaut du module revient ; vos jobs et le déclencheur sont supprimés. Le fichier marqueur reste sur le partage ; il pèse quelques octets.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire les sondes de Document Server, obtenir un test de disponibilité (uptime check) qui vous alerte, et ajouter votre propre alerte sur métrique.

**Vous allez :** inspecter les sondes en direct et leur budget de démarrage · créer un test de disponibilité sur `/healthcheck` · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et `support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Yes | Configuration de la sonde de démarrage de Cloud Run. Elle s'exécute toutes les 5 secondes dès le début, car personne ne peut entrer avant la première réponse positive, et accorde 10 minutes (le maximum autorisé par Cloud Run) pour un premier démarrage lent. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité Cloud Run. |
| `startup_probe_config` | voir `variables.tf` | Yes | Configuration de la sonde de démarrage au niveau du service Cloud Run. Détermine le moment où le conteneur est prêt à recevoir du trafic après le démarrage. Document Server est lourd et met du temps à être prêt lors du premier amorçage. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité au niveau du service Cloud Run. Vérifie périodiquement si le conteneur en cours d'exécution est sain. En cas d'échec pendant failure_threshold fois consécutives, Cloud Run redémarre le conteneur. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration pour un test de disponibilité Google Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` sont les paramètres actifs : la configuration d'OnlyOffice les transmet au socle, qui génère les sondes de la révision à partir de ceux-ci. Tous deux utilisent par défaut HTTP `GET /healthcheck` sur le port 80. La sonde de démarrage s'exécute toutes les 5 secondes dès le début et autorise 120 échecs (soit 10 minutes au total), car Document Server démarre plusieurs services et crée son schéma lors du premier amorçage. `startup_probe_config` et `health_check_config` ne sont pas utilisés par ce module.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/healthcheck", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "oo-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthcheck"
  initial_delay_seconds = 120, timeout_seconds = 10, period_seconds = 60, failure_threshold = 3
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre politique d'alerte, et déploie une nouvelle révision pour la modification de la sonde. Environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : les deux sondes sur `/healthcheck`, la sonde de vivacité disposant désormais de `periodSeconds: 60` ; un test de disponibilité `$SERVICE-uptime-check` sur `/healthcheck` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une politique `$SERVICE-oo-request-volume`. Dans la console, **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions en quelques minutes.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et ré-appliquez : le test de disponibilité est supprimé. C'est intentionnel — un test ciblant un service à mise à l'échelle à zéro (scale-to-zero) le déclarera soit indisponible pendant son sommeil (le démarrage à froid de Document Server est bien plus long qu'un test de 10 secondes), soit le maintiendra actif et le facturera silencieusement comme toujours en marche.
- Modifiez `startup_probe_config` et observez l'absence de modification sur la révision — ce qui confirme quels champs
  sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain.
- Ne raccourcissez pas le budget de la sonde de démarrage : lors d'un premier amorçage, ou après un changement de version, Document Server a besoin de plusieurs minutes avant que `/healthcheck` ne réponde, et une révision dont la sonde de démarrage abandonne ne reçoit jamais de trafic.
- `/healthcheck` reçoit une réponse de Document Server lui-même, ce qui prouve plus qu'un simple serveur nginx en écoute ; la mesure de la part de la base de données et du chemin Redis sollicités n'a pas été effectuée sur ce module. La conversion signée de la tâche 2 constitue la preuve de bout en bout.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthcheck"
  initial_delay_seconds = 120, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objective :** voir exactement ce que le module indique à Document Server concernant Redis, comment le script de démarrage le renomme, et que cette édition ne l'utilise pas.

**Vous allez :** lire les variables Redis injectées et les noms que Document Server lit réellement · pointer explicitement `redis_host` vers le serveur · voir la vérification au moment du plan (plan-time).
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `true` | **No** | Transmet l'adresse Redis au conteneur. L'édition Community n'utilise pas Redis. |
| `redis_host` | `""` | Oui | Nom d'hôte ou IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS lorsque enable_redis est true. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis. (par ex., '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si non requis. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se trouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**Comment Redis accède à Document Server.** Le socle injecte `REDIS_HOST` (l'IP du serveur NFS lorsque `redis_host` est vide), `REDIS_PORT`, et — uniquement lorsque `redis_auth` est défini — `REDIS_AUTH` en tant que secret. Document Server ne lit aucun de ces noms : le script de démarrage les copie vers `REDIS_SERVER_HOST`, `REDIS_SERVER_PORT` et `REDIS_SERVER_PASS` avant que le lanceur ne démarre.
L'édition Community ne les utilise ensuite **pas** : elle conserve son état en mémoire. Une vérification au moment du plan refuse un `redis_host` vide alors que `enable_redis` est activé, sauf si `enable_nfs` est activé pour en fournir un.

#### Étape 1 — Configurer {#step-1--configure-13}

Lisez d'abord les valeurs actuelles (Étape 3), puis pointez explicitement `redis_host` vers le même serveur, afin qu'aucun changement fonctionnel ne se produise :

```hcl
enable_redis = true
redis_host   = "<the NFS_SERVER_IP value from Step 3>"
redis_port   = "6379"
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Une nouvelle révision (~5 à 10 minutes, démarrage compris).

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 -E "REDIS|NFS_SERVER_IP"
gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"external Redis\"" \
  --project="$PROJECT" --limit=5 --format="value(timestamp,textPayload)"
```

Attendu avant et après : `REDIS_HOST` égal à `NFS_SERVER_IP`, `REDIS_PORT = 6379`, et la ligne de démarrage `Using external Redis at <ip>:6379` provenant de chaque nouvelle instance. *`REDIS_SERVER_HOST` égal à l'IP du serveur NFS a été observé dans la référence (baseline) du 10-09-2026.*

#### Pour aller plus loin {#explore-further-13}

- Soumettre `enable_redis = false` : le plan est accepté, les variables Redis disparaissent et l'éditeur
  fonctionne comme avant.
- Soumettre `redis_host = ""` avec `enable_nfs = false` : le plan échoue, car aucun hôte n'est disponible
  pour le repli (fallback).
- **`redis_auth` (code uniquement).** Son paramétrage injecte `REDIS_AUTH` en tant que secret et le script
  de démarrage le transmet sous la forme `REDIS_SERVER_PASS`. Le serveur Redis partagé hébergé sur NFS n'est pas
  configuré avec ce mot de passe par ce module, ne le définissez donc que pour un Redis externe qui
  l'exige.

#### Points de vigilance {#watch-out-for-13}

- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Des valeurs incorrectes
  génèrent un Document Server incapable de joindre Redis alors que le déploiement réussit — prouvez le
  changement avec la conversion signée de la tâche 2.
- Ne désactivez pas `enable_nfs` pour « sauver » le serveur NFS : avec un `redis_host` vide, le plan
  refuse la configuration, et avec une valeur, il supprime tout de même le stockage de fichiers
  durable (Lab 11).

#### Rétablir {#revert-13}

```hcl
redis_host = ""
redis_port = "6379"
redis_auth = ""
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

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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

#### Pour aller plus loin {#explore-further-14}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et trouvez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-14}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.
- `admin_ip_ranges` correspond également à la liste d'autorisation Cloud Armor (Lab 10) ; le vider lors du
  retour arrière ci-dessous efface les deux.

#### Rétablir {#revert-14}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la plus récente en bonne santé) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les entrées min/max d'instances et en cliquant sur **Update**
   sur la page de détails du déploiement — le module gère la spécification du service, la mise à l'échelle
   est donc une modification de configuration et non une modification manuelle de `gcloud` (une
   modification manuelle serait annulée lors du prochain apply). Voir le Lab 4, y compris les raisons pour
   lesquelles plus d'une instance nécessite des précautions.

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE OR name~onlyoffice-jwt" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancez un job de base de données** lorsque les identifiants et la base de données ne sont plus
   synchronisés (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`,
   puis procédez de même pour `"$SERVICE-db-init"`. Les jobs d'initialisation avec `execute_on_apply = true` sont également relancés
   à chaque **Update**.

6. **Effectuer une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrez une session de base de données** à des fins d'inspection ou de maintenance. L'instance
   partagée n'étant généralement accessible qu'en IP privée, utilisez **Cloud SQL Studio** dans la
   console (base de données et utilisateur `$SERVICE` avec les tirets remplacés par des underscores, mot de
   passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`).

8. **Attention aux quotas régionaux.** Un service permanent (always-on) monopolise le quota CPU
   Cloud Run 24 h/24 et 7 j/7 — avec les 2 vCPU par défaut de ce module, c'est plus que la plupart des
   services. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui
   fixe définitivement le service à zéro instance tout en continuant à déclarer `Ready`.

9. **Connexion d'une application hôte.** Fournissez-lui `$SERVICE_URL` (ou le nom d'hôte de l'équilibreur de
   charge du Lab 10) comme adresse du Document Server et le secret JWT de la tâche 2. L'hôte doit
   également être joignable **depuis** le Document Server, qui en extrait des documents et lui envoie
   le callback de sauvegarde (Lab 5, `vpc_egress_setting`).

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de logs (Logs Explorer) :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`. Les
   premières lignes de chaque instance contiennent le résumé du script de démarrage `[cloud-entrypoint]` (hôte de la
   base de données, hôte Redis, JWT activé, stockage de fichiers) — c'est le moyen le plus rapide de
   vérifier les paramètres attribués à une instance.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre
   de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à
   l'échelle) et l'utilisation du processeur et de la mémoire ; les conversions apparaissent sous forme de
   pics de CPU. Le module crée des règles d'alerte CPU et mémoire lorsque la surveillance est configurée
   (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** n'existe que si vous
   l'avez activé **et** que le service maintient au moins une instance active (warm) (Lab 14) ; vérifiez
   qu'il est au vert dans Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez
   Alertes (Alerting) → Règles (Policies).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journaux → Explorateur de journaux (Logging → Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Des techniques durables pour les modes de défaillance que vous rencontrerez le plus probablement.

- **La révision ne devient jamais prête :** le Document Server nécessite quelques minutes lors d'un
  premier démarrage ; la sonde de démarrage (startup probe) en autorise environ 11. Lisez le journal de
  la révision avant de modifier quoi que ce soit :
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Le log répète `Waiting for connection to the /cloudsql/... host on port 5432` :** l'attente de la base de
  données du lanceur du fournisseur exécute `nc -z` contre `DB_HOST`, et `nc` ne peut pas
  utiliser le répertoire des sockets comme hôte. Le Dockerfile du module corrige cette attente au
  moment du build et fait échouer le build (`grep -q`) si le correctif ne s'applique plus.
  Par conséquent, cette ligne signifie que l'image en cours d'exécution a été construite sans le
  correctif — vérifiez l'historique de Cloud Build pour l'étape de correctif en échec, mettez à jour le
  motif `sed` dans `modules/OnlyOffice_Common/scripts/Dockerfile` pour refléter la nouvelle formulation amont, et
  reconstruisez. GKE n'est pas affecté (son proxy écoute sur `127.0.0.1`).
- **Erreur 404 sans logs de conteneur :** lisez le titre de la page — une erreur 404 de Google
  indique une liaison `run.invoker` manquante ou un chemin géré par le front-end tel que `/healthz` ;
  `404 Page not found` correspond au rejet de l'ingress interne (Lab 5). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour
  `allUsers` avant de suspecter l'application.
- **La conversion ou l'éditeur renvoie l'erreur `-8` :** le JWT de la requête est absent ou
  signé avec un secret différent. Comparez le secret configuré de l'hôte avec la valeur de la tâche 2,
  et vérifiez `JWT_HEADER` (`Authorization`) des deux côtés.
- **Un lien de téléchargement provenant du Document Server renvoie une erreur 403 un peu plus tard :**
  les liens sont signés avec `storage.fs.secretString`, que le Document Server régénère **à chaque démarrage**. Par
  conséquent, un lien émis par une instance qui a redémarré depuis, a été supprimée suite à une mise à
  l'échelle ou a été remplacée par une nouvelle révision — ou par une autre instance — est rejeté. Le
  document lui-même se trouve sur le partage ; l'hôte demande à nouveau la conversion.
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`,
  que le secret du mot de passe de la base de données existe et est accessible au compte de service, et
  que `db-init` s'est terminé. `password authentication failed` après un apply ayant modifié `database_password_length`
  indique que le secret et la base de données ont divergé — relancez `$SERVICE-db-create` et `$SERVICE-db-init`.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle en échec :
  ```bash
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si l'un de vos propres jobs se nomme `db-init`, il a remplacé le job intégré (Lab 13).
- **Fichiers disparus après un redémarrage :** vérifiez dans les logs de démarrage la présence de
  `cache/files ->
  /opt/onlyoffice/storage`. `OO_STORAGE_DIR unset/not writable` signifie que le stockage se trouve sur le disque éphémère du conteneur (Lab 11).
- **Erreurs Redis dans les logs :** confirmez que `REDIS_HOST` et `NFS_SERVER_IP` concordent et que la VM NFS est en cours d'exécution (Lab 21).
- **Test de disponibilité (uptime check) en échec sur un service sain :** il sonde `/healthz` par l'intermédiaire du frontal ; utilisez `/healthcheck` (Lab 14). Aucun test de disponibilité du tout : le service passe à zéro réplica.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur Redis, le type de base de données, IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes se déclenchent avant toute modification.
- **Échec du build d'image :** consultez l'historique de Cloud Build ; un tag `application_version` inexistant ou la vérification du correctif de lancement (launcher-patch) en sont les causes habituelles.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services toujours actifs (always-on) ; réduisez l'échelle des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour les pièges propres à chaque
paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete** [Supprimer]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** [Supprimer]) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets JWT et de base de données, les buckets GCS, les Cloud Run Jobs et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici. Toute application hôte pointant encore vers ce Document Server ne peut plus ouvrir de documents.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Secret `oo-lab-marker` que vous avez créé | `gcloud secrets delete oo-lab-marker --project="$PROJECT"` |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket partent avec le bucket) | supprimer localement |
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
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objet du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources (par ex., `rad-module-creator@<your-project-id>.iam.gserviceaccount.com`). |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Non référencé dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service. **Non transmise par ce wrapper** — la définir n'injecte rien. |
| `application_display_name` | `"App_CloudRun Application"` | Oui | **Non transmise par ce wrapper** ; le `display_name` du Groupe 3 est utilisé à la place (Lab 3). |
| `application_description` | voir `variables.tf` | Oui | **Non transmise par ce wrapper** ; le `description` du Groupe 3 est utilisé à la place (Lab 3). Sa valeur par défaut décrit toujours l'application Flask d'exemple du socle. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration du build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Spécifie l'emplacement du Dockerfile, le contexte de build, les arguments de build et le dépôt Artifact Registry cible. Définissez enabled = false pour ignorer l'étape de build. |
| `additional_services` | `[]` | Oui | Liste des services Cloud Run supplémentaires déployés aux côtés de l'application principale (modèle sidecar tel qu'un Redis, un worker ou un proxy dédié). L'URL de chacun peut être injectée dans l'application principale via output_env_var_name. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod, ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). Le conteneur principal (proxy d'entrée) démarre après chaque sidecar dont le paramètre startup_tcp_port est défini. |
| `module_writable_secret_ids` | `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Définis par les modules d'application dont les hooks de post-installation réécrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume Cloud Run utilisé pour le montage NFS. À surcharger lorsqu'un déploiement nécessite un second partage NFS avec un nom de volume distinct. (ex. : 'nfs-data-volume', 'nfs-media-volume') |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `application_database_name` | `"crappdb"` | Yes | Nom de la base de données à créer au sein de l'instance Cloud SQL. Injecté dans l'application sous forme de variable d'environnement DB_NAME. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (ex. : 'app_db') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles (Foundations) déduisent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé par souci de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"crappuser"` | Yes | Nom d'utilisateur de la base de données créé pour l'application. Injecté dans l'application sous forme de variable d'environnement DB_USER. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (ex. : 'app_user') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles (Foundations) déduisent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé par souci de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_postgres_extensions` | `false` | Yes | Permet l'installation des extensions PostgreSQL listées dans postgres_extensions une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante de PostgreSQL. La liste et l'indicateur d'activation sont normalement injectés à partir de la configuration du module d'application lors d'un appel depuis un wrapper. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis', 'uuid-ossp', 'pg_trgm', 'pgcrypto'. |
| `enable_mysql_plugins` | `false` | Yes | Permet l'installation des plugins MySQL listés dans mysql_plugins une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante de MySQL. Utilisé uniquement pour la validation des entrées. |
| `mysql_plugins` | `[]` | Yes | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log', 'validate_password'. |
| `job_execution_wait_timeout` | `900` | Yes | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'avorter. Borne les provisioners qui exécutent des jobs via `gcloud run jobs execute --wait`. Définissez cette valeur au moins sur le produit du temps d'attente du job par ses tentatives (max_retries + 1), plus une marge. |

**Ce que ce wrapper transmet réellement.** Outre les métadonnées du module, il transmet `resource_creator_identity`, `impersonation_service_account` et les cinq alias `db_*_env_var_name`. `requires_services`, `require_services_gcp_module`, `shared_users` et `technical_support_users` sont lus par la plateforme, et non par Terraform. **Toutes les autres variables de ce tableau sont déclarées mais non utilisées** : `binauthz_evaluation_mode`, `max_revisions_to_retain`, `service_url_env_var_name`, `application_display_name`, `application_description`, `container_build_config`, `additional_services`, `additional_containers`, `module_writable_secret_ids`, `network_name`, `prereq_subnet_cidr_override`, `nfs_volume_name`, `sql_instance_name`, `sql_instance_base_name`, `application_database_name`, `application_database_user`, `enable_postgres_extensions`, `postgres_extensions`, `enable_mysql_plugins`, `mysql_plugins` et `job_execution_wait_timeout` — le socle utilise ses propres valeurs par défaut pour celles-ci.

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des étiquettes de coût, et exécuter Document Server sous son propre compte de service au lieu de celui partagé par les tenants |
| Lab 3 — Identité de l'application | Épingler la version de Document Server et tracer la nouvelle image et révision qu'elle produit |
| Lab 4 — Exécution et mise à l'échelle (scaling) | Dimensionner le processeur et la mémoire, éliminer le démarrage à froid (cold start) lent de Document Server et comprendre pourquoi plus d'un réplica nécessite des précautions |
| Lab 5 — Trafic entrant (ingress), VPC et IAP | Contrôler qui peut accéder à l'URL `run.app` et comprendre pourquoi IAP ne convient pas à un service d'édition |
| Lab 6 — Variables d'environnement et secrets | Injectez des variables d'environnement en clair et provenant de Secret Manager, et observez les valeurs nommées avec des identifiants migrées automatiquement vers Secret Manager |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et identifier le fichier réellement lu lors d'une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer Document Server derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Découvrir où Document Server conserve ses fichiers et prouver que le stockage de conversion sur NFS survit à une nouvelle révision |
| Lab 12 — Backend de base de données | Trouver la base de données et les identifiants de Document Server, voir quels paramètres les nomment réellement et exécuter une rotation automatique des mots de passe de bout en bout |
| Lab 13 — Jobs et tâches planifiées | Ajouter votre propre job d'initialisation enchaîné (en conservant `db-init`) et un job planifié qui rapporte la taille du stockage de fichiers partagé |
| Lab 14 — Observabilité et santé | Lire les sondes `/healthcheck` de Document Server, créer un test de disponibilité et une règle d'alerte personnalisée |
| Lab 21 — Cache Redis | Voir quelles variables Redis le module injecte, comment le script de démarrage les renomme pour Document Server et pourquoi cette édition ne les utilise pas |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
