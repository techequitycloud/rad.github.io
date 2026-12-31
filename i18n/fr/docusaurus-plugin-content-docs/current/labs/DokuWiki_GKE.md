---
title: "DokuWiki sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez DokuWiki sur GKE Autopilot dans votre propre projet Google Cloud — installation guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/DokuWiki_GKE.md @ ce7fdd13 sha256:4d247bde3ddb -->

# DokuWiki sur GKE Autopilot — Guide de lab {#dokuwiki-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/DokuWiki_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (Tâches 1 et 2) environ 40 à 55 minutes, dont une grande partie passée à attendre le premier déploiement et le certificat de la Gateway ; chaque lab de fonctionnalité prend 5 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 7 à 8 heures.

DokuWiki est un wiki open-source qui ne nécessite **pas de base de données** : chaque page est un fichier texte, et la sécurité des modifications repose sur des fichiers de verrouillage écrits à côté des pages. Le module **DokuWiki on GKE Autopilot** l'exécute sous forme de **StatefulSet** à un seul pod sur le port 8080 (Apache) derrière l'équilibreur de charge global Gateway API, avec un disque persistant de blocs de 10 Gio monté sur `/storage`, qui est l'emplacement où l'image conserve le wiki. Il s'agit d'un wrapper léger : les éléments spécifiques à DokuWiki proviennent de la configuration d'application DokuWiki partagée — une image légère build `FROM dokuwiki/dokuwiki` (la valeur par défaut `latest` résout vers la version épinglée `2024-02-06b`) dont le point d'entrée s'assure que `/storage` existe, crée l'administrateur d'un nouveau wiki, puis passe le relais au point d'entrée propre de l'image. Il y a un secret (le mot de passe administrateur) ; il n'y a pas de jobs d'installation, pas de Cloud SQL, pas de NFS et pas de Redis. Tout le reste — mise en réseau, jobs, sauvegardes, sécurité et surveillance — provient de la fondation App_GKE.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur DokuWiki lui-même. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployez un socle de base avec les valeurs par défaut et vérifiez-le, y compris la première connexion. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun énonce son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers configurer → apply → vérifier → explorer → revenir en arrière (rollback). Deux groupes (base de données, SQL personnalisé) n'ont aucune action à mener car il n'y a pas de base de données ; leurs labs expliquent pourquoi et présentent les protections.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Task 1 | 1 | Déployer DokuWiki avec les valeurs par défaut, se connecter en tant que `admin` et trouver toutes les ressources créées | 35–50 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que les opérateurs voient (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le pod DokuWiki, comprendre pourquoi il doit rester à un seul réplica et apprendre quels paramètres d'exécution ne prennent effet qu'à la création | 20 min | Oui (pod plus grand) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer la conversion automatique des valeurs ressemblant à des identifiants en Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Verrouiller l'espace de noms avec une NetworkPolicy, prouver que DokuWiki dessert toujours le trafic via la passerelle et ajuster les délais d'arrêt et de déploiement | 25 min | Non | Service mesh / multi-cluster nécessitant des fonctionnalités de plateforme (optionnel) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Lire le StatefulSet et le disque `/storage` que la base de référence possède déjà, et **prouver** que le wiki survit au remplacement d'un pod | 25 min | Non (le disque de base de référence) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec une ResourceQuota dimensionnée pour que les mises à jour progressives (rolling updates) fonctionnent toujours | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi un DokuWiki à réplica unique ne dispose pas de PodDisruptionBudget et ajouter des contraintes de répartition par zone | 15 min | Non | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS partagé, prouver que les fichiers survivent à un redémarrage et comprendre pourquoi le wiki reste sur son disque | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire des données et les chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Découvrir exactement quelles variables Redis le module injecterait et pourquoi DokuWiki laisse Redis désactivé | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Comprendre la configuration « sans base de données » de DokuWiki et les gardes au moment du plan qui garantissent sa cohérence | 10 min | Non | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Visualiser la sauvegarde planifiée du disque `/storage`, définir la durée de conservation des archives et conserver vos propres copies | 15 min | Petit (un instantané de disque) | Aucun |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur DokuWiki, qui ne possède pas de base de données SQL | 5 min | Non | Aucun |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Relire l'équilibreur de charge Gateway API par lequel DokuWiki est publié par défaut, son certificat `nip.io` et sa sonde de santé, et ajouter votre propre domaine | 40 min | Oui (LB global + IP) | Domaine propre optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer DokuWiki sur GKE depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser toutes les ressources provisionnées dans le cluster et le projet.
- Prouver que le wiki réside sur son disque persistant et survit au remplacement d'un pod, et expliquer pourquoi il doit s'exécuter avec exactement un réplica.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en lisant l'objet Kubernetes en direct, la ressource Google Cloud ou la propre vue du pod.
- Reconnaître les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le projet cible existe déjà et le provisionne avant ce module si ce n'est pas le cas (voir la section Task 1).
- Un projet Google Cloud avec la **facturation activée** et un quota régional `SSD_TOTAL_GB` pour un disque de 10 Gio.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Secret Manager et Monitoring. `kubectl` nécessite au moins **Développeur Kubernetes Engine** (Kubernetes Engine Developer).
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Un accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="dokuwiki"           # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --location="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # StatefulSet / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy)
export WL="sts/$SERVICE"                   # DokuWiki runs as a StatefulSet (the PVC is on by default)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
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

Ce que les valeurs par défaut vous apportent : un pod DokuWiki (limites de 0,5 vCPU / 512 Mio) et exactement un réplica (la configuration épingle le minimum à 1 et `max_instance_count` vaut 1, de sorte que l'autoscaler n'ajoute jamais de pod) ; un **StatefulSet** (car `stateful_pvc_enabled = true`) avec un disque `standard-rwo` de 10 Gio sur `/storage` ; aucune base de données, aucun proxy Cloud SQL, aucun NFS et aucun Redis (`database_type = "NONE"`, `enable_nfs = false`, `enable_redis = false`) ; une Gateway avec une IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; et un compartiment (bucket), `gcs-<service>-backups`, que la fondation crée toujours (`create_cloud_storage = false`, donc rien d'autre).

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **DokuWiki (GKE)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'onglet **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Si un DokuWiki s'exécute déjà sur le même locataire dans ce projet, définissez `application_name` (Group 3) sur une autre valeur, telle que `dokuwiki-lab`, et mettez à jour `APP` dans vos variables d'environnement (shell) pour que cela corresponde. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis compile l'image
   du conteneur wrapper avec Cloud Build (`FROM dokuwiki/dokuwiki:2024-02-06b`), crée l'espace de noms,
   puis le StatefulSet (dont le PVC est créé avec lui) et la Gateway. DokuWiki amorce (seed) `/storage`
   lui-même au premier démarrage ; il n'y a pas de job d'installation. Un premier déploiement prend environ **20 à 35 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique un succès, relancez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get sts,pods,pvc,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à un StatefulSet `$SERVICE` avec un réplica `$SERVICE-0` (`1/1` — pas de proxy sidecar), un PVC
   `data-$SERVICE-0` de 10 Gio, un HPA avec 1 à 1 réplicas, aucun job, le CronJob `$SERVICE-files-export` (Lab 17), et une
   Gateway `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est activée, le service DokuWiki est créé sous la forme
   `ClusterIP` alors que `service_type` a pour valeur par défaut `LoadBalancer`.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP où les ressources sont déployées. (ex. 'mon-projet-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** `/` est le chemin des sondes de démarrage, de vivacité et de disponibilité (readiness), ainsi que de la vérification de santé de la Gateway, qui nécessite un littéral `200` :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"      # 200
   ```

   *Une page renvoyant le code 200 via l'équilibreur de charge (6 requêtes sur 6) a été observée dans la référence (baseline) du 10-09-2026.*

   > Un certificat géré par Google et une passerelle (Gateway) flambant neufs peuvent prendre **5 à 15 minutes** après la fin du déploiement avant que HTTPS ne réponde, et le certificat jusqu'à une heure. En attendant, accédez au pod via un port-forward : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, puis
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/`.

2. **Connectez-vous en tant qu'administrateur.** Le module a créé l'utilisateur `admin` avant que le wiki ne soit
   accessible, de sorte que `/install.php` n'est pas nécessaire. Lisez le mot de passe généré (le nom du secret
   correspond également à la sortie de déploiement `admin_password_secret`) :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~dokuwiki AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$URL` dans un navigateur, choisissez **Log In**, connectez-vous en tant que `admin` avec ce mot de passe, et
   modifiez-le dans le profil utilisateur. Le compte est écrit dans `/storage` ; le secret conserve l'ancienne
   valeur. Tout le monde peut lire le wiki, les utilisateurs connectés peuvent écrire, et les visiteurs ne peuvent pas s'inscrire
   par eux-mêmes.

3. **Vérifiez ce que la référence (baseline) a provisionné :**

   ```bash
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # just the DokuWiki container
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- id                    # uid=0(root)
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /storage         # the 10G block disk
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /storage/data/pages # the wiki's pages
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Attendez-vous à `uid=0(root)` (mesuré dans la référence du 10-09-2026), au PVC monté sur `/storage`, aux pages amorcées (seeded),
   et uniquement au bucket de sauvegardes.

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
| `resource_labels` | `{}` | Oui | Libellés clés-valeurs appliqués à toutes les ressources. (ex. &#123; environment = "dev", team = "platform" }) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms, le StatefulSet, les objets de compte de service et les buckets. Rien n'est remplacé. Environ 5 minutes.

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
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "GKE Dashboard"
```

Résultat attendu : les deux libellés sont présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `GKE Application - GKE Dashboard (…)` (la configuration de DokuWiki ne définit aucun nom d'affichage, c'est donc la valeur de repli (fallback) du socle qui est utilisée ; voir le Lab 3). Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/" >/dev/null; done`) pour voir les panneaux de requête et de processeur (CPU) bouger.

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

**Vous allez :** constater que le nom d'affichage et la description ne modifient rien sur ce module · comprendre pourquoi `application_name` est figé · voir ce que fait `application_version` lors d'un build personnalisé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** le composant `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où un nom d'affichage s'afficherait.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"dokuwiki"` | **Non** | Identifiant interne de l'application. Utilisé dans les noms de déploiement Kubernetes, Artifact Registry et Secret Manager (par exemple, 'dokuwiki'). |
| `application_display_name` | `"DokuWiki"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme et les tableaux de bord de surveillance (par exemple, 'DokuWiki'). |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application (par exemple, 'DokuWiki flat-file wiki on GKE'). |
| `application_version` | `"latest"` | Oui | Tag d'image DokuWiki pour le suivi du déploiement. 'latest' pointe vers un tag d'image dokuwiki-web figé et validé au moment du build (par exemple, 'latest', 'v1.11.86'). |

#### Étape 1 — Configurer {#step-1--configure-1}

**Ces deux champs sont inactifs sur DokuWiki.** Le socle récupère le nom d'affichage et la description à partir de la configuration de l'application, et non de ces champs de formulaire, et la configuration de DokuWiki n'en définit aucun. Par conséquent, le tableau de bord est titré avec la valeur de repli (fallback) du socle, `GKE Application`, quel que soit
ce que vous saisissez ici. Cela se lit dans le code (`App_GKE/modules.tf`) ; les descriptions du formulaire ne le mentionnent pas.

```hcl
application_display_name = "Lab DokuWiki"                      # accepted, but changes nothing
application_description  = "DokuWiki lab deployment"           # accepted, but changes nothing
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Attendez-vous à ce qu'il n'y ait aucun changement sur le tableau de bord ou la charge de travail. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "GKE Dashboard"
# GKE Application - GKE Dashboard (…) — "Lab DokuWiki" does not appear
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Code uniquement :* ce résultat est lu dans le code et n'a pas été exécuté sur DokuWiki. Sur `App_GKE`, dont
la configuration transmet bien un nom d'affichage, le titre suit le champ.

#### Pour aller plus loin {#explore-further-1}

- **Montée de version :** définissez `application_version` sur un tag de version `dokuwiki/dokuwiki` daté (la valeur par défaut `latest` compile `2024-02-06b`). Il est transmis au build en tant que `DOKUWIKI_VERSION`, ce qui sélectionne effectivement la version, et un tag qui n'existe pas fait échouer Cloud Build. Copiez d'abord `/storage` (Tâche 3). Surveillez **Cloud Build → History** pour observer un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image recompilée sous un tag réutilisé est tout de même récupérée.

#### Points de vigilance {#watch-out-for-1}

- Une montée de version reconstruit l'image — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- DokuWiki étant un StatefulSet, un déploiement de version entraîne une brève interruption pendant que l'ancien pod s'arrête et libère le disque avant que le nouveau ne démarre.

#### Rétablir {#revert-1}

```hcl
application_display_name = "DokuWiki"
application_description  = "DokuWiki flat-file wiki on GKE"
application_version      = "latest"     # only if you bumped it; triggers another build
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner le pod DokuWiki, comprendre pourquoi il doit rester à un seul réplica et apprendre quels paramètres d'exécution ne sont appliqués que lors de la création de la charge de travail.

**Vous allez :** relire les paramètres d'exécution · augmenter le délai d'attente (timeout) de l'équilibreur de charge · modifier la taille du pod et voir qu'il est remplacé · comprendre pourquoi un deuxième réplica ferait diverger le wiki (fork).
**Durée :** 20 min · **Coût :** le pod plus grand est facturé selon sa taille jusqu'à ce que vous reveniez en arrière · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour un provisionnement d'infrastructure seul. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active le dimensionnement automatique vertical des pods (VPA) pour ajuster automatiquement les requêtes de CPU et de mémoire. Recommandé pour GKE Autopilot afin de réduire les coûts. |
| `container_image_source` | `"custom"` | **No** | Détermine la source de l'image de conteneur. DokuWiki est fourni sous forme de build CUSTOM léger (FROM dokuwiki/dokuwiki) afin que le tag de release puisse être épinglé via l'ARG de build spécifique à l'application DOKUWIKI_VERSION ; conservez 'custom'. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods. Doit être d'au moins 1 pour GKE. |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas de pods. DOIT rester à 1 : DokuWiki est un wiki à fichiers plats dont la sécurité des modifications dépend des fichiers .lock, et stateful_pvc_enabled donne à chaque réplica StatefulSet son PROPRE PVC via volumeClaimTemplates. Augmenter cette valeur crée un HPA ciblant le StatefulSet, et chaque nouveau réplica démarre avec un /storage VIDE que le point d'entrée amont initialise avec du contenu par défaut, ce qui produit plusieurs wikis indépendants derrière un même Service. Mesuré avec replicas=2 : une page créée sur pod-0 était absente de pod-1, et la même URL via le LoadBalancer renvoyait la page 2 fois sur 6 et « This topic does not exist » les 4 autres fois. |
| `container_image` | `""` | Oui | URI de l'image de conteneur. Laissez vide pour utiliser l'image DokuWiki par défaut. (ex. : 'us-docker.pkg.dev/my-project/my-repo/dokuwiki:latest') |
| `container_port` | `8080` | Oui | Port TCP sur lequel DokuWiki (Apache) écoute à l'intérieur du conteneur. L'image dokuwiki/dokuwiki dessert le trafic sur le port 8080. |
| `container_resources` | voir `variables.tf` | Oui | Limites de ressources CPU et mémoire pour le conteneur DokuWiki. DokuWiki est léger ; 500m de CPU et 512Mi de mémoire suffisent pour un trafic modéré. |
| `timeout_seconds` | `60` | Oui | Nombre maximal de secondes pendant lesquelles l'équilibreur de charge attend la réponse d'un pod backend. Plage valide : 0–3600. (par exemple, 60) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' ou 'h2c'. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur depuis son registre source vers Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux (rate limits) de Docker Hub. |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un sidecar Cloud SQL Auth Proxy. DokuWiki n'utilise pas de base de données — laissez sur false. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers pour le socket Unix Cloud SQL Auth Proxy. Non utilisé par DokuWiki. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |

**Pourquoi un seul réplica.** Chaque réplica StatefulSet obtient son **propre** PVC (`data-$SERVICE-0`,
`data-$SERVICE-1`, …), et un nouveau réplica démarre avec un `/storage` vide que l'image initialise avec
un wiki par défaut. Mesuré lors de la référence du 2026-09-10 : avec deux réplicas, une page créée sur
le pod 0 était absente sur le pod 1, et via l'équilibreur de charge (load balancer), 2 requêtes sur 6 l'ont trouvée. Une modification qui
atterrit sur l'autre réplica crée une divergence de la page. Conservez `max_instance_count = 1`. Au-delà de 1, le socle
permet au HorizontalPodAutoscaler d'ajouter le deuxième réplica de manière autonome.

**Ce que ce wrapper transmet.** `container_resources.cpu_limit` et `.memory_limit` sont transmis à la
configuration DokuWiki, qui définit les limites du pod ; les champs de requête du même objet sont
supprimés (la configuration les définit à null, de sorte qu'ils sont égaux aux limites). `min_instance_count` est
affiché sur le formulaire mais **ne fait rien** : le wrapper fixe le minimum à 1. `timeout_seconds`,
`enable_vertical_pod_autoscaling`, `container_image_source` et `container_image` parviennent au
socle. `container_port` doit rester à 8080 (Apache dans l'image), et `enable_cloudsql_volume` doit
rester à false — il n'y a pas de base de données pour le proxy.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
timeout_seconds    = 300        # Gateway backend timeout — long page saves and media uploads
container_resources = {
  cpu_limit    = "1000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "1Gi"
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le délai d'expiration (timeout) du backend est mis à jour sur la règle de la Gateway, et le pod est remplacé par la
nouvelle taille : l'ancien pod s'arrête avant que le nouveau ne démarre, prévoyez donc une courte interruption. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1
kubectl get pod "$SERVICE-0" -n "$NS" -o custom-columns=\
"CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 300
```

Attendu : les colonnes de ressources affichent les tailles que vous avez définies (`1` CPU / `1Gi` ; Autopilot peut arrondir une taille
à une valeur autorisée) ; le pod est remplacé par la nouvelle taille. *La nouvelle taille est lue à partir du code
(`App_GKE/container_sizes.tf`) ; le reste est vérifié sur `App_GKE`, Groupe 4 ; non réexécuté sur DokuWiki.*
*Lu à partir du code : le socle crée désormais également le HPA avec un maximum de 1.*

#### Pour aller plus loin {#explore-further-2}

- `enable_vertical_pod_autoscaling = true` remplace le HPA par un VPA qui redimensionne le pod
  en le recréant — lisez sa recommandation avec `kubectl get vpa -n "$NS"` avant de lui faire confiance.
  *Code uniquement sur DokuWiki.*
- `container_image_source = "prebuilt"` avec `container_image = "dokuwiki/dokuwiki:<tag>"`
  ignorerait le build du wrapper et son point d'entrée. L'image standard ne crée pas l'administrateur : sur un
  nouveau wiki, `/install.php` est ouvert tant que vous ne l'avez pas configuré. Cela n'a pas été testé.

#### Points de vigilance {#watch-out-for-2}

- **N'augmentez jamais `max_instance_count` au-dessus de 1** — voir *Pourquoi un seul réplica*.
- `service_annotations` et `service_labels` sont applicables **uniquement à la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucun changement.
- DokuWiki est léger ; 512 Mio suffisent amplement pour un petit wiki. Les téléchargements de médias volumineux et l'indexation de recherche sont
  ce qui fait augmenter ces besoins.

#### Rétablir {#revert-2}

```hcl
timeout_seconds     = 60
container_resources = { cpu_limit = "500m", memory_limit = "512Mi" }
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement simples · observer une valeur nommée comme un token devenir un `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques supplémentaires injectées dans le conteneur DokuWiki. DokuWiki n'en a pas besoin par défaut (ses paramètres se trouvent dans le répertoire de données /storage) ; utilisez ceci pour toute surcharge supplémentaire de l'image dokuwiki/dokuwiki. (ex. : &#123; PHP_MEMORY_LIMIT = "256M" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Planning de rotation des secrets. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Yes | Secondes à attendre après la création d'un secret avant de continuer. (ex. : 30) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/doku.php"   # sentinel replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/doku.php / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/doku.php
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `2/2 Running` constitue en soi une preuve ici : un `secretKeyRef` indémoulable empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double soulignement (`LAB__KEY`) et observez le rejet de la synchronisation.
- DokuWiki récupère ses paramètres à partir de fichiers situés sous `/storage`, modifiés dans ses pages d'administration, et non à partir de variables d'environnement. Les variables indiquées ici atteignent le conteneur, mais DokuWiki ne les lit pas, sauf si un plugin le fait. `DOKUWIKI_DATA_DIR` est lu par le point d'entrée du wrapper uniquement pour créer le répertoire ; ne le définissez pas — le disque est monté sur `/storage`.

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

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** isoler l'espace de noms DokuWiki avec une NetworkPolicy et ajuster les délais de terminaison et de déploiement (rollout), tout en maintenant le fonctionnement du chemin de l'équilibreur de charge.

**Vous allez :** activer la segmentation réseau ; prouver que DokuWiki dessert toujours du trafic via la Gateway ; ajuster le délai de grâce (grace period) et le délai d'expiration du déploiement (rollout timeout).
**Durée :** 25 min · **Coût :** nul · **Prérequis / configuration externe :** Multi-Cluster Services nécessite un fleet enregistré ; le service mesh nécessite Cloud Service Mesh — tous deux sont facultatifs et non requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Oui | Active Multi-Cluster Services en créant un ServiceExport. Nécessite la fonctionnalité GKE Hub MCS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Active l'injection de service mesh Istio pour l'espace de noms de l'application. Nécessite Cloud Service Mesh ou Anthos Service Mesh. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de service Kubernetes (par exemple, 'ClusterIP', 'LoadBalancer' ou 'NodePort'). |
| `workload_type` | `null` | **No** | Type de charge de travail Kubernetes. DokuWiki est avec état (données sous forme de fichiers plats sur un PVC bloc) ; laissez à null afin que stateful_pvc_enabled = true sélectionne automatiquement 'StatefulSet'. |
| `termination_grace_period_seconds` | `30` | Oui | Nombre de secondes pendant lesquelles Kubernetes attend après SIGTERM avant de terminer de force le conteneur. Plage valide : 0–3600. |
| `enable_network_segmentation` | `false` | **Non** | Crée des ressources NetworkPolicy Kubernetes pour restreindre le trafic entre réplicas. Recommandé pour les déploiements durcis. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour une découverte automatique. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour les ressources de l'application. Laissez vide pour une génération automatique. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"None"` | Oui | Mode d'affinité de session pour le Service Kubernetes. DokuWiki est sans état ; utilisez 'None' pour une répartition homogène de la charge. |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; le modèle de pod change (délai de grâce), de sorte que le StatefulSet remplace
son pod (le wiki reste sur le PVC). 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# DokuWiki has no backend to reach, so the Gateway path is the whole test
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"                                  # 200
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

DokuWiki effectue des appels sortants uniquement pour son gestionnaire d'extensions et la vérification des mises à jour ; les règles de trafic sortant (egress) de la politique peuvent ne pas les autoriser. *Code uniquement pour ce cas.*

La politique autorise le trafic au sein de l'espace de noms, depuis les plages d'adresses de l'équilibreur
de charge et des contrôles de santé de Google, le DNS, l'IP privée de l'instance Cloud SQL, le serveur NFS et Redis.

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez de joindre DokuWiki directement — la requête doit expirer :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/`.
- Examinez les règles de sortie (egress) et notez que la règle Cloud SQL cible la véritable IP privée de l'instance.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne tolèrent pas les modifications sans redéploiement : les changer délocalise
  l'application (et recrée la Gateway ainsi que son IP réservée). Si vous deviez les fixer, fixez-les aux
  valeurs dérivées visibles aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy` s'applique uniquement à un déploiement (sa description indique qu'il n'est pas référencé ; il est transmis, mais n'a aucun effet ici). DokuWiki est un StatefulSet, qui remplace son unique réplica sur place : l'ancien pod s'arrête et libère le disque avant que le nouveau ne le monte. Le paramètre inféré `Recreate` évite précisément cela ; ne le surchargez que si vous acceptez le chevauchement. Vérifiez le résultat avec `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité
  de plateforme sous-jacente fait échouer l'apply ou ne produit aucun effet utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** lire le StatefulSet et le disque `/storage` que la base possède déjà, et prouver que le wiki survit au remplacement d'un pod.

**Vous allez :** lire le StatefulSet, le PVC et le point de montage · écrire un marqueur et une page de wiki, supprimer le pod et retrouver les deux · déplacer les futurs disques vers le HDD.
**Temps :** 25 min · **Coût :** la base paie déjà pour un disque de 10 GiB (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **Non** | Active les modèles de PVC dans le StatefulSet afin que le répertoire de données de type flat-file de DokuWiki (/storage) repose sur un PersistentVolumeClaim de type bloc durable. DokuWiki gère un état (tout le contenu du wiki réside sur le disque), sa valeur par défaut est donc true ; définir sa valeur à true sélectionne automatiquement workload_type = 'StatefulSet'. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille du stockage pour chaque PVC de StatefulSet associé au répertoire de données /storage de DokuWiki. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true. (ex. : '10Gi') |
| `stateful_pvc_mount_path` | `"/storage"` | **Non** | Chemin du système de fichiers pour le PVC par pod. Doit correspondre au répertoire de données de DokuWiki afin que le contenu du wiki persiste entre les redémarrages de pods. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes pour les PVC du StatefulSet. (ex. : 'standard-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) pour le StatefulSet. Laissez à null pour utiliser les valeurs par défaut du module. |
| `stateful_pod_management_policy` | `null` | Oui | Politique de gestion des pods pour le StatefulSet ('OrderedReady' ou 'Parallel'). |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet ('RollingUpdate' ou 'OnDelete'). |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez sur 0 pour ne pas le définir. |

**Il s'agit du stockage de DokuWiki.** `stateful_pvc_enabled = true` avec `workload_type` laissé à `null`
fait de la charge de travail un StatefulSet doté d'un disque de 10 GiB monté à `/storage`, et DokuWiki y conserve ses pages, ses médias, ses utilisateurs et sa configuration. Un disque de type bloc lui convient : les fichiers de verrouillage qui empêchent deux modifications simultanées d'une même page y fonctionnent correctement. Aucun autre élément du module ne conserve les données du wiki. Le pod s'exécute en tant que root, donc `stateful_fs_group = 0` (non défini) n'empêche pas l'écriture.

#### Étape 1 — Configurer {#step-1--configure-5}

Commencez par l'étape 3 pour relire la configuration de base. Ensuite, vous pouvez éventuellement ajouter un Service sans tête (headless) et fixer la classe de stockage pour tout disque futur :

```hcl
stateful_headless_service  = true
stateful_pvc_storage_class = "rad-hdd-rwo"    # HDD for NEW disks only; the existing PVC keeps its class
```

Laissez `stateful_pvc_enabled`, `stateful_pvc_mount_path` et `stateful_pvc_size` tels quels.

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Un Service sans tête (headless) est ajouté ; le PVC existant reste inchangé (pas de diff de plan pour sa classe). Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi standard-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None (after the apply)
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /storage   # a real block device, ~10G

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /storage/lab7-marker.txt'
# ...and in the browser, create and save a page called "lab7"
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /storage/lab7-marker.txt   # lab7-marker
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /storage/data/pages          # lab7.txt among them
curl -s -o /dev/null -w "%{http_code}\n" "$URL/doku.php?id=lab7"               # 200
```

*Vérifié sur `App_GKE`, Groupe 7 — persistance prouvée par écriture–redémarrage–lecture, ainsi que par le Service headless ; non rejoué sur DokuWiki.* *Une page écrite sur le disque et servie depuis celui-ci a été observée sur DokuWiki dans la base 2026-09-10.*

#### Pour aller plus loin {#explore-further-5}

- Définissez `workload_type = "Deployment"` alors que le PVC est toujours actif : le plan échoue au lieu de
  supprimer silencieusement le disque.
- Essayez `stateful_pvc_mount_path = "/mnt/nfs"` avec `enable_nfs = true` : le plan (plan) échoue — un conteneur ne peut pas monter deux volumes sur le même chemin.

#### Points de vigilance {#watch-out-for-5}

- **Ne définissez jamais `stateful_pvc_enabled = false` et ne modifiez jamais `stateful_pvc_mount_path`** sur un DokuWiki en cours d'exécution : le nouveau pod dispose d'un `/storage` vide, que l'image initialise comme un nouveau wiki vierge contenant uniquement l'utilisateur `admin` et le mot de passe généré. L'ancien disque est conservé mais n'est plus monté.
- `stateful_pvc_size` représente la taille des **nouveaux** disques ; l'extension du PVC existant n'est pas prise en charge par ce module. Vérifiez `kubectl get pvc` après toute modification.
- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet : le modifier ultérieurement applique un changement vert sans effet réel.
- La classe par défaut repose sur des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ;
  la mise à l'échelle à zéro **conserve** le PVC.
- `stateful_pod_management_policy` et `stateful_update_strategy` n'ont d'importance qu'avec plus d'un réplica ; DokuWiki n'en exécute qu'un seul.
- Une mise à jour de StatefulSet échoue parfois avec le message *"Missing Resource Identity After Update"* (un bogue
  du provider). Le changement a généralement bien pris effet : relancez **Update** sans modification.

#### Rétablir {#revert-5}

```hcl
stateful_headless_service  = null
stateful_pvc_storage_class = "standard-rwo"
```

Supprimez le marqueur si vous le souhaitez : `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- rm /storage/lab7-marker.txt`.

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner les totaux de processeurs, de mémoire et d'objets que l'espace de noms peut consommer, avec un dimensionnement suffisant pour permettre les déploiements progressifs (rollouts) normaux.

**Vous allez :** créer un objet ResourceQuota avec une marge de sécurité · lire l'utilisation en direct associée · constater que le plan refuse une valeur de mémoire sous forme de nombre entier brut.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée une ResourceQuota Kubernetes dans l'espace de noms pour limiter la consommation totale de ressources. |
| `quota_cpu_requests` | `""` | Oui | Requêtes CPU totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota. (ex. : '4', '4000m') |
| `quota_cpu_limits` | `""` | Oui | Limites CPU totales autorisées sur l'ensemble des pods. Laissez vide pour ne pas appliquer de quota. (ex. : '8', '8000m') |
| `quota_memory_requests` | `""` | Oui | Requêtes de mémoire totales autorisées sur l'ensemble des pods. Laissez vide pour ne pas appliquer de quota. Doit utiliser un suffixe d'unité binaire (ex. : '4Gi', '8192Mi'). |
| `quota_memory_limits` | `""` | Oui | Limites de mémoire totales autorisées sur l'ensemble des pods. Laissez vide pour ne pas appliquer de quota. Doit utiliser un suffixe d'unité binaire (ex. : '8Gi', '16384Mi'). |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
```

`quota_max_pods`, `quota_max_services` et `quota_max_pvcs` appartiennent au groupe 0 dans ce module et ne sont pas transmis, de sorte que le quota limite uniquement le CPU et la mémoire.

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.cpu, limits.memory
```

Attendu : `Used` indique le ou les pods en cours d'exécution — l'application et le sidecar proxy — bien en deçà de `Hard`.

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

> **Objectif :** comprendre ce que les paramètres de fiabilité peuvent et ne peuvent pas faire pour un DokuWiki à réplica unique.

**Vous allez :** constater qu'aucun PodDisruptionBudget n'existe pour un seul réplica · ajouter des contraintes de répartition topologique (topology spread constraints) et les lire sur la spécification du pod · comprendre pourquoi un second réplica ne constitue pas une option de haute disponibilité ici.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget pour limiter l'indisponibilité simultanée des pods lors de perturbations volontaires. |
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods qui doivent rester disponibles lors de perturbations volontaires. (ex. : '1', '50%') |
| `enable_topology_spread` | `false` | Oui | Ajoute des TopologySpreadConstraints pour répartir les pods de manière équitable entre les zones. Recommandé pour la production avec min_instance_count > 1. |
| `topology_spread_strict` | `false` | Oui | Lorsque défini sur true, utilise 'DoNotSchedule' si la contrainte de répartition ne peut pas être satisfaite. Utilisé uniquement lorsque enable_topology_spread est true. |

**Pourquoi la méthode habituelle ne s'applique pas.** La fiabilité sur GKE implique normalement deux réplicas ou plus et un PodDisruptionBudget permettant d'en évincer un. Un second réplica de DokuWiki obtient son propre disque et son propre wiki (Lab 4), il ne s'agit donc pas d'une solution de secours. Avec `max_instance_count = 1`, le module **ignore le PDB** même si `enable_pod_disruption_budget = true`, car un budget appliqué à un seul pod interdirait toute éviction (bloquant les mises à niveau de nœuds) ou ne protégerait rien. Par conséquent, DokuWiki subit une brève interruption lorsque Autopilot draine son nœud ; le pod de remplacement est planifié dans la zone de son disque et monte le même PVC.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_topology_spread = true
topology_spread_strict = false   # safe with one replica
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Le modèle de pod intègre les contraintes de répartition, de sorte que le StatefulSet remplace son pod (le wiki reste sur le PVC). Il est possible que vous rencontriez l'erreur du fournisseur « Missing Resource Identity » — relancez **Update**. ~5–10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb -n "$NS"                                    # No resources found (one replica)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

*Vérifié sur `App_GKE`, Groupe 9 — contraintes de répartition ; non rejoué sur DokuWiki.* L'omission du PDB pour un réplica unique se lit directement dans le code (`App_GKE/pdb.tf`) — *code uniquement*. Avec un seul pod, les contraintes n'ont nulle part où se répartir.

#### Points de vigilance {#watch-out-for-7}

- `pdb_min_available` n'est lu que lorsqu'un PDB est créé, ce qui nécessite plus d'un réplica.
- Un disque persistant zonal associe le pod à la zone du disque ; la répartition topologique ne peut pas le déplacer.

#### Rétablir {#revert-7}

```hcl
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** configurer les délais des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) ciblant l'hôte par défaut `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Configuration de la sonde de vivacité. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration de la sonde de démarrage. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration du test de disponibilité. Exemple : &#123; enabled = false, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Sonde de démarrage transmise à DokuWiki_Common. |
| `liveness_probe` | voir `variables.tf` | Oui | Sonde de vivacité transmise à DokuWiki_Common. |

**Quels paramètres de sonde sont actifs ici.** Le wrapper transmet `startup_probe` et `liveness_probe` à la configuration de DokuWiki, et le socle lit les sondes à partir de là : `liveness_probe` pilote la sonde de vivacité, la sonde de disponibilité (readiness) et la HealthCheckPolicy de la Gateway ; `startup_probe` pilote la sonde de démarrage. `health_check_config` et `startup_probe_config` sont également transmis mais ne sont pas lus, les modifier n'a donc aucun effet. Les deux sondes en cours d'exécution utilisent par défaut HTTP `/` sur le port 8080 (démarrage : délai de 10 s, 6 échecs espacés de 10 s ; vivacité : délai de 15 s, toutes les 30 s).

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/doku.php"
  initial_delay_seconds = 5
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 12      # up to ~100 s for a slow start
}
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/doku.php"   # must return a literal 200
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/"           # a real page, not the probe path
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

#### Étape 2 — Appliquer {#step-2--apply-8}

**Update**. Le modèle de pod est modifié (déploiement d'un nouveau rollout), un test de disponibilité et une règle d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 5,  timeoutSeconds 4, periodSeconds 8,  failureThreshold 12

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** montre que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-7}

- `/doku.php` et `/` affichent la même page d'accueil ; toutes deux prouvent le bon fonctionnement conjoint d'Apache, de PHP et des fichiers situés sur `/storage`. Un chemin inconnu de DokuWiki renvoie toujours sa vue « la page n'existe pas », vérifiez donc le code d'état et pas seulement le fait qu'une réponse ait été renvoyée.
- Modifiez `health_check_config.path` au lieu de `liveness_probe` et relisez la spécification du pod : rien ne change, ce qui permet de reconnaître un paramètre inerte.
- Cassez intentionnellement la sonde de vivacité (`path = "/nope"`) : l'application renvoie 404, kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` montre que les redémarrages augmentent. Rétablissez la situation rapidement.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque le point de terminaison possède un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie 3xx ou 204 satisfait kubelet mais fait échouer la vérification de santé de la Gateway (qui nécessite un 200 littéral) dès que vous atteignez le lab 19.

#### Rétablir {#revert-8}

```hcl
startup_probe        = { enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }
liveness_probe       = { enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Vous allez :** exécuter une chaîne ordonnée de jobs d'init · ajouter un CronJob et l'exécuter à la demande · ajouter un conteneur frère `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes à exécuter avant l'application. DokuWiki ne nécessite aucun job d'initialisation. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas : les jobs d'init s'y achèvent avant la création du Service. |
| `cron_jobs` | `[]` | Yes | Tâches de cluster planifiées (par exemple, pour la gestion périodique du cache). |
| `additional_services` | `[]` | **No** | Services GKE sidecar ou auxiliaires. La suppression d'une entrée disposant d'un persistent_volume entraîne la suppression de ce disque ainsi que de ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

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

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un rollout de l'application (elle gagne `NGINX_URL` ; le StatefulSet remplace son pod). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

DokuWiki n'a pas ses propres jobs d'initialisation, il n'y a donc rien à réaffirmer, et sans base de données, aucun job ne reçoit de proxy Cloud SQL.

#### Étape 3 — Vérifier {#step-3--verify-9}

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- php -r \
  'echo substr(file_get_contents(getenv("NGINX_URL")), 0, 60), "\n";'
# <!DOCTYPE html>...
```

#### Pour aller plus loin {#explore-further-8}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Un pod frère est un Deployment distinct ; il ne peut pas voir le disque du wiki.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods compagnons comptent pour une ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []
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
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur Cloud Build pour les builds et déploiements automatisés. |
| `github_repository_url` | `""` | Yes | URL HTTPS complète du dépôt GitHub. Requis lorsque enable_cicd_trigger est défini à true. |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub (Personal Access Token). Requis lorsque enable_cicd_trigger est défini à true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration avancée du déclencheur. Exemple : &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Build trigger", substitutions = &#123;} }. |
| `enable_cloud_deploy` | `false` | **No** | Bascule la CI/CD vers un pipeline Cloud Deploy géré par Google. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Étapes du pipeline de promotion Cloud Deploy. La suppression d'une étape de la liste entraîne la suppression de la base de données et des buckets associés à cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update** (le formulaire avertit que l'opération n'est pas update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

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

> **Objectif :** Monter le partage NFS partagé, prouver que les fichiers qui y sont écrits survivent au remplacement d'un pod, et comprendre pourquoi le wiki lui-même reste sur son disque.

**Vous allez :** activer NFS sur un nouveau chemin · écrire, redémarrer, lire · confirmer que les données du wiki restent sur `/storage` · désactiver à nouveau NFS.
**Temps :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS). DokuWiki est sans état et ne nécessite pas de NFS. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers pour le montage NFS à l'intérieur du conteneur. Utilisé uniquement lorsque enable_nfs est à true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la machine virtuelle GCE NFS intégrée (inline) lorsqu'aucun serveur existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

`enable_nfs` vaut par défaut `false` ici. Sa description qualifie DokuWiki de *stateless* (sans état) ; ce n'est pas le cas — le
wiki se trouve sur le disque `/storage` (Lab 7). Le NFS n'est tout simplement pas l'endroit où les données de DokuWiki vont sur GKE.
`job_active_deadline_seconds` est le groupe 0 dans ce module et n'est pas transmis.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/shared"        # anywhere except /storage
nfs_volume_name = "lab-nfs-vol"
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour**. Le modèle de pod change et le StatefulSet remplace son pod (le PVC est conservé). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol   (and /storage   data)
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS" && kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# DokuWiki does not write here: the share holds only your marker; the wiki is still on /storage
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls -A /srv/shared; du -sh /storage'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

*Vérifié sur `App_GKE`, Groupe 13 — montage déplacé et écriture-redémarrage-lecture prouvés ; non re-exécuté sur DokuWiki.*

#### Pour aller plus loin {#explore-further-10}

- Définissez `enable_redis = true` sans `redis_host` alors que NFS est actif : `REDIS_HOST` devient l'IP du serveur NFS, car cette VM exécute également Redis (Lab 15).

#### Points de vigilance {#watch-out-for-11}

- **Ne montez pas NFS sur `/storage`.** Avec le PVC à cet endroit, le plan échoue (un chemin, un volume) ; sans le PVC, le wiki s'exécuterait sur NFS, sur dont le verrouillage les fichiers de verrouillage de DokuWiki ne peuvent pas compter.
- Les stockages basés sur le verrouillage (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; l'index de recherche de DokuWiki est constitué de fichiers simples, mais ses verrous d'édition sont la raison pour laquelle il doit résider sur le disque bloc.

#### Rétablir {#revert-11}

```hcl
enable_nfs      = false
nfs_mount_path  = "/mnt/nfs"
nfs_volume_name = "nfs-data-volume"
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer à l'aide d'une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec versionnage · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `false` | **Non** | Contrôle si le module provisionne des buckets GCS. DokuWiki est stateless et ne nécessite généralement pas de stockage persistant. |
| `storage_buckets` | `[]` | **No** | Configurations des buckets Cloud Storage. Utilisé uniquement lorsque create_cloud_storage est à true. |
| `gcs_volumes` | `[]` | **No** | Volumes GCS Fuse à monter à l'intérieur du conteneur. |
| `manage_storage_kms_iam` | `false` | **No** | Crée le trousseau de clés KMS CMEK et accorde le rôle d'chiffreur/déchiffreur au compte de service GCS. |
| `enable_artifact_registry_cmek` | `false` | **No** | Crée une clé KMS pour Artifact Registry et active le chiffrement CMEK des images de conteneurs. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. |
| `delete_untagged_images` | `true` | Yes | Supprime automatiquement les images sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement basé sur un socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas (vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours, la valeur par défaut de Services_GCP). |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images peuvent être supprimées d'Artifact Registry. Définissez à 0 pour désactiver.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement basé sur un socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas (vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours, la valeur par défaut de Services_GCP). |

#### Étape 1 — Configurer {#step-1--configure-12}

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
  # mount_options REPLACES the defaults, so restate them. DokuWiki runs as root
  # (uid=0, measured), so no uid/gid options are needed.
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne résistent pas aux mises à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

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

- Sur une image non root, le pilote GKE Fuse n'utilise pas par défaut un propriétaire inscriptible ; vous ajouteriez `uid=<n>`, `gid=<n>`, `file-mode=0664`, `dir-mode=0775`. DokuWiki s'exécute ici en tant que root, l'écriture réussit donc sans eux.
- **Ne déplacez pas le wiki sur le bucket** (`mount_path = "/storage"`) : le plan refuse un montage GCS sur le chemin du PVC, et le stockage d'objets ne peut pas honorer les fichiers de verrouillage de DokuWiki.
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `create_cloud_storage` et `storage_buckets`.
- `create_cloud_storage` a pour valeur par défaut `false` sur ce module (sa description qualifie DokuWiki de stateless ; le wiki est sur le disque). Le socle crée les buckets dans `storage_buckets` uniquement lorsqu'il est `true`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` **ne** tolère **pas** la mise à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **ainsi que son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
create_cloud_storage   = false
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** Pointer l'application vers un serveur Redis et comprendre exactement quelles variables le module injecte, avec et sans mot de passe.

**Vous allez :** modifier le port Redis · définir `redis_auth` et voir `REDIS_URL` disparaître et `REDIS_AUTH` apparaître en tant que secret.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun. DokuWiki n'utilise pas Redis, ce lab inspecte donc uniquement la configuration injectée. (La mention de la limitation de débit et de la détection de bots dans la description de `enable_redis` est copiée d'un autre module ; DokuWiki ne possède pas une telle fonctionnalité.)

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Active Redis pour la limitation de débit et la détection de bots de DokuWiki. Recommandé pour les déploiements publics. Lorsqu'il est défini sur true et qu'aucun redis_host n'est fourni, prend la valeur par défaut 127.0.0.1 (sidecar). |
| `redis_host` | `""` | Yes | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser 127.0.0.1 par défaut lorsque enable_redis est à true (par ex. '10.0.0.5'). |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute (par ex. '6379'). |
| `redis_auth` | `""` | Yes | Mot de passe d'authentification pour le serveur Redis. Laisse vide si Redis ne requiert pas d'authentification. Traité comme sensible. Définir une valeur MODIFIE également ce que le module socle injecte : tant qu'il est vide, le module socle injecte REDIS_URL (redis://host:port) ; une fois défini, le module socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne soit jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Le secret explicite est mis à jour et le pod est redémarré (rolling). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Dans la base de référence, Redis est désactivé et aucune variable `REDIS_*` n'est présente. L'activer sans `redis_host` fait de `REDIS_HOST` l'IP du serveur NFS, il nécessite donc également `enable_nfs = true` (Lab 13), sinon le plan échoue. *Non testé sur ce module.*

#### Pour aller plus loin {#explore-further-12}

- Définissez `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le bon paramètre pour DokuWiki.
- Pointez `redis_host` vers l'adresse IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour utiliser un Redis géré.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL plutôt que d'y intégrer le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie correctement et l'échec ne se produit qu'au sein de l'application. Lorsque la segmentation réseau (Lab 6) est activée, la NetworkPolicy autorise le trafic sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_host   = ""
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** comprendre la configuration « sans base de données » de DokuWiki et les sécurités qui la maintiennent cohérente.

**Vous allez :** confirmer qu'il n'y a pas de base de données, d'utilisateur ou de proxy Cloud SQL · voir le plan refuser la rotation et le proxy · apprendre quels champs de ce groupe ne font rien sur DokuWiki.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **Non** | Type de base de données Cloud SQL. DokuWiki n'utilise pas de base de données — cela doit rester 'NONE'. |
| `application_database_name` | `"dokuwikidb"` | Oui | Nom de la base de données. Ne s'applique pas à DokuWiki. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles (Foundations) déduisent le vrai nom de la base de données du seul NOM DE SERVICE (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservée pour des raisons de compatibilité et INERTE : la modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"dokuwikiuser"` | Oui | Utilisateur de la base de données. Ne s'applique pas à DokuWiki. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles (Foundations) déduisent le vrai utilisateur du seul NOM DE SERVICE (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour des raisons de compatibilité et INERTE : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non utilisé par DokuWiki. Plage valide : 16–64. AVERTISSEMENT : modifier ce paramètre sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Il régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, rendant tout retour arrière impossible. Toute connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Il ne s'agit PAS du même mécanisme que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de longueur ne comporte aucune étape de propagation. Définissez ce paramètre une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Oui | Active les extensions PostgreSQL. Ne s'applique pas à DokuWiki. |
| `postgres_extensions` | `[]` | Oui | Extensions PostgreSQL à installer. Ne s'applique pas à DokuWiki. |
| `enable_mysql_plugins` | `false` | Oui | Active les plugins MySQL. Ne s'applique pas à DokuWiki. |
| `mysql_plugins` | `[]` | Oui | Plugins MySQL à installer. Ne s'applique pas à DokuWiki. |
| `enable_auto_password_rotation` | `false` | Oui | Active la rotation automatique des secrets. Ne s'applique pas à la clé de session de DokuWiki. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après une rotation de secret avant de redémarrer les pods (par ex., 90). |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** `database_type = "NONE"` est la valeur par défaut de DokuWiki et doit le rester : le
wiki réside dans des fichiers sur `/storage`. Avec cette option, le module socle ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe, aucun sidecar proxy et aucun job de base de données. Par conséquent, `application_database_name`,
`application_database_user` et `database_password_length` ne modifient rien ; les
paires `postgres_extensions` et `mysql_plugins` n'ont aucune base de données sur laquelle agir ; les
alias `db_*_env_var_name` n'ont aucune connexion à laquelle s'associer ; et `rotation_propagation_delay_sec` est
uniquement lu par la rotation.

#### Étape 1 — Configurer {#step-1--configure-14}

Soumettez, un par un, chacun de ces éléments et lisez l'erreur du plan :

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

```hcl
enable_cloudsql_volume = true            # Group 4 field; refused: no instance for the proxy
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. Chacun échoue au plan avec un message nommant `database_type` `"NONE"` ; rien ne change.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'printenv | grep -c -E "^DB_(HOST|NAME|USER|PASSWORD)="'   # 0
kubectl get jobs,cronjobs -n "$NS"                                                                 # no db-* jobs
```

*Vérifié sur Homepage_GKE (exécuté de manière représentative le 18-11-2026)*, qui exécute le même module socle avec `database_type = "NONE"` ; les protections se trouvent dans
`App_GKE/validation.tf`. Non réexécuté sur DokuWiki.

#### Points de vigilance {#watch-out-for-14}

- **Ne modifiez pas `database_type`.** Un moteur Cloud SQL créerait une base de données que DokuWiki ne
  lit jamais, ajouterait un sidecar proxy et des jobs de base de données, et activerait une exportation nocturne d'une base de données vide.

#### Rétablir {#revert-14}

```hcl
enable_auto_password_rotation = false
enable_cloudsql_volume        = false
```

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** voir comment le module socle sauvegarde le disque `/storage` de DokuWiki sans base de données, et comment une sauvegarde est restaurée.

**Vous allez :** trouver le CronJob `files-export` · définir la durée de conservation des archives · effectuer une sauvegarde · copier et instantaner le wiki.
**Durée :** 15 min · **Coût :** un instantané de disque (quelques centimes par Go et par mois) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron pour le job de sauvegarde (`$SERVICE-files-export` sur DokuWiki). Vide : aucune sauvegarde planifiée. |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket GCS de sauvegarde. |
| `enable_backup_import` | `false` | **Non** | Restaure une sauvegarde pendant le déploiement (dans un nouveau site ; voir *Restaurer* ci-dessous). |
| `backup_source` | `"gcs"` | Oui | Type de source de sauvegarde. Doit rester `gcs` sur DokuWiki. |
| `backup_format` | `"sql"` | Oui | Format de fichier de sauvegarde. Non lu lors de la restauration d'un site sans base de données. |
| `backup_uri` | `""` | **No** | Inutilisé. L'importation lit `backup_file`, un nom de fichier présent dans le bucket des sauvegardes. |

**Ce qui s'applique ici.** DokuWiki ne possède pas de base de données Cloud SQL, le module socle ne crée donc pas de CronJob `db-export`
. Un site qui conserve ses données sur son propre disque obtient à la place le CronJob `$SERVICE-files-export`
, sur `backup_schedule`. Chaque exécution prend un instantané du disque `data-$SERVICE-0` pendant
que DokuWiki s'exécute, crée un disque temporaire à partir de celui-ci, permet au job `$SERVICE-files-archive` de lire ce disque
en lecture seule, puis supprime à nouveau ces trois éléments. L'application en cours d'exécution n'est pas modifiée. Le résultat est
`backups/backup-<time>.tar.gz` dans `gcs-$SERVICE-backups` : chaque fichier du disque tel qu'il était à
ce moment-là (`nfs_files/`) et une copie vérifiée de chaque base de données SQLite (`sqlite_copies/`).
Avec les valeurs par défaut, DokuWiki n'a pas de bucket propre, il n'y a donc rien d'autre à copier.
`backup_retention_days` détermine la durée pendant laquelle le job conserve ses archives : une fois qu'une nouvelle archive est terminée, il
supprime celles qui sont plus anciennes que ce nombre de jours, tout en conservant toujours les trois plus récentes. Il ne s'agit pas d'une règle de
cycle de vie de bucket. `enable_backup_import` restaure une telle archive dans un **nouveau** site (voir
*Restaurer* ci-dessous) ; `backup_source` doit rester `"gcs"`, `backup_file` nomme l'archive, et
`backup_format` n'est pas lu par cette restauration. `backup_uri`
n'est pas transmis par le wrapper et n'a aucun effet.

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. Seul le paramètre de rétention du job de sauvegarde change ; la charge de travail n'est pas modifiée. ~2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Lu dans le code du module socle (`App_GKE/files_backup.tf` et ses scripts) ; non exécuté sur DokuWiki. Le
guide du module socle le décrit en détail : [App_GKE](../modules/App_GKE.md), Groupe 17.*

```bash
kubectl get cronjobs -n "$NS"                                                        # $SERVICE-files-export
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now (not while a scheduled run is in progress) and find the archive
kubectl create job lab-files-now --from=cronjob/"$SERVICE"-files-export -n "$NS"
kubectl wait --for=condition=complete job/lab-files-now -n "$NS" --timeout=900s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"                            # backup-<time>.tar.gz
```

La nouvelle rétention apparaît lors d'une exécution ultérieure : dès qu'une nouvelle archive est terminée, les archives de plus de 21
jours sont supprimées et les trois plus récentes sont conservées.

**La restauration** s'effectue dans un **nouveau** site, jamais dans celui-ci. Déployez le nouveau site avec
`deploy_application = false`, copiez l'archive (et le dossier `files/`, s'il y en a un) dans son
bucket de sauvegardes, puis mettez-le à jour avec `deploy_application = true`, `enable_backup_import = true` et
`backup_file = "backups/backup-<time>.tar.gz"`. Le pod bénéficie d'une première étape, `files-import`, qui
s'exécute avant le démarrage de DokuWiki : elle décompresse l'archive sur le nouveau disque, met en place les copies de
bases de données vérifiées et recopie les buckets. Elle ne décompresse jamais par-dessus des fichiers existants et n'effectue son travail qu'une seule fois.
Uniquement à partir du bucket de sauvegardes, et non de Google Drive. **Ne définissez pas `enable_backup_import = true` sur
ce site en cours d'exécution :** son disque contient déjà des fichiers, l'étape se terminerait donc par une erreur et le pod
ne démarrerait pas.

**Vos propres copies.** Les sauvegardes planifiées sont supprimées avec le déploiement. Deux façons de conserver vous-même une
copie de `/storage`, l'ensemble du wiki :

1. **Copiez-le** dans le bucket de sauvegardes (ou sur votre poste de travail) :

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- tar czf /tmp/wiki.tgz -C /storage .
   kubectl cp "$NS/$SERVICE-0:/tmp/wiki.tgz" ./wiki.tgz -c "$APP"
   gcloud storage cp ./wiki.tgz "gs://gcs-$SERVICE-backups/wiki-$(date +%Y%m%d).tgz"
   ```

   Rien ne supprime une telle copie : le job de sauvegarde ne supprime que ses propres archives dans `backups/`.
   *Code uniquement.*

2. **Instantanez le disque :**

   ```bash
   PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
   DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
   ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
   gcloud compute snapshots create "dokuwiki-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
     --source-disk-zone="$ZONE" --project="$PROJECT"
   ```

   *Code uniquement.*

#### Points de vigilance {#watch-out-for-15}

- Le bucket des sauvegardes est supprimé avec le déploiement, de même que les sauvegardes planifiées et toutes
  les copies que vous y avez placées. Conservez une copie ailleurs pour tout ce que vous devez impérativement conserver.
- Les instantanés ne sont **pas** supprimés avec le déploiement — supprimez-les vous-même (Tâche 6).

#### Rétablir {#revert-15}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

Supprimez votre copie si vous le souhaitez : `gcloud storage rm "gs://gcs-$SERVICE-backups/wiki-*.tgz"`.

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** comprendre que les scripts SQL personnalisés nécessitent une base de données et que le module les refuse au lieu de ne rien faire silencieusement.

**Vous allez :** soumettre la fonctionnalité et lire le refus au moment de la génération du plan (plan-time).
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS. Non applicable à DokuWiki (pas de base de données). |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS pour les scripts SQL. Ne s'applique pas à DokuWiki. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin pour les scripts SQL dans le bucket GCS. Ne s'applique pas à DokuWiki. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL en tant qu'utilisateur de base de données root. Ne s'applique pas à DokuWiki. |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. DokuWiki n'en a pas.

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour**. Le plan échoue : *"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not "NONE")."* Rien n'est modifié. `custom_sql_scripts_use_root` est lu uniquement par ce job.

#### Étape 3 — Vérifier {#step-3--verify-16}

La dernière opération du déploiement indique l'échec du plan, et DokuWiki continue de servir
(`curl -s -o /dev/null -w "%{http_code}\n" "$URL/"` → 200). *Vérifié sur Homepage_GKE (exécuté de référence le 18-11-2026)* — la
protection fait partie de la validation du socle ; elle n'est pas réexécutée sur DokuWiki.

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Exposer l'application en HTTPS via l'équilibreur de charge global Gateway API — avec un certificat `nip.io` zéro configuration ou votre propre domaine — et contrôler son IP statique.

**Vous allez :** activer la Gateway avec `enable_custom_domain = true` et sans domaine · observer le certificat géré devenir ACTIVE et consulter `https://<a-b-c-d>.nip.io` · voir la sonde de santé de la Gateway refléter votre sonde de vivacité · comprendre l'effet du renommage de l'IP statique.
**Temps :** 40 min (l'émission du certificat représente l'essentiel) · **Coût :** un équilibreur de charge d'application externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Balises réseau appliquées aux nœuds et pods GKE pour le ciblage des règles de pare-feu VPC. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les balises de ses machines. |
| `enable_custom_domain` | `true` | **No** | Provisionne un Ingress Kubernetes pour le routage de domaine personnalisé. Requis pour la terminaison SSL personnalisée. |
| `application_domains` | `[]` | **No** | Noms de domaine personnalisés pour l'Ingress de l'application. Utilisé uniquement lorsque enable_custom_domain est défini sur true. (par ex., ['search.example.com']) |
| `reserve_static_ip` | `true` | Yes | Provisionne une IP externe statique mondiale pour l'équilibreur de charge. Recommandé pour un mappage DNS stable. |
| `static_ip_name` | `""` | **No** | Nom de la ressource d'adresse IP statique. Laissez vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

Ce sont les valeurs par défaut de DokuWiki, il n'y a donc rien à appliquer lors d'un déploiement de base. Pour utiliser votre propre domaine, définissez `application_domains = ["wiki.example.com"]` et, après l'apply, créez un enregistrement `A` pointant vers l'IP de la Gateway. DokuWiki construit ses liens à partir de la requête qu'il reçoit, rien n'est donc à modifier dans le wiki (comportement de DokuWiki, non testé ici).

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update** (attention : `enable_custom_domain` n'est pas sécurisé pour les mises à jour). Attendez-vous à une IP globale `$SERVICE-gateway-ip`, une Gateway `$PREFIX-gateway`, un HTTPRoute `$PREFIX-route`, un `HealthCheckPolicy`, un `GCPBackendPolicy`, et des objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. L'adresse `$SERVICE-lb-ip` régionale est **libérée** (la Gateway possède désormais l'adresse stable). ~10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL $DOMAIN'   # https://<a-b-c-d>.nip.io <a-b-c-d>.nip.io
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et l'émission du certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module durant cette période.

#### Pour aller plus loin {#explore-further-13}

- **Confirmer l'absence de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé comme `ClusterIP`, de sorte que rien n'atteint les pods contournant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne sont pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- Avec la Gateway active, ajoutez `uptime_check_config = { enabled = true, path = "/" }` (Lab 10) : la vérification sonde désormais `https://<a-b-c-d>.nip.io`.
- **Renommage d'IP statique (non sûr pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` ne montre aucune nouvelle balise, NFS est toujours monté).

#### Points de vigilance {#watch-out-for-16}

- Activer ou désactiver la Gateway modifie l'adresse publique : activée, l'IP du LB régional est libérée ; désactivée, une nouvelle IP régionale est réservée. Mettez à jour les enregistrements DNS et les favoris en conséquence.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également l'adresse mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

C'est la valeur par défaut du module, la Gateway est donc conservée. Définir `enable_custom_domain = false` à la place supprimerait la Gateway, le certificat et l'IP globale pour exposer DokuWiki sur une adresse L4 régionale en HTTP simple. Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la passerelle · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la passerelle active (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes de la phase de plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active Identity-Aware Proxy pour exiger une authentification par identité Google avant d'accéder à DokuWiki. Recommandé pour les déploiements internes. |
| `iap_authorized_users` | `[]` | Yes | Liste d'autorisation des utilisateurs IAP. Accorde l'accès aux utilisateurs via IAP. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Liste d'autorisation des groupes IAP. Accorde l'accès aux groupes via IAP. (par ex., ['group:devs@example.com']) |
| `iap_oauth_client_id` | `""` | Yes | ID client OAuth 2.0 pour le service backend IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Yes | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Yes | Adresse e-mail du support affichée sur l'écran de consentement OAuth. Requis lorsque enable_iap est défini sur true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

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

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous arrivez sur la page d'accueil du wiki. Un utilisateur ne figurant pas sur la liste voit une page de refus d'accès IAP.

#### Pour aller plus loin {#explore-further-14}

- L'IAP se place en amont des comptes propres à DokuWiki ; il ne connecte pas les utilisateurs à DokuWiki. C'est le moyen le plus simple de garder le wiki privé au sein de votre organisation.
- Essayez `enable_cdn = true` avec l'IAP activée : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés ensemble.)

#### Points de vigilance {#watch-out-for-17}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée lors du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-18}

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

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la politique associée au service backend de la Gateway · observer le passage de 200 à 403 des sondes SQLi/XSS · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et le répartiteur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** (Non) | Attache une règle de sécurité Cloud Armor au backend de l'Ingress GKE pour la protection WAF et DDoS. |
| `admin_ip_ranges` | `[]` | Yes (Oui) | Plages CIDR administrateur autorisées pour l'accès privilégié. (par ex. ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Yes (Oui) | Active Cloud CDN sur le backend de l'Ingress GKE. S'applique uniquement lorsque enable_custom_domain est défini sur true. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Update** (avertissement : `enable_cloud_armor` ne supporte pas les mises à jour). Si la Gateway n'était pas déjà active (Lab 19 annulé), elle est créée maintenant avec un certificat `nip.io`, et l'IP du LB régional est libérée. ~10 minutes, plus le temps d'obtention du certificat.

#### Étape 3 — Vérifier {#step-3--verify-19}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-15}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"; done | sort | uniq -c`) — dès que la règle basée sur le taux se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-18}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor ne protège que la Gateway. Une IP L4 externe restante sur le Service (section *Pour aller plus loin* du Lab 19) n'est pas protégée.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La stratégie est détachée et supprimée. La Gateway est conservée, car `enable_custom_domain = true` est la valeur par défaut du module.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume de Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes (Oui) | Applique l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès au réseau VPC-SC. Découverte automatique si vide. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Yes (Oui) | ID d'organisation GCP pour la politique VPC-SC. Découvert automatiquement s'il est vide. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

#### Étape 1 — Configurer {#step-1--configure-19}

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-19}

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-20}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/" >/dev/null     # generate some traffic, then wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-16}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-19}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) pour chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-20}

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

2. **Ne procédez pas à un scale-out.** DokuWiki exécute exactement un réplica (Lab 4) ; procédez plutôt à un scale-**up** en augmentant `container_resources`, ce qui remplace le pod. Ne touchez pas non plus au StatefulSet (`kubectl scale`) — un deuxième réplica obtient son propre disque vide. Pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** (Mettre à jour) sur la page de détails du déploiement ; une nouvelle image est buildée et le StatefulSet remplace son pod, prévoyez donc une courte interruption.

4. **Redémarrez les pods** pour prendre en compte les secrets renouvelés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # none by default; your Lab 11 jobs if you kept them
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
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- du -sh /storage    # DokuWiki has no database; its state is this disk
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Apache access and error log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="dokuwiki"` pour l'application seule, ou `severity>=ERROR` en cas d'échec.

2. **Surveillance (Monitoring)** — avec `support_users` défini (Lab 2), ouvrez **Monitoring → Dashboards → GKE Application - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, plus votre alerte du Lab 10) ainsi que **Uptime checks** (tests de disponibilité, Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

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

  `exitCode 137` avec `reason: Error` est une **interruption par sonde** (probe kill), et non une saturation de mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie littéralement 200 au niveau du pod (Tâche 2, étape 1).
- **Les pages affichent des erreurs d'écriture sur `data/` :** confirmez que `/storage` est bien le PVC (`df -h /storage`) et qu'il n'est pas saturé (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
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
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 4 / Lab 7 | Le PVC d'un second réplica (`data-$SERVICE-1`) s'il a jamais été créé | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Job manuel `lab-cron-manual` | Supprimé avec l'espace de noms ; supprimez plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 17 | Les instantanés de disque et toute copie locale `wiki.tgz` | `gcloud compute snapshots list --project="$PROJECT" --filter="name~dokuwiki-lab"` ; supprimez ceux que vous avez créés |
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

### Notes spécifiques à DokuWiki pour les tâches 3 à 6 {#dokuwiki-specific-notes-for-tasks-36}

- **Sauvegardes.** L'ensemble du wiki — pages, médias, utilisateurs, configuration — est `/storage`. La sauvegarde
  planifiée l'archive (Lab 17) ; effectuez vous-même une copie ou un instantané avant toute mise à niveau. Il n'y a pas
  de base de données à exporter.
- **Mises à niveau.** Définissez `application_version` sur un tag de version DokuWiki daté (Lab 3). DokuWiki ne comporte aucune
  étape de migration ; la nouvelle version lit les mêmes fichiers. Le StatefulSet remplace son pod, prévoyez donc
  une courte interruption.
- **Ne jamais faire de scale-out.** Conservez `max_instance_count = 1`. Si deux pods devaient jamais s'exécuter, chacun aurait son propre disque :
  ne supprimez le PVC du pod supplémentaire (`data-$SERVICE-1`) qu'après avoir copié toutes les pages qui y ont été créées.
- **Un wiki neuf et vide après une modification.** `stateful_pvc_enabled` ou `stateful_pvc_mount_path` a été
  modifié, ou le PVC a été supprimé. L'ancien PVC est conservé à moins d'être supprimé ; `kubectl get pvc` l'affiche.
  Un wiki vierge contient uniquement l'utilisateur `admin` avec le mot de passe généré (Tâche 2).
- **Pod en attente (Pending) après un drain de nœud.** Le disque est zonal ; le pod ne peut s'exécuter que dans la zone de son disque.
  `kubectl describe pod` indique la raison (souvent la capacité dans cette zone) ; le problème se résout lorsque Autopilot
  y ajoute un nœud.
- **Suppression (Tear-down).** La suppression du déploiement supprime l'espace de noms, et un PVC est supprimé avec son
  espace de noms — le wiki disparaît avec lui. Copiez `/storage` au préalable si vous souhaitez le conserver, et vérifiez
  ensuite `gcloud compute disks list` pour identifier un éventuel disque orphelin et vos instantanés.


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **No** (Non) | La description du module. |
| `module_documentation` | voir `variables.tf` | **Non** | L'URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | `40` | **No** (Non) | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde des crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `container_build_config` | voir `variables.tf` | Yes (Oui) | Dockerfile/Context pour les builds personnalisés. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `resource_creator_identity` | voir `variables.tf` | Yes (Oui) | E-mail du SA (compte de service) créateur utilisé pour les liaisons IAM. (par ex., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `gke_cluster_selection_mode` | `"primary"` | Yes (Oui) | Stratégie de choix du cluster cible. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `explicit_secret_values` | `{}` | Yes (Oui) | Valeurs sensibles brutes à injecter directement dans les secrets Kubernetes. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Yes (Oui) | Chemin d'accès au répertoire contenant les scripts. Utilise par défaut le répertoire de scripts intégré au module s'il est vide. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `ingress_settings` | `"all"` | Yes (Oui) | Paramètres d'entrée (Ingress). Non référencé dans GKE — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes (Oui) | Paramètre de trafic sortant (egress) du VPC. Non référencé dans GKE — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `display_name` | `"DokuWiki"` | Oui | Nom explicite pour le déploiement DokuWiki. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `description` | voir `variables.tf` | Oui | Brève description du déploiement DokuWiki. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour une découverte automatique. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** (Non) | CIDR pour le sous-réseau GKE intégré lorsqu'un VPC existe mais qu'aucun cluster GKE n'est présent. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pods` | `""` | Yes (Oui) | Nombre maximal de pods autorisés dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_services` | `""` | Yes (Oui) | Nombre maximal de services Kubernetes autorisés dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pvcs` | `""` | Yes (Oui) | Nombre maximal de PVC autorisés dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_file` | `"backup.sql"` | Oui | Un chemin dans le bucket de sauvegarde — le module construit lui-même l'URI `gs://`. Pour une restauration : `backups/backup-<time>.tar.gz` (Lab 17). |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `prereq_subnet_cidr_override` | `""` | **No** (Non) | Remplacement du sous-réseau VPC intégré. Intégré (inline) uniquement. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **No** (Non) | Utiliser une instance Cloud SQL spécifique au lieu de découvrir celle de Services_GCP. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Identité de l'application | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionner le pod DokuWiki, voir pourquoi il doit rester à un seul réplica, et apprendre quels paramètres de runtime ne prennent effet qu'à la création |
| Lab 5 — Variables d'environnement et secrets | Injectez une configuration en clair et des secrets Secret Manager dans le pod, et observez les valeurs ayant l'apparence d'identifiants être automatiquement déplacées vers un Secret Kubernetes |
| Lab 6 — GKE Backend & Cluster | Verrouiller l'espace de noms avec une NetworkPolicy, prouver que DokuWiki dessert toujours ses requêtes via la Gateway, et affiner les délais d'arrêt et de déploiement |
| Lab 7 — StatefulSet / PVC | Lire le StatefulSet et le disque `/storage` déjà présent dans la base, et **prouver** que le wiki survit au remplacement d'un pod |
| Lab 8 — Quota de ressources | Plafonnez la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les rolling updates continuent de fonctionner |
| Lab 9 — Reliability | Comprendre pourquoi un DokuWiki à réplica unique n'a pas de PodDisruptionBudget, et ajouter des contraintes de répartition par zone |
| Lab 10 — Observabilité | Ajustez les sondes de démarrage, de vivacité et de disponibilité (readiness) (qui pilotent également la sonde de santé de la Gateway), et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Monter le partage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi le wiki reste sur son disque |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le pod avec GCS Fuse, écrivez-le et chiffrez-le avec CMEK |
| Lab 15 — Redis Cache | Découvrir exactement quelles variables Redis le module injecterait, et pourquoi DokuWiki désactive Redis |
| Lab 16 — Database Backend | Comprendre la configuration « sans base de données » de DokuWiki et les contrôles au moment du plan (plan-time guards) qui garantissent sa cohérence |
| Lab 17 — Backup & Maintenance | Consulter la sauvegarde planifiée du disque `/storage`, définir la durée de conservation des archives, et conserver vos propres copies |
| Lab 18 — Custom SQL Scripts | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur DokuWiki, qui ne possède pas de base de données SQL |
| Lab 19 — Access & Networking | Relire l'équilibreur de charge Gateway API par lequel DokuWiki est publié par défaut, son certificat `nip.io` et sa sonde de santé, et ajouter votre propre domaine |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google en amont de l'application avec IAP |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
