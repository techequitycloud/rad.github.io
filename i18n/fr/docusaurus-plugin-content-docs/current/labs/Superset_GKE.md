---
title: "Superset sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Superset sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Superset_GKE.md @ ce7fdd13 sha256:0bec2b03469d -->

# Superset sur GKE Autopilot — Guide de lab {#superset-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Superset_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (Tâches 1 à 2) environ 45 à 60 minutes, dont une grande partie d'attente pour le premier apply, le build de l'image et le certificat de la Gateway ; chaque lab thématique 15 à 40 minutes ; l'ensemble des labs de bout en bout environ 9 à 10 heures.

Apache Superset est une plateforme open-source d'exploration et de visualisation de données : vous la connectez à des bases de données et des data warehouses SQL, explorez les données dans SQL Lab, et créez des graphiques et des tableaux de bord dans une interface web. Le module **Superset on GKE Autopilot** le déploie sous forme de Deployment Kubernetes sur le cluster GKE Autopilot partagé, avec sa base de données de métadonnées (utilisateurs, rôles, graphiques et tableaux de bord enregistrés, connexions aux bases de données) dans Cloud SQL pour PostgreSQL 15 derrière un sidecar Cloud SQL Auth Proxy, et une Gateway avec un certificat géré par Google sur un nom d'hôte `nip.io` en façade. Il s'agit d'un wrapper léger. Les éléments spécifiques à Superset proviennent de la configuration de l'application Superset partagée : une image personnalisée construite `FROM apache/superset:<application_version>` (par défaut `latest`, ce qui signifie `6.1.0`) qui ajoute le pilote PostgreSQL `psycopg2-binary` (l'image amont épurée n'en inclut aucun), un `superset_config.py` et un script de démarrage qui construisent le `SQLALCHEMY_DATABASE_URI` de Superset à partir des variables `DB_*` de la plateforme et lancent Gunicorn sur le port 8088 ; deux jobs d'installation, `db-init` (crée le rôle et la base de données) et `app-init` (exécute `superset db upgrade`, crée l'utilisateur `admin` et exécute `superset init`) ; et deux secrets générés, `SUPERSET_SECRET_KEY`, qui est la clé secrète Flask de Superset, et le mot de passe du premier administrateur. Le cache de Superset n'utilise Redis que si vous activez Redis (lab 15) ; par défaut, il est géré au sein du processus (in-process). Lorsque Redis est activé, chaque conteneur exécute également un worker Celery pour les requêtes SQL Lab asynchrones. Tout le reste — mise en réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_GKE.

Ce lab concerne l'exploitation du **module GKE et de la plateforme Google Cloud**, et non pas les fonctionnalités de graphiques de Superset. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Core (Tâches 1 à 2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, y compris la première connexion en tant qu'utilisateur administrateur généré. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Superset avec les valeurs par défaut, se connecter en tant qu'administrateur généré via la Gateway et trouver chaque ressource créée | 35–50 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que les opérateurs voient (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres de runtime prennent effet uniquement à la création | 30 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer la conversion automatique des valeurs ressemblant à des identifiants en Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Configurez le Service Kubernetes (affinité), la stratégie de déploiement et le délai de grâce, et verrouillez l'espace de noms avec une NetworkPolicy sans interrompre le trafic | 30 min | Non | Le service mesh nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en un StatefulSet avec un disque persistant par réplica, constater que Superset lui-même n'y écrit rien et **prouver** la persistance avec une opération écriture-redémarrage-lecture | 35 min | Oui (un disque de 10 GiB par réplica) | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible pendant les mises à niveau des nœuds avec un PodDisruptionBudget, et constater que la répartition par topologie (topology spread) n'est pas disponible sur ce module | 20 min | Oui (un deuxième réplica) | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage et de vivacité (qui pilotent également la vérification de santé de la Gateway), identifier les paramètres de sonde inactifs, et ajouter un test de disponibilité (uptime check) et une alerte personnalisée | 25 min | Petit (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Activer le montage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi NFS fournit également Redis | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur applicatif non-root et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Activer Redis pour le cache de Superset, voir ce qu'il lit, et comment plusieurs sites partagent le Redis du tenant | 15 min | Non | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Trouver l'identité de la base de données de métadonnées de Superset, ajouter des alias de variables d'environnement et exécuter une rotation de mot de passe de bout en bout | 40 min | Petit (job de rotation) | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifiez le CronJob d'export de la base de données, exécutez une sauvegarde à la demande et voyez quel fichier une restauration lit | 25 min | Petit (bucket de sauvegarde) | Un dump personnel à restaurer (facultatif) |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Consulter le Gateway déjà configuré sur le socle, le déplacer vers votre propre domaine et contrôler son IP statique | 40 min | Oui (équilibreur de charge global + IP) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Superset depuis la plateforme RAD, se connecter en tant qu'administrateur généré et localiser chaque ressource provisionnée.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en relisant la charge de travail, le job, le bucket, le secret ou la politique déployés.
- Reconnaître les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact
  Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin
  de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il
  existe déjà dans le projet cible et, sinon, le provisionne avant ce module
  (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Les droits IAM **Project Owner** (ou équivalent) sur le projet, afin de pouvoir lire les informations du cluster, de Cloud SQL,
  de Secret Manager et de Monitoring. `kubectl` nécessite au moins **Kubernetes Engine Developer**.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="superset"           # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --region="$LOCATION" --project="$PROJECT"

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
export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
export KEY_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~${PREFIX}-${APP}-key" --format="value(name)" --limit=1)   # SUPERSET_SECRET_KEY
export ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~${PREFIX}-${APP}-admin-password" --format="value(name)" --limit=1)   # first admin password
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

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

Ce que les valeurs par défaut vous apportent : un réplica Superset (2 vCPU / 2 GiB) mis à l'échelle automatiquement de 1 à 5 réplicas par un HPA ; un Deployment avec la stratégie `RollingUpdate` (NFS est désactivé) ; un sidecar Cloud SQL Auth Proxy, permettant à Superset d'atteindre PostgreSQL sur `127.0.0.1` ; une Gateway avec une IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; une base de données PostgreSQL et un utilisateur nommés d'après le service ; les secrets `SUPERSET_SECRET_KEY`, admin-password et database-password dans Secret Manager ; un bucket `gcs-<service>-data` qu'aucun composant ne monte ni n'écrit, ainsi que le composant `gcs-<service>-backups` du socle ; et un CronJob nocturne d'export de base de données. NFS et Redis sont **désactivés**.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Apache Superset (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste à sa valeur par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis compile l'image Superset avec Cloud Build, crée les secrets, l'espace de noms, les secrets Kubernetes synchronisés depuis Secret Manager et les buckets, et exécute les jobs ponctuels : le job `db-create` du socle, puis les jobs `db-init` et `app-init` de Superset (migrations, utilisateur administrateur, rôles ; cela peut prendre plusieurs minutes et dispose d'un maximum de 30 minutes). Enfin, elle crée le Deployment, qui devient actif une fois que `/health` répond (la sonde de vivacité (liveness) autorise environ 3 minutes après un délai initial de 60 secondes), ainsi que la Gateway. Un premier déploiement prend environ **25 à 45 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply tenant compte de Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique un succès, réexécutez le bloc de variables d'environnement de **Prerequisites** afin que `NS`, `SERVICE`, `PREFIX`, `DB_SECRET`, `KEY_SECRET` et `ADMIN_SECRET` soient renseignés, puis listez le contenu de l'espace de noms et trouvez l'adresse publique :

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est activée, le Service Superset est créé en tant que `ClusterIP` même si `service_type` a pour valeur par défaut `LoadBalancer`. Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser TLS pendant 5 à 15 minutes après avoir affiché `PROGRAMMED`, et le certificat `nip.io` prend généralement 10 à 60 minutes pour devenir `ACTIVE` ; patientez avant de diagnostiquer quoi que ce soit.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `project_id` | *(obligatoire)* | **No** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Superset est opérationnel via la Gateway. `/health` est le chemin de la sonde et répond par 200 avec `OK` sans session ; `/` redirige vers la page de connexion :

   ```bash
   curl -s -w " %{http_code}\n" "$URL/health"                          # OK 200
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                     # 302
   ```

   L'enregistrement du test a mesuré le code 302 pour `/` à la fois via le Service et via la Gateway.

2. Vérifiez la configuration attribuée à Superset :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo DB_HOST=$DB_HOST DB_NAME=$DB_NAME DB_USER=$DB_USER; echo SUPERSET_PORT=$SUPERSET_PORT SUPERSET_LOAD_EXAMPLES=$SUPERSET_LOAD_EXAMPLES; echo REDIS_HOST=[$REDIS_HOST]'
   ```

   Attendez-vous à `DB_HOST=127.0.0.1` (le sidecar proxy), `DB_NAME`/`DB_USER` égal au nom du service avec des underscores, `SUPERSET_PORT=8088`, `SUPERSET_LOAD_EXAMPLES=no` et un `REDIS_HOST` vide. Le fichier `SQLALCHEMY_DATABASE_URI` utilisé par Superset est composé à l'intérieur du conteneur au démarrage et n'apparaît pas dans la spécification du réplica (pod).

3. Vérifiez le chemin de la sonde au niveau du pod, de la manière dont kubelet l'appelle, sans suivre les redirections. La vérification de santé de la Gateway nécessite un code 200 littéral :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
     "import http.client as h; c=h.HTTPConnection('127.0.0.1',8088,timeout=5); c.request('GET','/health'); print(c.getresponse().status)"
   # 200
   ```

4. Lisez les logs des jobs de configuration, puis connectez-vous. Le job `app-init` crée l'utilisateur `admin` avec le mot de passe généré dans le secret `secret-<tenant><hash>-superset-admin-password` (sortie `admin_password_secret`).

   ```bash
   kubectl logs -n "$NS" job/"$SERVICE"-app-init --all-containers | grep -E "upgrade complete|Creating admin|already exists|initialisation complete"
   gcloud secrets versions access latest --project="$PROJECT" --secret="$ADMIN_SECRET"; echo
   ```

   Ouvrez `$URL` dans un navigateur et connectez-vous en tant que `admin` avec cette valeur. Vous pouvez modifier le mot de passe (**Settings → Info → Reset my password**) ; le secret ne suit pas cette modification. Une connexion ne faisait pas partie de l'enregistrement du test. Sur un site créé avant que le mot de passe administrateur n'ait son propre secret, le premier mot de passe reste la valeur de `SUPERSET_SECRET_KEY` jusqu'à ce que vous le changiez.

5. Découvrez ce que la ligne de base a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$PREFIX" --format="value(name)"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"
   ```

   **Ne faites pas pivoter la clé secrète de Superset** (`…-superset-key`). Il s'agit de la clé
   Flask de Superset (`SECRET_KEY`) : Superset signe les sessions avec elle et, selon la documentation de Superset, chiffre les
   mots de passe des connexions de base de données que vous ajoutez. Par conséquent, une nouvelle clé déconnecte tout le monde et
   rend ces mots de passe de connexion stockés illisibles.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un compartiment (bucket) **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant destinataires pour les alertes et notifications de surveillance. (ex. : ['admin@example.com', 'ops@example.com']) |
| `resource_labels` | `{}` | Oui | Libellés fusionnés avec les libellés de chaque ressource (aux côtés des propres libellés `application`, `deployment`, `tenant`, `managed-by`, `module` du module). |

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

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "GKE Application"
```

Attendu : les deux libellés sont présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord dont le titre commence par `GKE Application` (le lab 3 explique pourquoi il n'indique pas Superset). Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/health" >/dev/null; done`) pour voir les panneaux de requêtes et de processeur bouger.

#### Points de vigilance {#watch-out-for}

- Les clés/valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé non valide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` est réservé aux alertes. L'accès à l'application est contrôlé par l'IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

L'annulation (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité (uptime check) ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et découvrir où ils apparaissent · comprendre pourquoi `application_name` est fixe · voir comment `application_version` choisit la version lors d'un build personnalisé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** le `support_users` du lab 2 permet d'instancier le tableau de bord, ce qui fait apparaître le nom d'affichage.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"superset"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour la charge de travail GKE, le référentiel Artifact Registry et les secrets Secret Manager. Doit commencer par une lettre et comporter entre 1 et 20 caractères alphanumériques minuscules ou tirets (par exemple, « superset », « analytics »). |
| `application_version` | `"latest"` | Oui | Version de Superset à exécuter, sous forme de tag exact de son image. 'latest' désigne la version testée '6.1.0', afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. |
| `application_display_name` | `"Apache Superset"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'UI de la plateforme, la console GKE et les tableaux de bord de surveillance (par exemple, « Data Analytics Platform », « Superset Production »). |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objet de l'application. Renseigne le champ de description de la charge de travail GKE et la documentation de la plateforme (par exemple, « Apache Superset - Plateforme d'exploration de données et de visualisation sur GKE »). |

**Ce que chaque paramètre fait réellement dans ce module.**

- `application_display_name` n'est **pas appliqué**. Le socle récupère le titre du tableau de bord à partir
  de la configuration de Superset, qui ne comporte pas de nom d'affichage. Le tableau de bord est donc toujours
  intitulé `GKE Application …`, peu importe ce que vous saisissez. `application_description` est enregistré dans
  la configuration de la charge de travail et n'apparaît nulle part où vous pourrez le voir.
- `application_version` **choisit la version de Superset**. Il s'agit du tag de l'image `apache/superset`
  qui sert de point de départ au build, du tag de l'image construite et de la variable `APP_VERSION` ; toute modification
  déclenche un build et un nouveau déploiement. Un tag inexistant provoque l'échec du build, et le
  site en cours d'exécution reste inchangé. Passer à une version plus récente peut mettre à niveau la base de données de métadonnées lors du
  job `app-init` suivant, ce qui ne peut pas être annulé sans sauvegarde. La valeur par défaut, `latest`, correspond à la
  version testée `6.1.0` : une reconstruction ne permet pas d'obtenir une version plus récente.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Superset GKE (lab)"     # not applied: see above
application_description  = "Superset GKE lab walkthrough"
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Aucun changement visible ; pas de déploiement. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep -E "GKE Application|Superset GKE"   # still GKE Application
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Pour aller plus loin {#explore-further-1}

- **Changement de version :** `application_version = "6.1.0"` est la version testée que représente `latest`,
  donc sa définition ne change rien. Vérifiez d'abord quelle version vous exécutez (**Settings → About**), puis définissez un nouveau tag exact publié pour l'image, et ne passez pas à une version plus ancienne. Effectuez d'abord une sauvegarde
  (lab 17). Cloud Build s'exécute, le tag de l'image devient cette version
  (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`), les pods
  sont remplacés et **Settings → About** l'affiche.

#### Points de vigilance {#watch-out-for-1}

- Une modification de version déclenche un rebuild de l'image — cela teste Cloud Build autant que le module. Si le build échoue, par exemple sur un tag qui n'existe pas, la charge de travail conserve l'image précédente.
- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement.** Tous deux sont intégrés
  dans le nom de chaque ressource, y compris la base de données et la clé secrète.
- Une version plus récente peut exécuter de nouvelles migrations sur votre base de données
  de métadonnées ; effectuez d'abord une sauvegarde (lab 17).

#### Rétablir {#revert-1}

```hcl
application_display_name = "Apache Superset"
application_description  = "Apache Superset - Data Exploration and Visualisation Platform on GKE Autopilot"
application_version      = "latest"     # only if you changed it; latest means 6.1.0, so skip this after a move to a newer release
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et apprendre quels paramètres d'exécution ne sont appliqués que lors de la création de la charge de travail.

**Vous allez :** augmenter le seuil minimal et maximal du HPA et observer l'apparition d'un deuxième pod · allonger le délai d'expiration de l'équilibreur de charge · modifier la taille du pod et voir son remplacement · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Temps :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de processeur/mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si la charge de travail GKE est déployée. Définissez cette valeur sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer le conteneur de l'application Superset. Utile pour les déploiements progressifs ou les flux de travail privilégiant l'infrastructure. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (VPA). Lorsqu'il est activé, le HPA basé sur le processeur/la mémoire est désactivé pour éviter les conflits (par exemple, false). |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods (0 à 1 000). Définissez-le sur 1 ou plus pour éviter les délais de démarrage à froid de Superset. |
| `max_instance_count` | `5` | Oui | Nombre maximal de réplicas de pods autorisés à s'exécuter simultanément. Doit être supérieur ou égal à min_instance_count (par exemple, 5). |
| `timeout_seconds` | `600` | Oui | Délai d'attente (timeout) de la requête en secondes (0 à 3 600). À augmenter pour les requêtes Superset longues ou le rendu de graphiques (par exemple, 600). |
| `enable_cloudsql_volume` | `true` | Oui | Active le sidecar Cloud SQL Auth Proxy pour les connexions à la base de données (par exemple, true). |
| `cloud_sql_proxy_version` | `"2-alpine"` | Oui | Version de l'image du sidecar Cloud SQL Auth Proxy à déployer (par exemple, '2-alpine'). |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource Kubernetes Service. |
| `container_image_source` | `"custom"` | **Non** | Source de l'image de conteneur : 'custom' (par défaut, construit à partir du Dockerfile — requis pour ajouter psycopg2-binary et superset_config.py à l'image de base allégée) ou 'prebuilt' (utilise une image déjà étendue). |
| `container_image` | `"apache/superset:latest"` | Oui | Image de conteneur pré-construite. Utilise par défaut l'image officielle d'Apache Superset (par exemple, 'apache/superset:latest', 'apache/superset:4.1.0'). |
| `container_port` | `8088` | Oui | Port TCP sur lequel l'application Superset écoute à l'intérieur du conteneur. Superset utilise par défaut le port 8088 (par exemple, 8088). |
| `container_resources` | voir `variables.tf` | Oui | Limites des ressources du conteneur. Superset requiert au moins 2 vCPU et 2 Gi pour un fonctionnement optimal. Exemple : &#123; cpu_limit = "2000m", memory_limit = "2Gi" }. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du service Kubernetes. Utilisez 'http1' pour le protocole HTTP/1.1 standard (par défaut pour Superset). |
| `container_build_config` | voir `variables.tf` | Oui | Configuration personnalisée du build de conteneur. Requise lorsque container_image_source='custom'. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = "." }. |
| `enable_image_mirroring` | `true` | **Non** | Active la mise en miroir des images de conteneurs vers Artifact Registry. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des pull. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin de montage pour le socket Unix Cloud SQL (par ex., '/cloudsql'). Utilisé uniquement lorsque enable_cloudsql_volume est true. |

**Notes spécifiques au module.** `container_resources` est ici le paramètre de taille en direct ; il atteint le
pod via la configuration de Superset. `container_port` doit rester `8088`, là où Gunicorn
écoute (`SUPERSET_PORT`). Chaque pod exécute Gunicorn avec 4 processus worker de 20 threads chacun, et
chaque worker ouvre ses propres connexions à PostgreSQL, donc davantage de pods signifient davantage de connexions à la base de données.
Plusieurs pods partagent les connexions sans problème — le cookie de session de Superset est signé avec le
`SUPERSET_SECRET_KEY` partagé —, mais avec Redis désactivé (valeur par défaut), chaque processus worker conserve son propre
cache en mémoire. `container_image_source = "prebuilt"` exécuterait une image sans le
pilote PostgreSQL et le script de démarrage sur lesquels ce module s'appuie ; conservez `custom`.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
container_resources = {
  cpu_limit    = "3000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "4Gi"
  cpu_request  = "500m"
  mem_request  = "512Mi"        # mem_request — a misspelt key is silently dropped
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le HPA est mis à jour sur place et met à l'échelle le Deployment à 2 pods en une minute ou deux. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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
- **Image préconstruite :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez-le pour voir le message. Une véritable image préconstruite doit écouter sur `container_port` et répondre au chemin de la sonde, sinon le déploiement n'atteint jamais l'état Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont applicables **uniquement à la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- `max_instance_count` × les connexions à la base de données par pod doit rester inférieur à la limite `max_connections` de Cloud SQL.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 5
timeout_seconds    = 600
container_resources = { cpu_limit = "2000m", memory_limit = "2Gi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

L'HPA redimensionne le déploiement à un seul pod.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement simples · observer une valeur nommée comme un token devenir un `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement statiques pour l'application. (ex. &#123;SUPERSET_LOAD_EXAMPLES='no', LOG_LEVEL='INFO'}). |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associe le nom d'une variable d'environnement au nom d'un secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création ou la mise à jour d'un secret avant de poursuivre les opérations dépendantes. (par ex., 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager (ex. : '2592000s' pour 30 jours). |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Éinglez le réplica à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Puis dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/health"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Mise à jour**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (roll). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<ip-with-dashes>.nip.io/health / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<ip-with-dashes>.nip.io/health
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `2/2 Running` constitue en soi une preuve ici : un `secretKeyRef` indémoulable empêche un pod de démarrer.

Superset ignore les variables `LAB_*` ; elles ne font qu'illustrer le mécanisme. Superset lit ses propres
paramètres depuis `superset_config.py`, qui dans cette image ne prend que les variables `DB_*`, `SUPERSET_*` et
`REDIS_*` de l'environnement, de sorte que la plupart des options de Superset ne peuvent pas être définies via ces
maps sans modifier ce fichier. Une valeur que vous définissez dans `environment_variables` remplace la
propre valeur de la configuration Superset pour le même nom.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double soulignement (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait aucune rotation — il planifie uniquement des notifications.
- Les valeurs mises à jour atteignent le Secret Kubernetes en ~2 minutes, mais n'atteignent le **pod** qu'en cas de redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** Définir la manière dont la charge de travail est exposée dans le cluster et dont elle se déploie, et isoler l'espace de noms avec une NetworkPolicy sans couper le trafic légitime.

**Vous allez :** commuter l'affinité de session · définir le délai de grâce et le délai d'attente du déploiement · activer la segmentation réseau et prouver que l'application dessert toujours le trafic et accède toujours à sa base de données et à Redis.
**Durée :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** le service mesh nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDRs `prereq_*` s'appliquent uniquement à un cluster intégré (et non au chemin du socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. Nécessite l'installation de Cloud Service Mesh ou Anthos Service Mesh sur le cluster. |
| `service_type` | `"LoadBalancer"` | **No** | Type de Service Kubernetes : 'ClusterIP' (interne uniquement), 'LoadBalancer' (accès externe) ou 'NodePort'. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain sur false et laissez enable_cdn et enable_cloud_armor désactivés. |
| `workload_type` | `null` | **No** | Type de charge de travail Kubernetes : 'Deployment' (sans état) ou 'StatefulSet' (avec état). |
| `termination_grace_period_seconds` | `60` | Yes | Nombre de secondes que Kubernetes attend après l'envoi de SIGTERM au conteneur avant de l'arrêter de force. Plage valide : 0–3600. (ex. 60) |
| `enable_network_segmentation` | `false` | **No** | Activer les NetworkPolicies Kubernetes pour la micro-segmentation, en restreignant le trafic de pod à pod au sein du même espace de noms. (par ex., false) |
| `gke_cluster_name` | `""` | **No** | Nom du cluster GKE dans lequel déployer l'application. Laissez vide pour découvrir automatiquement un cluster géré par Services_GCP. (ex. 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Espace de noms Kubernetes dans lequel déployer les ressources de l'application. Laissez vide pour générer automatiquement un nom d'espace de noms. (ex. 'superset-prod'). Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez-y une sauvegarde. |
| `session_affinity` | `"ClientIP"` | Yes | Mode d'affinité de session pour le Service Kubernetes. Utilisez 'ClientIP' pour acheminer toutes les requêtes provenant de la même IP client vers le même pod (recommandé pour les sessions de connexion de Superset). Utilisez 'None' pour répartir les requêtes sur tous les pods. |
| `deployment_timeout` | `1800` | Yes | Nombre maximal de secondes que Terraform attend pour que le déploiement Kubernetes se termine. Superset peut prendre plus de temps à s'initialiser. (ex. 1800) |
| `prereq_subnet_cidr_override` | `""` | **No** | Remplacement pour le CIDR du sous-réseau primaire VPC intégré. Lorsqu'il est vide, le socle dérive un /24 unique par déploiement à partir de l'ID de déploiement aléatoire. |
| `prereq_gke_pod_cidr_override` | `""` | **No** | Remplacement pour le CIDR de la plage secondaire des pods du cluster GKE intégré. Lorsqu'il est vide, le socle dérive un /14 unique par déploiement. |
| `prereq_gke_service_cidr_override` | `""` | **No** | Remplacement pour le CIDR de la plage secondaire des services du cluster GKE intégré. Lorsqu'il est vide, le socle dérive un /20 unique par déploiement. |
| `deployment_strategy` | `null` | **No** | Stratégie de mise à jour du déploiement Kubernetes : 'RollingUpdate' (zéro interruption, deux pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien pod avant de démarrer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
session_affinity                 = "None"   # spread requests across pods
termination_grace_period_seconds = 45
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour**. Le Service est mis à jour sur place, une NetworkPolicy est créée, et la modification du modèle de pod déclenche un déploiement. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# one port to 8088, sessionAffinity None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 RollingUpdate

# The policy did not cut anything off: external traffic, the DB and Redis still work
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"                     # 200 through the Gateway
```

La NetworkPolicy autorise explicitement les plages de l'équilibreur de charge et des sondes de santé, le trafic client sur le port du conteneur (un équilibreur de charge L4 préserve l'adresse IP du client), le DNS, HTTPS vers les Google APIs, l'accès sortant vers l'adresse IP privée réelle de Cloud SQL et vers l'hôte Redis.

#### Pour aller plus loin {#explore-further-4}

- La ligne de base utilise déjà `RollingUpdate` (NFS désactivé), de sorte qu'un déploiement chevauche les anciens et les nouveaux pods. Définissez `deployment_strategy = "Recreate"` pour arrêter d'abord l'ancien pod, au prix d'une brève interruption.
- `service_type` n'importe que lorsque la Gateway est désactivée (lab 19) : tant que la Gateway est activée, le Service est `ClusterIP` quel que soit votre paramètre. Atteignez-le directement avec `kubectl port-forward -n "$NS" svc/"$SERVICE" 8088:80`.
- `namespace_name = "lab-shared"` (sur un déploiement frais) place l'application dans un espace de noms que vous nommez ; `NS` et `SERVICE` diffèrent alors.

#### Points de vigilance {#watch-out-for-4}

- N'activez la segmentation qu'après avoir cartographié le trafic réel de l'application. Le module couvre la base de données, Redis, le DNS, les Google APIs et l'équilibreur de charge ; tout le reste (une API tierce sur un port autre que 443, un autre espace de noms) est bloqué.
- `extra_service_ports` est déclaré sur ce module mais **n'est pas transmis**, il ne modifie donc rien ici.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors de l'apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Attribuer à chaque réplica son propre disque de blocs persistant en faisant passer la charge de travail à un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en un StatefulSet avec un PVC HDD de 10 GiB · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod et relire le marqueur depuis le pod de remplacement.
**Temps :** 35 min · **Coût :** un disque persistant standard de 10 GiB par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Active la revendication de volume persistant (Persistent Volume Claim) pour StatefulSet. Utilisé uniquement lorsque workload_type est 'StatefulSet'. (ex. false) |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true. (par exemple, '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC par pod est monté. Utilisé uniquement lorsque stateful_pvc_enabled est true. (ex. '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | StorageClass Kubernetes utilisée pour provisionner les PVC StatefulSet. Laissez à null pour utiliser la StorageClass par défaut du cluster. (ex. 'standard-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un service sans tête (headless) pour le StatefulSet afin de permettre des identités réseau stables. (ex. : true) |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés, mis à jour et supprimés dans le StatefulSet. (par exemple, 'OrderedReady' ou 'Parallel') |
| `stateful_update_strategy` | `null` | Yes | Stratégie de mise à jour pour StatefulSet. (ex. 'RollingUpdate' ou 'OnDelete') |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez à 0 pour laisser fsGroup non défini. |

**Superset n'écrit rien ici.** Tout ce que Superset conserve — utilisateurs, rôles, requêtes enregistrées,
graphiques, tableaux de bord et connexions de bases de données — se trouve dans la base de données de métadonnées PostgreSQL, et son
cache est en mémoire (ou Redis, lab 15). Un disque par pod ne contient donc rien dont Superset ait besoin ; ce
lab illustre le mécanisme StatefulSet avec un fichier marqueur à l'emplacement par défaut du module
`stateful_pvc_mount_path`, `/data`. L'image Superset s'exécute en tant qu'utilisateur `superset` (uid 1000), donc
`stateful_fs_group = 1000` rend le disque accessible en écriture pour lui. Cette combinaison n'a pas été testée sur ce
module ; le mécanisme est celui vérifié sur `App_GKE`.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data"         # the module default; Superset writes nothing here
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 1000            # the superset user is uid 1000
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne peuvent pas être mis à jour en toute sécurité. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /data      # a real block device

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /data/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /data/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"   # still serving: 200
```

#### Pour aller plus loin {#explore-further-5}

- Avec NFS activé (Lab 13), essayez `stateful_pvc_mount_path = "/mnt/nfs"` (le chemin NFS) : le plan échoue — *"A container cannot mount two volumes at one path."*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue en même temps que les paramètres de taille et de chemin associés s'ils sont manquants.
- Augmentez `min_instance_count` à 2 : un deuxième pod `$SERVICE-1` ne démarre qu'après que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas un stockage partagé (utilisez NFS, Lab 13, pour cela).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet : le modifier ultérieurement applique un changement vert sans effet réel.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; passer l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue occasionnellement avec le message *« Missing Resource Identity After Update »* (un bogue du provider). Le changement a généralement bien eu lieu : relancez **Update** sans modification, l'opération se termine.

#### Rétablir {#revert-5}

```hcl
workload_type                  = null       # back to Deployment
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

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Maintenir l'application accessible pendant les perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas sur plusieurs domaines de défaillance.

**Vous allez :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · ajouter des contraintes de répartition topologique (topology spread constraints) et les observer sur la spécification du pod · découvrir quelles valeurs de PDB bloquent indéfiniment les drainages.
**Durée :** 20 min · **Coût :** un second pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_pod_disruption_budget` | `false` | Yes | Crée un PodDisruptionBudget (PDB) Kubernetes qui limite le nombre de pods pouvant être simultanément indisponibles lors d'interruptions volontaires. Désactivé par défaut car la valeur par défaut de max_instance_count est 1. |
| `pdb_min_available` | `"1"` | Yes | Nombre minimal ou pourcentage de pods qui doivent rester disponibles lors d'interruptions volontaires. Utilisé uniquement lorsque enable_pod_disruption_budget est true. (ex. '1', '50%') |

**La répartition de topologie n'est pas disponible ici.** `enable_topology_spread` et `topology_spread_strict`
sont des variables de câblage de plateforme sur ce module que le wrapper ne transmet pas, de sorte qu'aucune
contrainte de répartition n'est jamais ajoutée. Le PodDisruptionBudget est actif.

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour**. Le PDB est créé et le HPA passe à 2. ~5 à 10 minutes. Sur un StatefulSet (si vous avez conservé le lab 7), vous pouvez voir l'erreur "Missing Resource Identity" du fournisseur — relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.topologySpreadConstraints}{"\n"}'   # empty: not forwarded
```

#### Pour aller plus loin {#explore-further-6}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica arrondi à l'unité donne un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement le drainage des nœuds.

#### Points de vigilance {#watch-out-for-6}

- Un PDB dont le minimum est égal au nombre de réplicas bloque tout drainage et toute mise à niveau de GKE. Prévoyez une marge.
- `pdb_min_available = "1"` sur un seul réplica autorise zéro perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-6}

```hcl
min_instance_count     = 1
max_instance_count     = 5
pdb_min_available      = "1"
enable_pod_disruption_budget = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** configurer les délais des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) ciblant l'hôte par défaut `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité Kubernetes. Utilise l'endpoint '/health' de Superset. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration de la sonde de démarrage (startup) Kubernetes. Superset nécessite un temps de démarrage plus long. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 10, failure_threshold = 12 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration du test de disponibilité. Exemple : &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | see `variables.tf` | Yes | Configuration de la sonde de démarrage (startup) Kubernetes pour Superset. Superset nécessite un temps de démarrage plus long. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 10, failure_threshold = 12 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration de la sonde de vivacité (liveness) Kubernetes pour Superset. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Quels paramètres de sonde sont actifs.** Sur ce module, les sondes du pod, ainsi que le contrôle de santé de la Gateway qui les met en miroir, proviennent de `liveness_probe` et `startup_probe` (tous deux sur `/health`) via la configuration de Superset. `startup_probe_config` et `health_check_config` ne sont **pas utilisés**, peu importe ce que disent leurs descriptions ; les modifier s'applique visuellement mais ne change rien. En l'absence de paramètre de disponibilité distinct, le socle attribue au pod une sonde de disponibilité (readiness) qui met en miroir la sonde de vivacité. Conservez le chemin sur `/health` : il répond par un 200 littéral sans session, tandis que `/` redirige (302) et ferait échouer le contrôle de santé de la Gateway.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/health"
  initial_delay_seconds = 30
  timeout_seconds       = 5
  period_seconds        = 10
  failure_threshold     = 24      # up to ~4 min after the delay for a slow start
}
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/health"    # must return a literal 200
  initial_delay_seconds = 60
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/health"     # public, answers 200 without a session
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

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Le modèle de pod est modifié (déploiement d'un nouveau rollout), un test de disponibilité et une règle d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 60, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 30, timeoutSeconds 5, periodSeconds 10, failureThreshold 24

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <ip-with-dashes>.nip.io   /health   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** montre que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-7}

- Définissez `health_check_config = { enabled = true, path = "/nope" }` et appliquez : les sondes du pod et
  le `HealthCheckPolicy` restent sur `/health` (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.httpGet.path}'`).
- Provoquez intentionnellement une panne sur `liveness_probe` (`path = "/nope"`) : l'application renvoie 404, le kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds` et `kubectl get pods` indique une augmentation des redémarrages. Rétablissez rapidement.

#### Points de vigilance {#watch-out-for-7}

- Un test de disponibilité n'est créé que lorsque le point de terminaison possède un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie 3xx ou 204 satisfait kubelet mais fait échouer la vérification de santé de la Gateway (qui nécessite un 200 littéral) dès que vous atteignez le lab 19.

#### Rétablir {#revert-7}

```hcl
startup_probe       = { enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 10, failure_threshold = 12 }
liveness_probe      = { enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }
uptime_check_config = { enabled = false, path = "/health" }
alert_policies       = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'initialisation aux côtés de ceux du module · ajouter un CronJob et l'exécuter à la demande · ajouter un `nginx` semblable et l'appeler depuis l'intérieur du conteneur de l'application.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Kubernetes pour les tâches d'initialisation (par ex. : migrations de base de données Superset, création d'utilisateur admin). IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut est ici false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en parallèle. Mesuré : un job de base effectuant une pause de 45s et son dépendant ont tous deux affiché active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'initialisation s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Yes | Liste des CronJobs à déployer. Utile pour le préchauffage du cache Superset, la génération de rapports ou les tâches de nettoyage. |
| `additional_services` | `[]` | **No** | Liste de services Kubernetes supplémentaires à déployer (par ex. : workers Celery, planificateurs beat). La suppression d'une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |

**Ce que le module exécute par défaut.** Deux jobs d'initialisation issus de la configuration de Superset : `db-init` (image `postgres:15-alpine`, script `db-init.sh`) crée le rôle et la base de données qui lui appartient, et `app-init` (l'image Superset, script `app-init.sh`, après `db-init`, jusqu'à 30 minutes) exécute `superset db upgrade`, crée l'utilisateur `admin` (ou l'ignore s'il existe) et exécute `superset init`. Tous deux s'exécutent toujours ; `initialization_jobs` y ajoute vos propres jobs. Le proxy Cloud SQL de chaque job s'exécute en tant que sidecar natif qui s'arrête lorsque le conteneur du job se termine, de sorte que les jobs atteignent `Complete`. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
initialization_jobs = [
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

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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

#### Pour aller plus loin {#explore-further-8}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-8}

- Un job personnel nommé `db-init` ou `app-init` **remplace** celui intégré, veillez donc à utiliser d'autres noms.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods frères sont facturés comme n'importe quel pod.
- Vous n'avez pas besoin d'une entrée `additional_services` pour le worker Celery de Superset : lorsque Redis est activé, il s'exécute à l'intérieur de chaque conteneur Superset (Lab 15).
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-8}

```hcl
initialization_jobs = []      # the module's own db-init and app-init stay
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, observer son fonctionnement et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et consulter les paramètres du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite aucun élément externe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active le déclencheur automatisé Cloud Build pour la CI/CD (par exemple, false). |
| `github_repository_url` | `""` | Yes | URL du dépôt GitHub pour l'CI/CD automatisée. Requis lors de l'utilisation de déclencheurs Cloud Build. |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub (PAT). Requis lorsque enable_cicd_trigger est défini sur true. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub. Alternative à github_token pour les dépôts au niveau de l'organisation. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration du déclencheur Cloud Build pour le pipeline de CI/CD automatisé. |
| `enable_cloud_deploy` | `false` | **Non** | Active Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Requiert enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes du pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets associés à cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Update** (le formulaire avertit que l'opération n'est pas update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la politique du projet exige des attestation **et** que le cluster examine les images. Ces deux paramètres sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), puis s'appliquent à l'ensemble des pods du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez à l'aide de `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez un commit (push) et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` nécessitent une approbation.

#### Pour aller plus loin {#explore-further-9}

- Une politique qui exige des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestataire de la politique, y compris lors des retours arrière. `Services_GCP` possède son propre attestataire, l'image de cette application est donc refusée tant qu'il ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus `image policy webhook`.

#### Points de vigilance {#watch-out-for-9}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de chaque espace de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est rejeté au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-9}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS partagé où l'application écrit, prouver que les fichiers surviennent à un remplacement de pod, et constater que la VM NFS fournit également Redis.

**Vous allez :** activer le montage sur un chemin et un nom de volume de votre choix · écrire, redémarrer, lire · trouver la machine virtuelle NFS qui exécute également Redis.
**Temps :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le réplica GKE (pod) en tant que volume persistant partagé. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs a la valeur true. (ex. : '/mnt/nfs') |
| `nfs_instance_name` | `""` | **No** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (inline) créée lorsqu'aucun serveur NFS existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Le NFS est désactivé dans la configuration de base, et Superset n'en a pas besoin.** Superset ne stocke rien sur un système de fichiers partagé. Ce que `enable_nfs` apporterait également, c'est le serveur Redis du tenant, qui s'exécute sur la même machine virtuelle NFS (le Lab 15 l'utilise). `nfs_instance_name` et `nfs_instance_base_name` sélectionnent le serveur NFS (une machine virtuelle existante par son nom, ou le nom de base pour celle que ce déploiement crée lorsqu'aucune n'est trouvée) ; laissez ces deux paramètres sur leurs valeurs par défaut sur un socle `Services_GCP`. `job_active_deadline_seconds` est déclaré mais n'est pas transmis par ce module.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # Superset writes nothing here; any free path works
nfs_volume_name             = "lab-nfs-vol"
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Le modèle de pod change, et avec le NFS monté, la stratégie inférée devient `Recreate`, de sorte que le pod est arrêté avant le démarrage de son remplaçant. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# NFS also carries Redis (REDIS_HOST is set only once enable_redis is on, Lab 15)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=[$REDIS_HOST]'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-10}

- Définir `enable_redis = true` tout en définissant `enable_nfs = false` et sans `redis_host` : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS. Des valeurs `NFS_SERVER_IP` et `REDIS_HOST` égales signifient que le NFS est indispensable (load-bearing), même si le partage est vide.
- Vérifiez `.spec.strategy.type` avant et après : `RollingUpdate` dans la configuration de base, `Recreate` avec le partage monté.

#### Points de vigilance {#watch-out-for-10}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-10}

```hcl
enable_nfs                  = false
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer à l'aide d'une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec versionnage · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Indique si le module provisionne des buckets GCS. Définissez sur false pour ignorer la création de buckets lorsque ceux-ci sont gérés en externe. |
| `storage_buckets` | `[]` | **No** | Buckets Cloud Storage à créer. |
| `gcs_volumes` | `[]` | **No** | Points de montage de volume GCS FUSE. |
| `manage_storage_kms_iam` | `false` | **No** | Si défini sur true, crée un trousseau de clés CMEK KMS ainsi qu'une clé de chiffrement de stockage, et active le chiffrement CMEK sur tous les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, crée une clé KMS Artifact Registry et active le chiffrement au repos des images de conteneurs. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver la protection de rétention. (par ex., 7) |
| `delete_untagged_images` | `true` | Oui | Si défini sur true, supprime automatiquement les images de conteneur sans tag du dépôt Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc aucun effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définir à 0 pour désactiver la suppression basée sur l'âge. (ex. : 30)  REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP, soit 30. |

**Superset n'a pas de stockage de fichiers propre ici.** La configuration de Superset demande au socle un bucket `data` (`gs://gcs-<SERVICE>-data`) mais n'y monte rien, et Superset n'écrit aucun fichier nécessitant un bucket ; ce bucket reste vide. Le lab ajoute par conséquent son propre bucket `assets` et le monte, ce qui illustre le mécanisme sans toucher à ce que Superset utilise.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets
  versioning_enabled = true
}]
gcs_volumes = [{
  name       = "assets"                # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"
  readonly   = false
  # mount_options REPLACES the defaults, so restate them; uid/gid make the mount
  # writable by Superset's non-root user (uid 1000)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=1000", "gid=1000", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne résistent pas aux mises à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

#### Pour aller plus loin {#explore-further-11}

- Supprimez les options `uid`/`gid`/mode et relancez. Sur un Deployment, le point de montage appartient alors à root et le processus Superset (uid-1000) obtient généralement `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs non root. (Sur un StatefulSet avec `stateful_fs_group` défini, le fsGroup le rend inscriptible par le groupe à la place — c'est ainsi que cela fonctionnait lors des tests.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-11}

- `storage_buckets` **ne** tolère **pas** la mise à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **ainsi que son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-11}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** activer Redis pour le cache de Superset et sa file d'attente de tâches asynchrones, voir exactement quelles variables Superset lit, et voir comment plusieurs sites partagent le Redis du tenant.

**Vous allez :** activer Redis et trouver les clés de cache écrites par Superset · voir comment le mot de passe Redis parvient à Superset.
**Temps :** 15 min · **Coût :** nul (le Redis du tenant s'exécute sur la machine virtuelle NFS partagée) · **Prérequis / configuration externe :** un serveur NFS dans le projet (le module socle `Services_GCP` en fournit un) ou `enable_nfs = true` (Lab 13).

> **Plusieurs sites, un seul Redis.** Chaque application du tenant utilise le Redis situé sur la machine virtuelle NFS partagée. Chaque
> site dispose de son propre bloc de dix bases de données sur place : le module socle fournit le premier chiffre sous la forme
> `RAD_REDIS_DATABASE`. Superset utilise la première pour sa file d'attente Celery et la suivante pour les résultats ainsi
> que pour les deux caches, de sorte que deux sites Superset d'un même tenant restent séparés. Sur un serveur de fichiers qui ne dispose pas encore
> de ces blocs, ou avec `redis_host` défini, Superset utilise les bases de données 0 et 1 ; deux sites sur le même
> serveur les partageraient alors. (Déduit du code ; non mesuré sur ce module.)

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Active Redis pour Superset. Il héberge les caches de tableau de bord et de requêtes, et constitue la file d'attente des requêtes SQL Lab asynchrones, des miniatures et du préchauffage du cache : un worker dans chaque conteneur les y récupère. Les alertes et rapports (Alerts & Reports) ne sont pas disponibles, car ils nécessitent un navigateur que l'image ne possède pas. Si défini à true, configurez redis_host et redis_port pour pointer vers votre instance Redis. Chaque conteneur nécessite alors davantage de mémoire : prévoyez 1 Gio de plus. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Requis lorsque enable_redis est à true. Laissez vide pour revenir à l'IP du serveur NFS lorsque enable_redis est à true. (ex. : '10.0.0.5') |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute (par ex. '6379'). |
| `redis_auth` | `""` | Yes | Mot de passe d'authentification du serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Définir une valeur MODIFIE également ce que le socle injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://host:port) ; dès qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et CESSE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**Ce que Superset lit.** `superset_config.py` lit `REDIS_HOST` et `REDIS_PORT`, la connexion et
les numéros de base de données (`RAD_REDIS_DATABASE` et le suivant, sauf si `REDIS_CELERY_DB` et
`REDIS_RESULTS_DB` en décident autrement). Avec `REDIS_HOST` défini,
le cache général et le cache de données de graphique deviennent `RedisCache` ; sans cela, les deux sont un cache en mémoire
`SimpleCache` à l'intérieur de chaque worker Gunicorn. Avec `REDIS_HOST` défini, le script de démarrage exécute également un worker
Celery à côté de Gunicorn dans le même conteneur. Il récupère les requêtes SQL Lab asynchrones, les miniatures et
le préchauffage du cache depuis la file d'attente. Le script surveille les deux processus ; si l'un d'eux se termine, le conteneur redémarre.
Il n'y a pas de pods worker séparés : le worker s'adapte à la même échelle que les pods Superset. Les alertes et rapports ne sont pas
disponibles : ils nécessitent un navigateur, ce que l'image ne possède pas, et aucun processus beat n'est présent.
Pour le Redis partagé du tenant, le module socle fournit lui-même la connexion (`RAD_REDIS_USERNAME`,
`RAD_REDIS_PASSWORD`). `redis_auth` est le mot de passe d'un Redis qui vous appartient ; Superset le lit sous la forme
`REDIS_AUTH`.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_redis = true
container_resources = { cpu_limit = "2000m", memory_limit = "3Gi" }   # 1 GiB on top for the worker
redis_host   = ""          # empty: the NFS VM's Redis
redis_port   = "6379"
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour**. Le pod redémarre avec les variables Redis. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  <NFS VM IP>
# REDIS_PORT  6379
# RAD_REDIS_DATABASE  <first database of this site>
# RAD_REDIS_USERNAME, RAD_REDIS_PASSWORD  when the tenant's Redis has a password
# REDIS_URL   injected by the foundation; Superset does not read it
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,networkInterfaces[0].networkIP)"   # the same IP
```

`NFS_SERVER_IP` reste vide à moins que `enable_nfs` ne soit activé ; l'hôte Redis est déterminé à partir de la machine virtuelle NFS
que le module socle découvre dans les deux cas.

Ouvrez un tableau de bord ou un graphique dans Superset, puis recherchez ses clés depuis l'intérieur du pod (l'image Superset
inclut le client Python `redis`) :

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import os,redis; e=os.environ; pw=e.get('RAD_REDIS_PASSWORD'); r=redis.Redis(host=e['REDIS_HOST'],port=int(e['REDIS_PORT']),db=int(e.get('RAD_REDIS_DATABASE',0))+1,username='default' if pw else None,password=pw); print([k for k in r.scan_iter('superset_*', count=200)][:5])"
```

La liste des clés n'a pas été exécutée sur ce module ; les variables injectées ont été vérifiées sur la référence.

#### Pour aller plus loin {#explore-further-12}

- **Exécuter une requête de manière asynchrone.** Dans Superset, modifiez la connexion à la base de données et activez
  **Asynchronous query execution**. Exécutez une requête dans SQL Lab, puis lisez
  `kubectl logs -n "$NS" "$WL" -c "$APP" --tail=100`. Le script de démarrage affiche
  `Starting the Celery worker`. Non exécuté sur ce module.
- Définissez `enable_redis = false` : toutes les variables `REDIS_*` disparaissent, le worker ne s'exécute plus et Superset revient aux caches en mémoire.
- Pointez `redis_host` vers l'adresse IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour donner à ce Superset un Redis qui lui est propre.

#### Points de vigilance {#watch-out-for-12}

- Redis à lui seul ne rend pas une requête asynchrone. L'option **Asynchronous query execution** doit également être activée pour la connexion à la base de données dans Superset. Désactivez-la à nouveau avant de couper Redis.
- Un Redis personnel qui requiert un mot de passe a besoin de `redis_auth` ; sans cela, le déploiement réussit mais les appels de cache de Superset échouent.
- Pointer `redis_host` vers une adresse inexistante se déploie correctement et l'échec ne se produit qu'au sein de l'application. Lorsque la segmentation réseau (Lab 6) est activée, la NetworkPolicy autorise le trafic sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-12}

```hcl
enable_redis = false
container_resources = { cpu_limit = "2000m", memory_limit = "2Gi" }
redis_host   = ""
redis_port   = "6379"
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** trouver l'identité de la base de données de métadonnées PostgreSQL de Superset, l'exposer sous des noms de variables d'environnement supplémentaires et faire pivoter son mot de passe sans interrompre Superset.

**Vous allez :** lire le nom de la base de données, l'utilisateur et l'hôte à l'intérieur du pod · ajouter des alias `LAB_DB_*` · activer la rotation automatique et exécuter une rotation de bout en bout.
**Durée :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer le secret du mot de passe de la base de données aux côtés du DB_PASSWORD standard. Laissez vide pour n'injecter que DB_PASSWORD. |
| `enable_mysql_plugins` | `false` | Oui | Activer l'installation automatique des plugins et composants MySQL. Applicable uniquement lors de l'utilisation de bases de données MySQL. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation de mot de passe de base de données avant de redémarrer la charge de travail. (ex. : 90) |
| `database_type` | `"POSTGRES_15"` | **Non** | Type de base de données. Superset requiert PostgreSQL. Utilisez 'POSTGRES_15' pour la dernière version prise en charge. |
| `application_database_name` | `"superset_db"` | Yes | Nom de la base de données applicative pour les métadonnées de Superset (par ex. « superset_db »). REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles dérivent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservée par compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"superset_user"` | Yes | Utilisateur de la base de données applicative pour Superset (par ex. « superset_user »). REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles dérivent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé par compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `enable_postgres_extensions` | `false` | Yes | Active l'installation automatique des extensions PostgreSQL (par ex. false). |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer. |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce qui est actif ici.** `database_type` doit rester `POSTGRES_15` (l'image ne transporte que le pilote PostgreSQL). `application_database_name` / `application_database_user` sont inertes — la base de données et l'utilisateur portent le nom du service. `enable_postgres_extensions` fonctionne mais Superset n'a besoin d'aucune extension, et les paramètres MySQL ne s'appliquent pas. Cette base de données contient uniquement les métadonnées de Superset ; les bases de données que vous explorez sont des connexions distinctes que vous ajoutez dans l'interface utilisateur. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "LAB_DB_HOST_ALIAS"
db_port_env_var_name           = "LAB_DB_PORT_ALIAS"
db_user_env_var_name           = "LAB_DB_USER_ALIAS"
db_password_env_var_name       = "LAB_DB_PASSWORD_ALIAS"
db_name_env_var_name           = "LAB_DB_NAME_ALIAS"
```

#### Étape 2 — Appliquer {#step-2--apply-13}

Crée le job de rotation `<service>-pw-rotator`, le déclencheur Eventarc `<service>-pw-rot-trigger` et redémarre Superset avec les variables d'environnement d'alias. 8 à 15 minutes. |

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Aliases equal the standard variables
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_HOST=$LAB_DB_HOST_ALIAS $DB_NAME=$LAB_DB_NAME_ALIAS $DB_USER=$LAB_DB_USER_ALIAS"'
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Exécutez maintenant une rotation complète :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The job waited until the Kubernetes Secret had the new password; compare fingerprints, not values
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# The rotation job has already restarted Superset on the new password; check that it reconnects
kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"                          # 200
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=100 | grep -i -E "password authentication|OperationalError"   # nothing
```

`/health` ne touche pas à la base de données, alors connectez-vous et ouvrez également la liste des tableaux de bord — cela lit la base de données de métadonnées. Le script de démarrage de Superset construit sa chaîne de connexion à partir de `DB_PASSWORD` à chaque démarrage, de sorte qu'après le redressement, il se connecte avec le mot de passe pivoté. |

#### Pour aller plus loin {#explore-further-13}

- Surveillez les lignes de journal de redémarrage `Configuring SQLALCHEMY_DATABASE_URI...` et `Using TCP: 127.0.0.1:5432` avec `kubectl logs -n "$NS" "$WL" -c "$APP" | head -20`. |
- Définissez `application_database_name = "labdb"` et lancez un apply : `kubectl exec … printenv DB_NAME` est inchangé. |

#### Points de vigilance {#watch-out-for-13}

- **Le job de rotation redémarre l'application.** Il attend que le Secret Kubernetes contienne le nouveau mot de passe, puis redémarre les pods (`App restarted on the new password` dans les logs du job). Jusqu'à ce redémarrage, les nouvelles connexions à la base de données peuvent échouer. Si les logs indiquent que le redémarrage ne s'est pas terminé, exécutez `kubectl rollout restart "$WL" -n "$NS"`. |
- **Ne modifiez pas `database_password_length` sur un déploiement en cours.** Cela écrit un nouveau mot de passe dans
  Secret Manager alors que la base de données conserve l'ancien, et l'ancienne version du secret est détruite —
  les connexions à la base échouent jusqu'à la réexécution du job de configuration de la base. La rotation (ci-dessus) constitue la
  méthode officielle pour renouveler le mot de passe.
- `database_type = "NONE"` nécessiterait également `enable_cloudsql_volume = false` (une règle applicable lors du plan), et Superset ne peut pas fonctionner sans sa base de données de métadonnées. |

#### Rétablir {#revert-13}

`enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ; le mot de passe actuel reste valide) et les cinq paramètres `db_*_env_var_name` reviennent à `""`.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Planifier l'exportation de la base de données, effectuer une sauvegarde à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier la planification et la rétention du CronJob de sauvegarde · lancer une exportation immédiate et trouver le fichier dans le bucket de sauvegarde · voir quel fichier lit une restauration.
**Temps :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun ; une restauration nécessite un dump personnel dans le bucket de sauvegardes.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Planification Cron pour les sauvegardes de bases de données automatisées (par ex. « 0 2 * * * » pour une exécution quotidienne à 2 h du matin). |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex. 7) |
| `enable_backup_import` | `false` | **No** | Active l'importation automatique de la sauvegarde de la base de données pendant le déploiement (par ex. false). |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde : « sql », « tar », « gz », « tgz », « tar.gz », « zip » ou « auto ». |
| `backup_file` | `"backup.sql"` | Yes | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true. (par ex., 'backup.sql', '2024-01-15-dump.sql.gz') |

**Il n'y a pas de dump d'exemple pour Superset.** `backup_file` nomme un fichier à l'intérieur de `gs://gcs-<SERVICE>-backups/`, et rien n'en prépare un, donc activer `enable_backup_import` sans avoir préalablement téléversé un dump donne un job d'importation sans fichier à lire. La restauration n'a pas été exécutée sur ce module. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. La planification du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"            # a new timestamped export
```

#### Pour aller plus loin {#explore-further-14}

- Téléchargez l'exportation que vous venez de faire (`gcloud storage cp gs://gcs-$SERVICE-backups/<file> .`) et examinez son contenu : c'est le dump que vous restaureriez avec `backup_file = "<file>"`.
- **Restauration (lue à partir du code, non exécutée sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site contenant des données, l'import s'arrête et ne modifie rien. Effectuez donc un second déploiement avec d'autres `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`.

#### Points de vigilance {#watch-out-for-14}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- L'exportation correspond aux métadonnées de Superset (utilisateurs, graphiques, tableaux de bord, connexions). Les mots de passe de connexion qui y sont stockés sont chiffrés avec `SUPERSET_SECRET_KEY`, de sorte qu'une restauration dans un autre déploiement nécessite également la valeur de cette clé : fournissez-la lors du **premier** déploiement du nouveau site avec `restore_data_keys = { SUPERSET_SECRET_KEY = "..." }`. |
- Un dump provenant d'une version de Superset plus récente que celle en cours d'exécution peut ne pas se charger. |
- `backup_file` est un nom de fichier, et non une URI `gs://`.
- Supprimez votre Job manuel ensuite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-14}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** Exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du Job prouvant l'ordre.
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (Étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à celui-ci.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Active l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation (par ex. false). |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket GCS contenant les scripts SQL personnalisés (sans le préfixe gs://). Utilisé uniquement lorsque enable_custom_sql_scripts a la valeur true. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin dans le bucket GCS pour les scripts SQL. Les scripts seront exécutés par ordre alphabétique. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données au lieu de l'utilisateur applicatif (par ex. false). |

#### Étape 1 — Configurer {#step-1--configure-15}

Préparez deux scripts où `02` échoue s'il s'exécute avant `01` :

```bash
export SQL_BUCKET="<your-bucket>"            # globally unique, e.g. $PROJECT-lab-sql
gcloud storage buckets create "gs://$SQL_BUCKET" --project="$PROJECT" --location="$REGION" --uniform-bucket-level-access
printf 'CREATE TABLE IF NOT EXISTS lab_order_check (id int);\n' > 01-create.sql
printf 'INSERT INTO lab_order_check VALUES (1);\n' > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://$SQL_BUCKET/sql/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "<your-bucket>"   # the bucket you just created
custom_sql_scripts_path     = "sql"             # every .sql under sql/ runs, sorted by name
custom_sql_scripts_use_root = false             # run as the app's own DB user
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Pour aller plus loin {#explore-further-15}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez n'importe quel script pour que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent quand root est nécessaire.

#### Points de vigilance {#watch-out-for-15}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les avec `01-`, `02-`...
- Utilisez vos propres tables, et non celles de Superset : `superset db upgrade` possède ce schéma. |
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fait en sorte que le Job ne trouve rien.

#### Rétablir {#revert-15}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la Tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Comprendre la passerelle (Gateway) que le socle exécute déjà, déplacer Superset vers votre propre domaine et contrôler son IP statique. |

**Vous allez :** découvrir la Gateway, le certificat et le test de disponibilité · (en option) ajouter votre propre domaine ·
comprendre l'impact du renommage de l'IP statique.
**Durée :** 40 min (l'émission du certificat représente la majeure partie) · **Coût :** le socle inclut déjà un équilibreur de charge applicatif externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour la lecture ; un domaine et la possibilité de créer un enregistrement DNS `A` pour le rattacher.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Tags réseau appliqués aux nœuds et pods GKE. Utilisés pour cibler les règles de pare-feu VPC (par ex. ['allow-ingress', 'nfsserver']). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |
| `enable_custom_domain` | `true` | **No** | Définir sur true pour activer la configuration d'un domaine personnalisé via l'API Kubernetes Gateway avec des certificats SSL (par ex. false). |
| `application_domains` | `[]` | **No** | Liste des domaines personnalisés pour l'application (par ex. ['superset.example.com']). |
| `reserve_static_ip` | `true` | Oui | Réserver une IP externe statique pour une configuration prévisible des points de terminaison. Recommandé pour la production. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour la générer automatiquement à partir du préfixe de ressource. |
| `gateway_backend_stage` | `"dev"` | Yes | Étape Cloud Deploy dont le service est ciblé par le HTTPRoute de la Gateway. Ignoré lorsque enable_cloud_deploy a la valeur false (par ex. 'dev', 'staging', 'prod'). |

**Le socle dispose déjà de ceci.** `enable_custom_domain = true` sans `application_domains` fournit une passerelle (Gateway) sur une IP globale réservée avec un certificat pour `<ip-with-dashes>.nip.io`. Superset ne se voit pas indiquer sa propre adresse : rien dans sa configuration ne nomme l'hôte, de sorte que l'ajout d'un domaine ne nécessite aucune modification de Superset. `network_tags` ne change rien : la valeur est calculée mais jamais appliquée à quoi que ce soit. |

#### Étape 1 — Configurer (domaine propre uniquement) {#step-1--configure-own-domain-only}

```hcl
enable_custom_domain = true
application_domains  = ["superset.<your-domain>"]
reserve_static_ip    = true
```

Après l'apply, créez un enregistrement `A` pour `superset.<your-domain>` pointant vers l'IP de la Gateway. |

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour**. Un certificat pour votre domaine est ajouté à la stratégie de certificats. Comptez environ 10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -w " %{http_code}\n" "https://$HOST/health"                       # OK 200
curl -s -o /dev/null -w "%{http_code}\n" "https://superset.<your-domain>/health"   # 200 once DNS and the certificate are ready
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et l'émission du certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module durant cette période.

#### Pour aller plus loin {#explore-further-16}

- **Confirmer l'absence de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé comme `ClusterIP`, de sorte que rien n'atteint les pods contournant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne sont pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- La Gateway étant active, ajoutez `uptime_check_config = { enabled = true, path = "/health" }` (Lab 10) : le test sonde `https://<a-b-c-d>.nip.io`. |
- **Renommage d'IP statique (non sûr pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change. |

#### Points de vigilance {#watch-out-for-16}

- Désactiver la Gateway (`enable_custom_domain = false`) supprime HTTPS et attribue à Superset une adresse L4 régionale en HTTP non chiffré ; la connexion transmet alors le mot de passe en clair. L'activation ou la désactivation modifie l'adresse publique — mettez à jour les enregistrements DNS et les favoris. |
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également l'adresse mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-16}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Supprimez tous les enregistrements DNS que vous avez créés.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la passerelle · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la passerelle active (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes de la phase de plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Active Identity-Aware Proxy (IAP) pour l'authentification et l'autorisation via Kubernetes Gateway. Nécessite que enable_custom_domain soit défini sur true. |
| `iap_authorized_users` | `[]` | Yes | Liste des e-mails d'utilisateurs autorisés à accéder via IAP (par ex., ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Yes | Liste des Google Groups autorisés à accéder via IAP (par ex., ['group:analytics@example.com']). |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour IAP. Requis lorsque enable_iap est à true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret du client OAuth pour IAP. Requis lorsque enable_iap est à true. |
| `iap_support_email` | `""` | Yes | Adresse e-mail du support affichée sur l'écran de consentement OAuth lorsque les utilisateurs sont redirigés via IAP. Obligateur lorsque enable_iap est défini sur true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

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

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous arrivez sur la page de connexion propre à Superset. Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé par IAP.

#### Pour aller plus loin {#explore-further-17}

- Les programmes qui appellent l'API REST de Superset doivent désormais transmettre également l'IAP ; prévoyez-le avant de l'activer sur une instance appelée par d'autres systèmes. Le test de disponibilité (lab 10) cesse également de passer derrière l'IAP.
- Essayez `enable_cdn = true` avec l'IAP activée : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés ensemble.)

#### Points de vigilance {#watch-out-for-17}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée lors du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-17}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau 200. Supprimez le client OAuth dans la console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor sur la Gateway du socle · trouver la politique associée au service backend de la Gateway · observer le passage des sondes SQLi/XSS de 200 à 403 · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Associe une stratégie de sécurité Cloud Armor au backend de l'Ingress GKE, activant ainsi les règles WAF, la protection contre les DDoS et les contrôles d'accès par adresse IP. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées à contourner certaines restrictions réseau pour l'accès administratif. (par ex., ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Yes | Définir sur true pour activer Cloud CDN via GCPBackendPolicy afin d'accélérer la diffusion de contenu à l'échelle mondiale (par ex., false). |

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Mise à jour** (attention : `enable_cloud_armor` ne prend pas en charge la mise à jour). La politique est créée et attachée au backend de la Gateway du socle. ~10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/health"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/health?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/health?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-18}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health"; done | sort | uniq -c`) — dès que la règle basée sur le taux se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-18}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor ne protège que la Gateway. Une IP L4 externe restante sur le Service (section *Pour aller plus loin* du Lab 19) n'est pas protégée.
- Le WAF inspecte également les requêtes SQL Lab et de graphiques : une requête contenant du texte tel que `' OR '1'='1` ou `<script>` peut être bloquée avec le code 403. Testez les requêtes exécutées par vos utilisateurs avant de l'activer.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-18}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La politique est détachée et supprimée ; la Gateway du socle demeure (le composant `enable_custom_domain = true` du Lab 19 la maintient).

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume de Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Yes | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. Lorsqu'elles sont vides, les sous-réseaux sont découverts automatiquement depuis le réseau VPC. |
| `vpc_sc_dry_run` | `true` | Oui | Lorsque cette option est activée (true), les violations VPC-SC sont consignées dans les logs mais ne sont pas bloquées — recommandé pour un déploiement initial. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la règle Access Context Manager de VPC-SC. Découvert automatiquement à partir du projet si le champ est vide. |
| `enable_audit_logging` | `false` | **No** | Active Cloud Audit Logs de manière détaillée pour tous les services GCP pris en charge dans le projet. |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-19}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/health" >/dev/null     # generate traffic; secret reads appear on the next pod start
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-19}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-19}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) pour chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-19}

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

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est compilée, le job `app-init` exécute les nouvelles migrations et les pods sont remplacés (mise à jour continue (rolling update) ; `Recreate` uniquement tant que NFS est monté).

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

6. **Relancez un job de configuration de base de données** (par exemple après un changement manuel de mot de passe) en le recréant à partir de sa définition :

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspectez la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc du point de vue de l'application elle-même plutôt qu'en vous connectant depuis votre poste de travail :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo DB=$DB_NAME@$DB_HOST'
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Superset start-up and Gunicorn log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="superset"` (le `application_name`) pour l'application uniquement, ou `severity>=ERROR` pour les échecs.

2. **Surveillance** — avec `support_users` défini (lab 2), ouvrez **Monitoring → Dashboards → the dashboard titled `GKE Application …`** (Monitoring → Tableaux de bord → le tableau de bord intitulé), et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du lab 10) et **Uptime checks** (tests de disponibilité, lab 10). La page **Kubernetes Engine → Workloads** (Kubernetes Engine → Charges de travail) affiche le processeur, la mémoire et le nombre de redémarrages par pod.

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
- **Superset renvoie une erreur 500 ou le pod ne devient jamais prêt et consigne des erreurs de base de données dans ses journaux :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init`/`app-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe dont le redémarrage ne s'est pas terminé, redémarrez les pods (lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` renvoie `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement en arrière-plan.
- **Pod en attente (Pending pod) :** les événements `kubectl describe pod` indiquent la raison — `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Une `Pending` de PVC sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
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
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL étagé | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** (APIs et services > Identifiants) |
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

### Notes spécifiques à Superset {#superset-specific-notes}

- **Jour 2 — mises à niveau.** Définissez `application_version` sur une version plus récente (lab 3). La valeur par défaut `latest` signifie `6.1.0` et ne change pas d'elle-même. `app-init` exécute ensuite `superset db upgrade` sur votre base de données de métadonnées. Effectuez d'abord un export de la base de données (lab 17).
- **Jour 2 — le mot de passe administrateur.** Il commence par la valeur du secret `…-superset-admin-password` (tâche 2). Modifiez-le dans l'interface utilisateur ; réexécuter `app-init` ne le réinitialise pas (la création de l'administrateur est ignorée une fois que l'utilisateur existe).
- **Jour 2 — plusieurs sites Superset dans un même locataire (tenant) avec Redis activé.** Chacun utilise ses propres bases de données sur le Redis du locataire (lab 15).
- **Jour 2 — sources de données.** L'image n'emporte que le pilote PostgreSQL. Connecter Superset à BigQuery, MySQL ou d'autres moteurs nécessite d'ajouter leurs pilotes Python au Dockerfile et de reconstruire l'image ; le module ne propose aucun paramètre pour cela.
- **Dépannage — `app-init` a échoué.** `kubectl logs -n "$NS" job/"$SERVICE"-app-init --all-containers` ; il attend `db-init`, et l'échec d'une migration empêche la création de l'utilisateur administrateur.
- **Dépannage — Gateway 503 derrière un réplica (pod) prêt.** Vérifiez que `/health` répond par un 200 littéral au niveau du réplica (Tâche 2, étape 3) et que `HealthCheckPolicy` le référence (Lab 10).
- **Dépannage — déconnexion générale, ou arrêt du fonctionnement des connexions enregistrées.** Une nouvelle version a été attribuée au secret `…-superset-key` ; restaurez la valeur précédente (tâche 2, étape 5).
- **Suppression.** La suppression du déploiement supprime la base de données de métadonnées ainsi que tous les graphiques, tableaux de bord et connexions enregistrées ; effectuez d'abord un export si vous en avez besoin.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affiché dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre des déploiements. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | `175` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si le paramètre est défini sur vrai (true), les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai (true) pour qu'il soit répertorié publiquement dans le catalogue ; faux le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. Remplacez cette valeur par un compte de service propre au projet pour les déploiements en production. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir des images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur (par ex. 'deployer@my-project.iam.gserviceaccount.com'). |
| `network_name` | `""` | Yes | Nom du réseau VPC à utiliser pour ce déploiement. Laissez vide pour découvrir automatiquement un unique réseau géré par Services_GCP. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_multi_cluster_service` | `false` | Yes | Active les services multi-clusters (MCS) en créant un ServiceExport pour l'application. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `gke_cluster_selection_mode` | `"primary"` | Yes (Oui) | Stratégie de choix du cluster cible. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_resource_quota` | `false` | Yes | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_cpu_requests` | `""` | Yes | Total des demandes de processeur autorisées sur l'ensemble des pods de l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_cpu_limits` | `""` | Yes | Total des limites de processeur autorisées sur l'ensemble des pods de l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_memory_requests` | `""` | Yes | Total des demandes de mémoire autorisées sur l'ensemble des pods de l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_memory_limits` | `""` | Yes | Total des limites de mémoire autorisées sur l'ensemble des pods de l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods autorisé dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_services` | `""` | Oui | Nombre maximal de Kubernetes Services autorisé dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PersistentVolumeClaims autorisé dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline) créée lorsqu'aucune instance existante n'est trouvée. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré (inline). Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_topology_spread` | `false` | Oui | Ajoute des TopologySpreadConstraints Kubernetes à la spécification des pods. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `topology_spread_strict` | `false` | Oui | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition de topologie (topology spread). Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Modifier cette valeur ne change rien ; elle est conservée pour que les configurations existantes puissent toujours être analysées. |
| `application_module` | `""` | Oui | Sélectionner un module d'application préconfiguré pour une configuration automatique. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `description` | `"Apache Superset on GKE Autopilot"` | Oui | Brève description de l'objectif du déploiement de Superset. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_name` | `"superset"` | Oui | Nom de la base de données PostgreSQL à créer pour Superset. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"superset"` | Oui | Nom d'utilisateur de la base de données PostgreSQL pour Superset. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `cpu_limit` | `"2000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur Superset. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur Superset. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Identité de l'application | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime et mise à l'échelle | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres de runtime ne prennent effet qu'à la création |
| Lab 5 — Variables d'environnement et secrets | Injectez une configuration en clair et des secrets Secret Manager dans le pod, et observez les valeurs ayant l'apparence d'identifiants être automatiquement déplacées vers un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Configurer le Service Kubernetes (affinité), la stratégie de déploiement et le délai de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans perturber le trafic |
| Lab 7 — StatefulSet / PVC | Convertir la charge de travail en un StatefulSet avec un disque persistant par pod, constater que Superset lui-même n'y écrit rien et **prouver** la persistance avec une séquence écriture–redémarrage–lecture |
| Lab 9 — Reliability | Maintenir l'application disponible pendant les mises à niveau de nœuds grâce à un PodDisruptionBudget, et constater que la répartition de topologie (topology spread) n'est pas disponible sur ce module |
| Lab 10 — Observability | Ajuster les sondes de démarrage et de vivacité (qui pilotent également la vérification de santé de la Gateway), voir quels paramètres de sonde sont inactifs, et ajouter un test de disponibilité (uptime check) et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Activer le montage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi le NFS fournit également Redis |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le pod avec GCS Fuse, écrivez-y en tant qu'utilisateur applicatif non root et chiffrez-le avec une clé CMEK |
| Lab 15 — Redis Cache | Activer Redis pour le cache de Superset, observer ce qu'il lit et voir comment plusieurs sites partagent le Redis du tenant |
| Lab 16 — Database Backend | Trouver l'identité de la base de données de métadonnées de Superset, ajouter des alias de variables d'environnement et exécuter une rotation de mot de passe de bout en bout |
| Lab 17 — Backup & Maintenance | Programmer le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et identifier le fichier lu par une restauration |
| Lab 18 — Scripts SQL personnalisés | Exécutez vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application |
| Lab 19 — Access & Networking | Consulter la Gateway déjà présente dans le socle, la déplacer vers votre propre domaine et contrôler son IP statique |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google en amont de l'application avec IAP |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
