---
title: "Mealie sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Mealie sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Mealie_GKE.md @ ce7fdd13 sha256:97fcbbf3a89b -->

# Mealie sur GKE Autopilot — Guide de lab {#mealie-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Mealie_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 40 à 55 minutes, dont une grande partie passée à attendre le premier déploiement et le certificat de la Gateway ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 7 à 8 heures.

Mealie est un gestionnaire de recettes et un planificateur de repas open source auto-hébergé (importation de recettes à partir d'URL, plans de repas, listes de courses, foyers) doté d'un backend en Python (FastAPI) et d'une interface web. Le module **Mealie sur GKE Autopilot** exécute l'image préconstruite officielle (`ghcr.io/mealie-recipes/mealie:<application_version>`, par défaut `latest`, mise en miroir dans Artifact Registry — il n'y a pas de build personnalisé) en tant que **Deployment** Kubernetes sur le cluster GKE Autopilot partagé, à l'écoute sur le port **9000**. Mealie utilise normalement un fichier SQLite intégré ; ici, `DB_ENGINE = postgres` le bascule vers une base de données **PostgreSQL 15** sur Cloud SQL, accessible via un sidecar Cloud SQL Auth Proxy sur `127.0.0.1`. Les images de recettes et autres fichiers téléversés résident sous **`/app/data`**, que le module monte à partir d'un bucket Cloud Storage (`gcs-<service>-data`) avec GCS Fuse, avec l'uid/gid **911** — auquel le script de démarrage de Mealie bascule. Il est publié via une Gateway avec un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`.

Il s'agit d'un wrapper léger : les éléments spécifiques à Mealie (l'image, le port 9000, `DB_ENGINE`, le job `db-init` qui crée la base de données et le rôle, le montage de bucket `/app/data` et les sondes sur `/api/app/about`) proviennent de la configuration de l'application Mealie partagée ; le wrapper associe l'hôte, le port, le nom, l'utilisateur et le mot de passe de la base de données du socle aux propres noms de Mealie (`POSTGRES_SERVER`, `POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`) par le biais des paramètres `db_*_env_var_name` ; et tout le reste — réseau, stockage, jobs, sécurité et surveillance — provient du socle App_GKE.

**Le premier mot de passe administrateur est généré.** Mealie crée **`changeme@example.com`** avec un mot de passe connu publiquement ; le job de configuration `secure-admin` le remplace par un mot de passe généré avant que le site ne soit créé ou mis à jour. Le secret Secret Manager qui le stocke est nommé par la sortie `admin_password_secret` (tâche 2).

Ce lab concerne l'exploitation du **module GKE et de la plateforme Google Cloud**, et non les fonctionnalités de recettes de Mealie. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris la première connexion et le changement de mot de passe administrateur. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Le formulaire de Mealie ne comporte pas de groupes 18 et 20 : les scripts SQL personnalisés se trouvent dans le Groupe 9 et l'IAP dans le Groupe 5. Après la base de référence, les labs sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Mealie avec les valeurs par défaut, se connecter avec le mot de passe administrateur généré et trouver chaque ressource créée | 40 à 55 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que les opérateurs voient (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres de runtime prennent effet uniquement à la création | 30 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--identity-aware-proxy-group-5) | 5 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Petit | **Écran de consentement OAuth + client OAuth** |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Injecter des variables d'environnement et des secrets, verrouiller l'espace de noms avec une NetworkPolicy, prouver que Mealie accède toujours à PostgreSQL et ajuster les minutages d'arrêt et de déploiement (rollout) | 30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque persistant par réplica (pod) et **prouver** la persistance avec une séquence écriture–redémarrage–lecture | 35 min | Oui (un disque de 10 Gio par pod) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec une ResourceQuota dimensionnée pour que les mises à jour progressives (rolling updates) fonctionnent toujours | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible pendant les mises à niveau des nœuds avec un PodDisruptionBudget et répartir les réplicas entre les zones | 20 min | Oui (un deuxième pod) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Déplacer le montage NFS partagé, prouver que les fichiers survivent à un redémarrage et voir pourquoi NFS est également ce qui fournit Redis | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur applicatif non-root et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Pointer l'application vers un hôte/port Redis et voir comment la définition d'un mot de passe modifie ce qui est injecté | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Trouver la véritable identité PostgreSQL de Mealie, voir les alias `POSTGRES_*` dont il dépend, ajouter une extension et faire pivoter le mot de passe avec un redémarrage planifié | 35 min | Faible (job de rotation) | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et identifier les prérequis d'une restauration | 25 min | Faible (bucket de sauvegarde) | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Placer l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôler son IP statique | 40 min | Oui (LB global + IP) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Mealie depuis la plateforme RAD, se connecter avec le mot de passe administrateur généré et localiser chaque ressource provisionnée dans le cluster et le projet.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en relisant la charge de travail, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de
  service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer
  vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà
  dans le projet cible et, sinon, le provisionne avant ce module (voir la tâche
  1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Les droits IAM **Project Owner** (ou équivalent) sur le projet, afin de pouvoir lire les informations du cluster, de Cloud SQL,
  de Secret Manager et de Monitoring. `kubectl` nécessite au moins **Kubernetes Engine Developer**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="mealie"             # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --location="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # Deployment / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy)
export WL="deploy/$SERVICE"                # becomes sts/$SERVICE in Lab 7
# If the project has several database servers, this takes the first: compare it with
# the site's output database_instance_name.
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

Exécutez à nouveau le bloc de nom dérivé après la tâche 1, une fois que l'espace de noms existe. Deux variables supplémentaires proviennent du déploiement en cours et sont définies dans la tâche 1 : `HOST` (le nom d'hôte HTTPS public) et `URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour (Update-safe ou non).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ signalé comme sûr pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce fanion affiche un avertissement avant toute modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own project).
- **La validation lors du plan fait partie de l'apprentissage.** Si une combinaison n'est pas valide, la mise à jour échoue à l'étape du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs montrent délibérément un tel cas.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification (Verify) lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une séquence écriture–redémarrage–lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres se sont appliqués en vert sans rien modifier (mentionné dans la section *Watch out for* de chaque lab). Un apply réussi (vert) n'est pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que vous apportent les valeurs par défaut : un pod Mealie (limites de CPU `1000m` / de mémoire `512Mi`) dans un **Deployment** doté d'un autoscaler de 1 à 1 réplicas (`min_instance_count = 0` est relevé au plancher du HPA de 1 ; `max_instance_count = 1`) ; un sidecar Cloud SQL Auth Proxy (`enable_cloudsql_volume =
true`) vers une base de données PostgreSQL 15 et un rôle créés par le job `db-init` ; le bucket `gcs-<service>-data` (ajouté par la configuration Mealie) monté avec GCS Fuse sur `/app/data` ; pas de NFS ni de Redis ; une Gateway avec une IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; et `gcs-<service>-backups` (créé par le socle pour chaque application). Les secrets Secret Manager sont le mot de passe de la base de données et le premier mot de passe administrateur.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Mealie (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment ?* (le formulaire s'ouvre sur l'onglet **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut, et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'en est pas doté, puis met en miroir
   `ghcr.io/mealie-recipes/mealie:latest` dans Artifact Registry, crée le secret du mot de passe
   de la base de données, l'espace de noms et le bucket, exécute le job `db-init` (il crée le rôle et la
   base de données avec le rôle comme propriétaire) et le job `secure-admin`, puis démarre le Deployment et la
   Gateway. Sur un nouveau site, `secure-admin` demande à Mealie de créer son schéma et son administrateur, puis
   remplace le mot de passe connu publiquement.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique un succès, relancez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à un Deployment `$SERVICE` avec un pod exécutant deux conteneurs (Mealie et
   `cloud-sql-proxy`), aux jobs `db-init` et `secure-admin` terminés, au CronJob d'export de la base de données et à une Gateway
   `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La Gateway constitue le seul point d'entrée public : lorsqu'elle est activée, le service Mealie est créé sous la forme
   `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP
   (Lab 5) ou Cloud Armor (Lab 21).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP où les ressources sont déployées. (ex. 'mon-projet-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** `/api/app/about` est le chemin des sondes de démarrage et de vivacité (liveness) et par conséquent de
   la sonde de santé de la Gateway, qui nécessite un `200` littéral. Il s'agit de l'endpoint public et non authentifié "about" de Mealie, et il renvoie un petit document JSON contenant la version en cours d'exécution :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/app/about"   # 200
   curl -s "${URL}/api/app/about"; echo                               # JSON, including "version"
   ```

   *Le test du 12/08/2026 enregistre un `200` final sans
   préciser le chemin ni le point d'entrée ; le chemin ci-dessus correspond au chemin de sonde du module.*

   > Un certificat géré par Google flambant neuf et une Gateway peuvent prendre **5 à 15 minutes** après la fin
   > du déploiement avant que HTTPS ne réponde, et le certificat jusqu'à une heure. En attendant, accédez au pod
   > via un transfert de port : `kubectl port-forward -n "$NS" svc/"$SERVICE" 9000:9000`, puis
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:9000/api/app/about`.

2. **Vérifiez ce qui a été indiqué à Mealie concernant sa base de données :**

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'for v in DB_ENGINE POSTGRES_SERVER POSTGRES_PORT POSTGRES_DB POSTGRES_USER; do echo "$v=$(printenv $v)"; done; [ -n "$POSTGRES_PASSWORD" ] && echo POSTGRES_PASSWORD=set'
   ```

   Attendu : `DB_ENGINE=postgres` ; `POSTGRES_SERVER=127.0.0.1` (le sidecar proxy dans le même
   pod) ; `POSTGRES_PORT=5432` ; `POSTGRES_DB` et `POSTGRES_USER` = les noms préfixés par le tenant que le
   socle a créés (et non `mealie`) ; ainsi que le mot de passe défini. *L'enregistrement du test qualifie
   l'alias `POSTGRES_SERVER` de critique (load-bearing) : sans lui, Mealie ne trouve pas la base de données.*

3. **Connectez-vous en tant qu'administrateur.** Les **Sorties** du déploiement affichent `admin_password_secret`,
   le nom du secret Secret Manager qui contient le premier mot de passe :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Ouvrez `$URL` et connectez-vous en tant que **`changeme@example.com`** avec ce mot de passe. Vous pouvez modifier le
   mot de passe et l'e-mail dans votre profil utilisateur. Créez ensuite une recette et téléchargez une photo pour celle-ci,
   afin de confirmer que les écritures atteignent à la fois la base de données et le bucket.

4. **Voir ce que le socle a provisionné :**

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /app/data            # a gcsfuse filesystem
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud storage ls "gs://gcs-$SERVICE-data/"                          # Mealie's folders, after the first start
   gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name.basename())"
   ```

   Attendez-vous à `/app/data` sur `gcsfuse`, aux buckets `data` et `backups`, et uniquement au secret du mot de passe de la base de données. *Code uniquement : l'enregistrement n'inclut pas de `df` ni de liste de buckets.*

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un compartiment (bucket) **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels accorder l'accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Yes | Libellés clé-valeur appliqués à toutes les ressources créées par ce module. (par ex., &#123; environment = "dev", team = "platform" }) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que des canaux de notification, deux politiques d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms (namespace), le Deployment, les objets de compte de service et les compartiments (buckets). Rien n'est remplacé. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# Labels reached the live Kubernetes objects (they existed before this update)
kubectl get ns "$NS" --show-labels | tr ',' '\n' | grep -E "env=|cost-team="
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.labels}{"\n"}'          # contains cost-team: platform

# ...and a GCS bucket
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(labels)"

# Monitoring objects created by support_users
gcloud beta monitoring channels list --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,type,labels.email_address)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,enabled)"                                      # cpu- and memory-utilization-alert
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "GKE Dashboard"
```

Attendu : les deux libellés sont présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/api/app/about" >/dev/null; done`) pour observer les mouvements des panneaux de requêtes et de processeur.

#### Points de vigilance {#watch-out-for}

- Les clés/valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé non valide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 5) et par les comptes propres à Mealie, et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

L'annulation (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité (uptime check) ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et découvrir où il apparaît · constater que la description est inerte · comprendre pourquoi `application_name` est fixe · voir ce que fait `application_version` sur une image pré-construite.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** le composant `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"mealie"` | **Non** | Identifiant interne de l'application. (ex. 'mealie', 'mealie-analytics') |
| `application_display_name` | `"Mealie"` | Oui | Nom lisible par l'homme pour l'application. (ex. 'Mealie', 'Mealie Analytics') |
| `application_description` | `"Mealie recipe manager on GKE Autopilot"` | Oui | Brève description de l'objectif de l'application. (ex. 'Mealie sur GKE') |
| `application_version` | `"latest"` | Oui | Tag de version appliqué à l'image de conteneur (ex. 'latest', '2.1.0'). Mealie publie un véritable tag 'latest'. |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Mealie (lab)"                      # shows up in the dashboard title
application_description  = "Mealie lab deployment"             # inert — see below
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Mealie (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

`application_description` atteint la configuration de Mealie et le socle, qui le stocke dans
une valeur qu'aucun composant ne lit ; il ne modifie donc aucune ressource et n'apparaît nulle part. *Code uniquement.*

#### Pour aller plus loin {#explore-further-1}

- **Changement de version :** L'image de Mealie est pré-construite. Définissez donc `application_version` sur un tag exact issu
  de la page du package `ghcr.io/mealie-recipes/mealie` (par exemple un tag `v3.x.y`). Le tag est
  **mis en miroir** dans Artifact Registry (sans compilation Cloud Build) et le pod est remplacé ; lisez le
  nouveau tag avec `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`
  et la version rapportée par Mealie avec `curl -s "$URL/api/app/about"`. Mealie met à niveau son schéma de base de données
  au démarrage. Effectuez donc une sauvegarde au préalable (Lab 17) — un retour arrière (rollback) de l'image ne l'annule pas.
  *Chemin du miroir pré-construit vérifié sur Homepage_GKE (exécution représentative du 18/11/2026) ; non réexécuté sur
  Mealie.*

#### Points de vigilance {#watch-out-for-1}

- La valeur par défaut `latest` change à chaque publication de Mealie ; épinglez un tag exact pour des déploiements reproductibles.
- NFS étant désactivé, le Deployment utilise **RollingUpdate**. Pendant un court instant, l'ancien et le nouveau pod s'exécutent
  donc côte à côte sur la même base de données et le même bucket ; c'est ainsi que fonctionne déjà la base de référence.
- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier apply** : tous deux sont intégrés dans
  le nom de chaque ressource. Par conséquent, une modification crée un nouvel espace de noms, une nouvelle base de données, un nouveau bucket et un nouveau secret.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Mealie"
application_description  = "Mealie recipe manager on GKE Autopilot"
application_version      = "latest"     # only if you changed it; mirrors the tag again
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et apprendre quels paramètres d'exécution ne sont appliqués que lors de la création de la charge de travail.

**Vous allez :** augmenter le seuil minimal et maximal du HPA et observer l'apparition d'un deuxième pod · allonger le délai d'expiration de l'équilibreur de charge · modifier la taille du pod et voir son remplacement · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Temps :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de processeur/mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure de support. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Active l'autoscaling vertical des pods (VPA). Recommandé pour les clusters GKE Autopilot afin de réduire les coûts. |
| `container_image_source` | `"prebuilt"` | **No** | Détermine la source de l'image de conteneur. Mealie accepte des variables d'environnement Postgres entièrement distinctes et ne nécessite aucune construction de DSN, l'image officielle est donc utilisée directement — aucun build personnalisé n'est requis ; conservez 'prebuilt'. |
| `min_instance_count` | `0` | Oui | Nombre minimal de répliques de pod. Définit le champ minReplicas du HPA. (par exemple, 1, 2) |
| `max_instance_count` | `1` | Yes | Nombre maximal de réplicas de pods autorisés. Définit le champ maxReplicas du HPA. (ex. : 10, 20) |
| `container_image` | `""` | Yes | URI de l'image déployée sur GKE. (ex. : 'us-docker.pkg.dev/cloudrun/container/hello') |
| `container_port` | `9000` | Yes | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. Mealie utilise 9000 par défaut. |
| `container_resources` | see `variables.tf` | Yes | Limites de CPU/mémoire pour le conteneur Mealie. Exemple : &#123; cpu_limit = "1000m", memory_limit = "512Mi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Yes | Durée maximale en secondes pendant laquelle l'équilibreur de charge attend la réponse d'un pod de backend. Plage valide : 0–3600. (ex. : 300) |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' pour HTTP/1.1 ou 'h2c' pour HTTP/2. |
| `container_build_config` | see `variables.tf` | Yes | Configuration de build. Dockerfile / contexte pour les builds personnalisés. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **No** | Met en miroir l'image de conteneur depuis son registre source vers Artifact Registry avant le déploiement. Recommandé pour éviter les limites de débit des registres. |
| `enable_cloudsql_volume` | `true` | Yes | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE pour des connexions par socket Unix sécurisées vers Cloud SQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix du proxy d'authentification Cloud SQL est monté. (p. ex., '/cloudsql') |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |
| `workload_type` | `"Deployment"` | **No** | Type de contrôleur de charge de travail Kubernetes. Utilisez 'Deployment' pour les charges de travail sans état (valeur par défaut pour Mealie). |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
container_resources = {
  cpu_limit    = "2000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "1Gi"
  cpu_request  = "500m"
  mem_request  = "512Mi"        # mem_request — a misspelt key is silently dropped
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le HPA est mis à jour sur place et met à l'échelle le Deployment à 2 pods en une minute ou deux. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA affiche `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à la valeur autorisée) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Démontrer la protection du plan (plan guard) :** définissez `enable_vertical_pod_autoscaling = true` tout en activant `min_instance_count = 2`. La mise à jour échoue au plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'apply réussit, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Source de l'image :** Mealie est déjà `prebuilt`. `container_image_source = "custom"` n'a pas de Dockerfile dans la configuration de Mealie et fait échouer le plan ; `container_image` remplace l'image, qui doit toujours écouter sur `container_port` (9000) et répondre à `/api/app/about`.
- **`workload_type`** (dans ce groupe, `Deployment` par défaut) change de contrôleur ; le lab 7 abrite le StatefulSet. Mealie ne conserve rien d'important sur le disque local — ses fichiers se trouvent dans le bucket `/app/data` et ses données dans PostgreSQL —, un StatefulSet ajoute donc un disque que Mealie n'utilise pas, sauf si vous y déplacez un chemin.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont applicables **uniquement à la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- `max_instance_count` × les connexions à la base de données par pod doit rester inférieur à la limite `max_connections` de Cloud SQL.
- **Mealie avec plus d'un réplica de pod n'a pas été testé sur ce module.** Les deux pods partagent la base de données et le bucket `/app/data` ; chacun exécute les tâches de démarrage et de fond propres à Mealie. Utilisez le second pod de ce lab pour voir le HPA fonctionner, puis rétablissez l'état initial.
- `512Mi` est la limite de mémoire par défaut. L'importation de nombreuses recettes à partir d'URL est la charge la plus lourde effectuée par Mealie ; augmentez `memory_limit` si les pods redémarrent avec `OOMKilled`.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 0
max_instance_count = 1
timeout_seconds    = 300
container_resources = { cpu_limit = "1000m", memory_limit = "512Mi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

L'HPA redimensionne le déploiement à un seul pod.

---


---

### Lab 5 — Identity-Aware Proxy (Groupe 5) {#lab-5--identity-aware-proxy-group-5}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · observer la redirection d'une requête anonyme vers la connexion Google et la réussite d'une session de navigateur autorisée.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la Gateway active (valeur par défaut de référence `enable_custom_domain = true`, lab 19) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes au moment du plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à Mealie. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Google Groups autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['group:engineering@example.com']) |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth 2.0 pour l'IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Yes | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Yes | E-mail de support affiché sur l'écran de consentement IAP. Recommandé lorsque enable_iap est défini sur true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (APIs et services → Écran de consentement OAuth) : configurez-le (type *Internal* (Interne) si votre projet se trouve dans une organisation, sinon *External* (Externe)), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (APIs et services → Identifiants → Créer des identifiants → ID client OAuth), type **Web application** (Application Web). Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
3. Copiez l'ID client et le secret.

#### Étape 2 — Configurer {#step-2--configure}

```hcl
enable_custom_domain    = true                       # Gateway with HTTPS (from Lab 19)
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
iap_support_email       = "<your-email>"
```

Testez d'abord **sans** l'ID/le secret client : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (Lorsque enable_iap est vrai, iap_oauth_client_id et iap_oauth_client_secret doivent tous deux être fournis. Sans identifiants, l'IAP est désactivée silencieusement et l'application est exposée sans authentification.) — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et cliquez sur **Update** (Mettre à jour). Comptez environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous atteignez la page de connexion propre à Mealie — IAP est une seconde barrière, pas un remplacement des comptes Mealie. Un utilisateur ne figurant pas sur la liste voit une page de refus d'accès IAP. IAP empêche également les tiers d'approcher la page de connexion. *Les gardes au moment du plan ont été vérifiés sur `App_GKE` (groupe 20) et la redirection 302 vers la connexion Google sur `Odoo_GKE` (groupe 20) ; non réexécutés sur Mealie. Sur Mealie, `iap_support_email` est transmis au socle.*

#### Pour aller plus loin {#explore-further-3}

- La sonde de santé de la Gateway contourne IAP, de sorte que `/api/app/about` maintient le backend sain tandis que les utilisateurs doivent se connecter.
- Essayez `enable_cdn = true` avec l'IAP activée : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés ensemble.)

#### Points de vigilance {#watch-out-for-3}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée lors du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-3}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau 200. Supprimez le client OAuth dans la console si vous n'en avez plus besoin.

---


---

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** fournir à Mealie des configurations et des secrets supplémentaires de la bonne manière, isoler son espace de noms avec un NetworkPolicy, et ajuster les délais d'arrêt et de déploiement, tout en maintenant le fonctionnement du chemin du répartiteur de charge.

**Vous allez :** ajouter une variable d'environnement en clair et une variable Secret Manager et les lire dans le pod · activer la segmentation réseau · prouver que Mealie joint toujours Cloud SQL · ajuster le délai de grâce et le délai d'expiration du déploiement.
**Durée :** 30 min · **Coût :** nul · **Prérequis / configuration externe :** un secret que vous créez (illustré). Multi-Cluster Services nécessite un parc (fleet) enregistré ; le maillage de services nécessite Cloud Service Mesh — tous deux facultatifs et non requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement en texte clair injectées dans le pod au moment de l'exécution. À utiliser pour la configuration de Mealie non sensible (par ex., &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association du nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Yes | Temps en secondes à attendre après la création d'un secret avant de continuer. Plage valide : 0–300. (par ex., 30) |
| `gke_cluster_name` | `""` | **No** | Nom du cluster GKE Autopilot cible. Laissez vide pour découvrir automatiquement un cluster géré par Services_GCP. |
| `namespace_name` | `""` | **No** | Espace de noms Kubernetes dans lequel la charge de travail Mealie est déployée. Laissez vide pour générer automatiquement à partir de application_name et tenant_id. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `service_type` | `"LoadBalancer"` | **No** | Type de Service Kubernetes. (ex. : 'ClusterIP', 'NodePort', 'LoadBalancer') |
| `session_affinity` | `"None"` | Yes | Affinité de session du Service Kubernetes. Utilisez 'None' pour un service sans état ou 'ClientIP' pour épingler les requêtes au même pod. |
| `enable_multi_cluster_service` | `false` | Yes | Enregistre le service auprès de GKE Multi Cluster Services pour le routage inter-cluster. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **No** | Injecte des proxys sidecar Anthos Service Mesh (Istio) dans le pod. |
| `termination_grace_period_seconds` | `30` | Yes | Secondes pendant lesquelles Kubernetes attend la fin de l'exécution du pod avant de le supprimer de force (kill). (ex. : 30) |
| `deployment_timeout` | `1800` | Yes | Nombre maximal de secondes à attendre pour que le déploiement GKE atteigne un état sain avant de signaler un échec. (ex. : 600) |
| `network_tags` | `[]` | Oui | Balises réseau GCE appliquées aux nœuds GKE du cluster. Utilisées pour les règles de pare-feu. Non affichées dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les balises de ses machines. |
| `enable_network_segmentation` | `false` | **Non** | Applique des règles Kubernetes NetworkPolicy pour restreindre le trafic de pod à pod au sein de l'espace de noms. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez un secret à référencer (un réplica géré par l'utilisateur dans votre région) :

```bash
printf 'lab-demo-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  TZ           = "Europe/London"        # Mealie reads TZ for scheduling and dates
  ALLOW_SIGNUP = "false"                # Mealie setting: no self-registration
}
secret_environment_variables     = { LAB_API_KEY = "lab-gke-api-key" }   # existing secret, by NAME
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400
```

**Les autres champs de ce groupe.** `protect_sensitive_environment_variables` (activé par défaut) déplace une
variable en clair dont le nom ressemble à un identifiant (`*_PASSWORD`, `*_TOKEN`, …) dans un secret
au lieu de la spécification du pod ; `secret_rotation_period` programme uniquement une **notification** de rotation
sur les secrets du module ; `secret_propagation_delay` est le délai d'attente après la création d'un secret avant que le pod
ne l'utilise. `network_tags` est **inerte** : le socle l'associe à une valeur que rien ne lit, de sorte qu'aucun
nœud ni pod ne reçoit de tag.

Mealie lit ses propres paramètres à partir de l'environnement (par exemple `TZ`, `ALLOW_SIGNUP`, `BASE_URL`
et le groupe `SMTP_*`), ce groupe est donc la méthode pour configurer les e-mails. Le module ne définit aucun
`BASE_URL` : les liens que Mealie génère lui-même, tels que dans les e-mails de réinitialisation de mot de passe ou d'invitation, utilisent
l'adresse par défaut intégrée de Mealie jusqu'à ce que vous définissiez `BASE_URL = "https://<your-host>"` ici.
*Comportement produit de Mealie ; non testé sur ce module.*

#### Étape 2 — Appliquer {#step-2--apply-3}

Crée une NetworkPolicy et synchronise le secret ; le modèle de pod change, Mealie redémarre donc.
5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo TZ=$TZ ALLOW_SIGNUP=$ALLOW_SIGNUP; [ -n "$LAB_API_KEY" ] && echo LAB_API_KEY=set'
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/app/about"                    # 200 through the Gateway
kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20                         # new connections, no errors
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

Ensuite, connectez-vous et ouvrez une recette : une page qui charge vos recettes prouve que Mealie a atteint PostgreSQL
via la règle. La règle autorise le trafic au sein de l'espace de noms, en provenance des plages du répartiteur de charge (load-balancer) et
des sondes de santé de Google, du DNS, de l'IP privée de l'instance Cloud SQL, du serveur NFS et de Redis.
*Vérifié sur `Odoo_GKE`, Groupe 6 ; non re-exécuté sur
Mealie.* Les appels sortants de Mealie (importation de recettes depuis des sites Web) vont vers Internet ; si une importation
échoue avec un délai d'attente (timeout) après l'activation de la segmentation, lisez les règles d'egress avant de soupçonner Mealie.
*Code uniquement.*

#### Pour aller plus loin {#explore-further-4}

- Lancez un pod jetable dans un autre espace de noms et essayez d'atteindre Mealie directement — cela devrait expirer (timeout) :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local:9000/api/app/about`.
- Nommez une variable simple `LAB_PASSWORD` et relancez l'apply : avec `protect_sensitive_environment_variables` appliqué dessus, elle atteint le pod à partir d'un Secret, et non à partir de la spécification du pod (`kubectl get "$WL" -n "$NS" -o yaml | grep -A3 LAB_PASSWORD`).
- Examinez les règles de sortie (egress) et notez que la règle Cloud SQL cible la véritable IP privée de l'instance.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne tolèrent pas les modifications sans redéploiement : les changer délocalise
  l'application (et recrée la Gateway ainsi que son IP réservée). Si vous deviez les fixer, fixez-les aux
  valeurs dérivées visibles aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy` est transmis au module socle et pris en compte, bien que son texte de formulaire indique « Non référencé » (Not referenced). Sans NFS, la stratégie inférée est `RollingUpdate` (deux pods Mealie se chevauchent brièvement sur la même base de données et le même compartiment (bucket)) ; `Recreate` arrête d'abord l'ancien pod au prix d'une courte interruption. Vérifiez avec `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité
  de plateforme sous-jacente fait échouer l'apply ou ne produit aucun effet utile.

#### Rétablir {#revert-4}

`environment_variables = {}`, `secret_environment_variables = {}`, `enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`. Supprimez ensuite votre secret : `gcloud secrets delete lab-gke-api-key --project="$PROJECT"`.

---


---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Attribuer à chaque réplica son propre disque de blocs persistant en faisant passer la charge de travail à un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en un StatefulSet avec un PVC HDD de 10 GiB · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod et relire le marqueur depuis le pod de remplacement.
**Temps :** 35 min · **Coût :** un disque persistant standard de 10 GiB par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour le job automatisé de sauvegarde de base de données. Laissez vide pour désactiver. (par exemple, '0 2 * * *' pour une exécution quotidienne à 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex., 7, 30) |
| `stateful_pvc_enabled` | `null` | **Non** (No) | Active les modèles de PersistentVolumeClaim dans la spécification StatefulSet. Inutile pour Mealie (sans état / stateless). |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true. (par exemple, '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC par pod est monté. (par exemple, '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. (par exemple, 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) en plus du StatefulSet. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés, mis à jour et supprimés dans le StatefulSet. (par exemple, 'OrderedReady' ou 'Parallel') |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. 'RollingUpdate' ou 'OnDelete'. |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez à 0 pour laisser fsGroup non défini. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/srv/appdata"  # a lab path — NOT /app/data, which the bucket owns
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 911             # Mealie's start script drops to uid/gid 911
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne peuvent pas être mis à jour en toute sécurité. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 911
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata /app/data   # a real block device + the gcsfuse bucket

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/app/about"   # still serving
```

**Ce que cela implique pour Mealie.** Mealie conserve sa base de données dans PostgreSQL et ses fichiers sous
`/app/data` dans le compartiment, de sorte que le StatefulSet lui attribue un disque qu'il n'utilise pas. Ne définissez **pas**
`stateful_pvc_mount_path = "/app/data"` pour « déplacer Mealie sur un disque » : le montage du compartiment fourni par le module
possède déjà ce chemin, et le plan refuse un volume GCS et un PVC sur le même chemin. *Le
chemin du StatefulSet est vérifié sur `App_GKE`,
Groupe 7 ; non re-exécuté sur Mealie.*

**Les sauvegardes se trouvent dans ce groupe sur Mealie.** `backup_schedule` (cron, UTC, `0 2 * * *` par défaut) et
`backup_retention_days` (7 par défaut) configurent le CronJob d'export de base de données du module socle : sa planification et la durée de
conservation de ses archives ; le Lab 17 s'exécute et lit cet export. Vérifiez la planification actuelle avec
`kubectl get cronjob -n "$NS" -o custom-columns=NAME:.metadata.name,SCHEDULE:.spec.schedule`.

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/app/data"` : le plan échoue — *« stateful_pvc_enabled is true and a GCS volume is also mounted at /app/data. A container cannot mount two volumes at one path… »*. *Code uniquement sur Mealie.*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue en même temps que les paramètres de taille et de chemin associés s'ils sont manquants.
- Augmentez `min_instance_count` à 2 : un deuxième pod `$SERVICE-1` ne démarre qu'après que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas un stockage partagé (utilisez NFS, Lab 13, pour cela).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet : le modifier ultérieurement applique un changement vert sans effet réel.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; passer l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue occasionnellement avec le message *« Missing Resource Identity After Update »* (un bogue du provider). Le changement a généralement bien eu lieu : relancez **Update** sans modification, l'opération se termine.

#### Rétablir {#revert-5}

```hcl
workload_type                  = "Deployment"       # back to Deployment
stateful_pvc_enabled           = null
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data"
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = null
stateful_pod_management_policy = null
stateful_update_strategy       = null
stateful_fs_group              = 0
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour cesser de payer : `kubectl delete pvc -n "$NS" -l app="$APP"` (ou `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

---


---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner les totaux de processeurs, de mémoire et d'objets que l'espace de noms peut consommer, avec un dimensionnement suffisant pour permettre les déploiements progressifs (rollouts) normaux.

**Vous allez :** créer un objet ResourceQuota avec une marge de sécurité · lire l'utilisation en direct associée · constater que le plan refuse une valeur de mémoire sous forme de nombre entier brut.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée une ResourceQuota Kubernetes dans l'espace de noms de l'application. |
| `quota_cpu_requests` | `""` | Oui | Requêtes CPU totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota. (ex. : '4', '4000m') |
| `quota_cpu_limits` | `""` | Oui | Limites totales de CPU autorisées pour l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota. (par exemple, '8', '8000m') |
| `quota_memory_requests` | `""` | Oui | Requêtes totales de mémoire autorisées pour l'ensemble des pods de l'espace de noms. Doit utiliser des suffixes d'unités binaires (par exemple, '4Gi', '8192Mi'). |
| `quota_memory_limits` | `""` | Oui | Limites totales de mémoire autorisées pour l'ensemble des pods de l'espace de noms. Doit utiliser des suffixes d'unités binaires (par exemple, '8Gi', '16384Mi'). |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
```

Le formulaire de Mealie n'a pas de `quota_max_pods`, `quota_max_services` ou `quota_max_pvcs` : les
valeurs par défaut du module socle (20 pods, 10 Services, 5 PVC) s'appliquent toujours.

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` affiche le ou les pods en cours d'exécution — Mealie plus le conteneur d'accompagnement (sidecar) proxy — bien en deçà de `Hard`, et
`pods 20`, `services 10`, `persistentvolumeclaims 5`. *Vérifié sur `App_GKE`, Groupe 8 ; non re-exécuté sur Mealie.*

#### Pour aller plus loin {#explore-further-6}

- Définir `quota_memory_requests = "8"` : le plan échoue sur la validation des variables avant qu'aucun changement ne soit opéré.
- Réduisez le quota juste au-dessus de l'utilisation actuelle (par exemple `quota_cpu_requests` égal à la valeur utilisée) et effectuez une modification de version ou un `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surcapacité (surge) est refusé (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota comptabilise **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services additionnels (Lab 11). Dimensionnez pour le pic, et non pour l'état stable.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les déploiements progressifs (deadlock).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Maintenir l'application accessible pendant les perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas sur plusieurs domaines de défaillance.

**Vous allez :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · ajouter des contraintes de répartition topologique (topology spread constraints) et les observer sur la spécification du pod · découvrir quelles valeurs de PDB bloquent indéfiniment les drainages.
**Durée :** 20 min · **Coût :** un second pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL. Requis lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. Requis lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |
| `enable_pod_disruption_budget` | `true` | Yes | Crée un PodDisruptionBudget (PDB) Kubernetes qui limite le nombre de pods pouvant être simultanément indisponibles lors de perturbations volontaires. |
| `pdb_min_available` | `"1"` | Yes | Nombre minimal ou pourcentage de pods qui doivent rester disponibles lors de perturbations volontaires (par ex., '1', '50%'). |
| `enable_topology_spread` | `false` | Yes | Ajoute des TopologySpreadConstraints Kubernetes pour répartir uniformément les pods entre les zones de nœuds GKE. |
| `topology_spread_strict` | `false` | Yes | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition topologique. Lorsque défini sur true, les pods sont rejetés si la contrainte de répartition ne peut pas être satisfaite. |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
enable_topology_spread       = true
topology_spread_strict       = false  # safe with few replicas/zones
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Le PDB est mis à jour, le modèle de pod reçoit les contraintes de répartition (un rollout), et le HPA passe à 2. ~5-10 minutes. Sur un StatefulSet (si vous avez conservé le lab 7), vous pouvez rencontrer l'erreur du provider "Missing Resource Identity" — relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Pour aller plus loin {#explore-further-7}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica arrondi à l'unité donne un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement le drainage des nœuds.
- `topology_spread_strict = true` avec deux réplicas se planifie généralement encore sur Autopilot ; avec plus de réplicas que de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque tout drainage et toute mise à niveau de GKE. Prévoyez une marge.
- `pdb_min_available = "1"` sur un seul réplica autorise zéro perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.

#### Scripts SQL personnalisés (également Groupe 9 sur Mealie) {#custom-sql-scripts-also-group-9-on-mealie}

Le formulaire de Mealie place `enable_custom_sql_scripts`, `custom_sql_scripts_bucket`,
`custom_sql_scripts_path` et `custom_sql_scripts_use_root` ici (ils sont dans le Groupe 18 ailleurs).
Ils s'exécutent pour chaque fichier `.sql` sous un préfixe de compartiment, par ordre alphabétique, sur la base de données de Mealie, en tant que job Kubernetes via le proxy Cloud SQL.

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order_check (id serial PRIMARY KEY, note text);\n' > 01-create.sql
printf "INSERT INTO lab_order_check (note) VALUES ('ran second');\n" > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-backups/sql/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-backups"   # the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sql/"
custom_sql_scripts_use_root = false                     # run as Mealie's own role
```

Lisez le journal (log) du job : `kubectl logs -n "$NS" job/"$SERVICE"-custom-sql --all-containers | grep -E "Found|Executing|✓|ERROR"`
— `01-create.sql` avant `02-insert.sql`. *Vérifié sur `Odoo_GKE`, Groupe 18 ; non re-exécuté sur Mealie.* Ne l'utilisez pas pour
modifier les propres tables de Mealie : Mealie migre lui-même son schéma à chaque démarrage. Écrivez des scripts idempotents
(`IF NOT EXISTS`) ; chaque fichier sous le préfixe s'exécute à chaque apply où le job s'exécute.

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 0
max_instance_count     = 1
pdb_min_available      = "1"
enable_topology_spread = false
enable_custom_sql_scripts = false   # if you ran the SQL part; then: gcloud storage rm "gs://gcs-$SERVICE-backups/sql/**"
```

---


---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** configurer les délais des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) ciblant l'hôte par défaut `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (Liveness Probe). Mealie expose /health pour les sondes de santé. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (Startup Probe). Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration du test de disponibilité (Uptime Check). Exemple : &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
startup_probe_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/app/about"
  initial_delay_seconds = 5
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 40      # up to ~5 min: Mealie migrates its schema on start
}
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/app/about"   # must return a literal 200
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/api/app/about"   # the module default; returns 200 without sign-in
  check_interval = "60s"         # note the field name: check_interval
  timeout        = "10s"
}
alert_policies = [{
  name               = "lab-cpu-limit"
  metric_type        = "kubernetes.io/container/cpu/limit_utilization"   # a GAUGE metric
  comparison         = "COMPARISON_GT"
  threshold_value    = 0.85
  duration_seconds   = 300
  aggregation_period = "60s"
}]
```

**Sur Mealie, `health_check_config` et `startup_probe_config` sont les paramètres de sonde en direct.** Le
wrapper transmet `startup_probe_config` à la configuration de Mealie comme sonde de démarrage et
`health_check_config` comme sonde de **vivacité** (liveness), que le module socle utilise également pour la sonde de disponibilité (readiness)
et met en miroir dans le `HealthCheckPolicy` de la Gateway. C'est l'inverse de la plupart des modules GKE,
où ces deux champs sont inactifs. Tous deux utilisent par défaut HTTP `/api/app/about` (démarrage : délai de 30 s, toutes les
10 s, 30 échecs ; vivacité : délai de 30 s, toutes les 30 s, 3 échecs). Le texte du formulaire pour les deux
affiche toujours `/health` comme exemple de chemin ; ne le copiez pas — conservez un chemin qui renvoie un code 200 littéral.
*Code uniquement.*

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Le modèle de pod est modifié (déploiement d'un nouveau rollout), un test de disponibilité et une règle d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 5,  timeoutSeconds 4, periodSeconds 8,  failureThreshold 12

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/app/about   60s
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/app/about
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions.
*Le câblage des sondes, les tests de disponibilité et les règles d'alerte ont été vérifiés sur `App_GKE`, Groupe 10 ; le test Mealie du 2026-08-12 enregistre le Groupe 10 comme réussi sur ce module.*

#### Pour aller plus loin {#explore-further-8}

- Remplacez `uptime_check_config.path` par `/` et comparez : la page d'accueil de Mealie est un shell d'application monopage (SPA) qui répond sans toucher à la base de données, elle prouve donc moins de choses que `/api/app/about`.
- Rompez intentionnellement la sonde de vivacité (`health_check_config.path = "/nope"`) : Mealie renvoie 404, le kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` montre que les redémarrages augmentent. Rétablissez la situation rapidement.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque le point de terminaison possède un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie 3xx ou 204 satisfait kubelet mais fait échouer la vérification de santé de la Gateway (qui nécessite un 200 littéral) dès que vous atteignez le lab 19.

#### Rétablir {#revert-8}

```hcl
startup_probe_config = { enabled = true, path = "/api/app/about" }
health_check_config  = { enabled = true, path = "/api/app/about" }
uptime_check_config  = { enabled = false, path = "/api/app/about" }
alert_policies       = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init (ici avec sa propre copie de `db-init`) · ajouter un CronJob et l'exécuter à la demande · ajouter un service auxiliaire (sibling) `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs d'init (Init Jobs). Jobs Kubernetes à exécuter avant le démarrage de l'application. Mealie initialise son schéma automatiquement au démarrage ; cette liste est utilisée pour le job db-init qui pré-crée la base de données et l'utilisateur. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et sa valeur par défaut est false ici. Un job dépendant est donc créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après le succès de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une attente (sleep) de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'init s'y achèvent avant la création du Service. |
| `cron_jobs` | `[]` | Yes | Tâches de cluster planifiées (par ex., '0 2 * * *') |
| `additional_services` | `[]` | **No** | Services GKE sidecar ou auxiliaires. La suppression d'une entrée disposant d'un persistent_volume entraîne la suppression de ce disque ainsi que de ses données. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    description      = "Create Mealie Database and User"
    image            = "postgres:15-alpine"
    script_path      = "scripts/create-db-and-user.sh"   # relative to the Mealie configuration
    secret_env_vars  = { DB_PASSWORD = "DB_PASSWORD", ROOT_PASSWORD = "ROOT_PASSWORD" }
    timeout_seconds  = 600
    execute_on_apply = true
  },
  {
    name             = "lab-base"
    image            = "curlimages/curl:8.11.1"
    command          = ["sh", "-c"]
    args             = ["echo base start; sleep 45; echo base done"]
    execute_on_apply = true           # Terraform WAITS for it -> dependents start after it COMPLETES
    needs_db         = false          # no Cloud SQL proxy / DB env needed
    needs_secrets    = false
  },
  {
    name            = "lab-dependent"
    image           = "curlimages/curl:8.11.1"
    command         = ["sh", "-c"]
    args            = ["echo dependent start"]
    depends_on_jobs = ["lab-base"]
    needs_db        = false
    needs_secrets   = false
  }
]
cron_jobs = [{
  name     = "lab-cron"
  schedule = "0 3 * * *"              # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  args     = ["echo gke cron ran"]
}]
additional_services = [{
  name  = "nginx"                     # -> Service <SERVICE>-nginx, env NGINX_URL
  image = "nginx:alpine"
  port  = 80
}]
```

#### Étape 2 — Appliquer {#step-2--apply-8}

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE
kubectl logs -n "$NS" job/"$SERVICE"-lab-base --all-containers

kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # gke cron ran

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $NGINX_URL'         # http://<SERVICE>-nginx:80
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import os,urllib.request; r=urllib.request.urlopen(os.environ['NGINX_URL']); print(r.status, r.read(60))"
# 200 b'<!DOCTYPE html>...'
```

*L'ordonnancement des jobs, les CronJobs et les services auxiliaires ont été vérifiés sur `App_GKE`, Groupe 11 ; le test Mealie du 12/08/2026 valide le Groupe 11 sur ce module.*

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les jobs de `initialization_jobs` s'exécutent **en même temps** que le composant `db-init` intégré ; un job portant le même nom le remplace. Un tel remplacement doit tout de même créer le rôle et la base de données, sans quoi Mealie ne peut pas démarrer.
- **`needs_db` et `needs_secrets` sont abandonnés sur Mealie.** La configuration de Mealie ne copie que les champs de job listés depuis votre liste, et ces deux-là n'en font pas partie. Par conséquent, chaque job que vous ajoutez reçoit la valeur par défaut du socle (le proxy Cloud SQL et l'environnement de base de données). C'est sans conséquence pour les jobs de lab ci-dessus ; cela coûte seulement un sidecar. *Code uniquement.*
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods compagnons comptent pour une ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []             # back to the built-in db-init alone
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, observer son fonctionnement et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et consulter les paramètres du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite aucun élément externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur Cloud Build qui compile et déploie automatiquement l'application lorsque du code est poussé vers le dépôt GitHub configuré. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub (PAT) utilisé pour authentifier Cloud Build auprès du dépôt GitHub. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. Préféré pour les dépôts au niveau de l'organisation. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration avancée pour le déclencheur Cloud Build. Utilisé uniquement lorsque enable_cicd_trigger est à true. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule le pipeline CI/CD vers un pipeline Google Cloud Deploy géré. Nécessite que enable_cicd_trigger soit défini sur true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Étapes Cloud Deploy (Cloud Deploy Stages). Définit le pipeline de promotion. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` n'est **pas présent sur le formulaire de Mealie** (il appartient au groupe 0) et le wrapper ne le transmet pas, la règle utilise donc le mode par défaut du socle. Relisez le mode plutôt que de le supposer.

#### Étape 2 — Appliquer {#step-2--apply-9}

**Update** (le formulaire avertit que l'opération n'est pas update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

*Vérifié sur `App_GKE`, Groupe 12 ; la base de référence Mealie du 12/08/2026 n'a pas exécuté le Groupe 12.* **Cela ne bloque rien en soi.** Avec la règle par défaut, `ALWAYS_ALLOW`, toutes les images s'exécutent. Les images ne sont refusées que lorsque la règle du projet exige des attestations **et** que le cluster vérifie les images. Ces deux éléments sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et ils s'appliquent ensuite à chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Mealie est une image pré-construite sans Dockerfile dans sa configuration. Un déclencheur de build n'a donc de sens que si vous maintenez votre propre dépôt d'images Mealie et définissez `container_image_source = "custom"` avec votre propre configuration de build.

Avec un dépôt et un jeton, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez à l'aide de `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez un commit (push) et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` nécessitent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une politique qui exige des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestataire de la politique, y compris lors des retours arrière. `Services_GCP` possède son propre attestataire, l'image de cette application est donc refusée tant qu'il ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus `image policy webhook`.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de chaque espace de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est rejeté au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS partagé dans le pod de Mealie, prouver que les fichiers survit à un remplacement de pod, et comprendre que la machine virtuelle NFS fournit également Redis.

**Vous allez :** activer NFS sur un chemin de lab · écrire, redémarrer, lire · observer le changement de stratégie de déploiement · comprendre pourquoi Mealie n'a pas besoin de NFS.
**Temps :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs a la valeur true. (ex. : '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (inline). L'ID de déploiement est ajouté pour garantir l'unicité. (par ex., 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est recherché ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
```

La base de référence de Mealie a NFS **désactivé** : ses fichiers résident dans le bucket `/app/data` et ses données dans PostgreSQL, de sorte que rien dans Mealie n'écrit sur le partage. Ce lab illustre le mécanisme. Ne montez pas NFS sur `/app/data` — le montage du bucket s'approprie ce chemin. `job_active_deadline_seconds` n'est pas transmis au socle sur Mealie, il est donc omis.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Le modèle de pod change et le pod est recréé (stratégie Recreate). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# NFS also carries Redis
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # REDIS empty: enable_redis is off
kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'      # Recreate while NFS is mounted
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-11}

- Définir `enable_redis = true` tout en définissant `enable_nfs = false` et sans `redis_host` : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS. Des valeurs `NFS_SERVER_IP` et `REDIS_HOST` égales signifient que le NFS est indispensable (load-bearing), même si le partage est vide.
- Avec `enable_nfs = false` à nouveau, la stratégie déduite revient à `RollingUpdate` — vérifiez `.spec.strategy.type`.
- *Les montages NFS ont été vérifiés sur `App_GKE`, Groupe 13 ; non réexécutés sur Mealie.*

#### Points de vigilance {#watch-out-for-11}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-11}

```hcl
enable_nfs                  = false
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Ajouter un second bucket et un montage GCS Fuse à côté du propre montage `/app/data` de Mealie sans le perdre, écrire en tant qu'utilisateur de Mealie, et chiffrer les buckets avec une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec versionnage · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Configurations des buckets Cloud Storage. Mealie ne requiert pas de stockage de fichiers ; conservez la valeur par défaut à moins d'avoir besoin de buckets supplémentaires. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse. Monte des buckets GCS via CSI. |
| `manage_storage_kms_iam` | `false` | **No** | Lorsque cette valeur est à true, crée un trousseau de clés KMS CMEK et accorde au compte de service GCS le rôle de chiffreur/déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, crée une clé KMS Artifact Registry et active le chiffrement au repos des images de conteneurs. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définir à 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Yes | Lorsque cette valeur est à true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP, soit 30. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définissez sur 0 pour désactiver. (par ex., 30) REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : la définition de 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets
  versioning_enabled = true
}]
gcs_volumes = [
  {
    name       = "assets"              # matches name_suffix, so bucket_name is derived
    mount_path = "/srv/gcs"
    readonly   = false
    # mount_options REPLACES the defaults, so restate them; uid/gid 911 is the user
    # Mealie's start script switches to
    mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                     "uid=911", "gid=911", "file-mode=0664", "dir-mode=0775"]
  },
]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

**Vos entrées `gcs_volumes` sont ajoutées au propre montage `/app/data` de Mealie.** Seule une entrée nommée `data` le remplace, n'utilisez donc pas ce nom. Avec un autre chemin, les téléversements de Mealie se déplacent vers le disque éphémère du pod et le remplacement de pod suivant fait perdre chaque image de recette ; sans les options `uid=911`/`gid=911`, Mealie ne peut pas les écrire.
*Code uniquement.* `storage_buckets` prend la valeur par défaut `[]` ici ; le bucket `data` provient de la configuration de Mealie quel que soit le contenu de cette liste.

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne résistent pas aux mises à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'df -h /app/data /srv/gcs'                  # BOTH on gcsfuse
kubectl exec -n "$NS" "$WL" -c "$APP" -- su -s /bin/sh -c 'echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK' "$(kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'getent passwd 911 | cut -d: -f1')"
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

`kubectl exec` s'exécute en tant que root ; la seconde commande écrit avec l'UID 911, l'utilisateur sous lequel Mealie s'exécute. Si `getent` ne renvoie rien dans votre version d'image, écrivez plutôt en tant que root et lisez le propriétaire avec `ls -ln /srv/gcs`. *Les montages GCS Fuse et les volumes fournis par le module ont été vérifiés sur `Odoo_GKE`, Groupe 14 ; non réexécutés sur Mealie.*

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

#### Pour aller plus loin {#explore-further-12}

- **Prouvez que les propres téléversements de Mealie persistent :** téléversez une photo dans une recette, puis `kubectl delete pod -n "$NS" -l app="$APP"`, attendez le nouveau pod et rechargez la recette. L'image est toujours présente car elle réside dans `gs://gcs-$SERVICE-data/`.
- Supprimez les options `uid`/`gid`/mode et écrivez à nouveau. Sur un Deployment, le montage appartiendra alors à root et le processus exécuté avec l'UID 911 obtiendra généralement `Permission denied` — le pilote GKE Fuse ne définit pas de propriétaire inscriptible par défaut pour les utilisateurs non root. (Sur un StatefulSet avec `stateful_fs_group` défini, le groupe fsGroup le rend inscriptible par le groupe à la place — c'est ainsi que cela a fonctionné lors des tests.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` **ne** tolère **pas** la mise à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **ainsi que son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []        # Mealie's own /app/data mount stays
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---


---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** voir exactement quelles variables Redis le module injecterait dans Mealie, et pourquoi Mealie laisse Redis désactivé.

**Vous allez :** activer Redis sur la VM NFS partagée · lire les variables injectées · constater que `redis_auth` n'est pas disponible sur ce module.
**Temps :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** `enable_nfs = true` (Lab 13) ou un `redis_host` personnel, car sans l'un ni l'autre, aucun hôte Redis ne peut être injecté.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_nfs   = true          # Lab 13: the NFS VM also runs Redis
enable_redis = true
redis_port   = "6380"        # changes only what is injected
```

**Mealie n'utilise pas Redis.** Il ne possède aucun paramètre Redis ; sa mise en cache et ses tâches de fond s'exécutent dans son propre processus avec PostgreSQL. `enable_redis` (par défaut `false`) ajoute uniquement des variables d'environnement. `redis_auth` correspond au groupe 0 du formulaire de Mealie et n'est **pas transmis** au socle, de sorte qu'aucun mot ne peut jamais y être injecté. *Code uniquement.*

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update**. Le pod bascule avec les nouvelles variables (et le montage NFS, si vous l'avez activé). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{"\n"}{end}' | grep REDIS
# REDIS_HOST  <the NFS server IP>
# REDIS_PORT  6380
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # equal
```

*Les variables injectées ont été vérifiées sur `App_GKE`, groupe 15 ; non réexécutées sur Mealie.*

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true` avec `enable_nfs = false` et sans `redis_host` : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS.

#### Points de vigilance {#watch-out-for-13}

- Rien dans Mealie ne lit ces variables ; laisser Redis actif ne coûte rien mais ne prouve rien non plus.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
enable_nfs   = false
redis_port   = "6379"
```

---


---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** trouver la véritable identité PostgreSQL de Mealie et les noms `POSTGRES_*` sous lesquels il la lit, ajouter une extension et alterner le mot de passe avec un redémarrage planifié.

**Vous allez :** lire la base de données, le rôle et les alias · installer `pg_trgm` · activer la rotation automatique, exécuter une rotation et redémarrer Mealie avec le nouveau mot de passe.
**Temps :** 35 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** un export de la base de données au préalable (Lab 17) si les données ont de l'importance.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Moteur de base de données Cloud SQL à provisionner. Mealie requiert PostgreSQL ; conservez la valeur par défaut. (par ex. 'POSTGRES_15') |
| `application_database_name` | `"mealie"` | Yes | Nom de la base de données à créer au sein de l'instance Cloud SQL. (par ex. 'mealie') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles dérivent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservée pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"mealie"` | Yes | Nom d'utilisateur de la base de données créé pour l'application. (par ex. 'mealie') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles dérivent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservée pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **No** | Longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Yes | Active l'installation des extensions PostgreSQL listées dans postgres_extensions. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application (par ex. ['uuid-ossp', 'pg_trgm']). |
| `enable_mysql_plugins` | `false` | Yes | Permet l'installation de plugins MySQL. Non applicable à Mealie (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Yes | Liste des plugins MySQL. Non applicable à Mealie (PostgreSQL uniquement). |
| `enable_auto_password_rotation` | `false` | Yes | Active la rotation automatique du mot de passe de l'utilisateur de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Yes | Temps en secondes à attendre après l'écriture d'un nouveau mot de passe de base de données dans Secret Manager avant de redémarrer les pods GKE (par ex. 90). |
| `db_host_env_var_name` | `"POSTGRES_SERVER"` | Yes | Nom de variable d'environnement supplémentaire pour exposer l'hôte de la base de données aux côtés du DB_HOST standard. Mealie lit son hôte Postgres à partir de POSTGRES_SERVER. (par ex. 'DB_HOSTNAME') |
| `db_name_env_var_name` | `"POSTGRES_DB"` | Yes | Nom de variable d'environnement supplémentaire pour exposer le nom de la base de données aux côtés du DB_NAME standard. Mealie lit le nom de sa base de données Postgres à partir de POSTGRES_DB. (par ex. 'DB_DATABASE') |
| `db_password_env_var_name` | `"POSTGRES_PASSWORD"` | Yes | Nom de variable d'environnement supplémentaire pour exposer le secret du mot de passe de la base de données aux côtés du DB_PASSWORD standard. Mealie lit son mot de passe Postgres à partir de POSTGRES_PASSWORD. (par ex. 'WORDPRESS_DB_PASSWORD') |
| `db_port_env_var_name` | `"POSTGRES_PORT"` | Yes | Nom de variable d'environnement supplémentaire pour exposer le port de la base de données aux côtés du DB_PORT standard. Mealie lit son port Postgres à partir de POSTGRES_PORT. (par ex. 'DB_PORT_NUMBER') |
| `db_user_env_var_name` | `"POSTGRES_USER"` | Yes | Nom de variable d'environnement supplémentaire pour exposer l'utilisateur de la base de données aux côtés du DB_USER standard. Mealie lit son utilisateur Postgres à partir de POSTGRES_USER. (par ex. 'DB_USERNAME') |

**Ce qui est actif dans ce groupe sur Mealie.**

- Les cinq champs `db_*_env_var_name` utilisent par défaut les noms propres de Mealie — `POSTGRES_SERVER`,
  `POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` — et sont transmis au
  socle, qui injecte chaque valeur sous ce nom supplémentaire à côté des variables `DB_*`
  standard. **C'est ainsi que Mealie trouve sa base de données ; ne les modifiez pas et ne les effacez pas.** L'enregistrement de test
  qualifie `POSTGRES_SERVER` d'essentiel et l'a laissé intact.
- `application_database_name` et `application_database_user` atteignent la configuration de Mealie mais
  ne modifient rien : le socle nomme toujours la base de données et le rôle d'après le service.
- `database_type` est transmis, mais le socle récupère le moteur à partir de la configuration de Mealie
  (`POSTGRES_15`), de sorte que le champ ne modifie pas le moteur. Il alimente en revanche les vérifications lors du plan — `NONE` avec la valeur par défaut
  `enable_cloudsql_volume = true` fait échouer le plan. *Code uniquement.*
- `enable_mysql_plugins` / `mysql_plugins` n'ont aucun effet sur PostgreSQL.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_postgres_extensions     = true
postgres_extensions            = ["pg_trgm"]   # an example; Mealie needs no extension
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Étape 2 — Appliquer {#step-2--apply-13}

Crée le job d'extensions, le job de rotation `<service>-pw-rotator` et le déclencheur Eventarc
`<service>-pw-rot-trigger`. 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
# The real database and role, and the names Mealie reads them under
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep "^${APP}"
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
  'echo "DB_HOST=$DB_HOST POSTGRES_SERVER=$POSTGRES_SERVER DB_NAME=$DB_NAME POSTGRES_DB=$POSTGRES_DB DB_USER=$DB_USER POSTGRES_USER=$POSTGRES_USER"'
# expect each pair equal; the host is 127.0.0.1 (the proxy sidecar)

# Extensions, checked from inside Mealie's container with its own database driver
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import os,psycopg2; c=psycopg2.connect(host=os.environ['POSTGRES_SERVER'],port=os.environ['POSTGRES_PORT'],dbname=os.environ['POSTGRES_DB'],user=os.environ['POSTGRES_USER'],password=os.environ['POSTGRES_PASSWORD']); cur=c.cursor(); cur.execute('select extname from pg_extension order by 1'); print([r[0] for r in cur])"

# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Si `import psycopg2` échoue pour votre version d'image Mealie, exécutez le même `select` dans **Cloud SQL
Studio**, en vous connectant en tant que rôle de la tâche 2 avec le mot de passe provenant
de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"` (définissez `DB_SECRET` comme ci-dessous). *Extensions et alias vérifiés sur `Odoo_GKE`, groupe 16 ; les enregistrements de test Mealie du 12-08-2026 indiquent que le
groupe 16 a réussi sur ce module.*

Exécutez maintenant une rotation complète :

```bash
DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)" \
  | grep -v -e github -e rotation | head -1)
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED
# Restart Mealie so it reads the new password, then check it reconnects
sleep 150
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/app/about"                    # 200
```

Connectez-vous ensuite et ouvrez une recette : `/api/app/about` répond sans toucher à la base de données, seule une
page connectée prouve donc que Mealie s'est reconnecté. Mealie lit `POSTGRES_PASSWORD` dans l'environnement à
chaque démarrage et n'en conserve aucune copie sur disque, un redémarrage suffit donc. *Rotation vérifiée sur
`Odoo_GKE`, groupe 16 ; non réexécutée sur Mealie.*

#### Pour aller plus loin {#explore-further-14}

- Testez `postgres_extensions = ["not_a_real_ext"]` et consultez le journal du job d'extensions pour voir l'échec
  clairement rapporté.

#### Points de vigilance {#watch-out-for-14}

- **Redémarrer après une rotation.** Le pod en cours conserve le mot de passe avec lequel il a démarré ; dès que l'ancien
  mot de passe est désactivé, les nouvelles connexions à la base de données issues de ce pod peuvent échouer jusqu'à son redémarrage.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager tandis que la base de données conserve l'ancien — les connexions à la base de données échouent jusqu'à ce que le job `db-init` soit relancé (il exécute `ALTER ROLE … PASSWORD` à partir du secret actuel). La rotation est la méthode prise en charge pour changer le mot de passe.
- **Ne modifiez pas `db_host_env_var_name` ni ses équivalents** (ci-dessus).

#### Rétablir {#revert-14}

`enable_postgres_extensions = false`, `postgres_extensions = []` (les extensions installées restent dans la base de données — sans conséquence), `enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ; le mot de passe actuel reste valide). Laissez les champs `db_*_env_var_name` sur leurs valeurs par défaut.

---


---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Effectuer un export de base de données à la demande, le retrouver dans le bucket de sauvegarde et savoir comment en restaurer un.

**Vous allez :** lancer un export maintenant et trouver le fichier · voir ce qu'une restauration nécessite.
**Durée :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Une restauration (étape 2) nécessite un second déploiement. Le planning et la rétention (`backup_schedule`, `backup_retention_days`) se trouvent dans le groupe 7 du formulaire de Mealie (lab 7).

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_backup_import` | `false` | **Non** | Exécute le job d'import `<SERVICE>-db-import`, en restaurant `backup_file` dans une base de données **vide**. L'opération est refusée si la base de données contient déjà des tables. Nécessite une base de données et un `backup_file` (vérifications au moment de la planification). |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_file` | `"backup.sql"` | Yes | Nom de fichier de la sauvegarde à importer. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde (par ex. 'sql', 'tar', 'gz', 'auto'). |

#### Étape 1 — Effectuer un export {#step-1--take-an-export}

```bash
kubectl get cronjob -n "$NS"                                   # the database export CronJob
EXPORT_CJ=$(kubectl get cronjob -n "$NS" -o name | grep -i export | head -1 | cut -d/ -f2); echo "$EXPORT_CJ"
kubectl create job lab-export-now --from=cronjob/"$EXPORT_CJ" -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -r -l "gs://gcs-$SERVICE-backups/"           # backups/backup-<time>.tar.gz and, once there are images, files/data/
```

*Export vérifié sur `Odoo_GKE`, groupe 17 ; non relancé sur Mealie.*

#### Étape 2 — Une restauration, si vous en avez besoin {#step-2--a-restore-if-you-need-one}

Une sauvegarde réalisée par ce module contient la base de données (recettes, utilisateurs, plans de repas). Les images des recettes se trouvent dans le bucket `gcs-$SERVICE-data` ; le job de sauvegarde les copie dans le dossier `files/` du bucket de sauvegardes. Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site qui contient déjà des données, l'import s'arrête et ne modifie rien. Restaurez donc dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un second déploiement avec **un autre `application_name`**, le `application_version` de l'ancien site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais ne démarre pas Mealie.
3. Copiez le fichier d'un bucket à l'autre. `<NEW_SERVICE>` est le nom de service du nouveau
   déploiement :

   ```bash
   gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"
   gcloud storage rsync -r "gs://gcs-$SERVICE-backups/files" "gs://gcs-<NEW_SERVICE>-backups/files"   # the files from the buckets; leave this out if there is no folder files/
   ```

4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-db-import` restaure la sauvegarde avant le démarrage de Mealie :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l'**ancien** site et ouvrez une recette avec une image. Les mots de passe de l'ancien site s'appliquent, de même que celui de l'administrateur ; le mot de passe contenu dans le secret du nouveau site ne s'applique pas.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

*Ces étapes sont lues à partir du code ; la restauration n'a pas été exécutée sur Mealie.*

#### Pour aller plus loin {#explore-further-15}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et listez son contenu (`tar tzf <file>`) : `database.sql`. Les tables de Mealie (`recipes`, `users`, `groups`, …) y figurent.
- Mealie dispose également de sa propre fonction de **sauvegarde** (Admin → Backups) qui archive sa base de données et son dossier de données au format zip dans `/app/data/backups`, sur le bucket présent ici. Elle complète l'export de la plateforme plutôt qu'elle ne le remplace. *Comportement propre au produit Mealie ; non testé ici.*
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-15}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- `backup_file` est un nom de fichier, et non une URI `gs://`.
- Supprimez votre Job manuel ensuite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-15}

Rien à annuler : l'export n'a modifié aucun paramètre.

---


---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Exposer l'application en HTTPS via l'équilibreur de charge global Gateway API — avec un certificat `nip.io` zéro configuration ou votre propre domaine — et contrôler son IP statique.

**Vous allez :** relire la passerelle Gateway déjà créée par le socle · voir sa sonde de santé refléter la sonde de vivacité de Mealie · ajouter votre propre domaine · comprendre les effets de la désactivation de la passerelle et du renommage de l'IP statique.
**Durée :** 40 min (l'émission du certificat représente l'essentiel) · **Coût :** un équilibreur de charge applicatif externe global (Application Load Balancer) et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_domain` | `true` | **Non** | Provisionne une ressource Ingress Kubernetes pour acheminer le trafic en utilisant les noms d'hôtes spécifiés dans application_domains. |
| `application_domains` | `[]` | **Non** | Noms de domaines personnalisés à associer à l'Ingress de l'application. Utilisé uniquement lorsque enable_custom_domain est défini sur true. (ex. : ['analytics.example.com']) |
| `reserve_static_ip` | `true` | Oui | Provisionne une adresse IP externe statique globale pour l'équilibreur de charge. Recommandé pour les déploiements de production. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laissez vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-14}

La configuration de base a déjà activé la Gateway (`enable_custom_domain = true`, `application_domains = []`, `reserve_static_ip = true`), commencez donc directement par l'étape 3 pour la relire. Pour ajouter votre propre domaine :

```hcl
enable_custom_domain = true
application_domains  = ["recipes.example.com"]   # your domain
reserve_static_ip    = true
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. Un certificat Certificate Manager pour votre domaine est ajouté à la carte de certificats de la passerelle (Gateway) ; l'IP de la passerelle ne change pas. Après l'apply, créez un enregistrement `A` pour le domaine pointant vers l'IP de la passerelle (`$GW_IP`). Le module ne fournit à Mealie aucun paramètre d'URL publique (`BASE_URL`, lab 6), de sorte que rien ne change dans le pod ; définissez vous-même `BASE_URL` si les e-mails de Mealie doivent pointer vers le nouvel hôte.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours

# The Gateway health check mirrors the liveness probe (health_check_config on Mealie, Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/app/about

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/app/about"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'   # https://<a-b-c-d>.nip.io (or your domain); Mealie does not read it
```

Une passerelle fraîchement créée peut renvoyer `404`/`502` ou refuser TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et l'émission du certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module durant cette période. *Vérifié sur `App_GKE`, groupe 19 ; non relancé sur Mealie. Le fichier `config/deploy.tfvars` intégré au module ayant désactivé la passerelle à ce moment-là, il est très probable que le socle du 2026-08-12 ne l'ait pas testée.*

#### Pour aller plus loin {#explore-further-16}

- **Confirmer l'absence de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé comme `ClusterIP`, de sorte que rien n'atteint les pods contournant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne sont pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Désactiver la passerelle** (`enable_custom_domain = false`) : la passerelle, le certificat et l'IP globale sont supprimés, une IP régionale `$SERVICE-lb-ip` est réservée, et le Service devient un `LoadBalancer` sur le port de Service HTTP standard 9000. Lisez la nouvelle adresse avec `kubectl get svc "$SERVICE" -n "$NS"`. Réactivez-la ensuite.
- **Renommage d'IP statique (non sûr pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag"]` et confirmez que rien ne change : le socle fusionne `network_tags` en une valeur que personne ne lit.

#### Points de vigilance {#watch-out-for-16}

- Activer ou désactiver la Gateway modifie l'adresse publique : activée, l'IP du LB régional est libérée ; désactivée, une nouvelle IP régionale est réservée. Mettez à jour les enregistrements DNS et les favoris en conséquence.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également l'adresse mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-16}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = []
```

Si vous avez renommé l'IP statique ou désactivé puis réactivé la passerelle, l'adresse publique a changé — relisez `HOST` et `URL` (tâche 1, étape 4). Supprimez tout enregistrement DNS que vous auriez créé.

---


---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la politique associée au service backend de la Gateway · observer le passage de 200 à 403 des sondes SQLi/XSS · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et le répartiteur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR admin. IP autorisées pour l'accès privilégié. (ex. : ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Yes (Oui) | Active Cloud CDN sur le backend de l'Ingress GKE. S'applique uniquement lorsque enable_custom_domain est défini sur true. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 5) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update** (avertissement : `enable_cloud_armor` ne supporte pas les mises à jour). Si la Gateway n'était pas déjà active (Lab 19 annulé), elle est créée maintenant avec un certificat `nip.io`, et l'IP du LB régional est libérée. ~10 minutes, plus le temps d'obtention du certificat.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules.priority,rules.action,rules.description)"
# 100 allow (admin), 1000-1003 deny(403), 2000 rate_based_ban, 2147483647 allow

BS=$(gcloud compute backend-services list --project="$PROJECT" --global \
  --filter="securityPolicy~$SERVICE-waf-policy" --format="value(name)")
echo "Backend service: $BS"
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="yaml(securityPolicy,enableCDN)"
# securityPolicy: .../<SERVICE>-waf-policy   enableCDN: false

export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

*Vérifié sur `Odoo_GKE`, groupe 21 — erreur 403 XSS/SQLi après environ 7 min ; non relancé sur Mealie.*

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-17}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/app/about"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-17}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor ne protège que la Gateway. Une IP L4 externe restante sur le Service (section *Pour aller plus loin* du Lab 19) n'est pas protégée.
- **CDN devant Mealie :** les réponses `/api/` de Mealie sont propres à chaque utilisateur. Laissez le CDN désactivé à moins d'avoir vérifié que ces réponses ne sont pas cachables.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-17}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La stratégie est détachée et supprimée ; si aucune autre fonctionnalité des groupes 19 à 21 ne retient la passerelle, celle-ci est supprimée et une IP d'équilibreur de charge régional est réservée à nouveau (relisez `HOST`, tâche 1).

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume de Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique les périmètres VPC Service Controls autour des API GCP utilisées par ce module. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement si le champ est vide. (par ex., ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la règle Access Context Manager de VPC-SC. Découvert automatiquement à partir du projet si le champ est vide. |
| `enable_audit_logging` | `false` | **No** | Active Cloud Audit Logs de manière détaillée pour tous les services GCP pris en charge dans le projet. |

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # a pod start reads the database secret
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-18}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-18}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) pour chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-18}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — contrôleur, pods, autoscaler, budget de perturbation et volumes :

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Mettez à l'échelle (scale)** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration, pas un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le nouvel apply suivant). Le HPA ne réduit jamais la mise à l'échelle en dessous de 1 réplica, donc `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; le nouveau tag est mis en miroir (aucun build) et le pod est remplacé lors d'une mise à jour progressive (rolling update). Mealie migre son schéma au démarrage — effectuez un export au préalable (lab 17).

4. **Redémarrez les pods** pour prendre en compte les secrets renouvelés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, db-export, your cron jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Relancer un job de configuration de base de données** (par exemple après un changement manuel de mot de passe) en le recréant à partir de sa définition. Sur Mealie, le job qui crée le rôle et définit son mot de passe est `db-init` :

   ```bash
   kubectl get job "$SERVICE-db-init" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-init-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-init-rerun" -n "$NS"
   ```

7. **Inspectez la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc du point de vue de l'application elle-même plutôt qu'en vous connectant depuis votre poste de travail :

   ```bash
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # the proxy's connections to the instance
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Mealie start-up (privilege drop, migrations) and request log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="gkeapp"` pour l'application uniquement, ou `severity>=ERROR` pour les échecs.

2. **Surveillance** — avec `support_users` configuré (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et consultez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (tests de disponibilité, Lab 10). La page **Kubernetes Engine → Workloads** indique l'utilisation du processeur et de la mémoire ainsi que le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la Gateway active (labs 19 à 21), **Network services → Load balancing** affiche le taux de requête, la latence et l'état des serveurs backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque ce module a été testé groupe par groupe sur un projet réel.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes considéraient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* (Le cluster '…' a été découvert… mais son état n'a pas pu être lu) et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde** (probe kill), et non un manque de mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un 200 littéral au niveau du pod (tâche 2, étape 3).
- **Mealie ne démarre pas ou se connecte avec une erreur de base de données :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (lab 6), vérifiez la règle NetworkPolicy de Cloud SQL. Après une rotation de mot de passe, redémarrez les pods (lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` renvoie `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement en arrière-plan.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (lab 8 ; augmentez le quota ou utilisez des suffixes binaires pour la mémoire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La Gateway renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la Gateway nécessite un `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas instructif ; fiez-vous à la réponse HTTP passant par l'équilibreur de charge.
- **Un paramètre a été "applied" mais rien n'a changé :** consultez la section *Attention à* (Watch out for) du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un module socle), et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur "Missing Resource Identity After Update" :** un bug du fournisseur. Relancez **Update** sans modification ; lors des tests, la deuxième exécution a fonctionné dans les deux cas.
- **La construction ou la mise en miroir de l'image a échoué :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / d'autorisation provenant de l'application :** le pod s'exécute en tant que compte de service (SA) Kubernetes lié via Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (**Delete**). Delete lance `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : la charge de travail et l'espace de noms Kubernetes, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS, les jobs Kubernetes, la passerelle et les adresses IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que laissent les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 9 | Vos fichiers SQL intermédiaires | `gcloud storage rm "gs://gcs-$SERVICE-backups/sql/**"` (ou supprimés avec le bucket) |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 5 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la Gateway |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son répartiteur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes spécifiques à Mealie pour les tâches 3 à 6 {#mealie-specific-notes-for-tasks-36}

- **Connaître le mot de passe administrateur.** Le premier mot de passe est généré (`admin_password_secret`, tâche 2). Une base de données restaurée à partir d'un site plus ancien peut réintroduire le mot de passe public d'origine ; le déploiement suivant le remplace.
- **Où se trouvent les données de Mealie.** Les recettes, les utilisateurs et les plans de repas sont dans PostgreSQL ; les images de recettes et autres fichiers sont dans `gs://gcs-$SERVICE-data/` (monté sur `/app/data`). Le job de sauvegarde (lab 17) copie également les images dans `files/data/` du bucket de sauvegardes. Ce bucket est supprimé avec le déploiement : copiez ailleurs ce que vous souhaitez conserver.
- **Les fichiers importés ont disparu après le remplacement d'un pod :** vérifiez que `/app/data` est toujours un point de montage `gcsfuse` (`kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /app/data`). Une entrée `gcs_volumes` nommée `data` remplace le montage Mealie (lab 14).
- **`Permission denied` sous `/app/data` :** Mealie s'exécute avec l'uid/gid 911 après que son script de démarrage a abandonné ses privilèges ; le montage du bucket doit comporter `uid=911,gid=911`. Si vous surchargez `PUID`/`PGID` dans `environment_variables`, modifiez les options de montage en conséquence (lab 14). Le script de démarrage de Mealie exécute également `chown -R` sur `/app`, ce que GCS Fuse ne prend pas en charge ; les erreurs qui en résultent dans les logs sont attendues et sans gravité.
- **Mealie ne parvient pas à joindre sa base de données :** `POSTGRES_SERVER` et ses homologues doivent toujours être définis (tâche 2, lab 16). Des champs `db_*_env_var_name` effacés laissent Mealie sans hôte de base de données.
- **Mises à niveau.** Un nouveau `application_version` met en miroir le tag et remplace le pod ; Mealie migre son schéma au démarrage. Exportez d'abord (lab 17) ; une base de données migrée ne peut pas revenir à une image plus ancienne.
- **Suppression (tear-down).** La suppression du déploiement supprime la base de données, le bucket `data` contenant toutes les images de recettes, ainsi que le bucket de sauvegardes. Exportez la base de données et copiez le bucket au préalable si vous en avez besoin.


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objet et les fonctionnalités du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affiché dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `40` | **No** (Non) | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde des crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Métadonnées uniquement. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Laissez vide pour une découverte automatique. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline). |
| `resource_creator_identity` | voir `variables.tf` | Oui | Compte de service du créateur (Creator SA). Attributions IAM. (ex. : 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour une découverte automatique. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster cible. Non référencé. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | Plage CIDR pour le sous-réseau GKE intégré. Non référencé. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Mode d'application pour la politique Binary Authorization. Non référencé. |
| `explicit_secret_values` | `{}` | Yes | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé. |
| `scripts_dir` | `""` | Yes | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Non référencé. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `prereq_subnet_cidr_override` | `""` | **No** (Non) | Remplacement du sous-réseau VPC intégré. Intégré (inline) uniquement. |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laisser vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification activée, définir cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie pouvant être stockée dans l'état Terraform, restreignez l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement, et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Identité de l'application | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime et mise à l'échelle | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres de runtime ne prennent effet qu'à la création |
| Lab 5 — Identity-Aware Proxy | Exiger une connexion Google en amont de l'application avec IAP |
| Lab 6 — GKE Backend & Cluster | Injecter des variables d'environnement et des secrets, verrouiller l'espace de noms avec une règle NetworkPolicy, prouver que Mealie joint toujours PostgreSQL et affiner les délais d'arrêt et de déploiement (rollout) |
| Lab 7 — StatefulSet / PVC | Convertissez la charge de travail en un StatefulSet avec un disque persistant par pod et **prouvez** la persistance avec un enchaînement écriture-redémarrage-lecture |
| Lab 8 — Quota de ressources | Plafonnez la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les rolling updates continuent de fonctionner |
| Lab 9 — Fiabilité | Maintenez l'application disponible pendant les mises à niveau des nœuds avec un PodDisruptionBudget et répartissez les réplicas entre les zones |
| Lab 10 — Observabilité | Ajustez les sondes de démarrage, de vivacité et de disponibilité (readiness) (qui pilotent également la sonde de santé de la Gateway), et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — Stockage NFS | Déplacez le montage NFS partagé, prouvez que les fichiers survivent à un redémarrage, et découvrez pourquoi le NFS fournit également Redis |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le pod avec GCS Fuse, écrivez-y en tant qu'utilisateur applicatif non root et chiffrez-le avec une clé CMEK |
| Lab 15 — Cache Redis | Pointez l'application vers un hôte/port Redis et observez comment la définition d'un mot de passe modifie ce qui est injecté |
| Lab 16 — Database Backend | Trouver la véritable identité PostgreSQL de Mealie, voir les alias `POSTGRES_*` dont il dépend, ajouter une extension et effectuer une rotation du mot de passe avec un redémarrage planifié |
| Lab 17 — Backup & Maintenance | Programmer le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et voir ce qu'une restauration nécessite |
| Lab 19 — Accès et réseau | Placez l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôlez son IP statique |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
