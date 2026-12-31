---
title: "Logto sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Logto sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Logto_CloudRun.md @ ce7fdd13 sha256:ac2c43326fb2 -->

# Logto sur Cloud Run — Guide de lab {#logto-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Logto_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 40 à 50 minutes, dont la majeure partie à attendre le premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble du lab de bout en bout prend environ 7 à 8 heures.

Logto est un fournisseur d'identité open-source : un serveur OpenID Connect (OIDC) et OAuth 2.0 vers lequel les autres applications redirigent leurs utilisateurs pour l'authentification. Le module **Logto sur Cloud Run** exécute le cœur de Logto en tant que service Cloud Run v2 (gen2) sur le port 3001, adossé à Cloud SQL pour PostgreSQL 15. Il s'agit d'un connecteur (wrapper) léger : les éléments spécifiques à Logto proviennent de la configuration d'application Logto partagée — une image légère buildée `FROM svhd/logto` (version `1.47.0` par défaut), un script de démarrage qui compose les variables `DB_URL` de Logto à partir des variables de base de données de la plateforme et définit `ENDPOINT` (l'émetteur OIDC) à partir de l'URL du service, la commande propre à l'image d'initialisation puis de démarrage (`npm run cli db seed -- --swe && npm start`), un job `db-init` qui crée la base de données et le rôle, ainsi qu'un bucket `storage`. Logto conserve tout — utilisateurs, applications, paramètres de connexion et clés de signature OIDC — dans PostgreSQL. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun.

**Une chose à savoir avant de commencer : la console d'administration est privée.** La première personne qui ouvre la console d'administration de Logto en devient l'administrateur, de sorte que l'adresse publique ne l'expose pas. Il s'agit d'un service Cloud Run distinct, `<service>-console`, que vous ouvrez depuis votre propre ordinateur à l'aide d'une seule commande (Tâche 2, étape 4). Faites-le peu de temps après le premier déploiement.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités d'identité de Logto. Il regroupe plusieurs labs en un : tout le monde déploie et vérifie une base de référence (baseline), puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1 à 2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, y compris le document de découverte OIDC dont dépend chaque application utilisatrice. Tout le monde effectue cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Logto avec les valeurs par défaut, confirmer son document de découverte OIDC et trouver chaque ressource créée | 40–50 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Logto avec son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Cloisonnement uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/description de l'application, épingler `application_version` et tracer la nouvelle image et la révision générées | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU et la mémoire, choisir le mode de facturation, éviter les démarrages à froid (cold starts) pour les connexions et répartir le trafic entre les révisions | 30–40 min | Oui (CPU toujours alloué) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et comprendre pourquoi l'authentification Google (IAP) placée devant un fournisseur d'identité perturbe ses applications | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et gérées par Secret Manager, remplacer l'émetteur de Logto et voir les valeurs nommées avec des identifiants déplacées automatiquement vers Secret Manager | 20 min | Négligeable | Aucun |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir comment fonctionne une restauration — les utilisateurs et clés de signature de Logto sont inclus dans la sauvegarde | 20–30 min | Faible | Aucun |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de l'application | 20–30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant Logto, sur un domaine nip.io ou personnalisé — et y déplacer son émetteur | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter des buckets et un point de montage GCS Fuse, et voir quel espace de stockage Logto utilise réellement | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Découvrir comment Logto accède à sa base de données, quels paramètres de base de données sont dynamiques, et exécuter une rotation automatique des mots de passe de bout en bout | 30–40 min | Faible | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job après le job intégré `db-init` de Logto, et ajouter un job planifié | 25 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes de Logto, créer un test de disponibilité sur le document de découverte et une règle d'alerte personnalisée | 20 min | Petit | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir exactement quelles variables Redis le module injecte, et comment le paramètre `redis_auth` les modifie | 15 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Logto depuis la plateforme RAD, vérifier son document de découverte OIDC et localiser chaque ressource provisionnée.
- Expliquer comment le module connecte Logto à PostgreSQL via le réseau privé de Cloud Run et comment il définit l'émetteur auquel chaque application utilisatrice fait confiance.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Reconnaître les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- **python3** sur votre poste de travail (utilisé pour lire le document de découverte).
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"                              # the region you deploy into
export DISC="/oidc/.well-known/openid-configuration"     # Logto's OIDC discovery document
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL`, `DB_SECRET` et `SQL_INSTANCE`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérification par relecture de l'objet déployé.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous offrent : un service Cloud Run à 2 vCPU / 4 Go avec facturation du CPU basée sur les requêtes
(`cpu_always_allocated = false`), **une réplique maintenue au chaud** (`min_instance_count = 1`, de sorte que la
connexion ne subisse jamais de démarrage à froid) et jusqu'à cinq ; une base de données PostgreSQL 15 et un utilisateur sur l'instance
Cloud SQL partagée, avec le mot de passe dans Secret Manager ; les jobs `db-create` et `db-init` ; le
socket Cloud SQL monté à l'emplacement `/cloudsql` ; le partage NFS partagé monté à l'emplacement `/opt/logto/storage` ;
les buckets `gcs-<service>-storage`, `gcs-<service>-data` et `gcs-<service>-backups` ; et un
export de base de données planifié. Redis est désactivé.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Logto (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'onglet **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis build l'image
   Logto avec Cloud Build, crée le secret du mot de passe de la base de données et les buckets, exécute les
   jobs `db-create` et `db-init` (tous deux se terminent avant que le service ne soit créé), et démarre le
   service. Lors de son premier démarrage, Logto initialise son schéma et génère ses clés de signature OIDC dans la
   base de données. Les premiers déploiements prennent environ **20 à 35 minutes** (Cloud SQL et le build de l'image
   dominent ; ces deux étapes sont ignorées lorsque `Services_GCP` fournit déjà la base de données et que l'image est
   mise en cache).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~logto" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   SQL_CONN=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="value(spec.template.metadata.annotations['run.googleapis.com/cloudsql-instances'])")
   SQL_INSTANCE="${SQL_CONN##*:}"
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"; echo "SQL: $SQL_INSTANCE"
   ```

   `status.url` peut afficher l'une ou l'autre des deux adresses `run.app` que Cloud Run attribue à un service. L'émetteur (issuer) de Logto
   utilise celle qui contient le **numéro de projet**, que la section **Outputs** du déploiement
   affiche sous la forme `service_url` ; la tâche 2 la lit à partir du document de découverte.


Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé (Health).** L'endpoint d'état de Logto répond **204 No Content** ; les sondes de démarrage et de vivacité
   l'interrogent toutes les deux, et Cloud Run accepte n'importe quel code 2xx :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/status"   # 204
   ```

   *Vérifié sur Logto_CloudRun dans la campagne du catalogue Cloud Run (`/api/status` HTTP 204).*

2. **Vérification de l'émetteur — l'identité de Logto.** Chaque application qui se connecte via Logto fait confiance
   à l'émetteur et aux endpoints annoncés par le document de découverte, et Logto les construit à partir de
   `ENDPOINT`, que le script de démarrage définit à partir de l'URL du service. Ils doivent tous commencer par la même
   adresse `https://…run.app` :

   ```bash
   curl -s "$SERVICE_URL$DISC" | python3 -c "import json,sys; d=json.load(sys.stdin); [print(k, d[k]) for k in ('issuer','authorization_endpoint','token_endpoint','jwks_uri')]"
   # issuer                  https://<service>-<project-number>.<region>.run.app/oidc
   # authorization_endpoint  https://<service>-<project-number>.<region>.run.app/oidc/auth   ...
   ISSUER_HOST=$(curl -s "$SERVICE_URL$DISC" | python3 -c "import json,sys; print(json.load(sys.stdin)['issuer'].rsplit('/oidc',1)[0])")
   echo "$ISSUER_HOST"   # use this address — not a different run.app alias — for every application you register
   ```

   *Vérifié sur Logto_CloudRun dans l'enregistrement du 2026-09-11 : l'émetteur sur l'adresse
   numérique `run.app`, les quatre endpoints y correspondant, schéma `https`.*

3. **Comment Logto accède à sa base de données.** Cloud Run monte Cloud SQL sous forme de socket Unix, mais le client de base de données
   de Logto ne peut pas analyser une adresse de socket, de sorte que le script de démarrage se connecte à **l'IP privée**
   de l'instance à la place, chiffrée avec `sslmode=no-verify` (TLS activé, vérification du certificat désactivée pour
   cette unique connexion — le certificat serveur de Cloud SQL ne figure pas dans le magasin de certificats de Node). Lisez-la dans
   le log du script de démarrage lui-même :

   ```bash
   gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"cloud-entrypoint\"" \
     --project="$PROJECT" --limit=4 --format="value(textPayload)"
   # [cloud-entrypoint] DB_URL: socket unsupported by slonik; private-IP TCP with sslmode=no-verify ... (<private-ip>:5432)
   # [cloud-entrypoint] ENDPOINT=https://<service>-<project-number>.<region>.run.app ADMIN_ENDPOINT=http://localhost:3002
   ```

   *Les lignes de log sont lues à partir de `Logto_Common/scripts/entrypoint.sh` ; le chemin par IP privée est ce que
   l'enregistrement du 2026-09-11 a confirmé fonctionner de bout en bout.*

4. **Ouvrez la console d'administration et créez l'administrateur.** Exécutez ceci sur votre propre ordinateur (dans
   Cloud Shell, le navigateur ne peut pas atteindre `localhost`) et laissez-le tourner :

   ```bash
   gcloud run services proxy "$SERVICE-console" --project="$PROJECT" --region="$REGION" --port=3002
   ```

   Ouvrez `http://localhost:3002` et créez l'administrateur en utilisant `<your-admin-email>` comme
   contact. La première personne qui ouvre la console d'un nouveau site obtient cette page, ne remettez donc pas cela à
   plus tard. Vérifiez ensuite que personne d'autre ne peut y accéder :

   ```bash
   # The public address knows no console
   curl -s "$SERVICE_URL/api/.well-known/sign-in-exp" -o /dev/null -w "%{http_code}\n" -H "X-Forwarded-Host: localhost:3002"   # 404
   # The console service refuses a visitor without a right
   curl -s -o /dev/null -w "%{http_code}\n" "$(gcloud run services describe "$SERVICE-console" --project="$PROJECT" --region="$REGION" --format='value(status.url)')"   # 403
   # Nobody was given a right on it: no bindings
   gcloud run services get-iam-policy "$SERVICE-console" --project="$PROJECT" --region="$REGION"
   ```

   Les propriétaires (owners) et éditeurs (editors) du projet peuvent ouvrir la console. Donnez à quelqu'un d'autre le rôle
   *Cloud Run Invoker* sur ce service unique. Arrêtez le tunnel avec Ctrl-C lorsque vous avez terminé ; le
   service de console se met alors en veille. *Testé en direct le 27 décembre 2026, en même temps que l'enregistrement
   d'une application et d'un utilisateur qui s'est inscrit et connecté.*

5. **Observer les ressources provisionnées par la configuration de base.** Exécutez chaque commande et comparez avec la description de la tâche 1 :

   ```bash
   # Size, scaling and billing mode
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
     | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|containerPort"
   # cpu: 2000m, memory: 4Gi, minScale '1', maxScale '5', cpu-throttling 'true', containerPort: 3001

   # Probes, and the mounts (/cloudsql socket, NFS at /opt/logto/storage)
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
     | grep -E "startupProbe|livenessProbe|path:|mountPath"

   # Database, its password secret, and the jobs
   gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)" | grep logto
   gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=1
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=10 --format="value(textPayload)" | grep db-init
   # [db-init] Logto database initialized successfully.

   # Buckets
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

   Attendu : les tailles et la mise à l'échelle ci-dessus ; les deux sondes sur `/api/status` ; les montages `/cloudsql` et
   `/opt/logto/storage` ; une base de données nommée d'après le service ; le log `db-init` se terminant par
   la ligne de succès ; et les trois buckets. *Structure de la base de données et du job vérifiée sur `Odoo_CloudRun`, la référence PostgreSQL ; le texte du log `db-init`
   est lu à partir de `Logto_Common/scripts/db-init.sh`.*


---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter
> Logto sous son propre compte de service à moindre privilège à l'intérieur d'un projet partagé.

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
support_users                = ["<your-admin-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "identity" } # lowercase keys/values
dedicated_service_account_id = "logto-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-admin-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications de libellés sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `Odoo_CloudRun`*, Groupe 2 (s'exécute avec le compte dédié ; refus de la barrière de sécurité sans le rôle d'organisation), qui appelle le même code de Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: logto-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~logto-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Logto still works under the new identity: the database password secret and the database are reachable
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL$DISC"   # 200
```

Le document de découverte est généré par le fournisseur OIDC en cours d'exécution de Logto, qui lit sa
configuration et ses clés à partir de la base de données ; un code 200 indique donc ici que la nouvelle identité peut lire le
secret du mot de passe et se connecter.

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lire la politique IAM du secret du mot de passe de la base de données pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réoriente chaque job et le service ; effectuez cette opération
  pendant une période calme. Le fait de vider cette valeur remet Logto sur le compte partagé.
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

> **Objectif :** modifier la manière dont Logto est nommé et versionné, et tracer un changement de version jusqu'à une nouvelle image et une nouvelle révision.

**Vous allez :** définir le nom d'affichage et la description réellement utilisés par Logto · épingler `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** un tag de release exact publié pour l'image `svhd/logto` sur Docker Hub (consultez-le là-bas ; ce guide n'en nomme aucun).

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"logto"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run et les secrets Secret Manager. (par ex., 'logto') |
| `display_name` | `"Logto"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme. (par ex., 'Logto') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (par ex., 'Fournisseur d'identité Logto sur Cloud Run') |
| `application_version` | `"latest"` | Oui | Release de Logto à exécuter, sous forme de tag exact de son image. 'latest' désigne la release testée '1.47.0', afin qu'un site ne change pas de lui-même. Pour passer à une release plus récente, effectuez une sauvegarde, définissez le tag exact de cette release et faites un apply. |

**Quels champs de nom sont actifs.** Sur ce module, les champs `display_name` et `description` du formulaire sont ceux qui modifient le service. Les champs `application_display_name` et `application_description` du socle sont masqués (groupe 0) et ne sont pas utilisés ici.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "Logto (lab)"                          # free text, safe to change any time
description         = "Logto identity provider — lab walkthrough"
application_version = "<an-exact-svhd/logto-tag>"            # was "latest" — forces a new build + revision
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** avec le mode avancé. Le changement de version lance Cloud Build (~3 à 5 min) et crée une nouvelle révision ; les champs de nommeté mettent à jour le service en place. Rien n'est détruit. Logto démarre sur la nouvelle version et exécute son script d'initialisation (`--swe`) sur la base de données existante.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, Groupe 3 (tag d'image, `APP_VERSION`, nouvelle révision, description), qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Image tag follows application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # …/logto:<your tag> (or its @sha256 digest)

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it, and the version argument it was given
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Vérifiez ensuite que Logto lui-même a retrouvé le **même** émetteur et les mêmes clés — un changement de version ne doit modifier ni l'un ni l'autre :

```bash
curl -s "$SERVICE_URL$DISC" | python3 -c "import json,sys; print(json.load(sys.stdin)['issuer'])"
curl -s "$SERVICE_URL/oidc/jwks" | python3 -c "import json,sys; print([k['kid'] for k in json.load(sys.stdin)['keys']])"
```

Notez les ID de clés avant le changement et comparez. *Vérifications spécifiques à Logto non testées.*

#### Pour aller plus loin {#explore-further-1}

- Avec `application_version = "latest"`, le build transmet `LOGTO_VERSION=1.47.0` et l'image est
  taggée `1.47.0`, de sorte que le tag indique ce qui est en cours d'exécution.
- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une reconstruction nécessite un changement de version.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Les deux sont intégrés dans le nom de chaque ressource ; un changement crée un tout nouveau service, une nouvelle base de données, des buckets et des secrets flambant neufs — pour Logto, un nouveau fournisseur d'identité doté de nouvelles clés et sans aucun utilisateur —, tout en abandonnant ou en détruisant les anciens.
- Le déplacement de Logto entre des versions majeures peut nécessiter l'étape de modification de base de données propre à Logto, que le module n'exécute pas ; effectuez d'abord un export (Lab 7).
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

Restaurez `display_name = "Logto"` et la description par défaut. Laissez `application_version` épinglé (revenir à `latest` déclenche un autre build, de la release testée `1.47.0`), ou remettez-le en l'état si vous préférez.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner Logto, définir son mode de facturation, éliminer les temps de démarrage à froid (cold starts) lors des connexions, et
> procéder à un déploiement sécurisé avec répartition du trafic (traffic splitting).

**Vous allez :** configurer le processeur et la mémoire via les champs de dimensionnement propres à Logto · basculer vers un processeur toujours alloué
et observer l'impact financier · autoriser une seconde instance · tagger et répartir le trafic entre les révisions.
**Durée :** 30 à 40 min · **Coût :** oui — un processeur toujours alloué avec une instance chaude facture cette
instance 24h/24 (2 vCPU par défaut) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `"custom"` | **No** | Détermine la source de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement une image existante, ou 'custom' pour compiler une image modifiée à partir du code source à l'aide de Cloud Build. |
| `container_image` | `""` | Oui | URI complète de l'image de conteneur à déployer. Laissez vide pour utiliser l'image Logto par défaut. |
| `cpu_limit` | `"2000m"` | Yes | Limite de processeur allouée à chaque instance de conteneur. (par ex., '2000m') |
| `memory_limit` | `"4Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Logto nécessite au moins 2Gi pour un fonctionnement fiable. (par ex., '4Gi') |
| `cpu_always_allocated` | `false` | Oui | Si défini sur Vrai (true), le processeur est alloué en permanence (cpu_idle=false, facturation basée sur l'instance). Défini par défaut à FAUX pour Logto : le composant principal est un fournisseur OIDC de type requête/réponse sans worker d'arrière-plan en cours d'exécution qui devrait tourner sans requête entrante, de sorte que la facturation basée sur les requêtes (processeur facturé uniquement pendant le traitement) est la valeur par défaut économiquement optimale. |
| `container_resources` | `null` | Yes | Limites de ressources processeur et mémoire allouées à chaque instance de conteneur. cpu_limit est spécifié en millicores (par ex., '2000m'). memory_limit est spécifié en Mo ou Go (par ex., '4Gi'). Lorsqu'il est défini, remplace cpu_limit et memory_limit. |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en vie. Logto est configuré par défaut à 1 pour que les requêtes de connexion / OIDC adressées à ce fournisseur d'identité ne subissent jamais de démarrage à froid ; définissez-le à 0 pour autoriser la mise à l'échelle à zéro (sans danger pour les données — tout l'état est dans Postgres). |
| `max_instance_count` | `5` | Yes | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Sert de plafond de coût. Doit être >= min_instance_count. (par ex., 5) |
| `container_port` | `3001` | Oui | Port TCP sur lequel le noyau Logto écoute à l'intérieur du conteneur. Le noyau Logto utilise le port 3001 par défaut (la console d'administration dispose de son propre service privé). |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez « gen2 » (recommandé). |
| `timeout_seconds` | `300` | Yes | Durée maximale d'une requête en secondes avant que Cloud Run ne renvoie une erreur 504. (par ex., 300) |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un proxy d'authentification Cloud SQL en sidecar pour des connexions sécurisées via socket Unix à PostgreSQL. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées à la ressource de service Cloud Run. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Toujours vrai pour Logto (image Docker Hub). |
| `traffic_split` | `[]` | Yes | Allocation du trafic entre les réplicas Cloud Run pour les déploiements canaris. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. (par ex., 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers pour le socket Unix Cloud SQL Auth Proxy. (par ex., '/cloudsql') |

**Dimensionnement sur ce module.** `cpu_limit` et `memory_limit` (par défaut `2000m` / `4Gi`) sont les champs propres de Logto et sont ceux qui sont transmis au conteneur. `container_resources` est également affiché ; lorsqu'il est renseigné,
il les remplace.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"   # Logto's default
memory_limit         = "4Gi"     # Logto's default
cpu_always_allocated = true      # observe the billing-mode switch; Logto does not need it
min_instance_count   = 1         # the default: one warm instance, so sign-in never waits for a cold start
max_instance_count   = 2
timeout_seconds      = 600
service_labels       = { tier = "identity" }
service_annotations  = { "lab/owner" = "<your-admin-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et **d'une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `Odoo_CloudRun`*, Groupe 4 (2 vCPU / 4 GiB, processeur toujours actif, min 1 / max 2, libellés et annotations actifs), qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '2'`,
`cpu-throttling: 'false'` (toujours alloué), `timeoutSeconds: 600`, ainsi que votre libellé et
votre annotation. Confirmez ensuite que l'instance chaude répond rapidement après 20 minutes sans trafic :

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL$DISC"
```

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
  chaque tag possède sa propre URL (`https://canary---...run.app`). Les entrées dont la somme est différente de 100, ou une
  entrée de révision sans `revision`, invalident le plan. Les deux révisions desservent le même émetteur (il provient de `ENDPOINT`, et non de l'URL du tag), ce qui rend un déploiement canari sans danger pour les applications clientes.
- **Mise à l'échelle à zéro (Scale to zero).** `min_instance_count = 0` arrête la facturation en cas d'inactivité, au prix d'un démarrage à froid lors de la première connexion après une période calme. Logto conserve son état dans PostgreSQL, rien n'est donc perdu.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `cpu_always_allocated = true` n'apporte rien à Logto : c'est un serveur de type requête/réponse sans worker en arrière-plan nécessitant du CPU entre les requêtes. Laissez-le à `false` sauf si vos mesures indiquent le contraire.
- `container_port` doit rester sur 3001 — c'est le port sur lequel écoute le composant principal (core) de Logto.
- `execution_environment = "gen1"` est refusé au moment du plan lorsque NFS est activé.
- `min_instance_count = 1` est ce qui rend le test de disponibilité du Lab 14 possible ; revenir à 0 supprime le test de disponibilité.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "2000m"
memory_limit         = "4Gi"
cpu_always_allocated = false
min_instance_count   = 1
max_instance_count   = 5
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Le retour arrière (rollback) crée une révision supplémentaire et arrête la facturation continue (always-on).

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de Logto, et comprendre pourquoi une connexion Google (IAP) placée devant un fournisseur d'identité perturbe les applications qui l'utilisent.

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

*Vérifié sur `Odoo_CloudRun`*, Groupe 5 (trafic entrant et sortant ; garde-fou IAP refusé sans marque), qui appelle le même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL$DISC" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Avec un trafic entrant interne (internal ingress), les applications sur internet — et le navigateur de chaque utilisateur — ne peuvent plus joindre Logto, ce qui bloque la connexion partout sauf à l'intérieur du VPC. Définissez à nouveau `ingress_settings = "all"` et confirmez que le document de découverte (discovery document) renvoie le code 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-admin-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL$DISC"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède au document.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  que le service agent IAP joue le rôle d'appelant (invoker) sans `allUsers`.
  **Ce code 403 est ce que reçoit désormais le serveur de chaque application dépendante** lorsqu'il récupère le document de découverte, les clés de signature ou `/oidc/token` : ces appels ne portent aucune identité Google, la connexion est donc interrompue pour toutes les applications. N'utilisez IAP que sur un Logto dont rien ne dépend encore. *Non testé.*
- **Garde-fous, sans marque :** configurez `enable_iap = true` sans aucun utilisateur ou dans un projet dépourvu d'écran de consentement. Le plan échoue avant toute modification. C'est un comportement délibéré : l'activation d'IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Logto inaccessible par quiconque.
- `vpc_egress_setting = "ALL_TRAFFIC"`chemine les appels sortants de Logto (connecteurs de réseaux sociaux, connecteurs d'e-mails, webhooks) via Cloud NAT. La connexion à la base de données utilise déjà l'IP privée dans les deux cas. Vérifiez que le service renvoie toujours le code 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic entrant interne ; page `Error 404 (Not Found)!!1` de Google = autorisation d'appel (invoker) manquante ; réponse 404 propre à Logto = chemin incorrect.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- Ne définissez pas `vpc_egress_setting` sur un mode sans accès VPC : Logto se connecte à l'**IP privée** de Cloud SQL via la sortie VPC (Tâche 2, étape 3), perdre cet accès interrompt donc toutes les connexions.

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

> **Objectif :** transmettre des configurations et des identifiants à Logto en toute sécurité, remplacer l'émetteur (issuer) lorsque l'adresse publique change, et s'assurer que le module évite d'exposer en clair des valeurs ressemblant à des identifiants.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret existant dans Secret Manager · voir une variable au nom évocateur d'identifiant être convertie automatiquement en secret · configurer l'élément `ENDPOINT` de Logto.
**Durée :** 20 min · **Coût :** négligeable (un ou deux secrets) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en clair injectées dans la révision Cloud Run. À utiliser pour la configuration de Logto ne présentant pas de sensibilité particulière (par ex., &#123; ZAMMAD_RAILSSERVER_HOST = "0.0.0.0" }) |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `explicit_secret_values` | `{}` | Oui | Décrit dans le formulaire comme des valeurs sensibles brutes écrites directement dans Secret Manager. Sur ce module, aucun secret n'est créé à partir de cet élément : le socle lit uniquement ses clés afin d'ignorer la vérification d'existence de ces noms dans `secret_environment_variables`. Utilisez plutôt un secret que vous créez (dans le cadre de ce lab). |
| `secret_propagation_delay` | `30` | Yes | Secondes à attendre après la création d'un secret avant de continuer. (ex. : 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets dans Secret Manager. (ex. : '2592000s' pour 30 jours) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que vous allez référencer (épinglé à votre région, ce qui est requis pour les projets gérés par RAD) :

```bash
printf 'lab-secret-value' | gcloud secrets create logto-lab-marker --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  TZ               = "UTC"
  LOGTO_LAB_MARKER = "group-6"
  SMTP_PASSWORD    = "not-a-real-password"   # credential-named: will be moved to Secret Manager
}
secret_environment_variables            = { LOGTO_LAB_SECRET = "logto-lab-marker" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

Logto ignore les variables `LOGTO_LAB_*` et `SMTP_PASSWORD` (la configuration des e-mails s'effectue via les connecteurs stockés dans sa base de données) ; elles servent uniquement à illustrer la distribution.

#### Étape 2 — Appliquer {#step-2--apply-4}

Attendez-vous à la création d'un nouveau secret (pour `SMTP_PASSWORD`), à l'attribution de rôles IAM sur les secrets et à une nouvelle révision. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Verified on `Odoo_CloudRun`*, Groupe 6 (variables d'environnement en clair et référence à Secret Manager sur le conteneur), qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (TZ|LOGTO_LAB_MARKER|LOGTO_LAB_SECRET|SMTP_PASSWORD)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-smtp-password"
```

Résultat attendu : `TZ` et `LOGTO_LAB_MARKER` comportent des lignes `value:` en clair ; `LOGTO_LAB_SECRET` et
`SMTP_PASSWORD` présentent des blocs `secretKeyRef` (sans texte en clair) ; un secret nommé
`secret-$SERVICE-env-smtp-password-...` existe.

#### Pour aller plus loin {#explore-further-4}

- **Remplacer l'émetteur (Override the issuer).** Le script de démarrage définit `ENDPOINT` à partir de l'URL du service uniquement lorsqu'elle n'est pas déjà renseignée, ce qui donne la priorité à une valeur spécifiée ici. C'est le paramètre dont vous avez besoin après que le Lab 10 a placé Logto derrière un équilibreur de charge :

  ```hcl
  environment_variables = { ENDPOINT = "https://<your-lb-hostname>" }   # no trailing slash
  ```

  Vérifiez le résultat à l'aide de la requête sur l'émetteur de la Tâche 2, étape 2 (récupérée via ce nom d'hôte), ainsi que de la ligne de journal `[cloud-entrypoint] ENDPOINT=`. *Lu depuis `Logto_Common/scripts/entrypoint.sh` ; non testé.* Ne l'attribuez qu'à une adresse qui dessert réellement ce Logto : l'émetteur est en effet ce en quoi chaque application a confiance.
- Définissez `protect_sensitive_environment_variables = false` et relancez apply : `SMTP_PASSWORD` s'affiche
  désormais en texte clair pour toute personne ayant un accès en lecture au service — c'est la raison pour laquelle la valeur par défaut est `true`.
- Référencez un secret qui n'existe pas : le plan affiche un avertissement le mentionnant (il n'échoue pas),
  et la révision échoue ensuite à démarrer car le secret ne peut pas être résolu.

#### Points de vigilance {#watch-out-for-4}

- Les secrets sont lus au démarrage d'une instance. L'ajout d'une nouvelle version d'un secret référencé n'est pris en compte par Logto qu'à la révision suivante ou lors du redémarrage de l'instance.
- Dans un projet géré par RAD, les secrets doivent être épinglés à la région de déploiement ; un secret avec réplication automatique (globale) est refusé par la politique d'emplacement.
- `explicit_secret_values` ne crée pas de secret sur ce module (voir le tableau). Y placer une valeur n'a aucun effet.

#### Rétablir {#revert-4}

```hcl
environment_variables                   = {}
secret_environment_variables            = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

Supprimez ensuite le secret que vous avez créé : `gcloud secrets delete logto-lab-marker --project="$PROJECT" --quiet`.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objective :** planifier des sauvegardes de base de données, en effectuer une à la demande et savoir comment la restaurer. Les utilisateurs, les applications et les clés de signature OIDC de Logto résident tous dans cette sauvegarde.

**Vous allez :** modifier le calendrier de conservation et de sauvegarde · exécuter une sauvegarde à la demande et retrouver le fichier · voir comment fonctionne une restauration.
**Temps :** 20 à 30 min · **Coût :** faible (stockage bucket) · **Prérequis / configuration externe :** aucun. Une restauration (étape 4) nécessite un second déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour la sauvegarde automatisée de la base de données. (ex. : '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (ex. : 7) |
| `enable_backup_import` | `false` | **Non** | Exécute le job `$SERVICE-backup-import` pendant l'apply, en restaurant `backup_file` dans une base de données **vide**. Il refuse une base de données qui contient déjà des tables. |
| `backup_source` | `"gcs"` | **Non** | Source pour l'import de la sauvegarde : 'gcs' ou 'gdrive'. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à importer. Pour une source GCS, indiquez le nom du fichier dans le bucket de sauvegardes (ex. : 'backup.sql'). Pour une source Google Drive, indiquez l'ID du fichier. Utilisé uniquement lorsque enable_backup_import est défini sur true. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. (ex. : 'sql', 'gz') |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"
```

Attendez-vous à voir la nouvelle planification, une règle de cycle de vie unique qui supprime uniquement l'élément `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : dès sa prochaine exécution, il supprime dans `backups/` les archives plus anciennes que cette période et conserve les trois plus récentes), ainsi qu'un nouveau `backup-<time>.tar.gz`.

*Planification, rétention et export vérifiés sur `App_CloudRun`, Groupe 13 ; non réexécuté sur Logto.*

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde effectuée par ce module contient la base de données, et Logto y conserve l'ensemble des éléments : utilisateurs, applications et clés de signature OIDC. Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site qui contient déjà des données, l'importation s'arrête et ne modifie rien. Par conséquent, effectuez la restauration dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un second déploiement avec **un autre `application_name`**, le `application_version` de l'ancien
   site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais ne
   lance pas Logto.
3. Copiez le fichier d'un bucket à l'autre. `<NEW_SERVICE>` est le nom de service du nouveau
   déploiement :
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-backup-import` restaure la sauvegarde avant le lancement de Logto :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l'**ancien** site et vérifiez vos utilisateurs et applications dans la console d'administration (Admin Console). Les mots de passe de l'ancien site s'appliquent, de même que celui de l'administrateur ; le mot de passe présent dans le secret du nouveau site ne s'applique pas.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

Comparez les ID des clés de signature : `curl -s "$SERVICE_URL/oidc/jwks"` sur l'ancien et sur le nouveau site affiche les mêmes valeurs `kid`, car les clés ont été migrées avec les données. Le nouveau site possède une autre adresse publique et par conséquent un autre émetteur OIDC (issuer) : les applications doivent être pointées vers celui-ci. Les comptes de base de données de Logto ne figurent pas dans une sauvegarde ; le job `db-init` les recrée pour le nouveau site.

*Ces étapes sont lues à partir du code ; la restauration n'a pas été exécutée sur Logto.*

#### Pour aller plus loin {#explore-further-5}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et listez son contenu (`tar tzf <file>`) : `database.sql`, ainsi que le disque partagé sous `nfs_files/`.
- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- Copiez un export hors du bucket de sauvegardes vers un stockage que vous conservez : le bucket est supprimé avec le déploiement.

#### Points de vigilance {#watch-out-for-5}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- `backup_file` est un nom de fichier, et non un URI. Un nom incorrect fait échouer le job d'importation, ainsi que l'apply.
- Une importation qui échoue avec `password authentication failed` signifie que le mot de passe de la base de données et le secret ont divergé ; relancez `$SERVICE-db-create` (tâche 3). Ne touchez pas à `database_password_length` (lab 12).

#### Rétablir {#revert-5}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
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

*Vérifié sur `App_CloudRun`*, groupe 8 (application sur le service ; CI/CD `[EXT]`), qui appelle le même code de socle (Foundation) ; cette étape n'a pas été relancée sur ce module.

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

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont été exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql` — ce lab utilise le bucket `data` par défaut du module (`gcs-$SERVICE-data`), ou bien n'importe quel bucket du projet.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre échoue bruyamment :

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

*Vérifié sur `App_CloudRun`*, groupe 14 (ordre prouvé par construction), qui appelle le même code de socle (Foundation) ; cette étape n'a pas été relancée sur ce module.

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
- `use_root = true` exécute du SQL arbitraire avec les privilèges globaux de l'instance sur une instance **partagée**.
- Les scripts s'exécutent sur la base de données active de Logto. Créez vos propres tables ; ne modifiez jamais celles de Logto.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites un apply. Supprimez les fichiers préparés : `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. La table `lab_order` reste dans la base de données.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Logto derrière un équilibreur de charge HTTPS mondial (global load balancer) doté d'un pare-feu d'application Web (WAF),
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré — et déplacer l'émetteur (issuer) de Logto en même temps.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder
à Logto sur un nom d'hôte automatique `nip.io` · pointer l'émetteur de Logto vers ce nom d'hôte · prouver que les sondes XSS et
par injection SQL sont bloquées · activer le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus clair du temps) · **Coût :** oui — une règle de
transfert globale (global forwarding rule), une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration
externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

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

**À lire en premier : l'émetteur (issuer) ne suit pas.** L'émetteur de Logto provient de `ENDPOINT`, que le
script de démarrage récupère à partir de l'URL de service injectée par la plateforme — et qui correspond toujours à l'adresse
`run.app`. Cloud Armor ferme l'adresse `run.app` (le trafic entrant passe exclusivement par l'équilibreur de charge). Par conséquent, après
le premier apply de ce lab, Logto annonce toujours un émetteur, ainsi que des points de terminaison d'autorisation et de jeton, sur une
adresse qui renvoie désormais une erreur 404, et **la connexion de chaque application est rompue**. La seconde mise à jour de
l'étape 1 corrige ce problème en définissant `ENDPOINT` sur le nom d'hôte de l'équilibreur de charge. *Lu à partir de
`App_CloudRun/main.tf` (`CLOUDRUN_SERVICE_URL`) et de `Logto_Common/scripts/entrypoint.sh` ; non
testé.* Effectuez ce lab avant d'enregistrer des applications, ou planifiez-le comme une coupure de service.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static sign-in assets cached at the edge
```

Une fois le certificat `ACTIVE` (étape 3), effectuez une seconde mise à jour avec le groupe 6 :

```hcl
environment_variables = { ENDPOINT = "https://<a-b-c-d>.nip.io" }   # the LB_HOST printed in Step 3
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant (ingress) sur le service. L'apply prend
5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre
15 à 60 minutes supplémentaires.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `Odoo_CloudRun`*, groupe 10 (HTTPS 200 via l'équilibreur de charge, XSS/SQLi 403, CDN activé, `run.app` 404), qui appelle le même code de socle (Foundation) ; cette étape n'a pas été relancée sur ce module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Logto through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST$DISC"                                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST$DISC?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST$DISC?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL$DISC"                                         # 404

# The issuer — before the ENDPOINT update it still names run.app; after it, the LB host
curl -s "https://$LB_HOST$DISC" | python3 -c "import json,sys; print(json.load(sys.stdin)['issuer'])"
```

Résultat attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` vaut `True`, les règles
comprennent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un bannissement basé sur le débit, les deux
URL de sonde renvoient **403**, et après la mise à jour `ENDPOINT`, l'émetteur est `https://$LB_HOST/oidc`.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `id.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["id.<your-domain>"]` et `ENDPOINT = "https://id.<your-domain>"`. Surveillez
  le certificat avec `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à
  ce qu'il soit `ACTIVE`. Fixez votre choix sur cette adresse avant d'enregistrer des applications — la modifier ultérieurement
  modifie à nouveau l'émetteur.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST$DISC" | grep -i location`.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- La règle basée sur le débit bannit une adresse client après 500 requêtes par minute pendant 300 secondes.
  Les applications qui actualisent leurs jetons depuis une même adresse NAT comptent comme un seul client ; placez leur
  plage de sortie dans `admin_ip_ranges`. *Lu à partir du code du module.*
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor    = false
enable_cdn            = false
admin_ip_ranges       = []
application_domains   = []
environment_variables = {}   # removes the ENDPOINT override; the issuer returns to run.app
```

Le retour arrière (rollback) supprime l'équilibreur de charge, la règle, le certificat et l'IP, et rétablit l'accès entrant (ingress) à votre
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter des buckets et un point de montage GCS Fuse, et déterminer quel stockage Logto
> utilise réellement — afin de savoir ce qu'une sauvegarde doit couvrir.

**Vous allez :** ajouter un bucket et un point de montage GCS Fuse · effectuer une opération écriture-redémarrage-lecture sur le point de montage · confirmer que Logto ne conserve rien de nécessaire sur les montages du module.
**Temps :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Liste des buckets GCS à provisionner pour l'application. |
| `enable_nfs` | `true` | **Non** | Monte le partage NFS partagé (servi par la VM du serveur NFS Services_GCP) sur `nfs_mount_path`. Logto ne l'utilise pas — ses données se trouvent dans PostgreSQL. C'est également l'hôte Redis par défaut si `enable_redis` est activé, et cela nécessite l'environnement d'exécution gen2. (L'ancien texte du formulaire le décrit comme une instance NFS dédiée au stockage des pièces jointes.) |
| `nfs_mount_path` | `"/opt/logto/storage"` | **Non** | Chemin à l'intérieur du conteneur où le partage NFS est monté. Par défaut `/opt/logto/storage`. Rien dans le module n'indique à Logto d'écrire à cet endroit — Logto conserve ses données dans PostgreSQL — le partage reste donc vide, sauf si un autre élément l'utilise. (L'ancien texte du formulaire le nomme stockage des pièces jointes.) |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés CMEK KMS et active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK sur le dépôt Artifact Registry. |

**Ce que Logto stocke et où.** Logto conserve ses utilisateurs, applications, paramètres et clés de signature dans PostgreSQL. Le module monte également le partage NFS partagé sur `/opt/logto/storage` et crée les buckets `storage` et `data`, mais rien dans le module ne dirige Logto vers l'un d'eux. Considérez-les comme un espace pour votre propre usage, et non comme des données Logto à sauvegarder. *Lu dans le code du module ; les écritures de Logto n'ont pas été inspectées dans les enregistrements.*

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "media", storage_class = "STANDARD", versioning_enabled = true },
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` avec le versionnement, et déploie une nouvelle révision avec le volume supplémentaire.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, Groupe 11 (buckets et volume GCS sur la révision), qui fait appel au même code de Foundation ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /mnt/gcs-media, the NFS volume at /opt/logto/storage, and /cloudsql
```

**Écriture-redémarrage-lecture.** Cloud Run ne possède pas de `exec`, écrivez donc via le bucket et relisez après une nouvelle révision :

```bash
echo "lab $(date -u)" | gcloud storage cp - "gs://gcs-$SERVICE-media/lab-marker.txt"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-media/lab-marker.txt"
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL$DISC"   # 200: Logto came back on the new revision
```

(Le **Update** suivant supprime à nouveau la variable `LAB_RESTART`, ce qui est sans conséquence.)

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.
- `enable_nfs = false` supprime le partage de la révision ; Logto ne l'utilise pas. Le partage constitue également l'hôte Redis par défaut si vous activez Redis (Lab 21), et il maintient `execution_environment` sur gen2. *Non testé.*

#### Points de vigilance {#watch-out-for-9}

- La suppression d'une entrée de `storage_buckets` (y compris la valeur par défaut `data`) supprime ce bucket ainsi que son contenu (`force_destroy` vaut true par défaut).
- Le module ne possède pas de montages GCS propres ici, votre liste `gcs_volumes` constitue donc l'ensemble complet : conservez vos entrées précédentes lorsque vous en ajoutez une autre.
- Ce qui compte dans une sauvegarde Logto, c'est la **base de données** (Lab 7) ; copier ces buckets ne constitue pas une sauvegarde de Logto.

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` et le montage supplémentaire.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** voir comment Logto accède à sa base de données, quels paramètres de base de données sont actifs, exposer la connexion sous d'autres noms et faire pivoter le mot de passe automatiquement sans interrompre la connexion.

**Vous allez :** confirmer quelles variables nomment réellement la base de données · ajouter des alias de variables d'environnement et les comparer avec `DB_HOST` · activer la rotation automatique du mot de passe et l'exécuter de bout en bout — et éviter le changement unique qui a plongé Logto dans une boucle de plantage (crash-loop).
**Temps :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. Logto nécessite PostgreSQL. (ex. 'POSTGRES_15') |
| `db_name` | `"logto"` | Oui | Nom de la base de données PostgreSQL pour Logto. (ex. 'logto') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"logto"` | Oui | Nom d'utilisateur de l'utilisateur de base de données PostgreSQL pour Logto. (ex. 'logto') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré aléatoirement pour l'utilisateur de la base de données. Plage valide : 16-64. (par ex., 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe avant de redémarrer le service Cloud Run. (par ex., 90) |

**Quels noms sont actifs.** La base de données et l'utilisateur sont créés en **portant le nom du service** (`$SERVICE`), et non celui de `db_name` / `db_user` (par défaut `logto`) ; la plateforme injecte ces vrais noms en tant que `DB_NAME` et `DB_USER`, et le script de démarrage de Logto les lit. Les valeurs `logto` ne sont utilisées que comme solution de repli lorsqu'aucune injection n'a lieu.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
db_host_env_var_name     = "MYAPP_DB_HOST"
db_user_env_var_name     = "MYAPP_DB_USER"
db_name_env_var_name     = "MYAPP_DB_NAME"
db_port_env_var_name     = "MYAPP_DB_PORT"
db_password_env_var_name = "MYAPP_DB_PASSWORD"
service_url_env_var_name = "APP_PUBLIC_URL"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

Logto ignore les alias ; son script de démarrage lit les noms standard.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Ajoute les alias (nouvelle révision), le job de rotation, le service de répartition (dispatcher), le déclencheur Eventarc et un compte de service dédié au rotateur (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_CloudRun`*, Groupe 12 (alias et asymétrie de la plateforme), qui fait appel au même code de Foundation ; cette étape n'a pas été relancée sur ce module. La rotation de bout en bout, avec une nouvelle révision qui se reconnecte, est vérifiée sur `Odoo_CloudRun`, Groupe 12.

```bash
# Aliases next to the canonical variables
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|DB_NAME|MYAPP_|APP_PUBLIC_URL"
gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)"   # $SERVICE, not logto
```

Attendez-vous à `DB_HOST = /cloudsql/<project>:<region>:<instance>` mais `MYAPP_DB_HOST = <private IP>` (égal à `DB_IP`). **Ils sont en désaccord intentionnel.** Logto est le deuxième type de client : sa bibliothèque de base de données ne peut pas utiliser le socket, son script de démarrage se connecte donc toujours à `DB_IP` avec `sslmode=no-verify` (Tâche 2, étape 3). `MYAPP_DB_PASSWORD` est une référence secrète.

**Avant d'effectuer la rotation, effectuez un export** (Lab 7). Procédez ensuite à la rotation du mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" --limit=2   # a new revision after the rotation
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL$DISC"   # 200 from the new revision
```

Attendez-vous à `=== Rotation complete. New=… Old=… ===`, une nouvelle version `ENABLED` avec la précédente `DISABLED` (conservée pour le retour arrière), une nouvelle révision déployée après la rotation (les instances lisent le mot de passe au démarrage), et le document de découverte toujours à 200 — Logto a démarré avec le nouveau mot de passe. Si la nouvelle révision échoue à la place avec une erreur *already exists* provenant de l'amorçage (seed), vous avez rencontré l'échec décrit ci-dessous ; la révision précédente continue de servir. *Non testé sur Logto.*

La rotation s'exécute également selon sa propre planification : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Définissez `application_database_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît et `DB_NAME` reste inchangé. Un bloc de validation sur une variable ne prouve pas qu'elle est consommée par un élément.
- `database_type = "NONE"` alors que `enable_cloudsql_volume` est toujours `true` fait échouer le plan ; lisez l'erreur. N'appliquez pas `NONE` pour de vrai : Logto ne peut pas fonctionner sans PostgreSQL.

#### Points de vigilance {#watch-out-for-10}

- **Ne modifiez jamais `database_password_length` sur un Logto en cours d'exécution.** Cela écrit un nouveau mot de passe alors que la base de données conserve l'ancien, et sur la variante GKE (17-08-2026), cela a laissé Logto dans une boucle de plantage (crash loop) dont il n'est jamais ressorti (*role "logto_tenant_…" already exists* lors du seed au démarrage). Préférez l'utilisation de la rotation.
- **Ne modifiez pas `database_type`.** Logto prend uniquement en charge PostgreSQL.
- Lors du diagnostic d'un échec de connexion, une ligne `pg_hba.conf … no encryption` sous `password authentication failed` correspond à la nouvelle tentative sans SSL de psql, et non à une défaillance TLS — corrigez les identifiants.

#### Rétablir {#revert-10}

Remettez les six champs `*_env_var_name` à `""` et `enable_auto_password_rotation = false`, puis appliquez. Le job de rotation, le répartiteur (dispatcher), le déclencheur (trigger) et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et récurrents autour de Logto en plus du
> job intégré `db-init` du module.

**Vous allez :** enchaîner votre propre job après le job intégré `db-init` · ajouter un job planifié · exécuter
le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des Cloud Run jobs exécutés lors du déploiement pour initialiser Logto. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes pour la maintenance de Logto. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # optional: a job named db-init replaces the built-in one
    name = "db-init", description = "Create the Logto database and role"
    image = "postgres:15-alpine", script_path = "../Logto_Common/scripts/db-init.sh"   # see the warning below
    execute_on_apply = true
    cpu_limit = "1000m", memory_limit = "512Mi", timeout_seconds = 600, max_retries = 3
  },
  { # your job, chained after db-init
    name = "lab-marker", description = "Write a marker line"
    image = "curlimages/curl:8.10.1", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["date -u && echo 'lab init job ran'"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "lab-ping", schedule = "17 3 * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"], args = ["date -u && echo 'scheduled job ran'"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-lab-ping` ainsi que le déclencheur du planificateur (scheduler), et exécute la
chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_CloudRun`*, Groupe 13 (jobs d'initialisation appelants dans l'ordre, planifiés par cron), qui appelle le même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-db-init\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)" | grep "Starting Logto"   # Logto's script ran, not a placeholder
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                            # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-lab-ping-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-lab-ping-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-ping\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                            # "scheduled job ran"
```

Attendu : les deux jobs d'initialisation ont réussi dans l'ordre de la chaîne, le journal de `db-init` commence par
`[db-init] Starting Logto database initialization...`, le planificateur est `ENABLED` avec votre cron,
et l'exécution manuelle journalise sa ligne.

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- Ajouter `secret_env_vars` à un job pour lui transmettre un secret.

#### Points de vigilance {#watch-out-for-11}

- Les jobs que vous transmettez dans `initialization_jobs` s'exécutent en même temps que `db-init` ; un job nommé `db-init` **remplace**
  le job intégré, il doit donc créer la même base de données et le même rôle.
- **Écrivez le chemin du script exactement comme indiqué.** Un chemin relatif `script_path` est résolu à l'intérieur du dossier du module socle App_CloudRun, et non de celui de Logto, ce qui fait que `"scripts/db-init.sh"` exécuterait silencieusement le script de remplacement générique **du module socle** sous le même nom de job. `"../Logto_Common/scripts/db-init.sh"`
  permet d'atteindre le script de Logto à partir de là. *Lecture depuis `App_CloudRun/jobs.tf` et `Logto_Common/main.tf` ;
  code uniquement.* La vérification des journaux à l'étape 3 vous indique quel script s'est exécuté.
- Un job que vous ajoutez a pour valeur par défaut `execute_on_apply = false` ; définissez-la explicitement, comme ci-dessus.
- Les jobs d'initialisation contournent le point d'entrée du conteneur Logto ; ce sont des conteneurs simples dotés de votre commande.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Le `db-init` par défaut du module revient ; vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** affiner les sondes de Logto, configurer un test de disponibilité (uptime check) qui teste ce dont dépendent
> les applications clientes, et ajouter votre propre alerte de métrique.

**Vous allez :** inspecter et ajuster les sondes en cours d'exécution · créer un test de disponibilité sur le document
de découverte · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité) · **Prérequis :** `min_instance_count >= 1`
(la valeur par défaut de Logto) pour le test de disponibilité, et `support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage de Cloud Run. Logto initialise son schéma au premier démarrage, prévoyez donc une fenêtre de démarrage généreuse. /api/status est un point de terminaison public et non authentifié qui renvoie 200. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness) de Cloud Run. /api/status est un point de terminaison public et non authentifié qui renvoie 200. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage au niveau du service Cloud Run. Détermine quand le conteneur est prêt à recevoir du trafic après son démarrage. Logto connaît un démarrage lent en raison de la migration du schéma lors du premier lancement. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité au niveau du service Cloud Run. Vérifie périodiquement si le conteneur en cours d'exécution est sain. En cas d'échec pendant failure_threshold fois consécutives, Cloud Run redémarre le conteneur. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration pour un test de disponibilité Google Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Les sondes sur ce module sont `startup_probe` et `liveness_probe`** (toutes deux sur `/api/status`,
qui répond par 204 — ce qui convient à Cloud Run, qui accepte n'importe quel code 2xx). `startup_probe_config` et
`health_check_config` sont également affichées ; ce module construit les sondes à partir des deux premières.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
uptime_check_config = { enabled = true, path = "/oidc/.well-known/openid-configuration", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "logto-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/status"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre règle d'alerte,
et déploie une nouvelle révision pour la modification de la sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `Odoo_CloudRun`*, Groupe 14 (test de disponibilité et politique d'alerte créés), qui appelle le même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de vivacité indique `periodSeconds: 60` ; un test de disponibilité `$SERVICE-uptime-check`
sur le chemin de découverte ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10 est
appliqué) ; une politique `$SERVICE-logto-request-volume`. Dans la console, **Monitoring → Uptime
checks** (tests de disponibilité) indique que le test réussit depuis plusieurs régions en quelques minutes.

Le document de découverte constitue la meilleure cible de test de disponibilité pour un fournisseur d'identité : il est généré par
le fournisseur OIDC en cours d'exécution, il échoue donc si Logto a perdu sa base de données ou sa configuration, et il
correspond exactement à ce que chaque application cliente récupère. *Choisi pour la même raison dans
l'enregistrement du 11-09-2026.*

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` (Lab 4) et effectuez un nouvel apply : le test de disponibilité est supprimé. C'est délibéré — un test ciblant un service passant à zéro soit le signale comme hors service pendant qu'il dort, soit le maintient actif et le facture silencieusement comme toujours activé.
- Modifiez `startup_probe_config` et observez l'absence de modification sur la révision — ce qui confirme quels champs
  sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain.
- Le premier démarrage initialise le schéma et génère les clés ; prévoyez une marge généreuse pour la sonde de démarrage
  (la valeur par défaut autorise un délai de 60 s plus 30 × 15 s).
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/status"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module indique à l'application concernant Redis et l'impact de la configuration d'un mot de passe.

**Vous allez :** lire les variables Redis injectées · modifier le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun (la VM NFS partagée héberge également Redis). Logto n'utilise pas Redis et le module le désactive par défaut, ce lab se contente donc d'inspecter la configuration injectée.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active Redis. Logto utilise Postgres pour toute la persistance et ne nécessite pas Redis, laissez donc cette valeur à false. |
| `redis_host` | `""` | Oui | Nom d'hôte ou IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS lorsque enable_redis est true. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis. (par ex., '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si non requis. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se trouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour (Update)**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_CloudRun`*, Groupe 11 (les variables injectées, avec et sans `redis_auth`), qui appelle le même code du module socle ; cette étape n'a pas été réexécutée sur ce module. Logto ne les lit jamais.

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

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a pas d'hôte sur lequel se replier.

#### Points de vigilance {#watch-out-for-13}

- Une application qui ne lit que `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire l'URL elle-même à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Les configurer de manière erronée génère une application qui ne peut pas se connecter tandis que le déploiement réussit.
- Définir `enable_redis = false` pour les applications qui n'utilisent pas Redis — la valeur par défaut de Logto.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

Les variables `REDIS_*` disparaissent et le secret d'authentification est supprimé.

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
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 17 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour (Update)** (~3–5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; le déploiement (apply) réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `App_CloudRun`*, Groupe 18 (l'omission signalée honnêtement, journalisation d'audit réelle), qui appelle le même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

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

#### Rétablir {#revert-14}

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

5. **Relancer un job de base de données** lorsque les identifiants et la base de données se désynchronisent (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` se relancent également à chaque **Update**.

6. **Effectuer une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrir une session de base de données** pour inspection ou maintenance. L'instance partagée disposant généralement uniquement d'une IP privée, utilisez **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe depuis `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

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

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; vérifiez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez Alertes (Alerting) → Règles (Policies).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journaux → Explorateur de journaux (Logging → Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Un mauvais `container_port` ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — 404 de l'application, 404 de Google (`run.invoker` manquant ou chemin géré par le frontal comme `/healthz`), ou 404 du trafic entrant (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Le service répond mais les connexions échouent :** `/api/status` répondant par 204 ne prouve pas que l'émetteur (issuer) est correct — lisez le document de découverte (Tâche 2, étape 2).
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply qui a touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. La ligne `pg_hba.conf … no encryption` qui suit est une nouvelle tentative sans SSL de psql, et non un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Un job nommé `db-init` dans `initialization_jobs` remplace la configuration de la base de données intégrée.
- **L'application a perdu son URL Redis :** le paramétrage de `redis_auth` supprime `REDIS_URL` (Lab 21).
- **Échec du test de disponibilité sur un service sain :** il sonde `/healthz` via le front-end ; utilisez le document de découverte (Lab 14). Aucun test de disponibilité : le service passe à zéro réplica.
- **Données manquantes après un redémarrage :** prouvez où l'application écrit avec une opération écriture-redémarrage-lecture (Lab 11) — un point de montage sur le mauvais chemin a l'air sain et reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gard-fous se déclenchent avant qu'aucun changement ne soit effectué (Labs 5, 2, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec sous Cloud Build → Historique (History).
- **403 / Erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Si une barrière est active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services toujours actifs (always-on) ; réduisez l'échelle des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 6 | Secret `logto-lab-marker` que vous avez créé | `gcloud secrets delete logto-lab-marker --project="$PROJECT"` |
| Lab 7 | Exports de base de données copiés hors du bucket de sauvegardes | supprimez-les là où vous les avez copiés |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket partent avec le bucket) | supprimer localement |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Remarques spécifiques à Logto pour les tâches 3 à 6 {#logto-specific-notes-for-tasks-36}

- **La base de données est le fournisseur d'identité.** Les utilisateurs, les applications, la configuration de connexion de Logto **ainsi que ses clés de signature OIDC** résident uniquement dans la base de données PostgreSQL. Ne la supprimez et ne la recréez jamais sur un déploiement dont dépendent des applications ; une nouvelle base de données signifie de nouvelles clés, et toute relation de confiance avec les applications et les tokens est rompue. Effectuez d'abord un export (Lab 7).
- **Ne modifiez jamais `database_password_length` sur un déploiement en cours d'exécution.** Sur la variante GKE (enregistrement du 2026-08-17), cela a laissé Logto dans une boucle de plantage permanente (*role "logto_tenant_…" already exists* lors du seed au démarrage), sans correctif répertorié ; les deux variantes exécutent le même seed. Utilisez plutôt la rotation du Lab 12. Sur Cloud Run, une nouvelle révision défaillante ne reçoit pas de trafic ; le symptôme est donc l'apparition de nouvelles révisions qui ne deviennent jamais prêtes tandis que l'ancienne continue de desservir le trafic.
- **Mise à niveau de Logto.** `application_version = "latest"` désigne la version testée `1.47.0`, de sorte qu'un rebuild ne vous fait pas basculer vers une nouvelle version de Logto. Pour effectuer une mise à niveau, effectuez une sauvegarde et définissez le tag exact de la version plus récente (Lab 3). Chaque démarrage exécute le seed avec `--swe` (ignorer si existant) ; les mises à niveau du schéma de Logto entre les versions constituent une étape distincte dans la documentation de Logto que le module n'exécute pas. *Non testé ici.*
- **Dépannage : les applications échouent en raison d'une inéquation d'émetteur (issuer) ou de redirection.** Comparez l'émetteur dans le document de découverte (tâche 2, étape 2) avec ce que l'application attend. Le service possède deux adresses `run.app` ; l'émetteur utilise l'adresse numérique. Avec Cloud Armor (Lab 10), l'émetteur continue de pointer vers `run.app` tant que vous ne surchargez pas `ENDPOINT` (Lab 6).
- **Dépannage : les nouvelles révisions ne deviennent jamais prêtes.** Lisez les logs de la révision pour identifier les lignes `[cloud-entrypoint]` et la sortie du seed. `ETIMEDOUT` ou `ECONNREFUSED` vers l'IP privée indique une sortie VPC (egress) ; une erreur *already exists* provenant du seed correspond à l'échec de longueur de mot de passe mentionné ci-dessus.
- **Dépannage : `db-init` s'exécute jusqu'à son expiration (timeout).** Sa boucle d'attente réessaie jusqu'à ce que PostgreSQL réponde, sans limite propre ; une base de données inaccessible apparaît donc sous la forme d'un job qui s'exécute pendant la totalité des 600 secondes, puis réessaie. Lisez ses logs à l'aide de la requête de job de la tâche 4.
- **La suppression (tear-down) supprime la base de données** ainsi que chaque utilisateur et clé de signature qu'elle contient. Exportez d'abord si des éléments peuvent encore en avoir besoin.


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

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
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. (ex. : 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Non référencé dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `elasticsearch_url` | `""` | Oui | Endpoint HTTP Elasticsearch pour la recherche en texte intégral de Logto. Définissez-le sur la sortie elasticsearch_endpoint provenant de Elasticsearch_GKE (par exemple, 'http://10.0.0.20:9200'). Laissez vide pour désactiver Elasticsearch. |
| `elasticsearch_username` | `""` | Oui | Nom d'utilisateur pour l'authentification Elasticsearch. Laissez vide lorsque xpack.security.enabled est à false. |
| `elasticsearch_password_secret` | `""` | Oui | ID de secret Secret Manager contenant le mot de passe Elasticsearch (émis en tant qu'elasticsearch_password_secret_id par le module Elasticsearch). Lorsqu'il est défini, injecté sous forme de ELASTICSEARCH_PASSWORD et le socle accorde au compte de service de la charge de travail le rôle secretAccessor. Laissez vide pour un cluster non authentifié. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Nom lisible par l'humain pour l'UI de la plateforme et les tableaux de bord. |
| `application_description` | voir `variables.tf` | Yes | Description enregistrée sur le service Cloud Run. |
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

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Ajoutez des destinataires d'alertes et des libellés de coûts, et exécutez Logto sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Application Identity | Renommez le nom d'affichage et la description de l'application, épinglez `application_version` et tracez la nouvelle image et révision générées |
| Lab 4 — Runtime & Scaling | Dimensionnez le processeur et la mémoire, choisissez le mode de facturation, évitez les démarrages à froid (cold starts) sur la connexion et répartissez le trafic entre les révisions |
| Lab 5 — Ingress, VPC & IAP | Contrôlez qui peut accéder à l'URL `run.app` et comprenez pourquoi l'authentification Google (IAP) placée devant un fournisseur d'identité perturbe ses applications |
| Lab 6 — Environment Variables & Secrets | Injectez des variables d'environnement en clair et gérées par Secret Manager, surchargez l'émetteur de Logto et observez le déplacement automatique des valeurs nommées comme des identifiants vers Secret Manager |
| Lab 7 — Backup & Maintenance | Replanifiez la sauvegarde de la base de données, effectuez-en une à la demande et découvrez comment fonctionne une restauration — les utilisateurs et les clés de signature de Logto se trouvent dans la sauvegarde |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Placez Logto derrière un équilibreur de charge HTTPS global, un WAF et un CDN, sur un domaine nip.io ou personnalisé — et déplacez son émetteur en même temps |
| Lab 11 — Cloud Storage & NFS | Ajoutez des buckets et un point de montage GCS Fuse, et identifiez le stockage réellement utilisé par Logto |
| Lab 12 — Database Backend | Découvrez comment Logto accède à sa base de données, quels paramètres de base de données sont dynamiques, et exécutez une rotation automatique des mots de passe de bout en bout |
| Lab 13 — Jobs & Scheduled Tasks | Ajoutez votre propre job après le job intégré `db-init` de Logto, et ajoutez un job planifié |
| Lab 14 — Observability & Health | Ajustez les sondes de Logto, créez un test de disponibilité sur le document de découverte et configurez une politique d'alerte personnalisée |
| Lab 21 — Cache Redis | Voir exactement quelles variables Redis le module injecte, et comment la définition de `redis_auth` les modifie |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
