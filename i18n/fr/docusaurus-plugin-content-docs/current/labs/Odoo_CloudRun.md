---
title: "Odoo sur Cloud Run — Guide de lab"
description: "Labs pratiques : déployez un socle de référence, puis choisissez des labs de fonctionnalités pour chaque groupe de configuration (chacun avec un objectif, des paramètres testés, une vérification, des pièges et des étapes de retour arrière), ainsi que l'exploitation, l'observabilité et le nettoyage."
---
<!-- translated-from: docs/labs/Odoo_CloudRun.md @ 3ab7d334 sha256:641a8a3093b5 -->

# Odoo sur Cloud Run — Guide de lab {#odoo-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Odoo_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 45 à 60 minutes, dont la majeure partie passée à attendre le premier déploiement ; chaque lab de fonctionnalités 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 8 à 9 heures.

Odoo est une suite ERP open source complète couvrant la gestion de la relation client (CRM), la comptabilité, les stocks, la production, les ressources humaines et le commerce électronique. Le module **Odoo sur Cloud Run** déploie l'édition communautaire d'Odoo (Odoo Community Edition) en tant que service Cloud Run v2 (gen2) adossé à Cloud SQL pour PostgreSQL, le système de fichiers (filestore), les sessions et la configuration d'Odoo résidant sur un partage NFS mutualisé et un compartiment `addons` Cloud Storage monté pour les modules supplémentaires. C'est un wrapper léger : les éléments spécifiques à Odoo (l'image de conteneur, le script de démarrage qui écrit et réconcilie `odoo.conf`, ainsi que les `nfs-init` et `db-init` jobs) proviennent de la configuration d'application Odoo partagée, et tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités métier d'Odoo. Il s'agit de nombreux labs en un : tout le monde déploie et vérifie un socle de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (tâches 1 et 2).** Déployez un socle de référence avec les valeurs par défaut et vérifiez-le, y compris la première connexion à Odoo. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après le socle de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration, d'apply, de vérification, d'exploration et de retour arrière.
- **Partie 3 — Exploitation, observation, dépannage et nettoyage (tâches 3 à 6).**

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Odoo avec les valeurs par défaut et trouver chaque ressource créée | 30–40 min | Socle | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Odoo sous son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Barrière uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity--version-group-3) | 3 | Renommer le texte d'affichage du service, et voir comment la version d'Odoo est choisie et pourquoi elle reste sur sa version release | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU/la mémoire, maintenir les actions planifiées d'Odoo en cours d'exécution, supprimer les démarrages à froid (cold starts) et répartir le trafic entre les révisions | 30–40 min | Oui (instance toujours active) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google en amont d'Odoo | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et gérées par Secret Manager, et voir les valeurs nommées comme des identifiants basculer automatiquement vers Secret Manager | 20 min | Négligeable | Aucun |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir comment fonctionne une restauration | 20–30 min | Faible (stockage) | Aucun |
| [Lab 8](#lab-8--cicd--binary-authorization-group-8) | 8 | Activer Binary Authorization pour le service et observer son comportement ; découvrir le fonctionnement du déploiement sur commit (push-to-deploy) et de la promotion Cloud Deploy | 15 min (+30 avec GitHub) | Faible | CI/CD uniquement : un dépôt GitHub et un jeton ou une installation d'application |
| [Lab 9](#lab-9--custom-sql-scripts-group-9) | 9 | Exécuter vos propres scripts SQL ordonnés sur la base de données d'Odoo à partir d'un compartiment | 20 min | Négligeable | Un compartiment que vous créez (étapes incluses) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS mondial, un WAF et un CDN en amont d'Odoo, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter des compartiments et un point de montage GCS Fuse, et prouver que le filestore survit à un redémarrage | 25 min | Faible | Options CMEK : un anneau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Activer la rotation automatique du mot de passe de la base de données et observer la propagation de la rotation vers Odoo | 25–30 min | Négligeable | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation chaîné et un job planifié qui rapporte la taille du filestore | 25 min | Faible | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes d'Odoo, créer un test de disponibilité (uptime check) et une règle d'alerte personnalisée | 20 min | Faible | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Connecter Odoo au serveur Redis co-hébergé sur la VM NFS partagée | 15 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer les journaux d'audit détaillés ; exécuter en mode simulation (dry-run) un périmètre VPC Service Controls | 15–20 min | Oui (volume de journaux) | VPC-SC uniquement : une organisation |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser chaque ressource qu'il provisionne.
- Effectuer la première connexion à Odoo et confirmer que la base de données, le filestore et les secrets sont correctement connectés.
- Modifier n'importe quel groupe de paramètres avec **Update** (mettre à jour), prédire ce que la modification va créer, modifier ou remplacer, et vérifier le résultat sur la ressource déployée plutôt que de faire aveuglément confiance à un apply réussi.
- Exploiter le service au quotidien — révisions, mise à l'échelle (scaling), versions, secrets, sauvegardes, jobs.
- L'observer à l'aide de Cloud Logging et Cloud Monitoring, et diagnostiquer les modes de défaillance courants.
- Nettoyer proprement le déploiement, y compris tout ce que les labs de fonctionnalités auraient laissé derrière eux.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Filestore, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Get verification code** [Obtenir le code de vérification], d'exécuter les commandes indiquées en tant que propriétaire du projet, puis de cliquer sur **Verify** [Vérifier]) et d'octroyer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD ne requiert ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres champs du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches du jour 2 — se modifient ensuite via **Update** sur la page du déploiement après avoir coché la case **Enable advanced mode** (Activer le mode avancé), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et (en option) `jq` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise. `SERVICE` et les noms qui en dérivent sont découverts après la tâche 1.

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into

# After Task 1 completes:
export SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
  --filter="metadata.name~^odoo" --format="value(metadata.name)" --limit=1)
export SERVICE_URL=$(gcloud run services describe "$SERVICE" \
  --project="$PROJECT" --region="$REGION" --format="value(status.url)")
echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
```

Chaque ressource liée à l'application est nommée à partir de `SERVICE`, qui correspond à `application_name` + `tenant_id` + un hachage de 8 caractères (par exemple `odoodemo1a2b3c4d`) :

| Ressource | Nom |
|---|---|
| Service Cloud Run | `$SERVICE` |
| Jobs d'initialisation / d'assistance | `$SERVICE-nfs-init`, `$SERVICE-db-init`, `$SERVICE-db-create`, `$SERVICE-nfs-setup` |
| Job de sauvegarde et planification | `$SERVICE-db-export`, Cloud Scheduler `$SERVICE-backup-schedule` |
| Compartiments | `gcs-$SERVICE-addons`, `gcs-$SERVICE-data`, `gcs-$SERVICE-backups` |
| Base de données et utilisateur | `$SERVICE` avec les traits d'union remplacés par des underscores |
| Secret du mot de passe administrateur d'Odoo | `secret-<tenant><hash>-<application_name>-admin-password` |
| Secret du mot de passe maître d'Odoo | `secret-<tenant><hash>-<application_name>-master-password` |
| Secret du mot de passe de la BD | `secret-<sql-instance>-$SERVICE` |
| Sous-arborescence NFS sur le serveur partagé | `/share/$SERVICE`, monté sur `/mnt` |

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Update in advanced mode.** Ouvrez **Deployments** (déploiements), ouvrez votre déploiement Odoo, cliquez sur **Update** (mettre à jour), cochez **Enable advanced mode** (activer le mode avancé), modifiez les champs indiqués par le lab (ils sont regroupés exactement comme dans les en-têtes du lab), puis validez. La page de statut affiche en continu les logs du plan et de l'apply. Les mises à jour n'entraînent jamais de frais de module ; les builds sont inclus dans le prix (5 mises à jour gratuites par mois, puis de petits frais de build).
- **Update-safe vs not.** Les champs marqués *update-safe* peuvent être modifiés sur un déploiement en cours d'exécution. Les champs sans ce marqueur affichent un avertissement avant la validation, car leur modification peut détruire ou remplacer une ressource (par exemple, retirer un bucket de `storage_buckets` supprime ce bucket). Si l'option **Enforce Update Safe** (forcer la sécurité des mises à jour) est activée pour le déploiement, les champs non marqués sont en lecture seule et les labs qui les nécessitent (marqués "No" dans la colonne *Update-safe*) ne peuvent pas être exécutés tant que cette option n'est pas désactivée.
- **La validation lors du plan fait partie de l'apprentissage.** De nombreuses combinaisons invalides sont refusées avant qu'aucune ressource ne soit créée — `min_instance_count` supérieur à `max_instance_count`, CDN sans Cloud Armor, IAP sans utilisateurs autorisés ni écran de consentement OAuth, SQL personnalisé sans bucket ni chemin, `fence_enabled` sans le rôle IAM approprié. Lisez l'erreur : elle indique le nom de la variable et la correction à apporter.
- **Un lab à la fois.** Appliquez un groupe, vérifiez-le, puis soit effectuez un **Revert** (chaque lab indique exactement quoi restaurer), soit conservez-le si un lab ultérieur s'appuie dessus.
- **Vérifiez l'objet déployé, pas seulement le succès vert de l'apply.** Un apply réussi prouve que Terraform s'est exécuté ; cela ne prouve pas que le paramètre a produit l'effet demandé. Chaque étape de vérification relit la ressource — `gcloud ... describe`, les variables d'environnement de la révision, un `curl` de l'endpoint, ou un cycle écriture-redémarrage-lecture pour le stockage.
- **Les extraits de configuration** des labs sont rédigés sous forme de lignes `name = value`, de la même manière que le guide de configuration les documente ; saisissez chaque valeur dans le champ portant le même nom sur le formulaire.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

Le Groupe 1 (**Project & Identity** : `project_id`, `tenant_id`, `region`) est défini ici, sur le formulaire de création ; il n'y a pas de lab de fonctionnalités distinct pour celui-ci. Conservez les valeurs par défaut pour tout le reste.

**Paramètres de la base :**

```hcl
project_id = "<your-project-id>"  # the only required input
tenant_id  = "demo"               # 1–7 lowercase letters/digits; shared by every app in the tenant
region     = "us-central1"        # must match the region Services_GCP uses
# Defaults you get: application_name = "odoo", application_version = "20.0" (custom build),
# 1 vCPU / 2Gi, min 0 / max 1 instances (scale to zero), request-based CPU,
# ingress "all", NFS on, addons bucket + "data" bucket, nightly backup at 02:00 UTC.
```

> **Choisissez `tenant_id` avec attention.** Il est limité à 7 caractères (les noms de comptes de service ont une limite de 30 caractères) et ne pourra plus être modifié par la suite. Si vous déployez également **Odoo on GKE** dans le même projet, attribuez-leur deux tenants différents (par exemple `cr` et `gke`) ou des valeurs `application_name` différentes — ces deux variantes déduisent tous les noms des mêmes entrées et entreraient sinon en conflit sur la base de données, les secrets et les buckets.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Odoo (Cloud Run)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** (formulaire de configuration) sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les entrées. Configurez uniquement ce dont vous avez besoin — le [guide de configuration](https://docs.radmodules.dev/docs/modules/Odoo_CloudRun) documente chaque entrée par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module** (déployer le module), examinez le coût estimé dans la boîte de dialogue de confirmation du déploiement (**Deployment Confirmation**) lorsqu'elle apparaît, puis cliquez sur **Submit** (soumettre) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page de statut du déploiement avec les logs en temps réel.

2. La plateforme provisionne (ou découvre) les services partagés, puis construit l'image Odoo par-dessus l'image officielle `odoo:20.0` avec Cloud Build, crée le service Cloud Run (gen2), la base de données et son utilisateur sur l'instance Cloud SQL partagée, les secrets Secret Manager (mot de passe de base de données, mot de passe administrateur Odoo et mot de passe maître Odoo), les buckets `addons`, `data` et le bucket de sauvegarde, et exécute les jobs ponctuels : `nfs-init` (crée `/mnt/filestore`, `/mnt/sessions` et `/mnt/extra-addons`, dont le propriétaire est l'uid 101 d'Odoo) et `db-init` (crée ou resynchronise le rôle et la base de données PostgreSQL ; il peut être réexécuté sans risque). Les premiers déploiements prennent environ **20 à 35 minutes** lorsque Services_GCP est créé lors de la même exécution (Cloud SQL représente la majeure partie du temps), et environ 10 à 15 minutes dans un projet où il existe déjà.

3. Une fois l'opération terminée, configurez les variables de shell indiquées dans *Prerequisites* (prérequis) et vérifiez ce qui a été créé :

   ```bash
   gcloud run services list --project="$PROJECT" --region="$REGION"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   gcloud secrets list --project="$PROJECT" --format="value(name)" | grep -E "$SERVICE|(admin|master)-password"
   gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep "$SERVICE"
   ```

   Attendu : un service ; des jobs incluant `nfs-init`, `db-init`, `db-create`, `nfs-setup` et `db-export` ; trois buckets (`addons`, `data`, `backups`) ; les trois secrets ; et le job de programmation `$SERVICE-backup-schedule`.

---

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** Odoo répond à `/web/health` dès que son serveur HTTP est opérationnel, et à `/web/login` uniquement lorsqu'il parvient à lire sa base de données. Vérifiez donc les deux :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/web/health"   # expect 200
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/web/login"    # expect 200
   ```

   > Lors du premier démarrage, Odoo installe le module `base` dans une base de données flambant neuve, ce qui prend quelques minutes ; Odoo n'ouvre son port qu'après cette étape. La sonde de démarrage (startup probe) est un test TCP sur le port 8069 (toutes les 5 s, 60 échecs autorisés, soit environ 5 minutes), et la sonde de vivacité (liveness probe) appelle `/web/health` après 120 s. Avec la mise à l'échelle à zéro (scale-to-zero), la première requête après une période d'inactivité subit également un démarrage à froid de 30 à 60 s — réessayez avant de poser un diagnostic.

2. **Confirmez que les jobs d'initialisation ont réussi** — Odoo ne peut pas démarrer correctement sans eux :

   ```bash
   for J in nfs-init db-init; do
     gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
       --limit=1 --format="table(name,status.conditions[0].type,status.conditions[0].status,status.succeededCount)"
   done
   ```

3. **Première connexion (premier lancement d'Odoo).** Vous ne créez pas de base de données à la main sur ce module : lors du premier démarrage, le module crée la base de données nommée dans `odoo.conf` (`DB_NAME`, qui correspond à `$SERVICE` avec les tirets remplacés par des underscores), sans données de démonstration, et attribue à l'administrateur un mot de passe généré.
   - Lisez le mot de passe dans le secret `secret-<tenant><hash>-odoo-admin-password` (sortie `admin_password_secret`) :

     ```bash
     ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
       --filter="name~-admin-password$" --format="value(name)" | grep -i odoo | head -1)
     gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"; echo
     ```

   - Ouvrez `$SERVICE_URL/web/login` dans un navigateur et connectez-vous en tant que **`admin`** avec ce mot de passe.
   - Vous pouvez le modifier via votre avatar (en haut à droite) → **My Profile / Preferences** (mon profil / mes préférences) → **Account Security** (sécurité du compte) → **Change Password** (changer le mot de passe). Votre propre mot de passe est conservé d'un redémarrage à l'autre ; le secret ne conserve que le premier mot de passe.
   - Définissez ensuite le nom de l'entreprise, le fuseau horaire et la langue sous **Settings** (paramètres), et installez les applications dont vous avez besoin depuis **Apps** (applications).

4. **Le gestionnaire de base de données est désactivé — intentionnellement.** La variable `odoo.conf` générée définit `list_db = False`, de sorte que `$SERVICE_URL/web/database/manager` indique que le gestionnaire de base de données a été désactivé. Cela ferme la page qui pourrait supprimer ou dupliquer la base de données. Le **mot de passe maître** d'Odoo (`admin_passwd`) est toujours généré et stocké dans Secret Manager, et est réécrit dans `odoo.conf` à chaque démarrage ; récupérez-le si vous en avez besoin un jour :

   ```bash
   MASTER_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~-master-password$" --format="value(name)" | grep -i odoo | head -1)
   gcloud secrets versions access latest --secret="$MASTER_SECRET" --project="$PROJECT"
   ```

5. **Examinez ce que la base a provisionné :**

   ```bash
   # Runtime: image, CPU/memory, scaling, probes, mounts, env (names only)
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
     | grep -E "image:|cpu:|memory:|minScale|maxScale|execution-environment|mountPath|tcpSocket|path: /web" 

   # Database and user on the shared instance
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" | grep -i odoo
   gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" | grep -i odoo

   # NFS server VM and buckets
   gcloud compute instances list --project="$PROJECT" --filter="name~nfs"
   gcloud storage ls "gs://gcs-$SERVICE-addons/"
   ```

   Le service monte le partage NFS au niveau de `/mnt` (le filestore, les sessions et `odoo.conf` s'y trouvent), le bucket `addons` au niveau de `/mnt/extra-addons` via GCS Fuse (il se trouve sur le chemin des addons d'Odoo), et le socket Cloud SQL au niveau de `/cloudsql`.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

Chaque lab démarre à partir d'une base saine. Exécutez `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/web/login"`
avant de commencer ; la commande doit afficher `200`.

---

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter
> Odoo avec son propre compte de service à moindre privilège (least privilege) au sein d'un projet partagé.

**Ce que vous allez faire :** ajouter des utilisateurs destinataires et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir le fonctionnement de la barrière IAM-deny facultative et pourquoi elle nécessite un accès au niveau de l'organisation.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite
`roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être
attribué qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire (Owner) de projet ne peut pas l'activer seul.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail disposant d'un accès au projet et ajoutées en tant que canaux de notification ; active également les politiques d'alerte intégrées pour le processeur, la mémoire et les erreurs 5xx |
| `resource_labels` | `{}` | Oui | Étiquettes appliquées à chaque ressource créée par le module |
| `dedicated_service_account_id` | `""` | Non | Exécute Odoo (et ses jobs) avec ce compte applicatif plutôt qu'avec le compte partagé du tenant `cloudrun-sa-...` ; il n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que les propres secrets, buckets et jobs de cette application |
| `fence_enabled` | `false` | Non | Étiquette les secrets, buckets, services et jobs de cette application et ajoute une politique de refus IAM (deny policy) afin que seul son propre compte et `fence_administrators` puissent y accéder. Nécessite `dedicated_service_account_id` |
| `fence_administrators` | `[]` | Non | Personnes qui conservent l'accès aux ressources protégées (le déployeur et les administrateurs de secours dits break-glass) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "erp" } # lowercase keys/values
dedicated_service_account_id = "odoo-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles attributions IAM ainsi qu'au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: odoo-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~odoo-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-addons" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Odoo still works under the new identity (secrets + DB + NFS all reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/web/login"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparer avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le
  compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application du tenant ; le compte dédié
  est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lire la politique IAM du secret pour observer l'attribution par secret :
  `gcloud secrets get-iam-policy "$MASTER_SECRET" --project="$PROJECT"`.
- **Barrière (procédure pas à pas en lecture seule si vous ne disposez pas des rôles d'organisation).** Avec `fence_enabled = true`,
  le plan (plan) commence par sonder les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin`
  manque, **l'exécution échoue lors du plan** avec un message indiquant la permission manquante, avant
  qu'une quelconque ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` associée
  aux ressources de l'application ainsi qu'une politique de refus (deny policy) qui bloque tous les principaux à l'exception du compte dédié et de
  `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne chaque job et le service ; effectuez
  cette opération lors d'une période calme. La réinitialiser ramène Odoo sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (destroy) (sa portée est limitée à l'application) ; le
  compte partagé du tenant ne l'est pas.
- `support_users` correspondent à de véritables attributions IAM sur le projet, et non à de simples destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié
est supprimé lors de l'apply.

---

### Lab 3 — Application Identity & Version (Group 3) {#lab-3--application-identity--version-group-3}

> **Objectif :** modifier ce que les opérateurs voient pour ce service, comprendre comment la version d'Odoo est
> choisie et pourquoi un déploiement contenant des données y reste rattaché.

**Ce que vous allez faire :** modifier le nom d'affichage et la description · vérifier l'image déployée et la version
d'Odoo par rapport à `application_version`.
**Durée :** 15 min · **Coût :** aucun · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `application_name` | `odoo` | Oui (mais voir *Attention*) | Base de chaque nom de ressource (`$SERVICE` = nom + tenant + hash). 1 à 20 caractères, commence par une lettre |
| `application_display_name` | `Odoo ERP` | Oui | Nom convivial affiché dans la plateforme et la Console |
| `application_description` | `Odoo ERP on Cloud Run` | Oui | Description sur le service Cloud Run |
| `application_version` | `"20.0"` | Oui | Version d'Odoo pour une nouvelle installation (`20.0`, `19.0`, `18.0`) : l'image officielle `odoo:<version>` sur laquelle le build démarre. `latest` compile la version 20.0. Une base de données existante conserve la version qui l'a créée |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Odoo ERP (Lab)"
application_description  = "Odoo on Cloud Run - feature lab instance"
# application_version stays as it is: an existing database keeps the version that created it
```

#### Étape 2 — Appliquer {#step-2--apply-1}

Les modifications de texte mettent à jour le service en place. Prévoyez 3 à 5 minutes. (Sur un déploiement sans données, un
changement de version déclenche également un build d'image Cloud Build de 5 à 10 minutes.)

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -iE "description|APP_VERSION" -A1
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 \
  --format="table(id,status,createTime.date(),substitutions)"
```

Résultat attendu : la description correspond au nouveau texte, `APP_VERSION` correspond à `application_version`, et le
tag d'image se termine par la version.

#### Pour aller plus loin {#explore-further-1}

- **Version d'Odoo dans l'interface :** connectez-vous, ouvrez **Settings** (paramètres) et faites défiler la page jusqu'en bas — la version
  du serveur y est affichée. Elle doit correspondre à `application_version`.
- Au cours d'une version (release), Odoo publie à nouveau l'image `odoo:<version>` avec des correctifs. Le module
  les récupère lors de sa prochaine compilation d'image.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez pas `application_version` pour passer à une autre version majeure sur un déploiement contenant des données**, qu'il s'agisse d'une mise à niveau ou d'une rétrogradation. Odoo ne peut pas ouvrir une base de données provenant d'une autre version majeure. Le job `db-init` compare les deux
  et interrompt la mise à jour avant que l'application ne soit remplacée ; les données et l'application en cours d'exécution ne sont pas modifiées. Rétablissez
  l'ancienne version ou migrez d'abord la base de données à l'aide du service de mise à niveau d'Odoo
  (`https://upgrade.odoo.com`). Un site installé avec une valeur par défaut antérieure, telle que `18.0`, doit conserver
  `application_version = "18.0"`. Exercez-vous aux changements de version uniquement sur un nouveau déploiement de lab.
- **Ne modifiez pas `application_name` sur un déploiement en cours d'exécution.** Bien que le formulaire l'autorise,
  chaque nom de ressource de l'application en découle, de sorte que le prochain apply créera un nouveau service, une nouvelle base de données,
  de nouveaux secrets et de nouveaux buckets tout en supprimant les anciens.
- Une version inexistante provoque l'échec de l'étape Cloud Build (aucune image `odoo:<version>` n'est disponible pour démarrer).

#### Rétablir {#revert-1}

```hcl
application_display_name = "Odoo ERP"
application_description  = "Odoo ERP on Cloud Run"
```

Laissez `application_version` sur la valeur avec laquelle le déploiement a été installé (`"20.0"` par défaut).

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner Odoo correctement, maintenir ses actions planifiées en cours d'exécution, supprimer les démarrages à froid (cold starts) et déployer en toute sécurité grâce au découpage du trafic.

**Vous allez :** augmenter le CPU et la mémoire · passer à un CPU toujours alloué et à une instance chaude · autoriser une deuxième instance · étiqueter et répartir le trafic entre les révisions · voir quels champs d'exécution (runtime) sont modifiables à chaud.
**Durée :** 30–40 min · **Coût :** oui — `min_instance_count = 1` avec un CPU toujours alloué facture une instance 24h/24 (environ 40 $ US supplémentaires par mois pour 1 vCPU) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | Non | `false` provisionne tout sauf le service Cloud Run |
| `container_image_source` | `custom` | Oui | `custom` compile Odoo à partir du Dockerfile du module ; `prebuilt` déploie `container_image` tel quel |
| `container_image` | `""` | Oui | URI de l'image pour `prebuilt` |
| `enable_image_mirroring` | `true` | Oui | Copier l'image dans Artifact Registry avant le déploiement |
| `cpu_limit` | `1000m` | Oui | vCPU par instance (remplace `container_resources`) |
| `memory_limit` | `2Gi` | Oui | Mémoire par instance (remplace `container_resources`) ; doit rester supérieure à la limite stricte de 1 536 Mo d'Odoo |
| `container_resources` | `null` | Oui | Format objet du CPU/mémoire (`cpu_limit`, `memory_limit`, requêtes optionnelles) |
| `min_instance_count` | `0` | Oui | Instances chaudes (0 = mise à l'échelle à zéro) |
| `max_instance_count` | `1` | Oui | Plafond d'instances ; doit être supérieur ou égal au minimum |
| `cpu_always_allocated` | `false` | Oui | `true` = CPU alloué lorsqu'une instance est active (facturation basée sur l'instance) |
| `container_port` | `8069` | Oui | Port sur lequel Odoo écoute — laisser à 8069 |
| `container_protocol` | `http1` | Oui | `http1` ou `h2c` |
| `execution_environment` | `gen2` | Oui | Doit rester `gen2` (NFS et GCS Fuse l'exigent ; le plan rejette `gen1` avec NFS) |
| `timeout_seconds` | `300` | Oui | Délai d'attente (timeout) par requête (0–3600) |
| `enable_cloudsql_volume` | `true` | Oui | Monter le socket Cloud SQL ; Odoo s'y connecte |
| `cloudsql_volume_mount_path` | `/cloudsql` | Oui | Fixé à `/cloudsql` par la configuration d'Odoo — ce champ n'a aucun effet ici |
| `traffic_split` | `[]` | Oui | Répartition en pourcentage entre les révisions ; la somme des entrées doit être égale à 100 |
| `service_annotations` | `{}` | Oui | Annotations supplémentaires sur le service |
| `service_labels` | `{}` | Oui | Labels supplémentaires sur le service |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"   # 2 vCPU: faster module installs and reports
memory_limit         = "4Gi"     # headroom above Odoo's 1.5 GiB per-worker hard limit
cpu_always_allocated = true      # Odoo's in-process cron (2 threads) needs CPU between requests
min_instance_count   = 1         # no cold starts; scheduled actions keep running
max_instance_count   = 2         # a second instance during bursts or rollouts
timeout_seconds      = 600       # long reports and imports
service_labels       = { tier = "erp" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place (in-place) du service et à **une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '2'`,
`cpu-throttling: 'false'` (toujours alloué), `timeoutSeconds: 600`, ainsi que votre label et votre annotation. Confirmez ensuite qu'une instance reste chaude : attendez 20 minutes sans trafic et chronométrez une requête — elle devrait répondre en moins d'une seconde au lieu de subir un démarrage à froid.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/web/login"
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

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"` ; chaque tag obtient sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une entrée de révision sans `revision`, font échouer le plan.
- **CPU basé sur les requêtes avec une instance chaude.** Définissez `cpu_always_allocated = false` mais conservez `min_instance_count = 1` : l'instance reste active, mais le CPU est bridé entre les requêtes, ce qui ralentit ou bloque les actions planifiées d'Odoo (récupération de courriels, factures récurrentes). Vérifiez **Paramètres → Technique → Actions planifiées** (*Settings → Technical → Scheduled Actions*) pour consulter la date de dernière exécution (*Last run*) de chaque action.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan (plan-time).

#### Points de vigilance {#watch-out-for-2}

- `memory_limit` en dessous de 2 Gio empêche la propre `limit_memory_hard` (1536 Mo) d'Odoo de s'exécuter avant que Cloud Run ne tue le conteneur ; maintenez l'invariant `soft < hard < container cap`.
- `container_port` doit rester à 8069 — Odoo est configuré pour écouter sur ce port.
- `execution_environment = "gen1"` est refusé lors du plan lorsque NFS est activé.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité du lab 14 ; revenir à 0 supprime le test de disponibilité.
- Avant d'augmenter `max_instance_count` au-delà de 1, lisez le lab 21 et prenez une décision concernant Redis ; les recommandations du module associent plusieurs instances à Redis.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "1000m"
memory_limit         = "2Gi"
cpu_always_allocated = false
min_instance_count   = 0
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Le retour arrière crée une révision supplémentaire et arrête la facturation continue (always-on).

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` d'Odoo et exiger une connexion Google avant quiconque ne puisse voir la page de connexion d'Odoo.

**Vous allez :** restreindre l'ingress et observer le code 404 spécifique · choisir un mode d'egress · lire (ou appliquer) l'IAP et voir les garde-fous au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `all` | Oui | `all`, `internal` ou `internal-and-cloud-load-balancing` (crée également un équilibreur de charge — voir le lab 10) |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Oui | Acheminer uniquement le trafic RFC 1918 via le VPC (`PRIVATE_RANGES_ONLY`) ou tout le trafic (`ALL_TRAFFIC`, via Cloud NAT) |
| `enable_iap` | `false` | Non | IAP natif de Cloud Run : connexion Google en amont du service |
| `iap_authorized_users` | `[]` | Oui | `user:` / `serviceAccount:` membres autorisés via l'IAP |
| `iap_authorized_groups` | `[]` | Oui | `group:` membres autorisés via l'IAP |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe requise) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Aucune modification de base de données ou de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/web/login" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/web/login` renvoie le code 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/web/login"` renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion d'Odoo. `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique que le service agent IAP endosse le rôle d'invoker et qu'il n'y a pas de `allUsers`.
- **Garde-fous, sans marque :** configurez `enable_iap = true` sans aucun utilisateur ou dans un projet sans écran de consentement. Le plan échoue avant que quoi que ce soit ne soit modifié. C'est intentionnel : activer l'IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Odoo joignable par personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants d'Odoo (SMTP, fournisseurs de paiement) via Cloud NAT. Vérifiez que le service renvoie toujours le code 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ; la page `Error 404 (Not Found)!!1` de Google = permission d'invoker manquante ; la page 404 propre à Odoo = mauvais chemin.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec `enable_cdn` du lab 10.
- L'IAP ajoute une authentification en amont d'Odoo ; Odoo exige toujours sa propre connexion par la suite.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

Désactiver l'IAP restaure la liaison d'invoker public.

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre des configurations et des identifiants à Odoo en toute sécurité, et voir le module empêcher les valeurs apparentées à des identifiants d'apparaître en texte clair.

**Vous allez :** ajouter des variables d'environnement en texte clair · référencer un secret Secret Manager existant · observer la conversion automatique d'une variable nommée comme un identifiant en secret.
**Temps :** 20 min · **Coût :** négligeable (un ou deux secrets) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair sur le service (fusionnées par-dessus celles du module) |
| `secret_environment_variables` | `{}` | Oui | Nom de variable d'environnement → nom de secret Secret Manager, résolu au démarrage de l'instance |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace les éléments `environment_variables` non vides dont le NOM ressemble à un identifiant (`*PASSWORD`, `*SECRET`, `*TOKEN`, `*API_KEY`, ...) vers Secret Manager et les injecte en tant que références de secret. Masqué dans les projets gérés par RAD |
| `secret_rotation_period` | `2592000s` | Oui | Période de notification de rotation pour les secrets du module ; pilote la rotation automatique du Lab 12 |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création/mise à jour de secrets avant les étapes dépendantes |
| `explicit_secret_values` | `{}` | Oui | Clés de `secret_environment_variables` dont les secrets sont créés lors du même apply, de sorte que la vérification d'existence au moment du plan est ignorée pour eux. Cela n'écrit pas soi-même de valeurs dans Secret Manager |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que vous allez référencer (épinglé à votre région, ce qu'exigent les projets gérés par RAD) :

```bash
printf 'lab-secret-value' | gcloud secrets create odoo-lab-marker --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  TZ                = "UTC"
  ODOO_LAB_MARKER   = "group-6"
  SMTP_PASSWORD     = "not-a-real-password"   # credential-named: will be moved to Secret Manager
}
secret_environment_variables            = { ODOO_LAB_SECRET = "odoo-lab-marker" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Attendez-vous à un nouveau secret (pour `SMTP_PASSWORD`), à des attributions IAM sur les secrets et à une nouvelle révision.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (TZ|ODOO_LAB_MARKER|ODOO_LAB_SECRET|SMTP_PASSWORD)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-smtp-password"
```

Attendu : `TZ` et `ODOO_LAB_MARKER` comportent des lignes `value:` en clair ; `ODOO_LAB_SECRET` et `SMTP_PASSWORD` comportent des blocs `secretKeyRef` (pas de texte en clair) ; un secret nommé `secret-$SERVICE-env-smtp-password-...` existe.

#### Pour aller plus loin {#explore-further-4}

- Définissez `protect_sensitive_environment_variables = false` et ré-appliquez : `SMTP_PASSWORD` apparaît désormais en texte clair pour toute personne ayant un accès en lecture au service — c'est la raison pour laquelle la valeur par défaut est `true`.
- Référencez un secret qui n'existe pas : le plan affiche un avertissement le mentionnant (il ne provoque pas d'échec), puis la révision échoue au démarrage car le secret ne peut pas être résolu.
- **Courrier sortant.** Le serveur de messagerie sortant d'Odoo est configuré dans l'interface utilisateur (**Settings → Technical → Outgoing Mail Servers** [Paramètres → Technique → Serveurs de messagerie sortante]) ; conservez le mot de passe lui-même dans Secret Manager plutôt que dans des variables d'environnement en clair.

#### Points de vigilance {#watch-out-for-4}

- Les secrets sont lus au démarrage d'une instance. L'ajout d'une nouvelle version d'un secret référencé n'est pris en compte par Odoo qu'au cours de la révision suivante ou lors d'un redémarrage de l'instance.
- Dans un projet géré par RAD, les secrets doivent être épinglés à la région de déploiement ; un secret avec une réplication automatique (globale) est refusé par la politique de localisation.

#### Rétablir {#revert-4}

```hcl
environment_variables                   = {}
secret_environment_variables            = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

Supprimez ensuite le secret que vous avez créé : `gcloud secrets delete odoo-lab-marker --project="$PROJECT" --quiet`.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes qui capturent à la fois la base de données d'Odoo et son filestore, en exécuter une à la demande et savoir en restaurer une.

**Vous allez :** modifier le planning et la rétention · déclencher une sauvegarde immédiate et inspecter l'archive · voir comment fonctionne une restauration.
**Temps :** 20 à 30 min · **Coût :** faible (stockage des sauvegardes) · **Prérequis / configuration externe :** aucun. Une restauration (étape 4) nécessite un second déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `0 2 * * *` | Oui | Expression Cron (UTC) pour le job `$SERVICE-db-export` ; vide désactive les sauvegardes planifiées |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives : une fois qu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes et conserve les trois plus récentes |
| `enable_backup_import` | `false` | Non | Exécute le job `$SERVICE-backup-import` pendant l'apply, en restaurant `backup_file` dans une base de données **vide**. Il refuse une base de données contenant déjà des tables |
| `backup_source` | `gcs` | Non | `gcs` (le compartiment de sauvegarde du déploiement) ou `gdrive` (un ID de fichier Drive) |
| `backup_file` | `backup.sql` | Non | Nom de fichier brut dans le compartiment de sauvegarde ou ID de fichier Drive |
| `backup_format` | `sql` | Oui | `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip` ou `auto` (`auto` non autorisé avec `gdrive`) |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 3 * * *"   # 03:30 UTC daily
backup_retention_days = 14             # raise to 90+ for financial records
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Met à jour sur place le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde ; environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,timeZone)"                      # expect 30 3 * * *  UTC
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
# backup_retention_days = 14 is applied by the backup job at its next run, not by this rule

# Run a backup now and inspect the result
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"
```

L'archive contient `database.sql` et une copie `nfs_files/` du partage NFS, c'est-à-dire le filestore d'Odoo — les deux moitiés dont vous avez besoin pour restaurer Odoo. `odoo.conf` est omis car il contient des mots de passe : Odoo le recrée à son démarrage. Les lignes que vous y avez ajoutées manuellement ne figurent pas dans la sauvegarde.

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde effectuée par ce module contient la base de données **et** le filestore. Le job de sauvegarde copie également les fichiers des compartiments, tels que le compartiment des extensions (addons), dans le dossier `files/` du compartiment de sauvegarde. Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site qui contient déjà des données, l'importation s'arrête et ne modifie rien. Restaurez donc dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un second déploiement avec **un autre `application_name`**, le `application_version` de l'ancien site et `deploy_application = false`. Cela crée la base de données vide et le compartiment de sauvegarde, mais ne démarre pas Odoo.
3. Copiez le fichier d'un compartiment à l'autre. `<NEW_SERVICE>` est le nom de service du nouveau déploiement :

   ```bash
   gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"
   gcloud storage rsync -r "gs://gcs-$SERVICE-backups/files" "gs://gcs-<NEW_SERVICE>-backups/files"   # the files from the buckets; leave this out if there is no folder files/
   ```

4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-backup-import` restaure la sauvegarde avant qu'Odoo ne démarre :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l'**ancien** site et ouvrez un enregistrement comportant une pièce jointe. Les mots de passe de l'ancien site s'appliquent, de même que celui de l'administrateur ; le mot de passe du secret du nouveau site ne s'applique pas.
6. Définissez `enable_backup_import = false` et mettez à jour une nouvelle fois. Les données restaurées sont conservées.

Odoo conserve ses fichiers dans un dossier nommé d'après la base de données, et la base de données du nouveau site porte un autre nom. Le job de configuration du nouveau site associe les fichiers restaurés au bon dossier.

*Une sauvegarde a été restaurée dans un nouveau déploiement : un fichier téléchargé est revenu à l'identique.*

#### Pour aller plus loin {#explore-further-5}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et listez son contenu (`tar tzf <file>`) : `database.sql`, ainsi que le disque partagé contenant le filestore sous `nfs_files/`.
- Importation depuis Google Drive : `backup_source = "gdrive"`, `backup_file` = l'ID de fichier Drive, et un format de `sql`, `tar` ou `zip`.

#### Points de vigilance {#watch-out-for-5}

- Une importation ne remplace jamais les données d'un site en cours d'exécution : elle s'arrête avec le message *"already has … tables, so the backup was not restored"* (contient déjà des tables, la sauvegarde n'a donc pas été restaurée), et la mise à jour échoue. Définissez `enable_backup_import = false` et mettez à jour à nouveau.
- Un compartiment de sauvegarde réside au sein du déploiement et est supprimé avec celui-ci ; copiez tout ce que vous souhaitez conserver ailleurs avant la tâche 6.
- Si une importation échoue avec `password authentication failed`, le mot de passe de la base de données et le secret ont divergé (voir le Lab 12) ; une ligne `pg_hba ... no encryption` en dessous correspond à la nouvelle tentative sans SSL de psql, et non à un problème TLS.

#### Rétablir {#revert-5}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 8 — CI/CD et Binary Authorization (Groupe 8) {#lab-8--cicd--binary-authorization-group-8}

> **Objectif :** exiger des images signées pour Odoo et comprendre comment brancher le push-to-deploy et
> la promotion par environnements.

**Vous allez :** activer Binary Authorization et l'observer sur le service · parcourir les paramètres du
trigger GitHub et du pipeline Cloud Deploy.
**Durée :** 15 min (Binary Authorization) ; +30 min avec un dépôt GitHub · **Coût :** faible
(clé de signature KMS) · **Prérequis / configuration externe :** le CI/CD nécessite un dépôt GitHub ainsi
qu'un jeton d'accès personnel (personal access token) ou un identifiant d'installation de l'application
GitHub Cloud Build.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Cloud Build trigger : build et déploiement au push |
| `github_repository_url` | `""` | Yes | URL HTTPS du dépôt (requise avec le trigger) |
| `github_token` | `""` | Yes | Jeton d'accès personnel (sensible) ; ou utilisez l'installation de l'application |
| `github_app_installation_id` | `""` | Yes | Identifiant d'installation de l'application GitHub Cloud Build |
| `cicd_trigger_config` | `{ branch_pattern = "^main$" }` | Yes | Filtres de branches/fichiers, nom du trigger, substitutions |
| `enable_cloud_deploy` | `false` | **No** | Achemine les releases via un pipeline Cloud Deploy (nécessite le trigger) |
| `cloud_deploy_stages` | dev → staging → prod (approbation prod) | **No** | Paliers de promotion ; chacun dispose de son propre service. Supprimer un palier de la liste supprime la base de données et les buckets associés. |
| `enable_binary_authorization` | `false` | No | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien par défaut : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique l'exige. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_binary_authorization = true
enable_cicd_trigger         = false   # set true only with a repository and credential
enable_cloud_deploy         = false
```

#### Étape 2 — Appliquer {#step-2--apply-6}

Prévoyez environ 10 nouvelles ressources (clé de signature et IAM pour l'attestation Cloud Build) et une
nouvelle révision. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -i "binary-authorization"            # expect run.googleapis.com/binary-authorization: default
gcloud container binauthz policy export --project="$PROJECT" | grep -i evaluationMode
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/web/login"   # still 200
```

La politique du projet reste sur son mode d'évaluation configuré (`ALWAYS_ALLOW` sauf si Services_GCP
en a décidé autrement), de sorte que le service continue de répondre pendant que le crochet
d'application est en place.

#### Pour aller plus loin {#explore-further-6}

- **CI/CD (configuration externe).** Avec un dépôt contenant le contexte de build d'Odoo :

  ```hcl
  enable_cicd_trigger   = true
  github_repository_url = "https://github.com/<you>/<odoo-repo>"
  github_token          = "<token>"            # or github_app_installation_id = "<id>"
  cicd_trigger_config   = { branch_pattern = "^main$", included_files = ["addons/**"] }
  ```

  Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit
  et observez `gcloud builds list` produire un build et une nouvelle révision.
- **Cloud Deploy** (`enable_cloud_deploy = true`, nécessite le trigger) crée
  les services `$SERVICE-dev`, `-staging` et `-prod`, chacun avec sa propre base de données ; promouvez avec
  `gcloud deploy releases promote`. Activer cette option sans le trigger fera échouer le plan.

#### Points de vigilance {#watch-out-for-6}

- `enable_binary_authorization` n'est pas update-safe ; le basculer recrée la révision.
- Un jeton GitHub est stocké dans Secret Manager ; préférez l'installation de l'application pour les dépôts d'organisation.

#### Rétablir {#revert-6}

```hcl
enable_binary_authorization = false
enable_cicd_trigger         = false
enable_cloud_deploy         = false
github_token                = ""
```

---

### Lab 9 — Scripts SQL personnalisés (Groupe 9) {#lab-9--custom-sql-scripts-group-9}

> **Objectif :** exécuter vos propres scripts SQL sur la base de données d'Odoo de manière contrôlée et
> ordonnée lors d'un déploiement.

**You will:** placer deux scripts interdépendants dans un bucket · les exécuter en tant qu'utilisateur applicatif
ou root · confirmer qu'ils se sont exécutés dans l'ordre lexicographique.
**Durée :** 20 min · **Coût :** négligeable · **Prérequis :** un bucket que vous créez (ci-dessous).

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | No | Exécuter chaque `.sql` sous le chemin, par ordre lexicographique, via `$SERVICE-custom-sql` |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket (pas de `gs://`) ; requis lorsque activé |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe dans le bucket ; requis lorsque activé (un chemin vide ne trouverait rien) |
| `custom_sql_scripts_use_root` | `false` | Yes | S'exécuter en tant qu'utilisateur root de l'instance au lieu de l'utilisateur applicatif |

#### Étape 1 — Configurer {#step-1--configure-7}

Placez les scripts (le second dépend du premier, un mauvais ordre provoquera une erreur explicite) :

```bash
BUCKET="odoo-lab-sql-$PROJECT"
gcloud storage buckets create "gs://$BUCKET" --project="$PROJECT" --location="$REGION" --uniform-bucket-level-access
cat > 01-create.sql <<'EOF'
CREATE TABLE IF NOT EXISTS lab_sql_order (id serial PRIMARY KEY, note text, at timestamptz DEFAULT now());
EOF
cat > 02-insert.sql <<'EOF'
INSERT INTO lab_sql_order (note) VALUES ('custom SQL ran after 01-create');
EOF
gcloud storage cp 01-create.sql 02-insert.sql "gs://$BUCKET/sql/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "odoo-lab-sql-<your-project-id>"
custom_sql_scripts_path     = "sql"
custom_sql_scripts_use_root = false   # the app user owns Odoo's database, which is enough here
```

#### Étape 2 — Appliquer {#step-2--apply-7}

Crée le job `$SERVICE-custom-sql` (ainsi que, avec un compte de service dédié issu du Lab 2, un droit de
lecture sur votre bucket), puis l'exécute. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" --limit=1
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=50 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT"
```

Attendu : `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` et `02-insert.sql` →
`INSERT 0 1`. Pour lire la ligne vous-même, connectez-vous comme à la tâche 3, étape 5 et exécutez
`SELECT * FROM lab_sql_order;`.

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-fail.sql` avec une erreur de syntaxe et relancez le apply : le job échoue et le apply le signale.
- Définissez `custom_sql_scripts_use_root = true` pour les instructions nécessitant des privilèges élevés (extensions,
  rôles). Préférez l'utilisateur applicatif dans les autres cas.

#### Points de vigilance {#watch-out-for-7}

- Ne créez jamais de tables qui entrent en collision avec celles d'Odoo (`res_*`, `ir_*`, ...). Odoo gère son
  propre schéma ; utilisez du SQL personnalisé pour des vues de reporting ou des corrections de données maîtrisées.
- Le bucket vous appartient ; il n'est pas supprimé lors du nettoyage (teardown) du module.

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts   = false
custom_sql_scripts_bucket   = ""
custom_sql_scripts_path     = ""
custom_sql_scripts_use_root = false
```

Supprimez la table si vous le souhaitez (`DROP TABLE lab_sql_order;`) puis supprimez le bucket :
`gcloud storage rm -r "gs://$BUCKET"`.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Odoo derrière un équilibreur de charge HTTPS global doté d'un pare-feu applicatif web (WAF),
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · joindre
Odoo sur un nom d'hôte `nip.io` automatique · prouver que les sondes XSS et par injection SQL sont bloquées · activer
le CDN.
**Durée :** 30–45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de
transfert globale, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis /
configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_cloud_armor` | `false` | No | Crée la politique WAF et un équilibreur de charge HTTPS global (NEG sans serveur → service) et configure le trafic entrant sur `internal-and-cloud-load-balancing` |
| `admin_ip_ranges` | `[]` | Yes | CIDRs autorisés par une règle d'autorisation haute priorité dans la politique |
| `application_domains` | `[]` | Yes | Noms d'hôtes pour les certificats gérés par Google ; vide = `<ip-dashed>.nip.io` automatique |
| `enable_cdn` | `false` | Yes | Cloud CDN sur le backend ; nécessite `enable_cloud_armor = true` |
| `max_images_to_retain` | `7` | Yes | Protection du nombre d'images pour un registre intégré |
| `delete_untagged_images` | `true` | Yes | Nettoyage des images sans tag pour un registre intégré |
| `image_retention_days` | `30` | Yes | Nettoyage basé sur l'âge pour un registre intégré |

Les trois paramètres de rétention d'images n'agissent que sur un registre créé directement par ce déploiement.
Dans un projet avec Services_GCP, l'Artifact Registry partagé et sa politique de nettoyage appartiennent à
Services_GCP, ces valeurs sont donc acceptées mais sans effet.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Prévoyez environ 15 à 17 nouvelles ressources (politique de sécurité, NEG, service de backend, mappage d'URL, IP
globale, certificat, proxy HTTPS, règles de transfert) et une modification du trafic entrant sur le service. Le apply
prend 5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes de plus.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Odoo through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/web/login"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/web/login?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/web/login?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/web/login"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un bannissement basé sur
le taux, et les deux URLs de sonde retournent **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `odoo.<your-domain>` pointant vers `LB_IP`,
  puis définissez `application_domains = ["odoo.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le HTTP sur le port 80 redirige vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/web/login" | grep -i location`.
- Vérifiez les hits du CDN avec `curl -sI "https://$LB_HOST/web/static/img/favicon.ico" | grep -i -E "age|cache"`
  sur des requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour observer la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles du WAF mettent environ 5 à 10 minutes à se propager** après le apply ; les sondes peuvent retourner 200
  d'ici là. Patientez avant de conclure que la politique ne fonctionne pas.
- Odoo s'exécute avec `proxy_mode = True`, il construit donc ses liens à partir de l'hôte transmis — connectez-vous
  via le nom d'hôte de l'équilibreur de charge, et non via l'URL `run.app` fermée, une fois que Cloud Armor est actif.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est activé.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière supprime l'équilibreur de charge, la politique, le certificat et l'IP, et remet le trafic entrant
sur votre valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter des buckets et des points de montage GCS Fuse sans perturber le montage des addons d'Odoo, et prouver que le filestore d'Odoo est persistant.

**Vous allez :** ajouter un bucket et ajuster le bucket `addons` · ajouter un second point de montage GCS Fuse · effectuer une opération écriture-redémarrage-lecture sur le filestore.
**Temps :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test du groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | Non | Crée les buckets (`addons` du module plus `storage_buckets`) |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Non | Vos buckets, nommés `gcs-$SERVICE-<suffix>` ; fusionnés avec le bucket `addons` du module par suffixe (le vôtre l'emporte). **La suppression d'une entrée supprime ce bucket** |
| `enable_nfs` | `true` | Non | Monte le partage NFS distant — le filestore d'Odoo, les sessions et `odoo.conf` y résident ; conservez-le activé |
| `nfs_mount_path` | `/mnt` | **Non** | Point de montage ; la configuration d'Odoo attend `/mnt` — ne le modifiez pas |
| `nfs_instance_name` | `""` | **Non** | Utilise une VM NFS spécifique au lieu de la découverte |
| `nfs_instance_base_name` | `app-nfs` | Oui | Nom de base pour une VM NFS intégrée (déploiements autonomes uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est découvert ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **Non** | Points de montage GCS Fuse. Vos entrées sont ajoutées au propre montage `addons` du module sur `/mnt/extra-addons` ; seule une entrée nommée `addons` le remplace, n'utilisez donc pas ce nom |
| `manage_storage_kms_iam` | `false` | Non | Crée une clé CMEK de stockage et chiffre les buckets avec celle-ci |
| `enable_artifact_registry_cmek` | `false` | Non | Crée une clé CMEK pour Artifact Registry |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "addons", versioning_enabled = true },      # override the module's addons bucket
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the extra mount
]
gcs_volumes = [
  # A new mount; bucket_name empty = derived from storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media`, active le versionnement pour `addons` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-addons at /mnt/extra-addons, gcs-$SERVICE-media at /mnt/gcs-media,
# the NFS volume at /mnt, and /cloudsql
```

**Opération écriture-redémarrage-lecture sur le filestore.** Dans Odoo, ouvrez **Contacts**, créez un contact et joignez un petit fichier dans le fil de discussion (chatter). Forcez ensuite une nouvelle révision et relisez-le :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Rechargez le contact et téléchargez la pièce jointe : elle doit toujours s'ouvrir. Les pièces jointes résident dans `/mnt/filestore` sur NFS, et non dans le conteneur, ce qui leur permet de survivre aux révisions et à la mise à l'échelle à zéro (scale-to-zero). (La **Mise à jour** suivante supprime à nouveau la variable `LAB_RESTART`, ce qui est sans conséquence.)

#### Pour aller plus loin {#explore-further-9}

- Importez un module Odoo personnalisé dans le bucket d'addons (`gcloud storage cp -r my_module "gs://gcs-$SERVICE-addons/"`), redémarrez comme ci-dessus, puis activez le mode développeur dans Odoo et allez dans **Applications → Mettre à jour la liste des applications** — il apparaît car `/mnt/extra-addons` se trouve sur le chemin des addons d'Odoo.
- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- Ne nommez pas une entrée `gcs_volumes` `addons` : cela remplacerait le montage `/mnt/extra-addons` du module. Avec un autre chemin, les modules personnalisés disparaîtraient d'Odoo.
- La suppression d'une entrée de `storage_buckets` (y compris la valeur par défaut `data`) supprime ce bucket et son contenu (`force_destroy` est défini sur true par défaut).
- Ne désactivez pas `enable_nfs` et ne déplacez pas `nfs_mount_path` : le script de démarrage écrit `odoo.conf` et le filestore sous `/mnt`, et sans ce partage, chaque pièce jointe est perdue lors d'un redémarrage.

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` et rétablit le montage des addons à sa valeur par défaut du module (le versionnement sur `addons` est désactivé).

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** faire pivoter automatiquement le mot de données d'Odoo et confirmer qu'une rotation atteint Odoo sans interruption de service.

**Vous allez :** activer le mécanisme de rotation · déclencher une rotation à la demande · déployer une nouvelle révision et confirmer qu'Odoo met à jour sa configuration · comprendre quels champs de base de données sont figés.
**Temps :** 25-30 min · **Coût :** négligeable (un répartiteur avec mise à l'échelle à zéro et un job) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `database_type` | `POSTGRES_15` | **Non** | Fixé pour Odoo : la configuration d'Odoo épingle PostgreSQL, ce champ ne change donc pas le moteur (il alimente uniquement les vérifications au moment de la planification). Odoo ne peut pas tourner sur MySQL |
| `application_database_name` | `odoo` | Oui | Conservé pour des raisons de compatibilité et inerte : le nom réel de la base de données est dérivé de `$SERVICE` |
| `application_database_user` | `odoo` | Oui | Conservé pour des raisons de compatibilité et inerte : le nom d'utilisateur réel est dérivé de `$SERVICE` |
| `database_password_length` | `32` | Non | Longueur du mot de passe généré (16 à 64). Le modifier sur un déploiement en cours remplace le mot de passe |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job de rotation (`$SERVICE-pw-rotator`) et un répartiteur, déclenché sur `secret_rotation_period` (Lab 6) |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes pendant lesquelles le rotateur patiente après l'écriture de la nouvelle version avant de désactiver l'ancienne |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
# secret_rotation_period (Group 6) stays "2592000s" = every 30 days
```

#### Étape 2 — Appliquer {#step-2--apply-10}

Environ 15 à 20 nouvelles ressources : le job de rotation et son compte de service, un service répartiteur avec mise à l'échelle à zéro (`$SERVICE-rot-dispatch`), un déclencheur Eventarc et le câblage Pub/Sub. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run jobs describe "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --format="value(name)"
DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" --filter="name~$SERVICE$" | head -1)
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT"        # note the current version

# Rotate now instead of waiting 30 days
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT"        # a new ENABLED version; the old one DISABLED
```

Le rotateur modifie le mot de passe Cloud SQL et écrit une nouvelle version de secret ; il ne redémarre pas Odoo. Une instance en cours d'exécution conserve le mot de passe avec lequel elle a démarré, démarrez donc une nouvelle révision et vérifiez qu'Odoo a bien pris en compte `odoo.conf` à partir du nouveau secret :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
  | grep -E "Reconciled database connection settings|password authentication failed"
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/web/login"     # expect 200
```

Attendu : `Reconciled database connection settings in /mnt/odoo.conf.` et aucune ligne `password authentication failed`.

#### Pour aller plus loin {#explore-further-10}

- Consultez les journaux du rotateur pour suivre ses étapes numérotées (recherche de la version actuelle → génération → mise à jour de Cloud SQL → écriture du secret → attente → désactivation de l'ancienne) :
  `gcloud logging read "resource.labels.job_name=\"$SERVICE-pw-rotator\"" --project="$PROJECT" --limit=30 --format="value(textPayload)"`.
- Confirmez que `application_database_name` est inerte : la base de données utilisée par Odoo est `gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" | grep -i odoo`, nommée d'après `$SERVICE` quel que soit ce champ.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` n'est pas update-safe.** Sa modification écrit un nouveau mot de passe et détruit l'ancienne version du secret, tandis que la base de données conserve l'ancien. Réexécutez `gcloud run jobs execute "$SERVICE-db-init" ... --wait`, qui définit le mot de passe du rôle à partir du secret, puis déployez une nouvelle révision (comme ci-dessus).
- Après chaque rotation, déployez une nouvelle révision (ou laissez la mise à l'échelle à zéro remplacer l'instance) avant que les connexions de l'ancienne version ne soient à nouveau nécessaires.
- Ne définissez jamais `database_type` sur MySQL ou `NONE` pour Odoo.

#### Rétablir {#revert-10}

```hcl
enable_auto_password_rotation  = false
rotation_propagation_delay_sec = 90
```

Les ressources de rotation sont supprimées ; le mot de passe actuel reste inchangé.

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajoutez vos propres jobs uniques et récurrents autour d'Odoo tout en conservant les
> `nfs-init` et `db-init` propres au module.

**Vous allez :** enchaîner un job après les init jobs propres au module · ajouter un job nocturne qui
indique la taille du filestore · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs uniques (`$SERVICE-<name>`). Ils sont ajoutés aux `nfs-init` et `db-init` du module ; un job portant l'un de ces noms le remplace |
| `cron_jobs` | `[]` | Oui | Jobs récurrents : un Cloud Run job `$SERVICE-<name>` déclenché par Cloud Scheduler `$SERVICE-<name>-trigger` (UTC) |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # your job, chained after the module's db-init
    name = "lab-marker", description = "Write a marker to the NFS share"
    image = "alpine:3.19", mount_nfs = true, depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["date -u > /mnt/lab-marker.txt && echo 'lab init job ran' && cat /mnt/lab-marker.txt"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "filestore-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /mnt/filestore && ls /mnt/filestore"]
  mount_nfs = true, cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-filestore-size` ainsi que le déclencheur du planificateur, et exécute la
chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in nfs-init db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-filestore-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-filestore-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-filestore-size\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # the filestore size
```

Attendu : chaque init job a réussi dans l'ordre de la chaîne (`lab-marker` se termine après `db-init`), le
planificateur est `ENABLED` avec votre cron, et l'exécution manuelle journalise la taille du filestore.

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et relâchez un apply : le job du planificateur devient `PAUSED`.
- Ajoutez `secret_env_vars` à un job pour lui attribuer un secret, comme le fait `db-init`.

#### Points de vigilance {#watch-out-for-11}

- Ne nommez pas l'un de vos jobs `nfs-init` ou `db-init` : cela remplacerait le job du module, et un
  déploiement à neuf se retrouverait alors avec des droits NFS incorrects ou sans rôle de base de données.
- `script_path`, si vous l'utilisez, est relatif au répertoire du module.
- Les init jobs contournent le point d'entrée du conteneur Odoo ; ce sont des conteneurs simples dotés de votre commande.
- Les Cloud Run Jobs nécessitent au moins 1 vCPU / 512 Mio ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés ; les propres jobs du module ne sont pas affectés. Supprimez le marqueur si vous
le souhaitez en l'ajoutant à une exécution cron ultérieure, ou laissez-le — il ne pèse que quelques octets.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajustez les sondes d'Odoo à son temps de démarrage, obtenez un test de disponibilité qui vous envoie des alertes, et ajoutez
> votre propre alerte sur métrique.

**Vous allez :** inspecter et ajuster les sondes en direct · créer un test de disponibilité sur `/web/health` ·
ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | TCP, pas de délai, période 5 s, 60 échecs | Oui | Sonde de démarrage en direct sur le port 8069 |
| `liveness_probe` | HTTP `/web/health`, délai 120 s, période 120 s, délai d'expiration 60 s, 3 échecs | Oui | Sonde de vivacité en direct |
| `startup_probe_config` | HTTP `/web/health`, délai 180 s | Oui | Non utilisé par ce module — la configuration d'Odoo utilise `startup_probe` |
| `health_check_config` | HTTP `/web/health`, délai 30 s | Oui | Non utilisé par ce module — la configuration d'Odoo utilise `liveness_probe` |
| `uptime_check_config` | `{ enabled = false, path = "/" }` | Non | Test de disponibilité Cloud Monitoring (créé uniquement lorsque le déploiement `min_instance_count >= 1`) |
| `alert_policies` | `[]` | Oui | Alertes sur métriques personnalisées envoyées à `support_users` |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/web/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "odoo-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/web/health"
  initial_delay_seconds = 120, timeout_seconds = 60, period_seconds = 60, failure_threshold = 3
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) ainsi que votre politique d'alerte,
et déploie une nouvelle révision pour la modification de la sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de vivacité indique `periodSeconds: 60` ; un test de disponibilité
`$SERVICE-uptime-check` sur `/web/health` par rapport à l'hôte du service (ou au nom d'hôte du
répartiteur de charge si le Lab 10 est appliqué) ; une politique `$SERVICE-odoo-request-volume`. Dans la console,
**Monitoring → Uptime checks** montre que le test réussit depuis plusieurs régions en quelques minutes.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et relâchez un apply : le test de disponibilité est supprimé. C'est délibéré — un
  test ciblant un service passant à zéro indique soit qu'il est arrêté pendant son sommeil, soit qu'il reste chaud
  et est facturé silencieusement comme étant toujours actif.
- Modifiez `startup_probe_config` et constatez qu'aucun changement n'intervient sur la révision — confirmant ainsi quels champs
  sont modifiables à chaud.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : l'interface front-end de Cloud Run répond elle-même à ce chemin, de sorte
- qu'un test externe échouerait indéfiniment alors que le service est sain.
- Ne basculez pas la sonde de démarrage en HTTP avec un délai court : lors du premier démarrage, Odoo installe
  `base` et le HTTP n'est pas fiable pendant plusieurs minutes.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/web/health"
  initial_delay_seconds = 120, timeout_seconds = 60, period_seconds = 120, failure_threshold = 3
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** fournir à Odoo un point de terminaison Redis en utilisant le serveur Redis co-hébergé sur la VM NFS partagée,
> et vérifier précisément ce que le module câble.

**Vous allez :** activer Redis avec l'hôte automatique · confirmer les variables d'environnement et les lignes `odoo.conf`
· comprendre à quel moment un hôte explicite ou une authentification est nécessaire.
**Durée :** 15 min · **Coût :** aucun (Redis s'exécute sur la VM NFS existante) · **Prérequis :** NFS activé
(valeur par défaut).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Non | Injecte les paramètres Redis et écrit `redis_host`/`redis_port` dans `odoo.conf` au démarrage |
| `redis_host` | `""` | Oui | Hhôte explicite ; vide = IP de la VM NFS (qui exécute Redis) |
| `redis_port` | `6379` | Oui | Port Redis |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne requiert pas d'authentification. Pour les déploiements de production utilisant Memorystore avec l'authentification (AUTH) activée, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à cet état. La définition d'une valeur MODIFIE également ce que le socle (Foundation) injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit par conséquent le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_host   = ""      # use the Redis on the shared NFS VM
redis_port   = "6379"
```

#### Étape 2 — Appliquer {#step-2--apply-13}

Mise à jour sur place et nouvelle révision ; environ 2 à 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (ENABLE_REDIS|REDIS_HOST|REDIS_PORT|REDIS_URL|NFS_SERVER_IP)" -A1
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
  | grep -E "Configured Redis|Redis disabled"
```

Attendu : `ENABLE_REDIS` vaut `true` ; `REDIS_HOST` correspond à l'IP interne de la VM NFS (par exemple
`10.0.0.2`) ; `REDIS_URL` détient l'adresse (sous forme de référence de secret, avec `RAD_REDIS_PASSWORD`,
`RAD_REDIS_USERNAME` et `RAD_REDIS_AUTH_REQUIRED`, lorsque le Redis du locataire possède un mot de passe) ; et le journal de démarrage indique
`Configured Redis: host=<ip> port=6379`.

#### Pour aller plus loin {#explore-further-13}

- **Ce qui le lit.** Odoo Community standard conserve ses sessions dans son répertoire de données — ici
  `/mnt/filestore/sessions` sur le partage NFS partagé, que chaque instance voit déjà. Les
  lignes `redis_host`/`redis_port` dans `odoo.conf` ne prennent effet que pour un module complémentaire (addon) qui lit ces
  clés (l'image intègre le client Python `redis` à cet effet). Le module n'écrit pas de mot de passe Redis
  dans `odoo.conf` ; lorsque le Redis du locataire en demande un, un tel addon doit le récupérer depuis
  `RAD_REDIS_PASSWORD`. Décidez d'utiliser Redis pour vos
  addons, et non comme un prérequis pour le partage.
- Pointez `redis_host` vers une instance Memorystore dans le même VPC et confirmez que la variable d'environnement et le
  journal de démarrage suivent cette configuration.
- Définissez `redis_auth` et comparez la liste des variables d'environnement : `REDIS_URL` disparaît et `REDIS_AUTH` apparaît en tant
  que référence de secret.

#### Points de vigilance {#watch-out-for-13}

- `enable_redis = true` avec un `redis_host` vide nécessite NFS (activé ou détectable) ; dans le cas contraire, le
  plan échoue, car la VM NFS constitue l'hôte Redis de secours.
- Si vous utilisez Filestore à la place de la VM NFS, il n'y a pas de Redis co-hébergé — définissez explicitement `redis_host`.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_host   = ""
redis_auth   = ""
```

Au démarrage suivant, le script de démarrage supprime les lignes `redis_*` obsolètes de `odoo.conf` et consigne
`Redis disabled`.

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** enregistrer chaque lecture et écriture de données sur les API du projet, et voir comment le module signale un périmètre VPC Service Controls qu'il a pu ou n'a pas pu créer.

**Ce que vous allez faire :** activer les journaux d'audit détaillés et les retrouver · demander un périmètre en mode simulation (dry-run) et lire le résultat honnête du module.
**Durée :** 15–20 min · **Coût :** oui — les journaux d'audit DATA_READ/DATA_WRITE augmentent le volume de logs ·
**Prérequis / configuration externe :** un périmètre VPC-SC nécessite que le projet se trouve dans une **organisation** que vous pouvez administrer ; les projets nichés dans des dossiers nécessitent de configurer `organization_id`. Ces champs sont masqués sur le formulaire dans les projets gérés par RAD.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Créer un niveau d'accès et un périmètre pour ce déploiement |
| `vpc_cidr_ranges` | `[]` | Yes | CIDR pour le niveau d'accès ; vide = découverts à partir du VPC |
| `vpc_sc_dry_run` | `true` | Yes | Journaliser les violations au lieu de les bloquer |
| `organization_id` | `""` | Yes | Nécessaire lorsque le projet se trouve dans un dossier |
| `enable_audit_logging` | `false` | No | Journaux d'audit DATA_READ, DATA_WRITE et ADMIN_READ pour tous les services du projet |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true    # try it; see what the module reports
vpc_sc_dry_run       = true    # never start with enforcement
vpc_cidr_ranges      = []
organization_id      = ""      # set it if your project is under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-14}

Ajoute la configuration d'audit du projet et, si l'organisation est joignable, un niveau d'accès et un périmètre en mode simulation (dry-run). Si l'organisation ne peut pas être découverte, l'apply affiche `WARNING: VPC Service Controls skipped — project is nested under a folder` et continue.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
gcloud projects get-iam-policy "$PROJECT" --format=json | jq '.auditConfigs'
# expect allServices with DATA_READ, DATA_WRITE, ADMIN_READ

gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' \
  --project="$PROJECT" --limit=5 --format="value(protoPayload.methodName)"
```

Comparez ensuite les sorties (outputs) du module sur la page de déploiement : `vpc_sc_enabled` vous indique si un périmètre existe réellement (`false` lorsqu'il a été ignoré, même si vous l'aviez demandé), et `audit_logging_enabled` doit être égal à `true`.

#### Pour aller plus loin {#explore-further-14}

- Avec une organisation : listez le périmètre
  (`gcloud access-context-manager perimeters dry-run list --policy=<policy-id>`), utilisez Odoo,
  et recherchez les violations en mode simulation (dry-run) dans Logging avant même de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-14}

- La configuration d'audit est un **singleton à l'échelle du projet** partagé par toutes les applications qui l'activent ; la désactiver ici la désactive pour le projet entier.
- Appliquer un périmètre (`vpc_sc_dry_run = false`) peut bloquer les propres appels de la plateforme ; ne le faites qu'après une période de simulation (dry-run) propre.

#### Rétablir {#revert-14}

```hcl
enable_vpc_sc        = false
vpc_sc_dry_run       = true
enable_audit_logging = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les valeurs d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, pas une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Consultez le Lab 4 pour le choix d'allocation CPU qui permet de maintenir les actions planifiées d'Odoo en cours d'exécution.

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et une nouvelle révision est déployée. Restez au sein de la release qui a créé la base de données (Lab 3).

4. **Gérer les secrets, les sauvegardes et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --format="value(name)" | grep -E "$SERVICE|(admin|master)-password"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/" | tail -5    # latest backups
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" \
     --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are named after the service (hyphens → underscores), e.g. odoodemo1a2b3c4d.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^odoo" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" --filter="name~$SERVICE$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

6. **Redémarrer Odoo proprement** (par exemple après une modification de secret) en démarrant une nouvelle révision :

   ```bash
   gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --update-env-vars=LAB_RESTART="$(date +%s)"
   ```

   À chaque démarrage, le script de démarrage réconcilie `db_host`, `db_port`, `db_user`, `db_password`,
   `db_name` et `admin_passwd` dans `/mnt/odoo.conf` à partir des valeurs injectées ; les autres paramètres de ce fichier persistent sur le partage NFS entre les révisions.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND severity>=WARNING" \
     --project="$PROJECT" --limit=20
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

   Ce que vous verrez : les journaux de requêtes Cloud Run ainsi que les lignes du script de démarrage (`Reconciled
   database connection settings`, `Configured Redis` / `Redis disabled`, `Write access to
   /mnt/filestore verified`, `Starting Odoo server...`). Le fichier `odoo.conf` généré définit
   `logfile = /var/log/odoo/odoo.log`, de sorte que le journal du serveur Odoo lui-même est écrit dans un fichier à l'intérieur du conteneur plutôt que dans Cloud Logging.

2. **Journaux des jobs** — les jobs d'initialisation, de sauvegarde, de SQL personnalisé et de rotation sont journalisés sous `cloud_run_job` :

   ```bash
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name~\"^$SERVICE\"" \
     --project="$PROJECT" --limit=30 --format="table(timestamp,resource.labels.job_name,textPayload)"
   ```

3. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du CPU / de la mémoire. Avec `support_users` configuré (Lab 2), le module crée également des politiques d'alerte CPU, mémoire et 5xx ; avec `min_instance_count >= 1` et `uptime_check_config.enabled` (Lab 14), il crée un **test de disponibilité** — confirmez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer.

- **Révision malsaine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour y trouver les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Premier démarrage lent / santé non-200 :** Odoo installe `base` ; la sonde de santé est de type TCP sur le port 8069 (environ 5 minutes au total) et la sonde de vivacité appelle `/web/health` après 120 s. Attendez que les deux jobs d'initialisation réussissent avant d'espérer que `/web/login` réponde.
- **`ERROR: Cannot write to /mnt/filestore` :** le partage NFS est absent ou ses permissions sont incorrectes. Vérifiez que la dernière exécution `$SERVICE-nfs-init` a réussi (et qu'aucun de vos propres `initialization_jobs` ne s'appelle `nfs-init` — Lab 13).
- **`password authentication failed` :** le rôle de la base de données et le secret ne correspondent pas (modification de la longueur du mot de passe, rotation sans redémarrage ou restauration). Relancez `db-init`, puis déployez une nouvelle révision :
  ```bash
  gcloud run jobs execute "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --wait
  gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" --update-env-vars=LAB_RESTART="$(date +%s)"
  ```
- **`this deployment's data was created by Odoo …` dans le journal `db-init` :** `application_version` indique une version majeure différente de celle de la base de données. Rien n'a été modifié ; remettez l'ancienne version (Lab 3).
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-nfs-init" \
    --project="$PROJECT" --region="$REGION"
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Une erreur 404 sans journaux de conteneur** — distinguez les trois cas par le titre de la page : `404 Page not
  found` = l'entrée (ingress) est `internal` ou limitée aux équilibreurs de charge (Lab 5/10) ; `Error 404 (Not Found)!!1` de Google = la liaison d'invocation `allUsers` est manquante (`gcloud run services get-iam-policy`) ; la page 404 propre à Odoo = chemin incorrect.
- **Des modules personnalisés ont disparu d'Apps :** une entrée `gcs_volumes` qui vous appartient nommée `addons` a remplacé le point de montage du module (Lab 11).
- **Les sondes Cloud Armor renvoient toujours 200 :** les règles WAF nécessitent 5 à 10 minutes après l'apply (Lab 10).
- **Plan refusé :** lisez le message de précondition — il indique les paramètres en conflit (min > max, CDN sans Cloud Armor, IAP sans utilisateurs ni écran de consentement, isolation sans `iam.denyAdmin`, SQL personnalisé sans bucket/chemin, montage NFS sans NFS).
- **Quota dépassé sur une nouvelle révision** (`Error code 9`) : le quota CPU ou mémoire Cloud Run de la région est saturé par les services toujours actifs ; réduisez `min_instance_count` ailleurs et réessayez après quelques minutes. N'utilisez pas `--scaling=0` pour libérer du quota — cela bloque définitivement un service à zéro.
- **Échec de la construction de l'image :** consultez l'historique de Cloud Build pour le journal du build en échec (`gcloud builds list --project="$PROJECT" --region="$REGION" --limit=5`) ; un paramètre `application_version` invalide n'a pas d'image `odoo:<version>` de départ.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution — avec un compte dédié (Lab 2), l'accès est défini par secret et par bucket.

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete**). La suppression lance `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager, le sous-arbre NFS de l'application, les buckets GCS (y compris le bucket de sauvegarde), les jobs et les plannings, tout équilibreur de charge et politique Cloud Armor, le mécanisme de rotation et un compte de service dédié avec ses rôles au niveau du projet. Les ressources appartenant à **Services_GCP** (le VPC, l'instance Cloud SQL partagée, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Copiez d'abord les sauvegardes** — le bucket de sauvegarde est supprimé avec le déploiement.

**Supprimez ce que les labs de fonctionnalités ont créé en dehors du module :**

```bash
gcloud secrets delete odoo-lab-marker --project="$PROJECT" --quiet            # Lab 6
gcloud storage rm -r "gs://odoo-lab-sql-$PROJECT"                              # Lab 9
# Lab 10: delete any DNS A record you created for a custom domain.
# Lab 5: an OAuth consent screen (brand) cannot be deleted; it is harmless to leave.
# Lab 22: if other apps rely on detailed audit logs, re-enable them on the project.
```

Confirmez qu'il ne reste rien lié à l'application :

```bash
gcloud run services list --project="$PROJECT" --region="$REGION" | grep "$SERVICE"
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# each should print nothing
```

---

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme ou le wrapper les définit.

| Variable | Objectif |
|---|---|
| `module_description`, `module_documentation`, `module_dependency`, `module_services` | Texte du catalogue, lien vers la documentation, dépendance (`Services_GCP`) et liste des services |
| `credit_cost`, `require_credit_purchases` | Palier de frais de module (110 crédits) et vérification des crédits |
| `enable_purge`, `public_access`, `shared_users`, `technical_support_users` | Visibilité dans le catalogue, indicateur de purge sans effet et routage du support |
| `requires_services`, `require_services_gcp_module` | Services partagés requis ; échec du plan si Services_GCP est absent |
| `resource_creator_identity`, `impersonation_service_account` | Identité sous laquelle s'exécutent Terraform et les scripts d'assistance |
| `container_build_config` | Déclaré mais non utilisé — la configuration de build d'Odoo provient de la configuration d'Odoo |
| `max_revisions_to_retain`, `binauthz_evaluation_mode`, `additional_services` | Déclaré mais non référencé par ce module |
| `additional_containers` | Sidecars dans la révision (aucun pour Odoo) |
| `db_host_env_var_name`, `db_user_env_var_name`, `db_name_env_var_name`, `db_port_env_var_name`, `db_password_env_var_name`, `service_url_env_var_name` | Noms d'alias supplémentaires pour les variables d'env DB/URL injectées (vides pour Odoo) |
| `enable_postgres_extensions`, `postgres_extensions`, `enable_mysql_plugins`, `mysql_plugins` | Installation d'extensions/plugins (inutilisé pour Odoo) |
| `job_execution_wait_timeout` | Secondes d'attente d'un apply pour l'exécution d'un job (900) |
| `module_writable_secret_ids` | Secrets que la charge de travail peut réécrire (aucun pour Odoo) |
| `network_name`, `prereq_subnet_cidr_override` | Sélection du VPC / redéfinition de sous-réseau intégré |
| `nfs_volume_name` | Nom de volume pour le montage NFS (`nfs-data-volume`) |
| `sql_instance_name`, `sql_instance_base_name` | Nom de l'instance Cloud SQL cible ou intégrée |

---

## Résumé {#summary}

| Task / Lab | Group | Type | Outcome |
|---|---|---|---|
| Task 1 — Deploy | 1 | Automated | Le module provisionne Cloud Run, la base de données Cloud SQL, le sous-arbre NFS, les buckets, les secrets et exécute nfs-init + db-init |
| Task 2 — Access & verify | — | Manual | `/web/health` et `/web/login` à 200 ; première connexion en tant que `admin` et mot de passe modifié ; mot de passe maître localisé |
| Lab 2 — Environment & isolation | 2 | Feature | Alertes et libellés en place ; Odoo s'exécute avec un compte dédié au moindre privilège ; isolation comprise |
| Lab 3 — Application identity & version | 3 | Feature | Texte du service modifié ; version d'Odoo vérifiée par rapport à `application_version` |
| Lab 4 — Runtime & scaling | 4 | Feature | 2 vCPU / 4 GiB, CPU toujours actif, instance chaude, répartition du trafic vérifiée sur la révision |
| Lab 5 — Ingress, VPC & IAP | 5 | Feature | Ingress interne 404 observé ; principes de protection IAP compris ou IAP devant Odoo |
| Lab 6 — Env vars & secrets | 6 | Feature | Variables d'environnement en clair et secrètes sur le conteneur ; valeur nommée avec des identifiants déplacée vers Secret Manager |
| Lab 7 — Backup & maintenance | 7 | Feature | Planning/rétention modifiés ; archive de sauvegarde à la demande avec base de données + filestore ; méthode de restauration dans un nouveau déploiement comprise |
| Lab 8 — CI/CD & Binary Authorization | 8 | Feature | Binary Authorization activé ; câblage CI/CD compris |
| Lab 9 — Custom SQL scripts | 9 | Feature | Deux scripts ordonnés exécutés sur la base de données d'Odoo |
| Lab 10 — Cloud Armor & domains | 10 | Feature | HTTPS via l'équilibreur de charge et nip.io ; XSS/SQLi bloqués avec 403 ; CDN activé |
| Lab 11 — Storage & NFS | 11 | Feature | Bucket et point de montage supplémentaires ajoutés tout en conservant le montage des addons ; le filestore survit à un redémarrage |
| Lab 12 — Database backend | 12 | Feature | Mot de passe pivoté ; nouvelle révision réconciliée `odoo.conf` sans échec d'authentification |
| Lab 13 — Jobs & scheduled tasks | 13 | Feature | Job d'initialisation enchaîné et cron de taille du filestore vérifiés |
| Lab 14 — Observability & health | 14 | Feature | Sondes réglées ; test de disponibilité et alerte personnalisée actifs |
| Lab 21 — Redis | 21 | Feature | Hôte Redis injecté et écrit dans `odoo.conf` ; le journal de démarrage le confirme |
| Lab 22 — VPC-SC & audit logging | 22 | Feature | Journaux d'audit d'accès aux données actifs ; résultat VPC-SC lu depuis les sorties |
| Task 3 — Operate | — | Manual | Inspecter les révisions, mettre à l'échelle, mettre à jour la version, gérer les secrets/sauvegardes/jobs, accès à la base de données, redémarrage propre |
| Task 4 — Observe | — | Manual | Journaux du service et des jobs ; métriques, politiques d'alerte et test de disponibilité |
| Task 5 — Troubleshoot | — | Manual | Diagnostiquer le premier démarrage, NFS, dérive d'authentification, jobs d'init, types de 404, timing WAF, quota, problèmes de build et d'IAM |
| Task 6 — Tear down | — | Automated | Delete (Corbeille) supprime toutes les ressources du module ; éléments supplémentaires créés dans le lab supprimés à la main |
