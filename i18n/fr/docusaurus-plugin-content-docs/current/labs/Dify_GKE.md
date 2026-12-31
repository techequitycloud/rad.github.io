---
title: "Dify sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Dify sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Dify_GKE.md @ ce7fdd13 sha256:b91db641b7fa -->

# Dify sur GKE Autopilot — Guide de lab {#dify-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Dify_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (Tâches 1 à 2) environ 40 à 55 minutes, dont la majeure partie passée à attendre le premier déploiement, le build de l'image et le certificat de la Gateway ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble du lab de bout en bout environ 9 heures.

Dify est une plateforme open source permettant de créer des applications LLM — applications de chat, agents, workflows et bases de connaissances augmentées par récupération (RAG) — avec une console web pour les concevoir et une API pour les appeler. Le module **Dify on GKE Autopilot** le déploie sur le cluster GKE Autopilot partagé sous forme de **deux charges de travail dans un seul espace de noms**, plus une petite charge interne :

- **`<service>`, l'API** — une image personnalisée construite comme une fine couche au-dessus de `langgenius/dify-api` qui exécute, sous `supervisord` dans un conteneur, le serveur API (port 5001), le worker Celery qui effectue les tâches de fond telles que l'indexation de documents, et Celery beat, le planificateur des tâches périodiques de Dify (déclencheurs planifiés de workflows, nettoyage, maintenance des jeux de données). Un sidecar Cloud SQL Auth Proxy lui fournit PostgreSQL sur `127.0.0.1`. Par défaut (`enable_custom_domain = true`) il se trouve derrière une Gateway avec un certificat géré par Google sur un nom d'hôte HTTPS `<a-b-c-d>.nip.io`.
- **`<service>-web`, la console web** — l'image standard `langgenius/dify-web` sur le port 3000, ajoutée par ce module en tant que service supplémentaire. La même Gateway la dessert : les chemins de l'API vont vers l'API, tout le reste vers la console. Un nouveau site démarre avec la console sur sa propre adresse HTTP simple, puis passe en HTTPS lors du premier apply après que le certificat est prêt (Lab 19).

Derrière eux : Cloud SQL pour PostgreSQL 15 avec l'extension `vector` (pgvector), Redis sur le serveur NFS partagé (`enable_redis = true` et `enable_nfs = true` par défaut), un `SECRET_KEY` généré dans Secret Manager, et un bucket `gcs-<service>-storage` que Dify utilise pour les fichiers importés (`STORAGE_TYPE = google-storage`). Une troisième charge de travail, `<service>-plugin`, est le démon de plugins de Dify (`enable_plugin_daemon = true`) : depuis Dify 1.0, chaque fournisseur de modèles et chaque outil est un plugin. Il n'est accessible qu'à l'intérieur du cluster. Un job, `dify-prepare`, crée le premier administrateur avant que le site ne soit public. Dify applique ses propres migrations de base de données au démarrage (`MIGRATION_ENABLED = true`). Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_GKE. Le module ne déploie aucun bac à sable Dify, de sorte que les étapes Code et Template des workflows ne fonctionnent pas.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur la conception d'applications Dify. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, y compris la connexion en tant qu'administrateur Dify. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Les groupes n'ayant pas leurs propres paramètres sur ce module n'ont pas de lab. Après la base de référence, les labs sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son durée, son coût et ses prérequis, puis vous guide à travers configurer → apply → vérifier → explorer → annuler.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code de socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer l'API et la console web de Dify avec les valeurs par défaut, se connecter en tant qu'administrateur et trouver chaque ressource créée | 40 à 55 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et apposer des étiquettes d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes qui apparaissent | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et redimensionner les pods en cours d'exécution | 30 min | Oui (plus de pods) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et voir les valeurs ressemblant à des identifiants être déplacées automatiquement dans un Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement et le délai de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans interrompre le trafic | 30 min | Non | Le service mesh nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque persistant par pod et **prouver** la persistance avec une séquence écriture-redémarrage-lecture | 35 min | Oui (un disque de 10 Go par pod) | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage / de vivacité / de disponibilité (readiness) (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; parcourir le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Déplacer le montage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi NFS fournit également Redis | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur d'application non root, et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Ajouter des alias de variables d'environnement à la connexion PostgreSQL de Dify, et exécuter une véritable rotation de mot de passe que Dify prend en compte au redémarrage | 40 min | Faible (job de rotation) | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et voir comment fonctionne une restauration | 25 min | Faible (bucket de sauvegarde) | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés à partir d'un bucket GCS sur la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Placer l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôler son IP statique | 40 min | Oui (équilibreur global + IP) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir ce qui est indiqué à Dify concernant Redis et l'impact d'un mauvais port ; éventuellement placer Cloud Armor en amont de l'API | 15 à 35 min | Optionnel (politique Cloud Armor) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des journaux du projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de journaux) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer l'API et la console web de Dify depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser chaque ressource provisionnée par le module dans le cluster et le projet.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en consultant la charge de travail, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, plus `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` complétés.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Cloud SQL, Secret Manager et Cloud Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD, guère plus que le nom du locataire et la région). Chaque autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — est modifié par la suite à l'aide de l'action **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.
- Une clé d'API pour au moins un fournisseur de modèles (OpenAI, Anthropic, Gemini ou autre) si vous souhaitez que Dify réponde à quoi que ce soit après le lab ; le module n'en configure aucun.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="dify"               # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --location="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # API Deployment / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy)
export WL="deploy/$SERVICE"                # the API workload; becomes sts/$SERVICE in Lab 7
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

D'autres variables proviennent du déploiement en cours d'exécution et sont définies dans la tâche 1 et la tâche 2 : `HOST` (le nom d'hôte HTTPS public de l'API), `URL` (l'API), `WEB_URL` (la console), `INSTANCE` et
`DB_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour (Update-safe).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ marqué comme sûr pour la mise à jour peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce marquage affiche un avertissement avant toute modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non marqués sont en lecture seule — c'est la plateforme qui protège un déploiement de production, il ne s'agit pas d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors d'une mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet apporté par vos soins.
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis effectuez un **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'un changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification (Verify) lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou un cycle écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres se sont appliqués avec succès (vert) sans rien modifier (ils sont signalés dans la section *Watch out for* de chaque lab). Un apply réussi ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base de référence (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous procurent : un pod d'API (limite de 2 vCPU / 4 Gio) avec un HPA maintenu à un réplica (`max_instance_count = 1`) ; un Deployment avec la stratégie `Recreate` (le partage NFS est monté) ; une Gateway avec une IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<a-b-c-d>.nip.io` devant l'API (`enable_custom_domain = true`) ; un pod `web` (1 vCPU / 512 Mio) derrière son propre service LoadBalancer externe `$SERVICE-web` sur le port 80 ; un pod `plugin` interne (1 vCPU / 2 Gio) ; une base de données PostgreSQL 15 et un utilisateur nommés d'après le service avec l'extension `vector`, ainsi que le mot de passe généré dans Secret Manager ; les secrets `SECRET_KEY` et du mot de passe administrateur ; les buckets `gcs-<service>-data`, `gcs-<service>-storage` et
`gcs-<service>-backups` ; Redis sur le serveur NFS ; et un CronJob nocturne d'export de base de données.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Dify (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel (**Conversational Assistant**) si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id` et laissez tout le reste à sa valeur par défaut. Si Dify s'exécute déjà sur le même locataire dans ce projet, définissez `application_name` (Groupe 3) sur une autre valeur, telle que `dify-lab`, et mettez à jour `APP` dans vos variables d'environnement en conséquence. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme déploie Services_GCP en premier si le projet ne l'a pas, puis construit l'image de l'API avec Cloud Build, crée le mot de passe de la base de données et les secrets `SECRET_KEY`, l'espace de noms, les secrets Kubernetes synchronisés depuis Secret Manager et les buckets, et exécute les jobs ponctuels (one-shot) : le `db-create` du socle, le `db-init` de Dify (rôle et base de données), le job d'extension qui crée `vector`, et `dify-prepare`, qui crée les tables de Dify et le premier administrateur. Elle crée ensuite les Deployments de l'API, de `web` et de `plugin` ainsi que la Gateway. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster tout neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique un succès, réexécutez le bloc de variables d'environnement de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à voir les Deployments `$SERVICE` (l'API Dify et Cloud SQL Auth Proxy, tous Ready),
   `$SERVICE-web` et `$SERVICE-plugin`, un Service `$SERVICE-web` de type `LoadBalancer`, des jobs `db-create`, `db-init` et `dify-prepare` terminés, un CronJob `…-db-export` et une Gateway `${PREFIX}-gateway`.

4. Recherchez les deux adresses publiques. Les sorties (**Outputs**) du déploiement affichent `service_url` (la console) et
   `api_url` (l'API) ; vous pouvez également les déduire :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"                         # the API
   export WEB_URL="http://$(kubectl get svc "$SERVICE-web" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')"
   echo "API: $URL"; echo "Console: $WEB_URL"
   ```

   Avec la Gateway active, le service de l'API est créé en tant que `ClusterIP` bien que `service_type`
   ait pour valeur par défaut `LoadBalancer`. La Gateway dessert la console et l'API sur une seule adresse. Un nouveau site
   démarre avec la console en HTTP simple (`$WEB_URL`) et passe au HTTPS (`$URL`) lors du premier Update après
   que le certificat est prêt (Lab 19) ; après cela, `$WEB_URL` ne fait plus que des redirections.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région. |
| `project_id` | *(requis)* | **No** | Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant de locataire utilisé dans la nomenclature des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms séparé. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par exemple prod, dev, t1) — la limite est fixée par la limite GCP de 30 caractères pour l'ID de compte de service. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Health.** `/health` est le chemin de la sonde de vivacité et de démarrage de l'API et, étant donné que la sonde de santé de la Gateway reflète la sonde de vivacité, c'est également le cas de la sonde de santé de la Gateway :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"     # expect: 200
   curl -s "$URL/health"; echo                                 # Dify's health JSON, with its version
   curl -s -o /dev/null -w "%{http_code}\n" "$WEB_URL/"        # the console: 200
   ```

   > Un certificat géré par Google flambant neuf et une Gateway peuvent nécessiter **5 à 15 minutes** après la fin du déploiement avant que HTTPS ne réponde, et le certificat jusqu'à une heure. En attendant, accédez à l'API via un port-forward : `kubectl port-forward -n "$NS" svc/"$SERVICE" 5001:80`, puis
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:5001/health`.

   Le chemin de la Gateway lui-même n'a pas été testé dans le scénario de base, qui fonctionnait avec la Gateway désactivée.

2. **Vérifier la version réellement exécutée par les deux charges de travail.** Comparez le `version` dans la réponse de santé avec le tag d'image de la console :

   ```bash
   kubectl get deploy "$SERVICE-web" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
   # langgenius/dify-web:<application_version>
   ```

   Tous deux exécutent la version de `application_version` (`1.19.0` par défaut) : la console en tant que
   `dify-web:<application_version>`, et l'API en tant qu'image compilée
   `FROM langgenius/dify-api:<application_version>`.

3. **Se connecter en tant qu'administrateur.** Personne n'a besoin de configurer Dify dans le navigateur : le job `dify-prepare`
   a créé le compte avec l'adresse e-mail dans `admin_email` (`admin@example.com` par défaut) et un
   mot de passe généré. Lisez le mot de passe depuis le secret `secret-<PREFIX>-dify-admin-password` (sortie
   `admin_password_secret`) :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="secret-${PREFIX}-${APP}-admin-password"; echo
   ```

   Ouvrez ensuite la console. Un nouveau site répond en HTTP non sécurisé (`$WEB_URL`), où le mot de passe transite
   en clair : une fois le certificat prêt, exécutez une **Update** pour que le site bascule en HTTPS
   (Lab 19), et connectez-vous sur `$URL`. Vous pourrez modifier le mot de passe dans Dify par la suite ; le module ne le réinitialise jamais. Le job ne touche pas à un site déjà configuré, de sorte qu'un site créé avant ce job conserve l'administrateur qu'il possède.

   Ajoutez ensuite un fournisseur de modèle sous **Settings → Model Provider** ; le démon du plugin l'installe et l'exécute. Dify chiffre le mot de passe dans le navigateur avant de l'envoyer, de sorte qu'une connexion par API brute avec un mot de passe en clair renvoie `401 "Invalid encrypted data"` — c'est attendu et non un dysfonctionnement.

   ```bash
   curl -s "$URL/console/api/setup"; echo     # Dify's set-up status, which it reads from PostgreSQL
   ```

4. **Voir ce que le scénario de base a provisionné.** Exécutez chaque commande et associez-la à la description de la tâche 1 :

   ```bash
   # Workloads, autoscaler, update strategy
   kubectl get deploy,hpa -n "$NS"
   kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate

   # Containers in the API pod: Dify plus the Cloud SQL Auth Proxy
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'

   # URLs and connections the API was given
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'echo DB_HOST=$DB_HOST DB_NAME=$DB_NAME REDIS_HOST=$REDIS_HOST NFS=$NFS_SERVER_IP; \
      echo SERVICE_API_URL=$SERVICE_API_URL FILES_URL=$FILES_URL DIFY_WEB_URL=$DIFY_WEB_URL; \
      echo BUCKET=$GOOGLE_STORAGE_BUCKET_NAME PGVECTOR_HOST=$PGVECTOR_HOST PGVECTOR_DATABASE=$PGVECTOR_DATABASE'

   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   export DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)" \
     | grep -v -e master-password -e github -e rotation -e dify-key | head -1)
   echo "Instance=$INSTANCE  DB secret=$DB_SECRET"
   gcloud secrets list --project="$PROJECT" --filter="name~dify" --format="value(name)"   # SECRET_KEY, administrator, plugin daemon keys
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Attendu : `DB_HOST=127.0.0.1` (le sidecar proxy) ; `REDIS_HOST` égal à `NFS_SERVER_IP` ;
   `SERVICE_API_URL` et `FILES_URL` égaux à l'URL de votre API ; `GOOGLE_STORAGE_BUCKET_NAME` égal à
   `gcs-$SERVICE-storage`, ce qu'affiche la liste des buckets.

   `DIFY_WEB_URL` est l'adresse publique de la console ; le script de démarrage de Dify la copie dans
   `CONSOLE_WEB_URL` et `APP_WEB_URL`, que Dify utilise pour les liens qu'il envoie aux utilisateurs.
   `PGVECTOR_HOST` doit afficher `127.0.0.1` et `PGVECTOR_DATABASE` le nom de la base de données. Si vous voyez le
   texte littéral `$(…)` à la place, le magasin de vecteurs ne peut pas se connecter : envoyez un petit document dans une base de connaissances et vérifiez que l'indexation se termine (non vérifié dans le scénario de base).

5. **Ne jamais faire pivoter `SECRET_KEY` à la légère.** Dify signe les sessions avec cette clé et l'utilise pour protéger
   les identifiants stockés tels que les clés des fournisseurs de modèles ; une nouvelle clé déconnecte tout le monde et peut rendre ces identifiants illisibles.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'imputation des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun au-delà des objets d'alerte/tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels accorder l'accès au projet Google Cloud et aux alertes de surveillance. (ex. : ['admin@example.com', 'ops@example.com']). |
| `resource_labels` | `{}` | Oui | Libellés clé-valeur appliqués à toutes les ressources. (ex. : &#123; env = "prod", team = "engineering" }) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms, le Deployment, les objets de compte de service et les buckets. Rien n'est remplacé. Environ 5 minutes.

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

Attendu : les deux libellés présents sur les trois éléments ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord dont le titre commence par `display_name` de Dify (`Dify - LLM Application Platform`). Google envoie un e-mail de vérification aux nouvelles adresses de notification.

*Vérifié sur `App_GKE`, Groupe 2 ; non réexécuté sur Dify.*

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/health" >/dev/null; done`) pour voir bouger les panneaux de requêtes et de processeur.

#### Points de vigilance {#watch-out-for}

- Les libellés doivent avoir des clés/valeurs en minuscules (règles des libellés GCP). Un libellé invalide fait échouer l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils s'affichent · comprendre pourquoi `application_name` est fixe · voir ce que fait `application_version` sur un build personnalisé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** le `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"dify"` | **Non** | Identifiant interne de l'application. Doit être en minuscules, commencer par une lettre et ne contenir aucun espace. (ex. : 'dify', 'dify-prod') |
| `display_name` | `"Dify - LLM Application Platform"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme. (ex. : 'Dify LLM Platform') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (ex. : 'Dify - Open-source LLM application development platform') |
| `application_version` | `"1.19.0"` | Oui | Tag de version appliqué à l'image de conteneur. (ex. : '0.15.0', 'latest') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name = "Lab GKE App"           # shows up in the dashboard title
description  = "Dify lab deployment"   # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Seul le tableau de bord est mis à jour sur place ; aucune modification de charge de travail. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab GKE App"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Vérifié sur `App_GKE`, Groupe 3 ; non réexécuté sur Dify.*

#### Pour aller plus loin {#explore-further-1}

- **Montée de version :** définissez `application_version` sur une version plus récente de Dify. L'image de l'API (compilée à partir de `langgenius/dify-api:<version>`) et l'image `web` (`langgenius/dify-web:<version>`) suivent cette version. Ne nommez jamais une version antérieure à celle qu'exécute le site : Dify migre sa base de données au premier démarrage de l'API et ne peut pas revenir en arrière. Effectuez d'abord une sauvegarde (Lab 17). Surveillez **Cloud Build → History** pour un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. `latest` désigne la version avec laquelle ce module a été testé (`1.19.0`), et non la plus récente de Dify.

#### Points de vigilance {#watch-out-for-1}

- Une montée de version reconstruit l'image — elle teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- Le scénario de base utilise la stratégie **Recreate** (le système NFS est monté), de sorte qu'un déploiement de version entraîne une brève interruption pendant que l'ancien pod s'arrête avant que le nouveau ne démarre.

#### Rétablir {#revert-1}

```hcl
display_name        = "Dify - LLM Application Platform"
description         = "Dify - Open-source LLM application development platform with visual workflow builder, RAG pipeline, and agent framework"
```

Si vous avez augmenté la version `application_version`, conservez-la : une version de Dify plus ancienne ne peut pas utiliser la base de données migrée.

---

Sur ce module, les deux champs de nom sont `display_name` (le titre du tableau de bord) et `description` ; tous deux transitent par la configuration de Dify vers le socle. Les champs `application_display_name` et `application_description` répertoriés dans l'annexe sont masqués et ne modifient rien ici.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et découvrir quels paramètres de runtime sont appliqués uniquement lors de la création de la charge de travail.

**Vous allez :** augmenter le seuil minimal et maximal du HPA et observer l'apparition d'un second pod · allonger le délai d'expiration (timeout) de l'équilibreur de charge · modifier la taille du pod et voir son remplacement · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Durée :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de CPU et de mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Définir sur true pour déployer l'infrastructure de l'application. Lorsque défini sur false, seules les ressources partagées (secrets, stockage, IAM) sont créées. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Activer l'autoscaling vertical de pods (VPA). Lorsqu'il est activé, le HPA basé sur le CPU/la mémoire est désactivé pour éviter les conflits. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods. Définir à 1 ou plus pour garantir la haute disponibilité de Dify (par ex. 1). |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas de pods. Sert de plafond de coûts. Doit être >= min_instance_count. Par défaut à 1 : chaque conteneur exécute le worker de Dify et son planificateur de tâches périodiques (beat). Par conséquent, avec plus d'un réplica, chaque tâche périodique s'exécute une fois par conteneur. N'augmentez cette valeur que si vous l'acceptez (par ex. 1). |
| `timeout_seconds` | `300` | Oui | Délai d'attente des requêtes en secondes (0-3600) (par ex. 300). |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un sidecar Cloud SQL Auth Proxy dans le pod GKE, permettant des connexions sécurisées par socket Unix vers Cloud SQL. |
| `enable_image_mirroring` | `true` | **Non** | Met l'image de conteneur en miroir dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées à la ressource Service Kubernetes. |
| `cpu_limit` | `"2000m"` | Oui | Limite de CPU pour chaque instance de conteneur (par ex. '2000m' = 2 vCPU). |
| `memory_limit` | `"4Gi"` | Oui | Limite de mémoire pour chaque instance de conteneur (par ex. '4Gi'). |
| `container_port` | `5001` | Oui | Port TCP sur lequel le serveur API Dify écoute à l'intérieur du conteneur. Par défaut : 5001. |
| `enable_pod_disruption_budget` | `false` | Oui | Crée un PodDisruptionBudget pour garantir une disponibilité minimale des pods lors de la maintenance des nœuds. |
| `pdb_min_available` | `1` | Oui | Nombre minimal de pods qui doivent rester disponibles pendant les perturbations. Utilisé uniquement lorsque enable_pod_disruption_budget est à true (par ex. 1). |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
cpu_limit          = "1000m"    # resizes the running pods
memory_limit       = "2Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le HPA est mis à jour sur place et redimensionne le Deployment à 2 pods. Les pods sont remplacés par la nouvelle taille (Recreate, attendez-vous donc à une courte interruption). ~5–10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA affiche `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent la **nouvelle** taille (limites `1` CPU / `2Gi` ; Autopilot peut ajuster légèrement les chiffres).

*Vérifié sur `App_GKE`, Groupe 4 ; non re-exécuté sur Dify.*

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan :** définissez `enable_vertical_pod_autoscaling = true` alors que `min_instance_count = 2`. La mise à jour échoue au stade du plan avec l'erreur *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'application réussit, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Budget de perturbation :** `enable_pod_disruption_budget = true` avec `pdb_min_available = 1` crée un PodDisruptionBudget (`kubectl get pdb -n "$NS"`). Avec un seul réplica d'API, ce budget bloque toute éviction volontaire, y compris les mises à niveau GKE — veillez à garder `min_instance_count` supérieur à `pdb_min_available`.
- **Image pré-construite — ne l'utilisez pas pour l'API Dify.** L'image en amont `dify-api` ne dispose d'aucun script de démarrage pour mapper les variables `DB_*` et Redis de la plateforme vers les noms de Dify, ni pour démarrer le worker Celery aux côtés de l'API ; conservez `container_image_source = "custom"`.

#### Points de vigilance {#watch-out-for-2}

- **Sur Dify, les paramètres de dimensionnement sont `cpu_limit` et `memory_limit`.** Ils atteignent le socle via la configuration de Dify ; `container_resources` est masqué sur ce module et n'est pas transmis. Toute modification entraîne le remplacement des pods en cours d'exécution.
- `service_annotations` et `service_labels` s'appliquent **uniquement lors de la création** sur le Service en cours d'exécution : apply vert, aucun diff, aucun changement.
- L'API et le worker Celery partagent la dotation du conteneur. Avec `min_instance_count` défini à 1 ou plus, le worker dispose toujours d'un pod (GKE n'utilisant pas de CPU basé sur les requêtes, la question `cpu_always_allocated` de la variante Cloud Run ne se pose pas). `container_port` doit rester à 5001.
- Le pod `web` possède sa propre taille fixe (1 vCPU / 512 Mo) et suit `min_instance_count` et `max_instance_count`.
- `max_instance_count` est défini par défaut à 1 car chaque pod d'API exécute son propre battement Celery (Celery beat), le planificateur des tâches périodiques de Dify. Avec plus d'un pod, chaque tâche périodique (déclencheur de planning pour un workflow, nettoyage) s'exécute une fois par pod. Rétablissez la valeur à 1 après ce lab, sauf si vous l'acceptez.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- Le produit `max_instance_count` × les connexions à la base de données par pod doit rester inférieur à la limite `max_connections` de Cloud SQL.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 1
timeout_seconds    = 300
cpu_limit          = "2000m"
memory_limit       = "4Gi"
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le HPA redimensionne le déploiement à un seul pod.

---


---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation GKE Secret Manager, et valeurs en clair ressemblant à des identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton se transformer en `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques pour l'application Dify sous forme de paires clé-valeur (par ex. &#123;LOG_LEVEL='INFO', WEB_API_CORS_ALLOW_ORIGINS='*'}). |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associez le nom de la variable d'environnement au nom du secret Secret Manager (par ex. &#123;OPENAI_API_KEY='my-openai-key'}). |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer (par ex. 30). |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager (par ex. '2592000s' pour 30 jours). |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Éinglez le réplica à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Ensuite, dans **Update** :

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

**Update**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (rolling update). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/health / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/health
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Ici, un pod qui est `2/2 Running` constitue en soi une preuve : une variable `secretKeyRef` impossible à résoudre empêche le démarrage d'un pod. Dify ignore les variables `LAB_*` ; elles démontrent simplement la bonne transmission. Ce groupe est l'endroit où vous ajouteriez vos propres paramètres Dify, tels que `CODE_EXECUTION_ENDPOINT` pour un bac à sable (sandbox) que vous exécutez vous-même (non testé). Ils atteignent l'API, et non le pod `web`.

*Vérifié sur `App_GKE`, Groupe 5 ; non re-exécuté sur Dify.*

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation entre Secret Manager et Kubernetes s'effectue environ toutes les **120 s**, donc en ~1–2 minutes, `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en cours **d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom contenant un double tiret bas (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exiger d'exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échouera.
- `secret_rotation_period` ne fait tourner aucun secret — il planifie uniquement les notifications.
- Les valeurs mises en rotation rejoignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** configurer la manière dont la charge de travail est exposée au sein du cluster et dont elle se met à jour, et isoler l'espace de noms avec une NetworkPolicy sans couper le trafic réel.

**Vous allez :** ajouter un deuxième port de Service · basculer l'affinité de session · définir le délai de grâce et le délai d'expiration du rollout · activer la segmentation réseau et prouver que l'application sert toujours ses pages et accède toujours à sa base de données et à Redis.
**Durée :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** le service mesh nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDR `prereq_*` s'appliquent uniquement à un cluster intégré (et non au parcours de socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection d'un service mesh Istio pour l'espace de noms de l'application. Nécessite Cloud Service Mesh ou Anthos Service Mesh sur le cluster. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes : 'ClusterIP' (interne uniquement), 'LoadBalancer' (accès externe) ou 'NodePort'. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain sur false, et laissez enable_cdn et enable_cloud_armor désactivés. |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes : 'Deployment' (sans état) ou 'StatefulSet' (avec état). |
| `termination_grace_period_seconds` | `60` | Oui | Nombre de secondes pendant lesquelles Kubernetes attend après un SIGTERM avant de terminer de force le conteneur. Plage valide : 0–3600 (ex. : 60). |
| `enable_network_segmentation` | `false` | **Non** | Active les NetworkPolicies Kubernetes pour la micro-segmentation, en restreignant le trafic de pod à pod. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel déployer. Laissez vide pour découvrir automatiquement un cluster géré par Services_GCP (ex. : 'gke-cluster-1'). |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour les ressources de déploiement. Laissez vide pour le générer automatiquement à partir de application_name et tenant_id. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car cela supprimerait le site et ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"ClientIP"` | Oui | Mode d'affinité de session : 'ClientIP' pour acheminer les requêtes d'un même client vers le même pod, ou 'None' pour une répartition circulaire (round-robin). |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le rollout Kubernetes se termine (ex. : 1800). |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de démarrer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

`extra_service_ports` est déclaré par ce module mais masqué et **non transmis au socle**, il ne peut donc pas ajouter de port au Service Dify.

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
session_affinity                 = "None"   # spread requests across pods
termination_grace_period_seconds = 45
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Update**. Le Service est mis à jour en place, une NetworkPolicy est créée, et la modification du modèle de pod déclenche un rollout. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# 80->5001/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy did not cut anything off: external traffic, the DB and Redis still work
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"              # 200 through the Gateway
curl -s "$URL/console/api/setup"; echo                              # Dify read its set-up status from PostgreSQL
curl -s -o /dev/null -w "%{http_code}\n" "$WEB_URL/"                # the console still answers
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import os,socket; s=socket.create_connection((os.environ['REDIS_HOST'],int(os.environ['REDIS_PORT'])),5); print('redis reachable')"
```

La NetworkPolicy autorise explicitement la plage du répartiteur de charge et des sondes de santé, le trafic client sur le port du conteneur (un répartiteur de charge L4 préserve l'IP du client), le DNS, HTTPS vers les Google APIs, l'egress vers l'IP privée réelle de Cloud SQL et vers l'hôte Redis.

*Vérifié sur `App_GKE`, Groupe 6 ; non re-exécuté sur Dify.*

#### Pour aller plus loin {#explore-further-4}

- Définissez `deployment_strategy = "RollingUpdate"` et effectuez une modification de version : deux pods se chevauchent brièvement. Avec NFS monté, c'est exactement la situation que la valeur déduite `Recreate` évite.
- Avec la Gateway activée (valeur par défaut de Dify), le Service API est déjà `ClusterIP`, peu importe ce que dit `service_type` ; le Service `-web` reste un LoadBalancer dans tous les cas. Accédez directement à l'API avec `kubectl port-forward -n "$NS" svc/"$SERVICE" 5001:80`.
- `namespace_name = "lab-shared"` (sur un déploiement neuf) place l'application dans un espace de noms que vous nommez ; `NS` et `SERVICE` diffèrent alors.

#### Points de vigilance {#watch-out-for-4}

- **Testez un chat après avoir activé la segmentation.** Les appels API de Dify contactent vos fournisseurs de modèles via HTTPS ; si ces appels sont bloqués, les chats échouent alors que `/health` reste à 200.
- N'activez la segmentation qu'après avoir cartographié le trafic réel de l'application. Le module couvre la base de données, Redis, le DNS, les Google APIs et le LB ; tout le reste (une API tierce sur un port autre que le 443, un autre espace de noms) est bloqué.
- `extra_service_ports` doit rester en TCP uniquement sur un Service LoadBalancer — mélanger avec UDP bloque définitivement le Service.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors de l'apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
extra_service_ports              = []
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** attribuer à chaque réplica son propre disque de blocs persistant en faisant basculer la charge de travail vers un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en StatefulSet avec un PVC HDD de 10 Gio · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod, et relire le marqueur depuis le pod de remplacement.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio par réplica (conservé jusqu'à ce que vous le supprimiez) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | Active le Persistent Volume Claim pour le StatefulSet. Utilisé uniquement lorsque workload_type vaut 'StatefulSet'. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Utilisé uniquement lorsque stateful_pvc_enabled est à true (ex. : '20Gi'). |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC par pod est monté (ex. : '/var/lib/data'). |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. Laissez à null pour utiliser la valeur par défaut du cluster (ex. : 'standard-rwo', 'premium-rwo'). |
| `stateful_headless_service` | `null` | **Non** | Crée un service sans tête (headless service) pour le StatefulSet afin de permettre des identités réseau stables. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés, mis à jour et supprimés dans le StatefulSet. Utilisez 'OrderedReady' pour démarrer et arrêter les pods séquentiellement. Utilisez 'Parallel' pour démarrer tous les pods simultanément. Vaut par défaut 'OrderedReady' si null. |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Utilisez 'RollingUpdate' pour remplacer automatiquement les pods un par un. Utilisez 'OnDelete' pour mettre à jour les pods uniquement en cas de suppression manuelle. Vaut par défaut 'RollingUpdate' si null. |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Kubernetes appliquera un chown sur le point de montage du PVC vers ce GID lors de l'attachement. Définissez à 0 pour laisser fsGroup non défini. |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/srv/appdata"  # NOT /mnt/nfs — one path, one volume
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 1000            # a non-zero GID makes the PVC writable for a non-root process
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire avertit : `workload_type` et `stateful_pvc_enabled` ne sont pas update-safe. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. Environ 10 minutes. Puis :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata /mnt/nfs   # a real block device + the NFS share

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"   # still serving (200)
curl -s "$URL/console/api/setup"; echo                 # accounts are in PostgreSQL, not on the disk
```

*Vérifié sur `App_GKE`, Groupe 7 ; non re-exécuté sur Dify.*

#### Pour aller plus loin {#explore-further-5}

- **Dify n'a pas besoin de ce disque.** Ses données se trouvent dans PostgreSQL et dans le bucket `gcs-$SERVICE-storage`, un PVC sur Dify constitue donc une démonstration du socle. Ne le montez jamais par-dessus le répertoire d'application de l'image.
- Essayez `stateful_pvc_mount_path = "/mnt/nfs"` (le chemin NFS) : le plan échoue — *"A container cannot mount two volumes at one path."*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue ainsi que les paramètres de taille et de chemin associés s'ils sont manquants.
- Augmentez `min_instance_count` à 2 : un deuxième pod `$SERVICE-1` ne démarre qu'une fois que `-0` est Ready (`OrderedReady`) et obtient **son propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas du stockage partagé (utilisez NFS, Lab 13, pour cela).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet : le modifier ultérieurement apparaît en vert dans le plan mais ne change rien.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; passer l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bogue du provider). Le changement a généralement bien été appliqué : relancez **Update** sans modification, l'opération se termine.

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

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent le démarrage, la vivacité et la disponibilité d'un pod, et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** définir les délais des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) ciblant l'hôte `nip.io` par défaut · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :** `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). Exemple : &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

#### Étape 1 — Configurer {#step-1--configure-6}

**Sur Dify, les sondes sont `startup_probe` et `liveness_probe`, et se trouvent dans le groupe 14 du formulaire** (leurs lignes figurent dans le tableau du Lab 14). Le socle prend en charge la sonde de démarrage, les sondes de vivacité et de disponibilité (readiness), ainsi que la vérification de santé (health check) de la Gateway qui les réplique à partir de la configuration Dify, que ce module construit à partir de ces deux variables. `startup_probe_config` et `health_check_config`, listés ci-dessus, sont transmis mais ne modifient rien ici. Tous ces éléments régissent uniquement l'**API** ; le pod `web` possède sa propre sonde de démarrage sur `/apps`, fixée par le module.

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/health"
  initial_delay_seconds = 5
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 12      # up to ~100 s for a slow start
}
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/health"   # must return a literal 200 (also the Gateway health check)
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/health"     # the API answers 404 on /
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

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour**. Le modèle de pod change (un rollout), un test de disponibilité et une règle d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 5,  timeoutSeconds 4, periodSeconds 8,  failureThreshold 12

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /health   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions.

*Vérifié sur `App_GKE`, Groupe 10 ; non réexécuté sur Dify.*

#### Pour aller plus loin {#explore-further-6}

- Définissez `health_check_config` sur un chemin différent et faites un nouvel apply : les sondes du pod ne changent pas. Il s'agit de la variable inerte décrite ci-dessus.
- `/health` prouve que le processus de l'API est actif, et non que Celery fonctionne. Surveillez plutôt les documents bloqués à l'état *Queuing* (En file d'attente) dans une base de connaissances.
- Provoquez intentionnellement une panne de la sonde de vivacité (`path = "/nope"`) : l'application renvoie une erreur 404, kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` montre l'augmentation des redémarrages. Rétablissez la situation sans tarder.

#### Points de vigilance {#watch-out-for-6}

- Un test de disponibilité n'est créé que lorsque l'endpoint dispose d'un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie 3xx ou 204 satisfait kubelet mais fait échouer la vérification de santé de la Gateway (qui exige un code 200 littéral) lorsque vous arrivez au Lab 19.

#### Rétablir {#revert-6}

```hcl
startup_probe = { enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30,
                  timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }
liveness_probe = { enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30,
                   timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }
uptime_check_config  = { enabled = false, path = "/health" }
alert_policies       = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs d'initialisation ponctuels dans un ordre contrôlé, un CronJob planifié et un service connexe (sibling) que l'application atteint via une URL injectée.

**Vous allez :** ajouter votre propre chaîne ordonnée de jobs · ajouter un CronJob et l'exécuter à la demande · ajouter un service connexe `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes pour les tâches d'initialisation (par ex. configuration de la base de données). Dify exécute ses propres migrations au démarrage ; utilisez cette option pour des tâches supplémentaires. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et cette option est désactivée par défaut ici (false). Par conséquent, un job dépendant est créé dès que l'objet Job de son prédécesseur existe, sans attendre que ce dernier réussisse — les deux pods s'exécutent alors en même temps. Constatation : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les init jobs s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Liste des CronJobs à déployer. |
| `additional_services` | `[]` | **Non** | Liste des services Kubernetes supplémentaires à déployer aux côtés de Dify (par ex. le frontend web Dify). Supprimer une entrée disposant d'un volume persistant (persistent_volume) supprime ce disque ainsi que ses données. |

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
initialization_jobs = [               # added to Dify's own db-init and dify-prepare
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

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Nouveaux jobs, un CronJob, un déploiement (Deployment) et un service pour `nginx`, ainsi qu'un rollout de l'application (qui intègre `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE
kubectl logs -n "$NS" job/"$SERVICE"-lab-base --all-containers

kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # gke cron ran

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $NGINX_URL $DIFY_WEB_CLUSTER_URL'   # the in-cluster addresses of nginx and web
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import os,urllib.request; r=urllib.request.urlopen(os.environ['NGINX_URL']); print(r.status, r.read(60))"
# 200 b'<!DOCTYPE html>...'
```

*Vérifié sur `App_GKE`, Groupe 11 ; non réexécuté sur Dify.* *Le chemin `additional_services` fourni par le module (ici, le service `web` de Dify) a été vérifié sur N8N_AI (exécution représentative du 2026-11-18).*

#### Pour aller plus loin {#explore-further-7}

- Retirez `execute_on_apply = true` de `lab-base` et relancez (modifiez son `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` force Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → chaîné → profond). Un cinquième niveau ou un cycle provoque l'échec du plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-7}

- Vos `initialization_jobs` sont **ajoutés** aux propres `db-init` et `dify-prepare` de Dify. Seul un job portant le même nom remplace celui du module : n'utilisez pas ces noms, sous peine de vous retrouver avec un nouveau site sans base de données ou sans administrateur.
- La configuration de Dify reconstruit chaque job à partir d'une liste fixe de champs et ne transporte pas `needs_db` ou `needs_secrets`. Par conséquent, sur ce module, chaque job obtient de toute façon le conteneur secondaire (sidecar) Cloud SQL proxy et les secrets ; et un job omettant `execute_on_apply` se voit attribuer `false`.
- Les `additional_services` que vous ajoutez sont **annexés** aux propres services `web` et `plugin` de Dify ; vous ne pouvez ni supprimer ni remplacer `web` depuis le formulaire.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods conjoints (siblings) sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-7}

```hcl
initialization_jobs = []        # removes your jobs; Dify's own stay
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer Binary Authorization pour cette application, observer ses effets (et ce qu'elle ne fait pas), et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et vérifier le paramètre du cluster ainsi que la règle du projet · constater que la règle par défaut ne bloque rien · parcourir les paramètres CI/CD et Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (GitHub Personal Access Token) (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active le déclencheur Cloud Build automatisé pour la CI/CD. |
| `github_repository_url` | `""` | Oui | URL du dépôt GitHub pour la CI/CD automatisée. (par ex. 'https://github.com/username/repo') |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub (PAT). Requis lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub. (par ex. '12345678') |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration du déclencheur Cloud Build pour le pipeline CI/CD automatisé. |
| `enable_cloud_deploy` | `false` | **Non** | Active Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes du pipeline Cloud Deploy. Supprimer une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la règle par défaut (ALWAYS_ALLOW) laisse s'exécuter chaque image. Les images ne sont refusées que lorsque le cluster les vérifie et que la règle du projet exige des attestations. Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-8}

**Mise à jour** (le formulaire avertit : non modifiable sans risque). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La règle du projet reste inchangée. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la règle par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la règle du projet exige des attestations **et** que le cluster vérifie les images. Ces deux éléments sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

*Vérifié sur `App_GKE`, Groupe 12 ; non rejoué sur Dify.*

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un token, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit et observez **Cloud Build → History** builder et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-8}

- Une règle qui exige des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestateur de la règle, retours arrière compris. `Services_GCP` possède son propre attestateur, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus `image policy webhook`.

#### Points de vigilance {#watch-out-for-8}

- La règle Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est refusé au moment du plan (plan time) — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-8}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS partagé sur lequel l'application écrit, prouver que les fichiers surviennent à un remplacement de pod, et comprendre que la machine virtuelle NFS fournit également Redis.

**Vous allez :** déplacer le point de montage vers un nouveau chemin et un nouveau nom de volume · écrire, redémarrer, lire · comparer `NFS_SERVER_IP` avec `REDIS_HOST` · définir l'échéance du job (Job deadline).
**Temps :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE. Requis lorsque enable_redis est à true sans redis_host externe. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs est à true. (par ex. '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (par ex. 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour en découvrir une automatiquement ou en créer une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base de la VM GCE NFS intégrée (inline). (par ex. 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
job_active_deadline_seconds = 1800
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour**. Le modèle de pod change et le pod est recréé (stratégie Recreate). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# NFS also carries Redis
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # equal
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

*Vérifié sur `App_GKE`, Groupe 13 ; non rejoué sur Dify.*

#### Pour aller plus loin {#explore-further-9}

- Définir `enable_nfs = false` alors que `enable_redis = true` est actif et sans `redis_host` : le plan échoue, car le serveur Redis par défaut **est** le serveur NFS. Des valeurs `NFS_SERVER_IP` et `REDIS_HOST` égales signifient que le NFS joue un rôle critique, même si le partage est vide.
- Avec `enable_nfs = false` (et Redis désactivé ou pointant ailleurs), la stratégie déduite devient `RollingUpdate` — vérifiez `.spec.strategy.type`.

#### Points de vigilance {#watch-out-for-9}

- **Dify n'écrit rien sur ce partage** — ses fichiers vont vers `gcs-$SERVICE-storage` —, mais le serveur NFS héberge son Redis, donc `enable_nfs` doit rester activé à moins que `redis_host` ne pointe ailleurs (Lab 21).
- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez plutôt un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-9}

```hcl
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
job_active_deadline_seconds = 3600
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer à l'aide d'une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec le versioning activé · le monter sur `/srv/gcs` avec les options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer le chiffrement CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Buckets Cloud Storage à créer. |
| `gcs_volumes` | `[]` | **Non** | Montages de volumes GCS FUSE via le pilote CSI. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés CMEK KMS et active le chiffrement CMEK sur tous les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement au repos des images de conteneurs avec une clé gérée par le client. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs récentes à conserver dans Artifact Registry. Définir à 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Si défini sur true, supprime automatiquement les images de conteneurs sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de type Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas -- vérifié en conditions réelles : définir 7 jours a laissé la politique du référentiel à 30 (valeur de Services_GCP). |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. Définir à 0 pour désactiver. (ex. : 30)  REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de type Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas -- vérifié en conditions réelles : définir 7 jours a laissé la politique du référentiel à 30 (valeur de Services_GCP). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage pour Dify. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness) pour Dify. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # restate the default, or it is deleted
  { name_suffix = "assets", versioning_enabled = true },      # -> gs://gcs-<SERVICE>-assets
]
gcs_volumes = [{
  name       = "assets"                # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"
  readonly   = false
  # mount_options REPLACES the defaults, so restate them. uid/gid make the mount
  # writable by a non-root process: take them from `kubectl exec … -- id` first
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<uid>", "gid=<gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne prennent pas en charge les mises à jour sans recréation). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

*Vérifié sur `App_GKE`, Groupe 14 ; non re-exécuté sur Dify.*

#### Pour aller plus loin {#explore-further-10}

- Supprimez les options `uid`/`gid`/mode et réessayez d'écrire. Sur un Deployment, le montage appartiendra alors à root et un processus non-root obtiendra généralement `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire accessible en écriture pour les utilisateurs non-root. (Sur un StatefulSet avec `stateful_fs_group` configuré, le paramètre fsGroup le rend accessible en écriture pour le groupe à la place — c'est ainsi que cela a fonctionné lors des tests.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et llistez-le depuis le pod après expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.
- **Les propres uploads de Dify** vont vers `gcs-$SERVICE-storage` (d'après la configuration de Dify, et non depuis `storage_buckets`) via l'API Cloud Storage, et non via un montage. Téléchargez un fichier dans une base de connaissances et listez-le avec `gcloud storage ls -r "gs://gcs-$SERVICE-storage/"`.
- **Les deux lignes de sondes dans le tableau de ce groupe** (`startup_probe`, `liveness_probe`) correspondent aux paramètres de sondes en direct pour Dify ; elles sont abordées dans le Lab 10.

#### Points de vigilance {#watch-out-for-10}

- `storage_buckets` ne prend **pas** en charge les mises à jour et `force_destroy` a pour valeur par défaut `true` : supprimer une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` ainsi que les durées de vie (TTL) du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient en rien un socle Services_GCP, dont le registre partagé gère sa propre politique.
- Un chemin de montage GCS ne doit pas être identique au chemin de montage PVC (vérification au moment du plan).

#### Rétablir {#revert-10}

```hcl
gcs_volumes            = []
storage_buckets        = [{ name_suffix = "data" }]   # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---


---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** exposer la connexion PostgreSQL de Dify sous des noms de variables d'environnement supplémentaires et faire tourner son mot de passe sans interrompre Dify.

**Vous allez :** ajouter des alias `LAB_DB_*` ; activer la rotation automatique et exécuter une rotation de bout en bout ; vérifier l'extension `vector`.
**Durée :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) ·
**Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16–64. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours l'ancienne, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `db_name` | `"dify_db"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL PostgreSQL. (ex. : 'dify_db') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"dify_user"` | Oui | Nom d'utilisateur de la base de données créé pour l'application Dify. (ex. : 'dify_user') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation automatique des plugins MySQL. Applicable uniquement lors de l'utilisation de bases de données MySQL. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer l'application. (ex. : 90) |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Paramètres ici qui ne modifient rien sur Dify.** `db_name` et `db_user` indiquent qu'ils nomment la base de données et l'utilisateur, mais le socle nomme toujours les deux d'après le service (`$SERVICE`, les tirets devenant des underscores). `enable_mysql_plugins` et `mysql_plugins` s'appliquent uniquement à MySQL. Le moteur et les extensions sont fixés par la configuration de Dify (`POSTGRES_15`, `vector`) ; `database_type`, `enable_postgres_extensions` et `postgres_extensions` sont masqués et ne sont pas transmis.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "LAB_DB_HOST_ALIAS"
db_port_env_var_name           = "LAB_DB_PORT_ALIAS"
db_user_env_var_name           = "LAB_DB_USER_ALIAS"
db_password_env_var_name       = "LAB_DB_PASSWORD_ALIAS"
db_name_env_var_name           = "LAB_DB_NAME_ALIAS"
```

Dify ne lit pas les alias ; ils illustrent le mécanisme.

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée le job de rotation `<service>-pw-rotator`, le déclencheur Eventarc `<service>-pw-rot-trigger`, et redémarre l'API avec les variables d'environnement d'alias. 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
# Aliases equal the standard variables
kubectl exec -n "$NS" deploy/"$SERVICE" -c "$APP" -- sh -c 'echo "$DB_HOST=$LAB_DB_HOST_ALIAS $DB_NAME=$LAB_DB_NAME_ALIAS $DB_USER=$LAB_DB_USER_ALIAS"'
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Exécutez maintenant une rotation de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The Kubernetes Secret follows within ~2 minutes; compare fingerprints, not values
sleep 150
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# Restart the API so it reads the new password, then check it reaches the database
kubectl rollout restart deploy/"$SERVICE" -n "$NS" && kubectl rollout status deploy/"$SERVICE" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"                  # 200
curl -s "$URL/console/api/setup"; echo                                  # read from PostgreSQL with the NEW password
```

Dify lit `DB_PASSWORD` au démarrage (son script de démarrage le copie également dans `PGVECTOR_PASSWORD`), donc après le redémarrage, il se connecte avec le mot de passe renouvelé. Connectez-vous également à la console. Vérifiez l'extension depuis **Cloud SQL → votre instance → Cloud SQL Studio** (base de données et utilisateur `$SERVICE` avec des underscores à la place des tirets, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) :
`SELECT extname FROM pg_extension ORDER BY 1;` doit lister `vector`.

*Vérifié sur `Odoo_GKE`, Groupe 16 ; non re-exécuté sur Dify.* *Le fait que `POST /console/api/setup` atteigne PostgreSQL sur Dify a été mesuré lors de la référence du 2026-09-10 (201).*

#### Pour aller plus loin {#explore-further-11}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT"`) et `DB_NAME` dans le pod reste inchangé.

#### Points de vigilance {#watch-out-for-11}

- **Redémarrage après une rotation.** Le pod en cours d'exécution conserve le mot de passe avec lequel il a démarré ; une fois l'ancien mot de passe désactivé, les nouvelles connexions à la base de données depuis ce pod peuvent échouer jusqu'à son redémarrage. Le worker Celery s'exécute dans le même conteneur, un seul redémarrage couvre donc les deux.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager tandis que la base de données conserve l'ancien, et l'ancienne version du secret est détruite — les connexions à la base de données échouent jusqu'à ce que le job de configuration de la base de données soit relancé. La rotation (ci-dessus) est la méthode prise en charge pour modifier le mot de passe.

#### Rétablir {#revert-11}

`enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ; le mot de passe actuel reste valide), les cinq `db_*_env_var_name` reviennent à `""`, ainsi que `db_name = "dify_db"` si vous l'avez modifié.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Planifier la sauvegarde, en lancer une à la demande et comprendre le fonctionnement d'une restauration.

**Vous allez :** modifier le planning CronJob de sauvegarde et la rétention · lancer un export immédiat et retrouver le fichier dans le bucket de sauvegarde · lire le fonctionnement d'une restauration sur un nouveau site.
**Durée :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Planification Cron pour les sauvegardes automatisées de la base de données et de NFS (par ex. « 0 2 * * * »). |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde (par ex. 7). |
| `enable_backup_import` | `false` | **No** | Activer l'import automatique de la sauvegarde de la base de données pendant le déploiement. |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'import lit uniquement le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_uri` | `""` | **No** | Non utilisé. L'import lit `backup_file`, un nom de fichier dans le bucket de sauvegardes. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde (par ex. « sql » ou « tar »). |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

Laissez `enable_backup_import = false` ; la restauration fait l'objet d'une visite guidée dans la section *Explore further*.

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update**. Le planning du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"            # a new timestamped backup
```

Ce module ne lit jamais `backup_uri` — l'import prend le nom de fichier nu
dans `backup_file`. Définir `backup_uri` ne change rien.

*Vérifié sur `App_GKE`, Groupe 17 ; non réexécuté sur Dify.*

#### Pour aller plus loin {#explore-further-12}

- Téléchargez l'export que vous venez de faire (`gcloud storage cp gs://gcs-$SERVICE-backups/<file> .`) et examinez son contenu : c'est le dump que vous restaureriez avec `backup_file = "<file>"`.
- **Restauration sur un nouveau site (visite guidée ; non exécutée sur ce module).** Effectuez un nouveau déploiement avec `deploy_application = false`, transférez la sauvegarde dans son bucket de sauvegardes, puis définissez `deploy_application = true`, `enable_backup_import = true`, `backup_file = "<its name>"` et le paramètre `backup_format` correspondant. Une sauvegarde Dify appartient au `SECRET_KEY` sous lequel elle a été prise et aux fichiers copiés de `gcs-$SERVICE-storage` (`backup_include_buckets = true` les copie à côté de la sauvegarde).
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-12}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"*, et la mise à jour échoue. Définissez `enable_backup_import = false` et relancez la mise à jour.
- `backup_file` est un nom de fichier, pas une URI `gs://`.
- Supprimez votre Job manuel ensuite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-12}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---


---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** Exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du Job prouvant l'ordre d'exécution.
**Durée :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (Étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à celui-ci.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Activer l'exécution de scripts SQL personnalisés depuis GCS pendant l'initialisation. |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket GCS contenant les scripts SQL personnalisés (sans le préfixe gs://). |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécuter les scripts SQL personnalisés en tant qu'utilisateur root de la base de données au lieu de l'utilisateur de l'application. |

#### Étape 1 — Configurer {#step-1--configure-13}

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

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

*Vérifié sur `App_GKE`, Groupe 18 ; non réexécuté sur Dify.*

#### Pour aller plus loin {#explore-further-13}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez un script pour que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent quand le rôle root est nécessaire.

#### Points de vigilance {#watch-out-for-13}

- Les scripts s'exécutent dans l'ordre alphabétique des **noms de fichiers** ; préfixez-les par `01-`, `02-`…
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fait en sorte que le Job ne trouve rien.

#### Rétablir {#revert-13}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Servir l'application en HTTPS via l'équilibreur de charge mondial Gateway API — avec un certificat `nip.io` sans configuration ou votre propre domaine — et contrôler son IP statique.

**Vous allez :** activer la Gateway avec `enable_custom_domain = true` et sans domaine · observer le certificat géré devenir ACTIVE et naviguer sur `https://<a-b-c-d>.nip.io` · voir la sonde de santé de la Gateway refléter votre sonde de vivacité · comprendre l'impact du renommage de l'IP statique.
**Durée :** 40 min (l'émission du certificat représente la majeure partie) · **Coût :** un équilibreur de charge d'application externe mondial et une IP statique mondiale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Tags réseau appliqués aux nœuds et pods GKE. Le tag par défaut « nfsserver » est requis pour la connectivité NFS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les tags de ses machines. |
| `enable_custom_domain` | `true` | **No** | Activer la configuration d'un domaine personnalisé via l'API Kubernetes Gateway avec des certificats SSL. |
| `application_domains` | `[]` | **No** | Liste des domaines personnalisés pour l'application (par ex. ['dify.example.com']). |
| `reserve_static_ip` | `true` | Yes | Réserver une IP externe statique pour une configuration de point de terminaison prévisible. Recommandé pour la production. |
| `static_ip_name` | `""` | **No** | Nom de l'IP statique réservée. Laisser vide pour une génération automatique à partir du préfixe de la ressource. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_custom_domain = true      # Gateway + managed certificate (Dify's default)
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

Ce sont les valeurs par défaut de Dify. Sur une base de référence inchangée, ce lab revient donc à relire ce que la Tâche 1 a construit. Pour voir le changement s'opérer, appliquez d'abord `enable_custom_domain = false` (le service API devient un équilibreur de charge L4 externe `LoadBalancer` sur `$SERVICE-lb-ip`, comme dans la base de référence enregistrée), puis appliquez les paramètres ci-dessus.

**Quand le basculement vers https se produit.** Le certificat n'est émis qu'après le premier déploiement, de sorte qu'un nouveau site démarre sur son adresse http en clair. Le premier **Update** après que le certificat est ACTIVE déplace le site : son adresse publique devient `https://$HOST`, et l'ancienne adresse répond à chaque requête par une redirection 308 vers celle-ci. Un site installé avant cette fonctionnalité nécessite deux mises à jour (Updates), espacées d'une dizaine de minutes : la première amène le https sur les pages, la seconde déplace le site. Si une mise à jour s'arrête avec une erreur pendant le déplacement, relancez-la ; l'ancienne adresse continue de fonctionner jusque-là. Jusqu'au déplacement, l'adresse http en clair dessert les pages et l'API ensemble (sur un site antérieur à cette fonctionnalité : après sa deuxième mise à jour). La sortie `https_status` indique pourquoi un site est ou n'est pas encore en https. Avec votre propre domaine, le basculement attend que le domaine pointe vers la Gateway. Avec `enable_cloud_deploy = true`, les pages restent sur l'adresse en clair, car la Gateway mène alors vers une étape du backend.

**Ne vous connectez pas tant que le site est en http :** le mot de passe transite en clair. Attendez que `https_status` indique `https answers`.

**Modifier le domaine d'un site déjà en https** l'interrompt le temps de la mise à jour : l'ancien nom s'arrête immédiatement. Si cette mise à jour échoue, relancez-la ; d'ici là, le site sera inaccessible. Ensuite, le site est en http jusqu'à ce que le nouveau certificat soit prêt, et la mise à jour suivante le fait passer en https.

Pour utiliser votre propre domaine à la place, définissez `application_domains = ["app.example.com"]` et, après l'apply, créez un enregistrement `A` pointant vers l'IP de la Gateway.

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update** (avertissement : `enable_custom_domain` n'est pas update-safe). Attendez-vous à une IP mondiale `$SERVICE-gateway-ip`, une Gateway `$PREFIX-gateway`, un HTTPRoute `$PREFIX-route`, un `HealthCheckPolicy`, un `GCPBackendPolicy`, et des objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. L'adresse régionale `$SERVICE-lb-ip` est **libérée** (la Gateway possède désormais l'adresse stable). ~10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors health_check_config
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL $SERVICE_API_URL $FILES_URL'   # all https://<a-b-c-d>.nip.io
kubectl exec -n "$NS" deploy/"$SERVICE-web" -- sh -c 'echo $CONSOLE_API_URL'                     # the same address, used by the browser
```

La Gateway achemine les chemins de l'API (`/console/api`, `/api`, `/v1`, `/files` et autres) vers l'API et
tout le reste vers les pages web :

```bash
OLD="http://$(kubectl get svc "$SERVICE-web" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')"
# The pages have their own Service behind the Gateway
kubectl get httproute -n "$NS" -o jsonpath='{range .items[0].spec.rules[*]}{.backendRefs[0].name}{"\n"}{end}'   # the last one: $SERVICE-web-pages

# After the certificate is ACTIVE and one more Update:
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$OLD/"      # 308 https://<a-b-c-d>.nip.io/
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/signin"            # 200: the console
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette période.

*Vérifié sur `App_GKE`, Groupe 19 ; non réexécuté sur Dify.* *La base de référence Dify a été exécutée avec la Gateway désactivée, le chemin de la Gateway sur Dify n'est donc pas mesuré.*

#### Pour aller plus loin {#explore-further-14}

- **Confirmer l'absence de deuxième porte.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé sous la forme `ClusterIP`, de sorte que rien ne contourne IAP ou Cloud Armor pour atteindre l'API. Le service `web` conserve son adresse, qui ne redirige qu'une fois le https actif, et dès le départ si IAP ou Cloud Armor sont activés. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est assignée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne se trouvent pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- La Gateway étant active, ajoutez `uptime_check_config = { enabled = true, path = "/" }` (Lab 10) : la vérification sonde désormais `https://<a-b-c-d>.nip.io`.
- **Renommage de l'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` ne montre aucun nouveau tag, NFS est toujours monté).

#### Points de vigilance {#watch-out-for-14}

- Activer ou désactiver la Gateway modifie l'adresse publique : lorsqu'elle est activée, l'IP de l'équilibreur de charge régional est libérée ; lorsqu'elle est désactivée, une nouvelle IP régionale est réservée. Mettez à jour les enregistrements DNS et les favoris en conséquence.
- Utilisez la forme avec des **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec des points résout également mais n'a pas de certificat.
- **La console suit l'adresse de l'API.** `CONSOLE_API_URL` dans le pod `web` ainsi que l'API `SERVICE_API_URL` et `FILES_URL` sont tous générés à partir de celle-ci. Après tout changement d'adresse (activation/désactivation de la Gateway, renommage de l'IP statique, domaine personnel), les pods sont régénérés avec la nouvelle valeur ; vérifiez à nouveau les trois valeurs ci-dessus avant de blâmer Dify.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-14}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Avec `enable_custom_domain = true`, la Gateway est conservée (c'est la base de référence). Si vous la désactivez à la place, la Gateway, le certificat et l'IP mondiale sont supprimés, une IP régionale `$SERVICE-lb-ip` est réservée, et l'API est servie en HTTP en clair sur cette IP (définissez `URL="http://<ip>"`). L'adresse propre des pages sert également les chemins de l'API, afin qu'un navigateur puisse se connecter ; à utiliser uniquement pour des tests, rien n'y est chiffré. Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** exiger une connexion Google, limitée à des utilisateurs ou des groupes désignés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend du Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; le Gateway actif (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les contrôles au moment du plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active l'Identity-Aware Proxy (IAP) pour l'authentification via le Gateway Kubernetes. Nécessite que enable_custom_domain soit défini sur true. |
| `iap_authorized_users` | `[]` | Oui | Liste des e-mails d'utilisateurs autorisés à accéder via IAP (par ex. ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes Google autorisés à accéder via IAP (par ex. ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Oui | ID de client OAuth pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret de client OAuth pour IAP. Requis lorsque enable_iap est défini sur true. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs et services → Écran de consentement OAuth** : configurez-le (type *Interne* si votre projet se trouve dans une organisation, sinon *Externe*), avec votre e-mail de support.
2. **APIs et services → Identifiants → Créer des identifiants → ID client OAuth**, type **Application Web**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisée `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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

Essayez d'abord **sans** l'ID client ni le secret : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que le contrôle associé pour une identité autorisée. Renseignez-les ensuite et faites un **Update**. Comptez ~5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/health` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous accédez à l'API. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé d'IAP.

*Vérifié sur `App_GKE`, Groupe 20 ; non réexécuté sur Dify.*

#### Pour aller plus loin {#explore-further-15}

- **IAP couvre la console et l'API, en tant que deux backends d'une même adresse.** La question de savoir si la connexion Google d'un navigateur pour la console compte également pour ses appels à l'API n'a pas été testée sur Dify. Les clients d'API qui appellent des applications Dify publiées se voient refuser l'accès.
- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-15}

- IAP protège uniquement le chemin du **Gateway**. Lorsque le Gateway est activé, un Service `LoadBalancer` est créé sous le nom `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accédant IAP est accordé au niveau du **projet**, il ouvre donc également d'autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de bloquer l'accès à tout le monde.

#### Rétablir {#revert-15}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau le code 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** découvrir ce qui est communiqué à Dify concernant Redis et l'impact d'une valeur erronée ; et, en option,
> placer un WAF Cloud Armor devant l'API.

**Vous allez :** modifier le port Redis et observer la perte du broker par Celery · le restaurer · éventuellement
activer Cloud Armor et voir les sondes d'XSS et d'injection SQL bloquées.
**Durée :** 15 min (Redis) + 20 min (Cloud Armor) · **Coût :** nul pour Redis ; une règle Cloud Armor
dans le cas contraire · **Prérequis / configuration externe :** aucun (la VM NFS partagée héberge également Redis).

> **Plus d'un Dify par tenant.** Sur le Redis partagé du tenant, chaque déploiement obtient son propre bloc de
> bases de données (`RAD_REDIS_DATABASE` est la première), et Dify conserve ses données dans la première et ses files d'attente
> Celery dans la seconde, de sorte que deux sites Dify ne s'empruntent pas leurs tâches. Si cette variable est absente
> dans le pod — un serveur Redis plus ancien, ou votre propre Redis — Dify utilise les bases de données 0 et 1 : ne laissez pas
> deux sites Dify partager un tel serveur.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages d'adresses IP CIDR autorisées pour l'accès administratif (par ex. ['203.0.113.0/24']). |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours son propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune règle n'est associée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge. |
| `enable_redis` | `true` | Oui | Active Redis comme backend de la file d'attente de tâches Celery de Dify. Requis pour le traitement des tâches en arrière-plan de Dify. Lorsqu'il est défini sur true et qu'aucun redis_host n'est fourni, utilise par défaut l'adresse IP du serveur NFS. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser par défaut l'adresse IP du serveur NFS (par ex. '10.0.0.5'). |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis (par ex. '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'authentification n'est pas requise. Traité comme sensible. Définir une valeur MODIFIE également ce que le socle injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et CESSE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit par conséquent le construire lui-même avec le mot de passe intégré. |

Ce groupe combine deux fonctionnalités sur Dify : Redis, et les paramètres Cloud Armor / CDN que le
socle place dans son propre groupe.

**Redis.** Dify lit `REDIS_HOST`, `REDIS_PORT` et `REDIS_PASSWORD`. Son script de démarrage construit
`EVENT_BUS_REDIS_URL` (la première base de données Redis du site) ainsi que `CELERY_BROKER_URL` et `CELERY_BACKEND`
(la seconde) à partir de ceux-ci à chaque démarrage, en ajoutant le mot de passe lorsqu'il y en a un : le vôtre issu de `redis_auth`,
ou celui fourni par la plateforme pour le Redis partagé du tenant (`RAD_REDIS_PASSWORD`). Les deux sont des
références secrètes. Le socle ajoute également `REDIS_URL` (ou `REDIS_AUTH` lorsque `redis_auth` est défini) ; Dify
ne lit ni l'un ni l'autre.

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_redis = true
redis_port   = "6380"     # changes only what Dify is told; the Redis server still listens on 6379
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update**. Le pod de l'API est redémarré (Recreate). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST equal to NFS_SERVER_IP, REDIS_PORT 6380
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=200 | grep -i -E "redis|celery|connection refused"
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"     # still 200
```

Attendez-vous à `REDIS_PORT` 6380 et à des erreurs de connexion Redis provenant du worker, car rien n'écoute
sur ce port. `/health` répond toujours 200 — une défaillance de Redis ne fait pas échouer le test de santé de Dify, ce qui explique
pourquoi elle passe inaperçue. Rétablissez le port avant de continuer.

*Vérifié sur `App_GKE`, Groupe 15 ; non réexécuté sur Dify.*

#### Step 4 — Optional: Cloud Armor on the API {#step-4--optional-cloud-armor-on-the-api}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = []     # Cloud Armor allowlist; also the IP list VPC-SC uses (Lab 22)
enable_cdn         = false  # CDN cannot be combined with IAP
```

`enable_cloud_armor` crée une règle WAF et l'associe au backend du Gateway (cela active également
le Gateway si le lab 19 l'avait désactivé). Le tableau des paramètres indique que `cloud_armor_policy_name` n'est pas
appliqué. Après 5 à 10 minutes :

```bash
curl -s -o /dev/null -w "normal: %{http_code}\n" "$URL/health"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "$URL/health?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "$URL/health?id=1%27%20OR%20%271%27=%271"
# 200, then 403, 403
```

*Vérifié sur `App_GKE`, Groupe 21 ; non réexécuté sur Dify.*

#### Pour aller plus loin {#explore-further-16}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` : le plan échoue, car
  l'hôte Redis par défaut **est** le serveur NFS.
- Pointez `redis_host` vers l'adresse IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour un Redis géré.

#### Points de vigilance {#watch-out-for-16}

- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Le mot de passe du
  Redis partagé du tenant est géré par la plateforme. N'utilisez `redis_auth` qu'avec un Redis que vous exploitez avec
  authentification, via `redis_host`.
- Dify a besoin de Redis : `enable_redis = false` laisse Celery sans broker.
- Cloud Armor couvre la console et l'API. Tant qu'il est activé, l'ancienne adresse (`$WEB_URL`) effectue uniquement une redirection.

#### Rétablir {#revert-16}

```hcl
redis_port         = "6379"
redis_auth         = ""
enable_cloud_armor = false
```

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module déploie — ou refuse honnêtement de déployer — un périmètre VPC Service Controls.

**Ce que vous allez faire :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'opérateur du déploiement a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et pour un projet imbriqué dans un dossier, `organization_id` est nécessaire. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'audit logging ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR du sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur vrai (true), les violations VPC-SC sont enregistrées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la stratégie Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge dans le projet. |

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

curl -s "$URL/health" >/dev/null       # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties (Outputs) de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

*Vérifié sur `App_GKE`, Groupe 22 ; non re-exécuté sur Dify.*

#### Pour aller plus loin {#explore-further-17}

- Dans **IAM et administration → Journaux d'audit (IAM & Admin → Audit Logs)**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-17}

- Les configurations d'audit s'appliquent à **l'ensemble du projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux du mode simulation (dry-run) peut interrompre simultanément le téléchargement d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-17}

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

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, la mise à l'échelle relève donc d'une modification de configuration et non d'un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou par le apply suivant). Le HPA ne réduit jamais la taille en dessous de 1 réplica, de sorte que `min_instance_count = 0` ne parque pas l'application ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image d'API est créée (build) et les deux pods sont remplacés (Recreate pendant que NFS est monté, attendez-vous donc à une brève interruption). Dify migre sa base de données lors du premier démarrage de la nouvelle version : effectuez d'abord une sauvegarde (Lab 17).

4. **Redémarrer les pods** pour prendre en compte des secrets pivotés ou une image re-poussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, db-export, your cron jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Relancer un job de configuration de base de données** (par exemple après un changement de mot de passe manuel) en le recréant à partir de sa définition :

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspecter la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc depuis la vue de l'application elle-même plutôt qu'en vous connectant depuis votre station de travail :

   ```bash
   curl -s "$URL/console/api/setup"; echo     # Dify read its set-up status from PostgreSQL
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # supervisord: Dify API (gunicorn), Celery worker and Celery beat
   kubectl logs -n "$NS" deploy/"$SERVICE-web" --tail=50       # the console (Next.js)
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="dify"` (votre `application_name`) pour l'API uniquement, ou `severity>=ERROR` pour les échecs.

2. **Surveillance (Monitoring)** — avec `support_users` défini (Lab 2), ouvrez **Monitoring → Dashboards** (le tableau de bord intitulé avec le `display_name` de Dify), et consultez **Alerting → Policies** (utilisation du processeur et de la mémoire, plus votre alerte du Lab 10) ainsi que **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge (Load balancer)** — une fois la passerelle (Gateway) active (Labs 19–21), **Network services → Load balancing** affiche le taux de requête, la latence et l'état des serveurs backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque ce module a été testé groupe par groupe sur un projet en direct.

- **Le apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité (impersonation) de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions plus anciennes traitaient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan (plan)** avec le message *"Cluster '…' was discovered … but its status could not be read"* (Le cluster '…' a été découvert… mais son état n'a pas pu être lu) et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'attribution de l'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde (probe kill)**, et non une saturation de la mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un code 200 littéral au niveau du pod (Tâche 2, étape 3).
- **La connexion échoue ou les journaux de l'API signalent des erreurs de base de données :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
- **Le job d'initialisation (init job) a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` signale `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement sans effet.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (un ResourceQuota d'espace de noms ; ce module n'en crée pas), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (veuillez patienter) ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'adresse IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle (Gateway) renvoie 503 / 404 / pas de TLS :** attendez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la passerelle nécessite un code `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` indiquant `EMPTY` n'est pas informatif ; fiez-vous à la réponse HTTP passant par l'équilibreur de charge.
- **Un paramètre a été « appliqué » mais rien n'a changé :** consultez la section *Watch out for* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (uniquement à la création), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle) et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur "Missing Resource Identity After Update" :** un bug du fournisseur. Réexécutez **Update** sans modification ; lors des tests, la deuxième exécution est allé au bout les deux fois.
- **Échec de la construction (build) ou de la mise en miroir de l'image :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **403 / erreurs de permission de l'application :** le pod s'exécute en tant que compte de service Kubernetes (SA) lié via Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module s'en charge pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du guide de configuration pour connaître les particularités propres à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail Kubernetes
et l'espace de noms, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS,
les jobs Kubernetes, la passerelle et les adresses IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP**
(le VPC, le cluster GKE, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne
sont pas supprimées ici.

**Ce que les labs pratiques laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | PersistentVolumeClaims (et leurs disques) si vous avez rétabli le StatefulSet avant de supprimer | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau de clés KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** (Sécurité → Gestion des clés) si nécessaire |
| Lab 18 | Votre bucket SQL préparé | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les auprès de votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** (API et services → Identifiants) |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la passerelle |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; règle de projet | Partagé avec d'autres applications — à conserver sauf si le projet n'appartient qu'à vous |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse toujours en cours d'utilisation, patientez et réessayez.

---

### Notes propres à Dify pour les tâches 3 à 6 {#dify-specific-notes-for-tasks-36}

- **Trois charges de travail (workloads).** Les commandes qui nomment `$WL` couvrent l'API ; répétez-les pour `deploy/$SERVICE-plugin` lorsqu'un modèle ou un outil échoue, et pour
  `deploy/$SERVICE-web` lorsque la console pose problème.
- **La console se charge mais chaque action échoue.** Le navigateur ne peut pas joindre l'API à
  l'adresse `CONSOLE_API_URL` — vérifiez cela dans le pod `web`, le certificat de la passerelle (Lab 19), ainsi que IAP ou Cloud
  Armor (Labs 20–21).
- **Les documents restent dans l'état *Queuing*.** Le worker Celery dans le conteneur de l'API ne s'exécute pas ou ne peut pas
  joindre Redis — consultez le journal de l'API pour y trouver les erreurs Redis et vérifiez `REDIS_HOST` (Lab 21) ainsi que le serveur NFS
  (Lab 13). Vérifiez également les valeurs `PGVECTOR_*` (Tâche 2, étape 4).
- **Mise à niveau de Dify.** Modifiez `application_version` ; la console et l'API évoluent ensemble. Dify migre
  sa base de données lors du premier démarrage de l'API ; effectuez d'abord une sauvegarde (Lab 17).
- **Non déployé par ce module :** le bac à sable (sandbox) Dify. Les étapes Code et Template des workflows échouent à l'exécution
  (run time).
- **Suppression (tear-down).** La suppression du déploiement supprime la base de données de Dify (applications, conversations, utilisateurs et embeddings), le secret `SECRET_KEY` et `gcs-$SERVICE-storage`. Effectuez d'abord un export (Lab 17)
  et conservez la valeur `SECRET_KEY` correspondante avec celui-ci.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

**Non transmis au module socle par ce module, et donc inactifs ici** quel que soit le contenu du tableau ci-dessous :
`application_display_name` et `application_description` (utilisez `display_name` et `description`,
Lab 3), `container_resources` (utilisez `cpu_limit` et `memory_limit`, Lab 4), `extra_service_ports`,
`database_type`, `enable_postgres_extensions` et `postgres_extensions` (la configuration Dify
corrige `POSTGRES_15` et `vector`), `container_image` et `cloudsql_volume_mount_path`.

Ces éléments ne s'affichent jamais dans le formulaire ; ils sont définis par la plateforme.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. Affichée dans l'interface utilisateur de la plateforme en tant qu'aide de référence. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Catalogue explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit ce catalogue (et non module_services, qui est une liste lisible par l'humain pour l'interface de confirmation de déploiement) pour déterminer quels indicateurs create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent les noms des variables booléennes de Services_GCP selon un rapport 1:1. create_redis et create_filestore_nfs doivent rester faux (false) pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis gratuite de Compute Engine (create_network_filesystem) est celle que chaque déploiement automatisé obtient ; passer à Cloud Memorystore / Filestore géré relève d'une optimisation manuelle post-déploiement, et non d'une demande qu'une chaîne de dépendances automatisée devrait initier d'elle-même. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | voir `300` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | voir `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | voir `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | voir `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | voir `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque cette option est vraie (true), le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez-la à faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | voir `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | voir `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources (par exemple, 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com'). |
| `impersonation_service_account` | voir `""` | Oui | Adresse e-mail du compte de service dont l'identité doit être empruntée lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `application_database_name` | voir `"gkeappdb"` | Oui | **Inerte** : la base de données est toujours nommée d'après `SERVICE`. |
| `application_database_user` | voir `"gkeappuser"` | Oui | **Inerte** : l'utilisateur est toujours nommé d'après `SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description en texte libre destinée à la plateforme et à la documentation. |
| `application_display_name` | voir `"App_GKE Application"` | Oui | Nom lisible par l'humain utilisé dans le titre du tableau de bord de surveillance et dans la description de l'adresse IP statique. |
| `backup_file` | voir `"backup.sql"` | Oui | Un simple **nom de fichier** dans le bucket de sauvegarde — le module construit lui-même l'URI `gs://`. |
| `binauthz_evaluation_mode` | voir `"ALWAYS_ALLOW"` | Oui | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY`. |
| `cloudsql_volume_mount_path` | voir `"/cloudsql"` | Oui | Paramètre de chemin de socket. Sur GKE, le proxy écoute sur la boucle locale (loopback) TCP et ce chemin n'est pas monté dans le conteneur de l'application, il n'a donc aucun effet visible. |
| `container_build_config` | voir `variables.tf` | Oui | Paramètres Cloud Build : `dockerfile_path`, `dockerfile_content`, `context_path`, `build_args`, `artifact_repo_name`, `base_image`. |
| `container_image` | voir `""` | Oui | URI d'image pour `prebuilt`, ou image source lors de la mise en miroir. |
| `container_image_source` | voir `"custom"` | Oui | `custom` effectue les builds avec Cloud Build ; `prebuilt` déploie `container_image` tel quel (le plan échoue si ce champ est vide). |
| `container_protocol` | voir `"http1"` | Oui | `h2c` annonce `appProtocol: kubernetes.io/h2c` sur le port de service afin que les backends de la passerelle communiquent en HTTP/2 en clair (gRPC). |
| `container_resources` | voir `variables.tf` | Oui | Limites ainsi que l'option `cpu_request`, `mem_request` (remarque : `mem_request`, et non `memory_request`), `ephemeral_storage_limit`, `ephemeral_storage_request`. Par défaut, les requêtes s'alignent sur les limites. |
| `database_type` | voir `"POSTGRES"` | **Non** | `POSTGRES`, `MYSQL`, une version épinglée telle que `POSTGRES_17`, ou `NONE`. `NONE` nécessite également `enable_cloudsql_volume = false` (vérification au moment du plan). Modifier le moteur par la suite redirige l'application vers une autre base de données vide. |
| `enable_postgres_extensions` | voir `false` | Oui | Permet l'installation des extensions PostgreSQL listées dans postgres_extensions une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante PostgreSQL (par exemple, 'POSTGRES', 'POSTGRES_17'). N'est pas référencé dans les ressources de déploiement — utilisé uniquement pour la validation des entrées (valide que database_type est une variante PostgreSQL lorsque cette option est vraie). La liste des extensions et l'indicateur d'activation sont injectés depuis la configuration du module d'application lorsque ce module socle est appelé à partir d'un wrapper tel que Django_GKE ; définir cette variable lors du déploiement autonome d'App_GKE n'a aucun effet. |
| `job_execution_wait_timeout` | voir `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant de s'interrompre. Ainsi, un job bloqué fait échouer rapidement l'apply au lieu de stagner jusqu'à l'expiration du délai d'attente global du build. Définissez cette valeur au moins sur le temps d'exécution propre du job, plus une marge. |
| `network_name` | voir `""` | Oui | VPC à utiliser ; requis uniquement lorsque plusieurs réseaux Services_GCP existent. |
| `postgres_extensions` | voir `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est déduite de la configuration du module d'application (local.selected_module.postgres_extensions) lorsqu'il est appelé à partir d'un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement autonome d'App_GKE n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | voir `""` | **Non** | Remplacement de sous-réseau VPC intégré. Intégré (inline) uniquement. |
| `sql_instance_base_name` | voir `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | voir `""` | **Non** | Utiliser une instance Cloud SQL spécifique au lieu de découvrir celle de Services_GCP. |
| `extra_service_ports` | voir `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui gère plusieurs protocoles sur le même pod. Reprend la variable d'App_GKE pour satisfaire aux contrôles de convention ; déclarée mais NON transférée par ce module, sa modification n'a donc aucun effet ici. Par défaut, il s'agit d'une liste vide, ce qui génère exactement le même service que celui produit auparavant par ce module. |
| `prereq_gke_master_cidr_override` | voir `""` | **Non** | `/28` du plan de contrôle du cluster intégré. Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | voir `3600` | Oui | Budget de temps calendaire pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB et non du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job suivant une période d'inactivité attend qu'un nœud soit provisionné, et cette attente est déduite de ce budget avant qu'aucun travail ne commence. Il s'agit également d'un budget unique partagé entre toutes les tentatives de backoff_limit. Déclaré ici pour refléter le module socle ; main.tf ne le transmet pas, c'est donc la valeur par défaut d'App_GKE qui s'applique — selon le même schéma inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Acheminer les alertes de surveillance vers les destinataires et appliquer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générées |
| Lab 3 — Application Identity | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et redimensionner les pods en cours d'exécution |
| Lab 5 — Environment Variables & Secrets | Injecter une configuration en clair et des secrets Secret Manager dans le pod, et observer les valeurs ayant l'apparence d'identifiants être automatiquement déplacées dans un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement progressif et le délai de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans interrompre le trafic |
| Lab 7 — StatefulSet / PVC | Convertir la charge de travail en StatefulSet avec un disque persistant par pod et **prouver** la persistance via un cycle écriture-redémarrage-lecture |
| Lab 10 — Observability | Ajuster les sondes de démarrage / de vivacité / de disponibilité (readiness) (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité et une alerte personnalisée |
| Lab 11 — Workload Automation | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service complémentaire que l'application contacte via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la règle associée ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Déplacer le montage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi NFS est également la solution qui alimente Redis |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer avec CMEK |
| Lab 16 — Database Backend | Ajouter des alias de variables d'environnement à la connexion PostgreSQL de Dify, et effectuer une vraie rotation de mot de passe prise en compte par Dify au redémarrage |
| Lab 17 — Backup & Maintenance | Programmer le CronJob d'export de base de données, exécuter une sauvegarde à la demande et observer le fonctionnement d'une restauration |
| Lab 18 — Custom SQL Scripts | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données de l'application |
| Lab 19 — Access & Networking | Placer l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôler son IP statique |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google en amont de l'application grâce à IAP |
| Lab 21 — Redis Cache | Découvrir les informations transmises à Dify concernant Redis et l'impact d'un mauvais port ; placer éventuellement Cloud Armor en amont de l'API |
| Lab 22 — VPC Service Controls & Audit Logging | Activer l'enregistrement des audits du projet ; étudier un périmètre VPC Service Controls en mode simulation (dry-run) |
