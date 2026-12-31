---
title: "LubeLogger sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez LubeLogger sur GKE Autopilot dans votre propre projet Google Cloud — mise en place guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/LubeLogger_GKE.md @ ce7fdd13 sha256:a6ddc4f52176 -->

# LubeLogger sur GKE Autopilot — Guide de lab {#lubelogger-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/LubeLogger_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (Tâches 1 à 2) environ 45 à 60 minutes, la majeure partie étant consacrée à l'attente du build de l'image, du premier déploiement et du certificat du Gateway ; chaque lab de fonctionnalité 5 à 40 minutes ; l'ensemble du lab de bout en bout environ 7 à 8 heures.

LubeLogger est un outil de suivi de l'entretien des véhicules et de la consommation de carburant auto-hébergé et open source, écrit en ASP.NET Core. Il conserve l'ensemble des éléments — son fichier de base de données **LiteDB** intégré, les photos, reçus et documents importés, ainsi que sa propre configuration — dans un même répertoire de données, **`/App/data`**. Le module **LubeLogger on GKE Autopilot** construit une image de wrapper légère avec Cloud Build (`FROM
ghcr.io/hargata/lubelogger:<application_version>`, par défaut `latest`, ce qui correspond à la version `v1.7.5` ; le wrapper crée uniquement `/root/.aspnet/DataProtection-Keys` et conserve la propre commande `./CarCareTracker` de l'image) et l'exécute en tant que **StatefulSet** à réplica unique sur le cluster GKE Autopilot partagé, en écoute sur le port **8080**, avec un disque persistant (PVC) de 20 Gio monté sur `/App/data`. Un petit bucket Cloud Storage (`dpkeys`) est monté avec GCS Fuse sur `/root/.aspnet/DataProtection-Keys`, où ASP.NET Core conserve les clés qui signent les cookies de connexion, de sorte que les sessions survivent à un remplacement de pod. Il n'y a **pas de base de données Cloud SQL** (`database_type = "NONE"`), pas de sidecar proxy Cloud SQL, pas de Redis et pas de job d'initialisation. Il est publié via un Gateway avec un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`. C'est un wrapper léger : les éléments spécifiques à LubeLogger (le Dockerfile du wrapper, `EnableAuth
= "true"`, le port, les sondes `/Login` et les buckets `storage` et `dpkeys`) proviennent de la configuration de l'application LubeLogger partagée, et tout le reste — réseau, stockage, jobs, sécurité et surveillance — provient du socle App_GKE. L'administrateur existe dès le départ.

Ce lab concerne l'exploitation du **module GKE et de la plateforme Google Cloud**, et non les fonctionnalités de suivi de véhicules de LubeLogger. C'est un lab multiple en un : chacun déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, y compris la connexion en tant que premier administrateur. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après le socle, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun énonce son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers configurer → apply → vérifier → explorer → restaurer. Deux groupes (base de données, SQL personnalisé) n'ont aucune action à mener car il n'y a pas de base de données SQL ; leurs labs expliquent pourquoi et montrent les sécurités.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer LubeLogger avec les valeurs par défaut, se connecter en tant que `siteadmin` et retrouver toutes les ressources créées | 45–60 min | Socle | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que les opérateurs voient (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le pod LubeLogger, comprendre pourquoi il doit rester à un seul réplica et découvrir quels paramètres de runtime ne prennent effet qu'à la création | 20 min | Oui (pod plus grand) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer la conversion automatique des valeurs ressemblant à des identifiants en Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Isoler l'espace de noms avec une NetworkPolicy, prouver que LubeLogger dessert toujours le trafic via la Gateway, et affiner les délais d'arrêt et de déploiement | 25 min | Non | Le service mesh ou le multi-cluster nécessitent des fonctionnalités de plateforme (optionnel) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Lire le StatefulSet et le disque `/App/data` que le socle possède déjà, et **prouver** que les données de LubeLogger survivent au remplacement d'un pod | 25 min | Non (le disque du socle) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Activer la ResourceQuota de l'espace de noms et constater que ses limites correspondent aux valeurs par défaut du socle, car les tailles de quotas ne sont pas transmises | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi un LubeLogger à réplica unique ne dispose d'aucun PodDisruptionBudget et pourquoi les paramètres de répartition par zone n'ont aucun effet ici | 15 min | Non | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi LubeLogger n'y écrit jamais | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire depuis le conteneur de l'application et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Vérifier que LubeLogger n'utilise aucun Redis et que le champ Redis de son formulaire n'a aucun effet | 5 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Comprendre la configuration « sans base de données » de LubeLogger et voir que les champs de base de données s'appliquent en vert sans rien modifier | 10 min | Non | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Découvrir comment la sauvegarde planifiée des fichiers couvre ce site sans base de données, et comment protéger également `/App/data` à l'aide d'un instantané de disque personnel | 15 min | Non | Aucun |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Comprendre pourquoi les scripts SQL personnalisés ne peuvent pas s'exécuter sur LubeLogger, qui ne possède pas de base de données SQL | 5 min | Non | Aucun |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Relire l'équilibreur de charge Gateway API par lequel LubeLogger est publié par défaut, son certificat `nip.io` et sa sonde de santé, puis ajouter votre propre domaine | 40 min | Oui (LB global + IP) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer LubeLogger depuis la plateforme RAD, se connecter et localiser chaque ressource qu'elle provisionne dans le cluster et le projet.
- Prouver que les données de LubeLogger résident sur son disque persistant et survivent au remplacement d'un pod.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en relisant la charge de travail, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le projet cible existe déjà et le provisionne avant ce module si ce n'est pas le cas (voir la section Task 1).
- Un projet Google Cloud avec la **facturation activée** et un quota régional `SSD_TOTAL_GB` pour un disque de 20 GiB.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Secret Manager et Monitoring. `kubectl` nécessite au moins **Développeur Kubernetes Engine** (Kubernetes Engine Developer).
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="lubelogger"         # application_name (Group 3) — change if you chose another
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
export WL="sts/$SERVICE"                   # LubeLogger runs as a StatefulSet (the PVC is on by default)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Exécutez à nouveau le bloc de nom dérivé après la tâche 1, une fois que l'espace de noms existe. Deux variables supplémentaires proviennent du déploiement en cours et sont définies dans la tâche 1 : `HOST` (le nom d'hôte HTTPS public) et `URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour (Update-safe ou non).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ signalé comme sûr pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce fanion affiche un avertissement avant toute modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own project).
- **La validation lors du plan fait partie de l'apprentissage.** Si une combinaison n'est pas valide, la mise à jour échoue à l'étape du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs montrent délibérément un tel cas.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` du point de terminaison, ou une séquence écriture–redémarrage–lecture pour le stockage. Lorsque le socle App_GKE a été testé groupe par groupe, plusieurs paramètres se sont appliqués en vert tout en ne changeant rien (ils sont signalés dans la section *Attention à* de chaque lab). Un apply vert ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que vous procurent les valeurs par défaut : un pod LubeLogger (limites de CPU `1000m` / mémoire `1Gi`) et exactement un réplica (`min_instance_count = max_instance_count = 1`) ; un **StatefulSet** (car `stateful_pvc_enabled = true` et `workload_type` ne sont pas définis) doté d'un disque `standard-rwo` de 20 GiB à `/App/data` ; le bucket `dpkeys` monté avec GCS Fuse à `/root/.aspnet/DataProtection-Keys` ; aucune base de données, aucun proxy Cloud SQL, aucun NFS et aucun Redis (`database_type = "NONE"`, `enable_cloudsql_volume = false`, `enable_nfs = false`, et le wrapper transmet `enable_redis = false` au socle) ; une Gateway dotée d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; ainsi que les buckets `gcs-<service>-storage` et `gcs-<service>-dpkeys` (ajoutés par la configuration de LubeLogger) et `gcs-<service>-backups` (créé par le socle pour chaque application). Le bucket `storage` est créé mais **non monté** sur GKE : lorsque le PVC est activé, le wrapper retire son point de montage `/App/data` afin que les deux n'entrent pas en collision. Le mot de passe de l'administrateur se trouve dans le secret Secret Manager se terminant par `-admin-password`.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **LubeLogger (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'onglet **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme déploie Services_GCP en premier si le projet ne l'intègre pas, puis compile l'image
   wrapper avec Cloud Build (`FROM ghcr.io/hargata/lubelogger:v1.7.5`), crée l'espace de noms
   et les buckets, puis le StatefulSet (dont le PVC est créé simultanément) et la Gateway.
   LubeLogger crée son fichier LiteDB ainsi que ses dossiers `config`, `documents`, `images`, `temp`, `themes`
   et `translations` sous `/App/data` lui-même lors du premier démarrage ; aucun job de configuration n'est requis.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources
   > personnalisées Kubernetes ne soient enregistrées. Le pipeline de création de la plateforme exécute
   > automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply
   > dans les logs. La référence de base du 2026-08-12 a également rencontré l'erreur « missing
   > resource identity » du fournisseur Kubernetes sur le StatefulSet, qu'une nouvelle tentative a
   > résolue.

3. Lorsque le déploiement indique un succès, relancez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get sts,pods,pvc,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à un StatefulSet `$SERVICE` doté d'un réplica `$SERVICE-0` (sans proxy sidecar), d'un PVC
   `data-$SERVICE-0` de 20Go, d'aucun job, du CronJob `$SERVICE-files-export` (Lab 17) et d'une Gateway
   `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La Gateway constitue le seul point d'entrée public : lorsqu'elle est activée, le service LubeLogger est créé sous
   la forme `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP
   (Lab 20) ou Cloud Armor (Lab 21).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `project_id` | *(requis)* | **No** | Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** `/Login` est le chemin des sondes de vivacité et de démarrage, et par conséquent de la
   sonde de santé de la Gateway, qui nécessite un littéral `200`. Il s'agit de la page de connexion publique de LubeLogger ; la
   racine de l'application est protégée par une authentification et redirige :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/Login"                     # 200
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "${URL}/"           # 302 to the sign-in page
   ```

   *La redirection 302 de la racine est le résultat final enregistré par la référence de base du 2026-08-12 ; la paire `/Login` (200) et `/` (302) est celle que le README de la configuration de
   LubeLogger rapporte depuis l'image en cours d'exécution. L'enregistrement ne précise pas si la requête est passée
   par la Gateway.* Ne pointez pas de sonde vers `/` : le kubelet accepterait le code 302, mais pas la sonde de
   santé de la Gateway.

   > Un certificat géré par Google et une Gateway flambant neufs peuvent nécessiter **5 à 15 minutes** après
   > la fin du déploiement pour répondre en HTTPS, et jusqu'à une heure pour le certificat. En attendant,
   > accédez au réplica via un port-forward : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, puis
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/Login`.

2. **Vérifiez la configuration transmise à LubeLogger :**

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c \
     'for v in EnableAuth ASPNETCORE_HTTP_PORTS REDIS_HOST NFS_SERVER_IP DB_HOST; do echo "$v=$(printenv $v)"; done'
   ```

   Attendu : `EnableAuth=true` (défini par le module ; la valeur par défaut propre à LubeLogger est `false`, une instance
   ouverte sans aucune authentification), et `ASPNETCORE_HTTP_PORTS=8080` provenant de l'image. `REDIS_HOST`
   et `NFS_SERVER_IP` sont vides. Le module socle peut toujours injecter des variables `DB_*`
   vides ou de substitution, même sans base de données, comme constaté sur Homepage ; LubeLogger n'en
   lit aucune. *Code uniquement sur LubeLogger.*

3. **Connectez-vous** en tant que `siteadmin` (l'entrée `admin_username`) avec le mot de passe généré, puis modifiez-le dans LubeLogger :

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~lubelogger.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Les utilisateurs extérieurs ne peuvent pas créer de compte.

4. **Voir ce que le socle a provisionné :**

   ```bash
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # just the LubeLogger container
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /App/data /root/.aspnet/DataProtection-Keys
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /App/data                # config, documents, images, …
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud storage ls "gs://gcs-$SERVICE-dpkeys/"                              # key-*.xml once LubeLogger has started
   ```

   Attendez-vous à `/App/data` sur le disque de blocs de 20G et au chemin des clés sur un système de fichiers `gcsfuse` ; aux trois
   buckets répertoriés dans la tâche 1, dont seul `dpkeys` est monté ; et à aucun secret LubeLogger dans
   Secret Manager. *Code uniquement : l'enregistrement n'inclut ni `df` ni liste de buckets.* Le nom du fichier de
   clés relève de la convention d'ASP.NET Core, et non d'un paramètre défini par ce module.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un compartiment (bucket) **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels accorder l'accès au projet Google Cloud, aux alertes de surveillance et aux notifications (par ex., ['admin@example.com', 'ops@example.com']). |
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

Attendu : les deux étiquettes présentes sur les trois ressources ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification. *Vérifié sur `App_GKE`, Groupe 2 ; non réexécuté sur LubeLogger.*

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/Login" >/dev/null; done`) pour observer l'évolution des graphiques de requête et de processeur.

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

**Vous allez :** définir un nom d'affichage et une description et découvrir où ils apparaissent · comprendre pourquoi `application_name` est fixe · voir ce que fait `application_version` sur un build personnalisé.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** Le `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"lubelogger"` | **Non** | Nom de l'application utilisé pour le nommage des ressources. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des tirets (1 à 20 caractères). (ex. « lubelogger ») |
| `application_version` | `"latest"` | Oui | Version de LubeLogger à exécuter, sous forme de tag exact de son image. « latest » désigne la version testée « v1.7.5 », afin qu'un site ne change pas de lui-même. Pour passer à une version ultérieure, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif du déploiement de LubeLogger. Renseigne la description de la charge de travail GKE et la documentation de la plateforme. (ex. « Backend LubeLogger pour votre application ») |
| `application_display_name` | `"LubeLogger"` | Oui | Nom d'application explicite à des fins d'affichage. (ex. « LubeLogger ») |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "LubeLogger (lab)"            # shows up in the dashboard title
description              = "LubeLogger lab deployment"   # documentation only (see below)
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "LubeLogger (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

Attendu : le titre du tableau de bord contient `LubeLogger (lab)` ; la charge de travail est toujours `$SERVICE`. *Vérifié sur `App_GKE` ; non réexécuté sur LubeLogger.*

**`description` ne modifie rien que vous puissiez relire.** Sur ce module, le champ de description est
`description` (la mention `application_description` de l'annexe n'est pas transmise). Il transite par
la configuration de LubeLogger pour finir dans la description d'application du module socle, que App_GKE calcule
avant de l'ignorer totalement — aucun objet Kubernetes, étiquette ou tableau de bord ne l'affiche, malgré le texte du formulaire
indiquant qu'il « renseigne la description de la charge de travail GKE ». Considérez-le comme une note destinée aux opérateurs. *Code uniquement.*

#### Pour aller plus loin {#explore-further-1}

- **Version pin (épinglage de version) :** définissez `application_version` sur un tag exact de la page des packages `ghcr.io/hargata/lubelogger`. Il est transmis au build du wrapper sous le nom `LUBELOGGER_VERSION` (et non `APP_VERSION`, que le socle définit lui-même), de sorte que le tag choisi est le tag obtenu. Surveillez le build dans **Cloud Build → History**, puis confirmez la nouvelle image : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Le pod est remplacé et la nouvelle version ouvre le fichier LiteDB existant sur `/App/data` ; effectuez d'abord une capture instantanée du disque (Lab 17), car il n'existe aucun moyen pris en charge de revenir à une version plus ancienne une fois qu'une version plus récente y a écrit.

#### Points de vigilance {#watch-out-for-1}

- Un changement de version reconstruit l'image — cela teste Cloud Build autant que le module. Un tag qui n'existe pas fait échouer le build et la charge de travail conserve l'image précédente.
- La valeur par défaut `latest` correspond à la version testée `v1.7.5`, de sorte qu'un nouveau build ne change pas la version. Pour effectuer une mise à niveau, définissez le tag exact de la version plus récente.
- LubeLogger s'exécute en tant que StatefulSet à réplica unique, de sorte qu'un déploiement de version entraîne une brève interruption pendant que l'ancien pod s'arrête et libère le disque avant que le nouveau ne démarre.

#### Rétablir {#revert-1}

```hcl
application_display_name = "LubeLogger"
description              = "LubeLogger — self-hosted vehicle maintenance and fuel-mileage tracker (ASP.NET Core, embedded LiteDB database)"
application_version      = "latest"     # only if you changed it; triggers another build
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner le pod LubeLogger, comprendre pourquoi il doit rester à un seul réplica et apprendre quels paramètres d'exécution sont appliqués uniquement lors de la création de la charge de travail.

**Vous allez :** relire les paramètres d'exécution · allonger le délai d'expiration (timeout) de l'équilibreur de charge · modifier la taille du pod et observer son remplacement · comprendre pourquoi un deuxième réplica diviserait les données de LubeLogger.
**Durée :** 20 min · **Coût :** le pod plus grand est facturé en fonction de sa taille jusqu'à ce que vous reveniez en arrière · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Définit sur true pour déployer l'infrastructure de l'application. Si défini sur false, seules les ressources partagées (secrets, stockage, IAM) sont créées sans déployer la charge de travail GKE proprement dite. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (VPA). Lorsqu'il est activé, l'HPA basé sur le CPU/la mémoire est désactivé pour éviter les conflits. Le VPA optimise automatiquement les requêtes de ressources. (par ex., false) |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods à maintenir en cours d'exécution à tout moment. Pour LubeLogger, définissez cette valeur sur au moins 1 pour éviter les démarrages à froid (cold starts). Doit être inférieur ou égal à max_instance_count. (par ex., 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas de pods autorisés à s'exécuter simultanément. Pour LubeLogger sans mode distribué, 1 est typique. Doit être supérieur ou égal à min_instance_count. (par ex., 1, 3) |
| `timeout_seconds` | `300` | Oui | Délai d'attente (timeout) de la requête en secondes (0-3600). Durée maximale qu'une requête peut prendre. (par ex., 300) |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE. LubeLogger n'utilise pas Cloud SQL — cette valeur doit rester à false (faux) sauf si vous exécutez un sidecar personnalisé aux côtés de LubeLogger. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur LubeLogger dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des tirages (pulls) dans les environnements de production. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. (par ex., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Oui | Libellés (labels) personnalisés appliqués spécifiquement à la ressource Service Kubernetes. (par ex., &#123; category = "production", tier = "database" }) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Oui | Tag de l'image Cloud SQL Auth Proxy. Non applicable — LubeLogger n'a pas de base de données Cloud SQL. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée au conteneur LubeLogger. (par ex., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée au conteneur LubeLogger. LubeLogger est une application ASP.NET Core légère ; 1Gi convient à la plupart des charges de travail. (par ex., '1Gi', '4Gi') |

**Pourquoi un seul réplica.** Chaque réplica de StatefulSet obtient son **propre** PVC (`data-$SERVICE-0`,
`data-$SERVICE-1`, etc.) et par conséquent son propre fichier LiteDB. Un deuxième pod constituerait un deuxième
LubeLogger vide doté de ses propres comptes, et la Gateway (passerelle) enverrait les utilisateurs à l'un ou l'autre. Conservez
`min_instance_count = max_instance_count = 1`. Rien dans le module ne l'impose : la seule
vérification au moment du plan est `min_instance_count <= max_instance_count`.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
timeout_seconds = 600           # LB backend timeout — large document and receipt uploads
cpu_limit       = "2000m"       # the pod is replaced with this size (see Verify)
memory_limit    = "2Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le délai d'expiration (timeout) du backend est mis à jour sur la règle de la Gateway, et le pod est remplacé par la
nouvelle taille : l'ancien pod s'arrête avant que le nouveau ne démarre, prévoyez donc une courte interruption. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1
kubectl get pod "$SERVICE-0" -n "$NS" -o custom-columns=\
"CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600
```

Résultat attendu : les colonnes de ressources affichent les tailles que vous avez définies (`2` CPU / `2Gi` ; Autopilot peut arrondir une taille
à une valeur qu'il autorise) : le pod est remplacé par la nouvelle taille. *La nouvelle taille est lue à partir du code
(`App_GKE/container_sizes.tf`) ; le reste est vérifié sur `App_GKE`, Groupe 4 ; non réexécuté sur LubeLogger.*

**Le dimensionnement de LubeLogger.** `cpu_limit` et `memory_limit` sont les propres champs de dimensionnement du module : le
wrapper les transmet à la configuration de LubeLogger, qui les convertit en limites pour le conteneur
(`1000m` / `1Gi` par défaut — un seul processus ASP.NET Core avec une base de données intégrée). Le paramètre
`container_resources` de l'annexe ressemble à une substitution, mais le wrapper ne le transmet jamais, il est donc sans effet.
Une nouvelle valeur `cpu_limit` ou `memory_limit` remplace le pod. *Code uniquement sur LubeLogger.*

#### Pour aller plus loin {#explore-further-2}

- `deploy_application = false` (non sécurisé pour les mises à jour) supprime la charge de travail mais conserve les buckets et,
  le PVC d'un StatefulSet lui survivant, normalement le disque également. *Code uniquement.*
- `enable_vertical_pod_autoscaling = true` (avec `min_instance_count = 1`) remplace le HPA par un
  VPA qui redimensionne le pod en le recréant — lisez sa recommandation avec
  `kubectl get vpa -n "$NS"` avant de lui faire confiance. *Code uniquement sur LubeLogger.*
- `container_image_source` et `container_image` apparaissent dans l'annexe mais ne sont pas transférés : la
  configuration de LubeLogger fixe la source de l'image au build du wrapper personnalisé, car sans
  le répertoire `/root/.aspnet` pré-créé, le montage de la clé de protection des données (Data Protection) n'a nulle où aller.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont applicables **uniquement à la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- LubeLogger écoute sur le port 8080, fixé par la configuration de LubeLogger ; le paramètre
  `container_port` de l'annexe n'est pas transféré. `enable_cloudsql_volume` est transféré, mais le socle
  récupère le paramètre de proxy de la configuration de LubeLogger (`false`), de sorte que `true` s'applique sans encombre et
  n'ajoute aucun proxy. `cloud_sql_proxy_version` n'a aucun élément sur lequel agir.
- `enable_image_mirroring` décrit les limites de taux de Docker Hub, mais l'image de LubeLogger est un
  build personnalisé issu de GHCR ; elle n'est pas sécurisée pour les mises à jour, laissez-la donc sur sa valeur par défaut.

#### Rétablir {#revert-2}

```hcl
timeout_seconds = 300
cpu_limit       = "1000m"
memory_limit    = "1Gi"
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement simples · observer une valeur nommée comme un token devenir un `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques pour le conteneur LubeLogger sous forme de paires clé-valeur (par ex. &#123; TZ = "UTC" }). |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associe le nom d'une variable d'environnement au nom d'un secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création ou la mise à jour d'un secret avant de poursuivre les opérations dépendantes. (par ex., 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Planning de rotation des secrets. (par ex., '2592000s' pour 30 jours) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/Login"   # placeholder replaced with the service URL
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

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/Login / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/Login
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
```

Un pod qui est `Running` constitue en soi une preuve ici : une `secretKeyRef` non résoluble empêche un pod de démarrer. LubeLogger ignore les variables `LAB_*` ; elles démontrent uniquement la distribution. Le module crée un secret pour LubeLogger, le premier mot de passe administrateur ; changez ce mot de passe dans LubeLogger, et non en effectuant une rotation du secret. **Ne définissez pas `EnableAuth = "false"`** dans `environment_variables` : votre valeur l'emporte lors de la fusion et désactive la connexion, laissant l'instance accessible à quiconque accède à l'URL. *Vérifié sur `App_GKE`, Groupe 5 ; non réexécuté sur LubeLogger.*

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

> **Objectif :** isoler l'espace de noms de LubeLogger avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement (rollout), tout en maintenant le fonctionnement du chemin de l'équilibreur de charge.

**Vous allez :** activer la segmentation réseau ; prouver que LubeLogger dessert toujours le trafic via la Gateway ; ajuster le délai de grâce et le délai d'attente du déploiement.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** le service mesh nécessite Cloud Service Mesh — optionnel, non disponible dans les projets gérés par RAD, et non requis pour ce lab ; les substitutions de CIDR `prereq_*` s'appliquent uniquement à un cluster intégré (inline).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. Nécessite l'installation de Cloud Service Mesh ou Anthos Service Mesh sur le cluster. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de service Kubernetes. LubeLogger est une application web accessible au public dotée d'une API REST (et non une charge de travail de base de données brute) — utilisez 'LoadBalancer' pour un accès externe, 'ClusterIP' pour un accès strictement interne, ou 'NodePort'. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain sur false, et laissez enable_cdn et enable_cloud_armor désactivés (par ex. 'ClusterIP', 'LoadBalancer' ou 'NodePort'). |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes. Utilisez 'StatefulSet' (recommandé pour LubeLogger) pour une identité de pod stable et des redémarrages ordonnés, ou 'Deployment' pour un fonctionnement sans état avec un stockage sauvegardé dans GCS (par ex. 'Deployment' ou 'StatefulSet'). |
| `termination_grace_period_seconds` | `60` | Oui | Secondes pendant lesquelles Kubernetes attend après un signal SIGTERM avant une fermeture forcée. Augmentez cette valeur pour permettre à LubeLogger de vider (flush) les écritures en cours. Plage valide : 0–3600 (par ex. 60). |
| `enable_network_segmentation` | `false` | **Non** | Active les NetworkPolicies Kubernetes pour la micro-segmentation. (ex. : false) |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour une découverte automatique. (ex. : 'gke-cluster-1') |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour le déploiement. Laissez vide pour une génération automatique à partir de application_name et tenant_id (par ex. 'lubelogger-prod'). Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site ainsi que ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"None"` | Oui | Mode d'affinité de session pour le Service Kubernetes. (ex. : 'None' ou 'ClientIP') |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. (ex. : 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster GKE cible. (ex. : 'primary') Non affiché dans le formulaire : ce paramètre n'a aucun effet, la plateforme trouve le cluster par elle-même. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement pour le CIDR du sous-réseau principal du VPC intégré. |
| `prereq_gke_pod_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire des pods GKE intégrés. |
| `prereq_gke_service_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire des services GKE intégrés. |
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

Crée une NetworkPolicy ; le modèle de pod change (délai de grâce), le pod LubeLogger est donc remplacé (ses données restent sur le PVC). 5–10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# LubeLogger still serves through the Gateway, and the dpkeys mount still works
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/Login"                              # 200
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /root/.aspnet/DataProtection-Keys   # key file(s) still listed
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

La politique autorise le trafic à l'intérieur de l'espace de noms, depuis les plages de l'équilibreur de charge et des sondes de santé de Google, le DNS, HTTPS vers les API Google (utilisées par le montage GCS Fuse du bucket `dpkeys`), l'IP privée de l'instance Cloud SQL, le serveur NFS et Redis. LubeLogger n'utilise aucun des trois derniers. Tout ce que LubeLogger appelle de lui-même — par exemple un serveur de messagerie que vous configurez dans ses paramètres pour les e-mails de rappel — nécessite une règle de trafic sortant (egress) que la politique ne possède peut-être pas ; testez-le après avoir activé la segmentation. *Code uniquement pour ce cas.* *Verified on `Odoo_GKE`, Group 6 ; non réexécuté sur LubeLogger.*

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez d'atteindre LubeLogger directement — la connexion doit expirer (timeout) :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/Login`.
- Lisez les règles de trafic sortant (egress) ; la règle Cloud SQL est présente alors même que LubeLogger n'a pas de base de données.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne tolèrent pas les modifications sans redéploiement : les changer délocalise
  l'application (et recrée la Gateway ainsi que son IP réservée). Si vous deviez les fixer, fixez-les aux
  valeurs dérivées visibles aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy` s'applique uniquement à un Deployment. LubeLogger est un StatefulSet, qui remplace son pod unique sur place (`stateful_update_strategy`, Lab 7) : l'ancien pod s'arrête et libère le disque avant que le nouveau ne le monte.
- Activer `configure_service_mesh` sans Cloud Service Mesh sur le cluster entraîne l'échec de l'apply (dans un projet géré par RAD avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`). Le paramètre `enable_multi_cluster_service` de l'annexe n'est pas transmis et n'a aucun effet.
- Le texte du formulaire de `deployment_strategy` indique "Not referenced" (Non référencé) ; le wrapper le transmet bien, mais il ne façonne qu'un Deployment, il n'a donc aucun effet non plus sur le StatefulSet par défaut.

#### Rétablir {#revert-4}

```hcl
enable_network_segmentation      = false
termination_grace_period_seconds = 60
deployment_timeout               = 1800
session_affinity                 = "None"
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** lire le StatefulSet et le disque `/App/data` que la base possède déjà, et prouver que les données de LubeLogger surviennent (ou survivent) au remplacement d'un pod.

**Vous allez :** lire le StatefulSet, le PVC et remonter le stockage · écrire un marqueur et ajouter un véhicule, supprimer le pod, et retrouver les deux · déplacer les futurs disques vers le HDD.
**Durée :** 25 min · **Coût :** la base paie déjà pour un disque de 20 GiB (conservé jusqu'à ce que vous le supprimiez) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **Non** | Activer une réclamation de volume persistant (Persistent Volume Claim, PVC bloc) pour le StatefulSet. FORTEMENT recommandé pour LubeLogger : sa base de données embarquée LiteDB située sur /App/data nécessite un stockage bloc persistant (LiteDB sur GCS FUSE est peu fiable pour le verrouillage). Lorsque ce paramètre est à true sans workload_type explicite, il est automatiquement résolu en 'StatefulSet' (par ex. true). |
| `stateful_pvc_size` | `"20Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Dimensionnez le PVC pour contenir la base de données LiteDB de LubeLogger ainsi que les documents/reçus importés et la marge nécessaire (par ex. '10Gi', '20Gi'). |
| `stateful_pvc_mount_path` | `"/App/data"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur LubeLogger où le PVC propre au pod est monté. Doit correspondre au répertoire de données de LubeLogger (par ex. '/App/data'). |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes pour les PVC du StatefulSet. 'standard-rwo' (Balanced PD) est la valeur par défaut pour GKE Autopilot. Utilisez 'premium-rwo' pour des IOPS plus élevées. (ex. : 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un service sans tête (headless) pour le StatefulSet afin de permettre des identités réseau stables. (ex. : true) |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés et supprimés. 'OrderedReady' est requis pour des redémarrages sécurisés de LubeLogger (par ex. 'OrderedReady' ou 'Parallel'). |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Utilisez 'RollingUpdate' pour des mises à jour sans interruption. (ex. : 'RollingUpdate' ou 'OnDelete') |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. L'image officielle de LubeLogger exécute son processus en tant que root (pas de directive USER), ce qui lui permet d'écrire sur le PVC quel que soit le fsGroup — cette valeur est laissée vide (0) par défaut. À définir sur une valeur non nulle uniquement si vous exécutez le conteneur dans un securityContext restreint qui supprime les privilèges root. (par ex., 0) |

**C'est le stockage de LubeLogger.** `stateful_pvc_enabled = true` avec `workload_type` laissé `null`
transforme la charge de travail en un StatefulSet doté d'un disque de 20 Gio à `/App/data`, où LubeLogger conserve son
fichier de base de données LiteDB, ses documents importés, ses images et sa propre configuration. Le wrapper associe les
deux chemins de stockage : lorsque le PVC est activé, il supprime le montage du compartiment `storage`
de la configuration de LubeLogger au même chemin, de sorte que le disque est le seul élément monté à cet endroit. L'autre élément
d'état — les clés de signature des cookies de connexion — réside dans le compartiment `dpkeys` (Lab 14), et non sur ce disque.
LiteDB verrouille son fichier, c'est pourquoi la description du module vous déconseille GCS Fuse pour
`/App/data`.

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
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 20Gi standard-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None (after the apply)
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /App/data  # a real block device, ~20G

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /App/data/lab7-marker.txt'
# ...and in the browser, add a vehicle called "lab7"
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /App/data/lab7-marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/Login"                          # 200
```

Reconnectez-vous ensuite : le mot de passe que vous avez défini dans LubeLogger est toujours accepté, et le véhicule `lab7`
est toujours présent. Le fait de rester connecté malgré le remplacement (au lieu d'être renvoyé vers
`/Login`) est dû au compartiment `dpkeys` en action. *La persistance StatefulSet + PVC a été vérifiée sur `Odoo_GKE`, et le changement de Service sans tête (headless) et de classe de stockage sur `App_GKE` (Groupe 7). La configuration de base de LubeLogger du 2026-08-12 s'est exécutée en tant que StatefulSet mais n'a pas enregistré d'écriture-redémarrage-lecture.*

#### Pour aller plus loin {#explore-further-5}

- Essayez `enable_nfs = true` avec `nfs_mount_path = "/App/data"` : le plan échoue — *"A container
  cannot mount two volumes at one path."* (Champs du Groupe 13.)
- Définissez `workload_type = "Deployment"` alors que le PVC est toujours actif : le plan échoue au lieu de
  supprimer silencieusement le disque.

#### Points de vigilance {#watch-out-for-5}

- **Ne modifiez jamais `stateful_pvc_mount_path`** sur un LubeLogger en cours d'exécution : le disque s'éloigne de
  `/App/data`, LubeLogger démarre avec un répertoire de données vide (une instance neuve et non réclamée) et
  l'ancien disque est conservé mais n'est plus lu.
- **`stateful_pvc_enabled = false` n'est pas un basculement discret vers Cloud Storage.** Le wrapper remet ensuite
  le compartiment `storage` à `/App/data` (GCS Fuse), mais la charge de travail reste un StatefulSet à moins
  que vous ne définissiez également `workload_type`, et le nouveau montage démarre vide. LiteDB sur GCS Fuse est ce contre quoi
  la description du module met en garde. *Code uniquement.*
- `stateful_pvc_size` est la taille des **nouveaux** disques. Le formulaire permet une valeur plus grande par la suite, mais
  l'agrandissement du PVC existant n'est pas pris en charge par ce module ; vérifiez `kubectl get pvc` après toute
  modification.
- `stateful_fs_group` (par défaut `0`, non défini — l'image s'exécutant en root, elle peut de toute façon écrire sur le disque)
  s'applique uniquement lors de la création sur un StatefulSet : le modifier ultérieurement
  s'affiche en vert et ne change rien.
- La classe par défaut repose sur des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ;
  la mise à l'échelle à zéro **conserve** le PVC.
- `stateful_pod_management_policy` et `stateful_update_strategy` n'ont d'importance qu'en présence de plusieurs
  réplicas ou d'un déploiement progressif ; LubeLogger n'en exécute qu'un seul.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un
  bug du fournisseur). Le changement a généralement bien eu lieu : exécutez de nouveau **Update** sans modification. Cela s'est produit lors des deux apply de la configuration de base de LubeLogger du 2026-08-12, et une nouvelle tentative a convergé à chaque fois.

#### Rétablir {#revert-5}

```hcl
stateful_headless_service  = null
stateful_pvc_storage_class = "standard-rwo"
```

Supprimez le marqueur si vous le souhaitez : `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- rm /App/data/lab7-marker.txt`.

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner les totaux de processeurs, de mémoire et d'objets que l'espace de noms peut consommer, avec un dimensionnement suffisant pour permettre les déploiements progressifs (rollouts) normaux.

**Vous allez :** créer un objet ResourceQuota avec une marge de sécurité · lire l'utilisation en direct associée · constater que le plan refuse une valeur de mémoire sous forme de nombre entier brut.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée une ResourceQuota Kubernetes dans l'espace de noms de l'application. |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
```

C'est le seul champ de quota que ce module transmet. Les sept champs de dimensionnement `quota_*`
(`quota_cpu_requests`, `quota_cpu_limits`, `quota_memory_requests`, `quota_memory_limits`,
`quota_max_pods`, `quota_max_services`, `quota_max_pvcs`) sont déclarés dans l'annexe comme "Non
référencés" : `LubeLogger_GKE/main.tf` ne les transmet pas, le quota est donc toujours créé avec
les valeurs par défaut du socle — `requests.cpu 4`, `limits.cpu 4`, `requests.memory 4Gi`,
`limits.memory 8Gi`, `pods 20`, `services 10`, `persistentvolumeclaims 5` — quelle que soit votre saisie.

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` affiche le pod LubeLogger en cours d'exécution (il n'y a pas de sidecar proxy) avec
les valeurs de socle `Hard` ci-dessus. Avec les valeurs par défaut `1000m` / `1Gi`, cela laisse de la marge pour bien plus
de deux pods LubeLogger, de sorte qu'un pod de remplacement est toujours accepté. *Vérifié sur `App_GKE`, Groupe 8 ; non réexécuté sur LubeLogger.*

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_memory_requests = "8Gi"` et appliquez : `kubectl describe resourcequota app-quota -n "$NS"` affiche toujours `4Gi`. C'est le champ non transmis, ainsi démontré.
- Si vous avez besoin de limites différentes, ce module ne peut pas les définir ; un quota que vous modifiez avec `kubectl` est réinitialisé lors du prochain apply.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les jobs d'initialisation (init Jobs), les CronJobs et les services supplémentaires que vous ajoutez (Lab 11), et plafonne les PVC à 5 — ce qui n'est pertinent que si vous augmentez le nombre de réplicas, ce que vous ne devriez pas faire (Lab 4).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** comprendre ce que les paramètres de fiabilité peuvent et ne peuvent pas faire pour un LubeLogger à réplica unique.

**Vous allez :** constater qu'aucun PodDisruptionBudget n'existe pour un seul réplica · lire la règle de code qui en décide ainsi · comprendre pourquoi un second réplica n'est pas une option de disponibilité ici.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods disponibles lors des interruptions volontaires (par ex. '1'). |
| `enable_pod_disruption_budget` | `true` | Oui | Crée un objet Kubernetes PodDisruptionBudget pour limiter l'indisponibilité des pods lors des interruptions volontaires. |

**Pourquoi la recette habituelle ne s'applique pas.** La fiabilité sur GKE implique normalement deux réplicas ou plus et un PodDisruptionBudget permettant d'en évacuer un. Un deuxième réplica LubeLogger obtient son propre PVC et son propre fichier LiteDB vide (lab 4), il ne s'agit donc pas d'un secours. Avec `max_instance_count = 1`, le module **ignore le PDB**, alors même que `enable_pod_disruption_budget = true` (`App_GKE/pdb.tf` le crée
uniquement lorsque `max_instance_count > 1`) ; en effet, un budget appliqué à un seul pod interdirait toute évacuation (bloquant les mises à niveau de nœuds) ou ne protégerait rien. LubeLogger subit par conséquent une courte interruption lorsque Autopilot draine son nœud ; le pod de remplacement est planifié dans la zone de son disque et monte le même PVC.
Les champs de répartition topologique (`enable_topology_spread`, `topology_spread_strict`) sont déclarés dans
l'annexe, mais ce wrapper ne les transmet pas, il n'y a donc rien à répartir dans les deux cas.

#### Étape 1 — Configurer {#step-1--configure-7}

Rien à changer pour un réplica unique. Lisez plutôt l'état actuel (étape 3).

#### Étape 2 — Appliquer {#step-2--apply-7}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb -n "$NS"                                    # No resources found (one replica)
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.replicas}{"\n"}'   # 1
```

*L'omission du PDB avec un seul réplica est déduite du code (`App_GKE/pdb.tf`) — code uniquement ; la création
du PDB avec plusieurs réplicas a été vérifiée sur `App_GKE`,
Groupe 9.*

#### Points de vigilance {#watch-out-for-7}

- `pdb_min_available` n'est lu que lorsqu'un PDB est créé, ce qui nécessite plus d'un réplica.
- Un disque persistant zonal épingle le pod à la zone du disque ; si cette zone ne peut pas planifier le pod,
  LubeLogger reste indisponible jusqu'à ce qu'elle le puisse.
- Le paramètre `enable_topology_spread = true` s'applique sans modification (green) et ne change rien sur ce module.

#### Rétablir {#revert-7}

Rien à annuler.

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** configurer les délais des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) ciblant l'hôte par défaut `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes. Utilise /Login (la page publique et non authentifiée de LubeLogger — la racine de l'application / est protégée par [Authorize]). Exemple : &#123; enabled = true, type = "HTTP", path = "/Login", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes. Utilise /Login (la page publique et non authentifiée de LubeLogger). Exemple : &#123; enabled = true, type = "HTTP", path = "/Login", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité. Surveille la disponibilité du service. Exemple : &#123; enabled = true, path = "/Login", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage. Utilise /Login — la page publique et non authentifiée de LubeLogger — une fois l'application totalement prête à traiter des requêtes (la racine de l'application / est protégée par [Authorize] et ferait échouer une sonde non authentifiée). Exemple : &#123; enabled = true, type = "HTTP", path = "/Login", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité. Utilise /Login (la page publique et non authentifiée de LubeLogger). Ne remplacez pas par / — elle est protégée par [Authorize] et ferait échouer la sonde même sur un conteneur sain. Exemple : &#123; enabled = true, type = "HTTP", path = "/Login", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

#### Étape 1 — Configurer {#step-1--configure-8}

**Quels champs de sonde sont actifs sur ce module.** Les sondes de LubeLogger proviennent de `startup_probe` et
`liveness_probe`, que la configuration de l'application LubeLogger transmet au socle.
`liveness_probe` pilote les sondes de vivacité **et** de disponibilité (readiness), et le composant `HealthCheckPolicy`
du Gateway en fait de même par mise en miroir. `startup_probe_config` et `health_check_config` sont déclarés et
transmis, mais le socle ne les lit pas tant que la configuration de l'application fournit des
sondes ; par conséquent, les modifier s'applique sans modification (green) et ne change rien sur le pod. Les valeurs par défaut :

- `startup_probe` — **HTTP** `GET /Login`, délai initial de 15 s, expiration de 5 s, toutes les 10 s, 10 échecs
  autorisés (un peu moins de deux minutes). LubeLogger n'a aucune migration de premier démarrage à attendre.
- `liveness_probe` — **HTTP** `GET /Login`, délai initial de 30 s, expiration de 5 s, toutes les 30 s,
  3 échecs. `/Login` est la page de connexion publique et renvoie un code 200 littéral, ce qui correspond au besoin de la vérification de santé du Gateway ; `/` nécessite une authentification et renvoie un code 302.

Ajoutez la surveillance :

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/Login"      # public, a literal 200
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

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: httpGet /Login, initialDelaySeconds 30, timeoutSeconds 5, periodSeconds 30, failureThreshold 3
# startup:            httpGet /Login, initialDelaySeconds 15, timeoutSeconds 5, periodSeconds 10, failureThreshold 10
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /Login

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /Login   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions. *Les valeurs des sondes sont lues depuis la configuration de LubeLogger (code uniquement sur GKE) ; la règle HealthCheckPolicy mettant en miroir la sonde de vivacité, le test de disponibilité et la règle d'alerte ont été vérifiés sur `App_GKE` (Groupe 10).*

#### Pour aller plus loin {#explore-further-7}

- Remplacez `health_check_config.path` par `/nope` et lancez un apply : les sondes du pod ne changent pas — relisez-les comme décrit ci-dessus. Il s'agit du champ inerte, ainsi démontré.
- Provoquez intentionnellement une panne de la sonde de vivacité (`liveness_probe.path = "/nope"`) : LubeLogger renvoie 404, le kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` montre la hausse des redémarrages. Rétablissez la situation sans tarder.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque le point de terminaison possède un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie 3xx ou 204 maintient le kubelet satisfait, mais fait échouer la vérification de santé du Gateway (laquelle requiert un code 200 littéral). Le chemin `/` de LubeLogger renvoie 302, ne configurez donc jamais `liveness_probe.path = "/"` — le pod resterait à l'état Ready alors que le Gateway renverrait des erreurs 503.
- Un test de disponibilité prend tout son sens ici, car le pod ne se réduit jamais à zéro (`min_instance_count = 1`).

#### Rétablir {#revert-8}

```hcl
uptime_check_config = { enabled = false, path = "/Login" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'initialisation (LubeLogger n'en a aucun en propre) · ajouter un CronJob et l'exécuter à la demande · ajouter un composant `nginx` associé et l'appeler depuis l'intérieur du conteneur applicatif.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Kubernetes pour les tâches d'initialisation. LubeLogger ne nécessite aucune initialisation par défaut ; ne fournissez des jobs que pour le chargement de données personnalisées ou les tâches de migration. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et cette valeur est définie sur false par défaut ici, si bien qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en parallèle. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les init jobs s'y achèvent avant la création du Service. |
| `cron_jobs` | `[]` | Yes | Liste des CronJobs à déployer aux côtés de LubeLogger (par exemple, pour des instantanés de collecte ou des tâches de maintenance). |
| `additional_services` | `[]` | **No** | Liste de services Kubernetes supplémentaires à déployer aux côtés de LubeLogger (par exemple, des sidecars, des services d'assistance). La suppression d'une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |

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
NGINX_URL=$(kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- printenv NGINX_URL)
kubectl run lab-curl -n "$NS" --rm -it --image=curlimages/curl --restart=Never -- \
  curl -s -o /dev/null -w "%{http_code}\n" "$NGINX_URL"
# 200
```

L'image LubeLogger est une image de runtime .NET et n'est pas connue pour embarquer `curl` ; l'appel est donc effectué à partir d'un pod jetable `curlimages/curl` dans le même espace de noms.

*Vérifié sur `App_GKE`, Groupe 11 ; non réexécuté sur LubeLogger.* L'ajout de `additional_services` modifie le modèle de pod, ce qui entraîne le remplacement du pod LubeLogger ; ses données restent sur le PVC.

#### Pour aller plus loin {#explore-further-8}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- LubeLogger ne comporte **aucun job d'initialisation par défaut**, il n'y a donc rien à reformuler. Les jobs s'exécutent dans leurs propres pods et **ne peuvent pas** voir `/App/data` : le disque est un volume `ReadWriteOnce` possédé par le pod LubeLogger ; par conséquent, un job destiné à charger ou exporter des données LubeLogger doit obligatoirement passer par l'interface web de LubeLogger.
- LubeLogger ignore `NGINX_URL` ; le sibling sert uniquement à illustrer l'URL injectée.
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
| `enable_cicd_trigger` | `false` | Oui | Active le déclencheur automatisé Cloud Build pour la CI/CD (par exemple, false). |
| `github_repository_url` | `""` | Oui | URL du dépôt GitHub pour la CI/CD automatisée (par exemple, 'https://github.com/username/repo'). |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub (PAT). Requis lorsque enable_cicd_trigger est défini sur true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration du déclencheur Cloud Build pour le pipeline de CI/CD automatisé. Exemple : &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Déclencheur de build et de déploiement automatisé", substitutions = &#123; } }. |
| `enable_cloud_deploy` | `false` | **Non** | Active Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Requiert enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes du pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets associés à cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est déclaré sur ce module mais **non transféré** par `LubeLogger_GKE/main.tf`, si bien que la valeur par défaut du socle (`ALWAYS_ALLOW` : chaque image s'exécute) s'applique indépendamment de vos réglages.

#### Étape 2 — Appliquer {#step-2--apply-10}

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

*Vérifié sur `App_GKE`, Groupe 12 ; non réexécuté sur LubeLogger.*

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la politique du projet exige des attestation **et** que le cluster examine les images. Ces deux paramètres sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), puis s'appliquent à l'ensemble des pods du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

LubeLogger est déjà construit à partir d'un Dockerfile (le court wrapper présent dans la configuration de LubeLogger), un dépôt contenant ce Dockerfile suffit donc pour qu'un déclencheur le construise ; chaque build remplace le pod, et la nouvelle image accède aux données existantes sur `/App/data`. Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez à l'aide de `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez un commit (push) et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` nécessitent une approbation.

#### Pour aller plus loin {#explore-further-9}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur spécifié dans la politique, y compris lors des retours arrière.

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

> **Objectif :** Monter le partage NFS partagé, prouver que les fichiers écrits dessus persistent après le remplacement d'un pod, et comprendre pourquoi LubeLogger n'y écrit jamais lui-même.

**Vous allez :** activer NFS sur un nouveau chemin · écrire, redémarrer, lire · confirmer que les données propres de LubeLogger restent sur `/App/data` · désactiver à nouveau NFS.
**Temps :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le réplica GKE (pod) en tant que volume persistant partagé. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (ex. : '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
```

(`job_active_deadline_seconds` est déclaré sur ce module mais non transféré par `LubeLogger_GKE/main.tf`, si bien que la limite de temps (deadline) du Job par défaut du socle s'applique indépendamment de vos réglages.)

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour**. Le modèle de pod change et le StatefulSet remplace son pod (le PVC est conservé). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# LubeLogger does not write here: the share holds only your marker; its data is still on /App/data
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls -A /srv/shared; du -sh /App/data'
# NFS is not carrying Redis for LubeLogger: the wrapper hardwires enable_redis = false
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # REDIS empty
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

*Vérifié sur `App_GKE`, Groupe 13 — montage déplacé et écriture–redémarrage–lecture prouvés. Le test LubeLogger du 2026-08-12 indique que le Groupe 13 a validé ce module sans lister les éléments vérifiés.*

#### Pour aller plus loin {#explore-further-10}

- Sur les modules qui utilisent Redis, des valeurs `NFS_SERVER_IP` et `REDIS_HOST` égales signifient que le NFS joue un rôle critique (load-bearing), même si le partage est vide. LubeLogger n'en fait pas partie, un partage vide ici est donc réellement inutilisé.
- `nfs_instance_name` épingle une machine virtuelle NFS spécifique ; laissez ce champ vide pour utiliser celle fournie par Services_GCP.

#### Points de vigilance {#watch-out-for-11}

- Montez le partage là où l'application **écrit réellement**. Pour LubeLogger, il s'agit de `/App/data`, qui doit se trouver sur le disque de bloc (Lab 7) : LiteDB verrouille son fichier de base de données, et les stockages basés sur le verrouillage (SQLite, LevelDB, bbolt, LMDB, LiteDB) se comportent mal sur NFS. Le montage de NFS sur `/App/data` est de toute façon refusé au moment du plan tant que le PVC est actif.
- Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent ailleurs — seule une séquence écriture–redémarrage–lecture prouve où atterrissent les données.

#### Rétablir {#revert-11}

```hcl
enable_nfs      = false
nfs_mount_path  = "/mnt/nfs"
nfs_volume_name = "nfs-data-volume"
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket d'application, le monter dans le pod à l'aide du pilote CSI GCS Fuse, y écrire depuis le conteneur de l'application et le chiffrer avec une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec versionnage · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **No** | Buckets Cloud Storage à créer en plus du bucket de stockage LubeLogger. |
| `gcs_volumes` | `[]` | **No** | Montages de volumes GCS FUSE via le pilote CSI. Le bucket de stockage LubeLogger est ajouté automatiquement ; utilisez cette option pour des volumes supplémentaires. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés (keyring) et une clé de chiffrement de stockage KMS CMEK. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK des images de conteneurs dans Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneurs sans tag d'Artifact Registry. (ex. : true) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage. Cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : définir 7 jours laisse la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. Définissez sur 0 pour désactiver. (ex. : 30) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage. Cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : définir 7 jours laisse la politique du dépôt à la valeur de 30 jours de Services_GCP. |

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
  # mount_options REPLACES the defaults, so restate them. LubeLogger runs as root,
  # so uid/gid 0 match the process that writes; a non-root app needs its own uid.
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=0", "gid=0", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Avant d'appliquer, vérifiez l'utilisateur sous l'identité duquel le test d'écriture s'exécutera : `kubectl exec -n "$NS" "$WL" -c "$APP" -- id` doit afficher `uid=0(root)` — l'image LubeLogger ne déclare aucun `USER`, conformément au fichier README de LubeLogger_GKE. Si le résultat affiché est différent, utilisez ces valeurs numériques à la place.

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne résistent pas aux mises à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket** et ne pas se limiter à un succès dans le conteneur — la dernière commande le prouve. *Vérifié sur `App_GKE`, Groupe 14 (en tant que uid 999) ; non réexécuté sur LubeLogger.*

`storage_buckets` prend la valeur `[]` par défaut sur ce module, de sorte que la liste ci-dessus ajoute uniquement `assets` ; les propres buckets `storage` et `dpkeys` de la configuration LubeLogger sont ajoutés séparément et sont conservés. LubeLogger ne lit jamais `/srv/gcs` : **ne montez pas de bucket sur `/App/data`** — LiteDB a besoin du disque de bloc et GCS Fuse ne fournit aucun verrouillage de fichier. **Ne supprimez pas et ne renommez pas le bucket `dpkeys`** : il est monté sur `/root/.aspnet/DataProtection-Keys` sur chaque pod sans `mount_options`, ce qui ne fonctionne que parce que LubeLogger s'exécute en tant que root, et la perte de son contenu déconnecte tous les utilisateurs (ce n'est pas fatal — ils se reconnectent). |

#### Pour aller plus loin {#explore-further-11}

- Lisez le `dpkeys` monté par le module pour vous : `kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.volumes[*]}{.name}{"\t"}{.csi.volumeAttributes.bucketName}{"\n"}{end}'` montre un volume `dpkeys` adossé à `gcs-$SERVICE-dpkeys`, et aucun volume pour `gcs-$SERVICE-storage` pendant que le PVC est actif.
- Sur une image non root, la suppression des options `uid`/`gid` laisse le point de montage propriété de root et l'application obtient `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs non root. LubeLogger, s'exécutant en tant que root, ne montrerait pas cela.
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` **ne** tolère **pas** la mise à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **ainsi que son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** constater que LubeLogger n'a aucune connexion Redis à configurer et que le seul champ Redis de son formulaire n'a aucun effet.

**Vous allez :** lire l'environnement du pod pour y trouver les variables `REDIS_*` · comprendre pourquoi `redis_auth` et les champs Redis de l'annexe sont inactifs sur ce module.
**Temps :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `redis_auth` | `""` | Oui | Mot de passe d'authentification Redis. Non applicable à LubeLogger. Transmis au module socle pour des raisons de compatibilité. Définir une valeur MODIFIE également ce que le socle injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH sous forme de SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL construite par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

**Ce qui s'applique ici.** LubeLogger conserve tout dans son fichier LiteDB intégré et n'utilise aucun serveur de cache. `LubeLogger_GKE/main.tf` transmet `enable_redis = false` au socle en tant que valeur fixe, de sorte que le socle n'injecte aucun `REDIS_HOST`, `REDIS_PORT`, `REDIS_URL` ou `REDIS_AUTH`, et le NetworkPolicy (Lab 6) n'ajoute aucune règle de trafic sortant (egress) pour Redis. `redis_auth` est transmis, mais le socle ne le lit que lorsque `enable_redis` est à true, il ne change donc rien ; les champs `enable_redis`, `redis_host` et `redis_port` de l'annexe ne sont pas du tout transmis.

#### Étape 1 — Configurer {#step-1--configure-13}

Rien à configurer. Lisez plutôt l'état actuel (Étape 3).

#### Étape 2 — Appliquer {#step-2--apply-13}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'printenv | grep -c "^REDIS_"'   # 0
```

*Code uniquement sur LubeLogger. Le test du 2026-08-12 enregistre le Groupe 15 comme réussi sur ce module sans préciser ce qu'il a vérifié ; l'injection Redis du socle elle-même a été vérifiée sur `App_GKE`, Groupe 15.*

#### Points de vigilance {#watch-out-for-13}

- Définir `enable_redis = true` dans l'annexe s'applique en vert et n'injecte rien, car le wrapper le surcharge. C'es voulu : LubeLogger ne lirait de toute façon pas les variables.

#### Rétablir {#revert-13}

Rien à annuler.

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** comprendre la configuration « sans base de données » de LubeLogger et voir que les champs de base de données de son formulaire s'appliquent en vert et ne changent rien.

**Vous allez :** confirmer qu'il n'y a pas de base de données Cloud SQL, d'utilisateur, de proxy ou de job · comprendre pourquoi les gardes « sans base de données » du socle ne se déclenchent pas sur ce module · apprendre quels champs de ce groupe n'ont aucun effet sur LubeLogger.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — LubeLogger n'a pas de base de données SQL. Transmis au socle pour des raisons de compatibilité. (par ex., 32) AVERTISSEMENT : modifier ceci sur un déploiement EN COURS d'exécution rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc pas de retour arrière. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_mysql_plugins` | `false` | Oui | Activer les plugins MySQL. Non référencé — LubeLogger n'a pas de base de données SQL. (par ex., false) |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. Non référencé — LubeLogger n'a pas de base de données SQL. |
| `enable_auto_password_rotation` | `false` | Oui | Activer la rotation automatisée du mot de passe de la base de données. Non applicable — LubeLogger n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après un événement de rotation du mot de passe de la base de données. Non applicable — LubeLogger n'a pas de base de données SQL. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour exposer le mot de passe de la base de données. Non applicable — LubeLogger n'a pas de base de données SQL. |
| `db_name` | `"lubeloggerdb"` | Oui | Non référencé — LubeLogger n'a pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"lubeloggeruser"` | Oui | Non référencé — LubeLogger n'a pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** LubeLogger conserve ses données dans un fichier LiteDB intégré sur `/App/data` (Lab 7), de sorte que la configuration de LubeLogger définit `database_type = "NONE"`. Avec ce paramètre, le socle ne découvre aucune instance Cloud SQL pour l'application et ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe, aucun sidecar proxy et aucun job de base de données. Chaque champ de ce groupe n'a donc rien sur quoi agir : `db_name` et `db_user` sont transmis comme nom de base de données et utilisateur du socle, mais rien n'est créé avec eux ; `database_password_length` n'a pas de mot de passe à dimensionner ; la paire `mysql_plugins` et les alias `db_*_env_var_name` n'ont ni base de données ni connexion ; et `enable_auto_password_rotation` (avec `rotation_propagation_delay_sec`) n'est activé que lorsqu'une instance de base de données est trouvée.

**Pourquoi rien n'est refusé lors du plan.** Le socle dispose de protections au moment du plan qui rejettent
`enable_cloudsql_volume`, `enable_auto_password_rotation` et `enable_custom_sql_scripts` « lorsque
`database_type` est `NONE` ». Elles testent l'entrée `database_type` propre au socle, que ce wrapper
ne transmet pas — l'élément `database_type` de l'appendice relève de la simple documentation —, si bien que les protections voient la
valeur par défaut du socle `POSTGRES` et laissent passer. Les fonctionnalités restent désactivées plus bas, car
chacune requiert également une instance Cloud SQL découverte et qu'une recherche d'instance pour `NONE` n'en trouve aucune.
Il en résulte un apply vert qui ne modifie rien, et non une erreur de plan. `enable_backup_import` ne figure pas
parmi elles : pour un site sans base de données, elle restaure la sauvegarde des fichiers (Lab 17). *Code uniquement.*

#### Étape 1 — Configurer {#step-1--configure-14}

Facultatif — pour constater par vous-même le no-op vert :

```hcl
enable_auto_password_rotation = true     # applies, creates nothing: no instance is discovered
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. L'apply réussit ; aucun job de rotation, sujet Pub/Sub ou déclencheur Eventarc n'apparaît.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl get jobs,cronjobs -n "$NS"                                                                 # no db-* jobs
gcloud run jobs list --project="$PROJECT" --region="$REGION" --format="value(name)" | grep -c rotat   # 0
```

*La configuration « sans base de données » sur GKE a été vérifiée sur Homepage_GKE (exécution représentative du 18/11/2026) : aucun proxy, job ni base de données. Le comportement des protections décrit ci-dessus est lu dans
`App_GKE/validation.tf` et le paramètre `main.tf` du wrapper — code uniquement.*

#### Points de vigilance {#watch-out-for-14}

- **N'essayez pas de fournir une base de données à LubeLogger via ce formulaire.** LubeLogger peut utiliser un serveur
  PostgreSQL externe au lieu de LiteDB (via son propre paramètre `POSTGRES_CONNECTION`), mais ce module
  ne l'associe pas : `database_type` est fixé à `NONE` par la configuration de LubeLogger et le
  champ `database_type` du formulaire n'est pas transmis.
- `db_name`/`db_user` ont l'air pertinents mais sont inertes ici.

#### Rétablir {#revert-14}

```hcl
enable_auto_password_rotation = false
```

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** voir comment le socle sauvegarde le disque de LubeLogger sans base de données, et comment protéger `/App/data` avec un snapshot personnel.

**Vous allez :** trouver le CronJob `files-export` · définir la durée de conservation de ses archives · effectuer un snapshot du
disque `/App/data`. **Durée :** 15 min · **Coût :** un snapshot de disque (quelques centimes par Go et par mois) ·
**Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Planification Cron pour les sauvegardes automatisées (par ex. '0 2 * * *' pour une exécution quotidienne à 2 h). Laissez vide pour désactiver. |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex. 7) |
| `enable_backup_import` | `false` | **No** | Activer l'importation automatique d'une sauvegarde lors du déploiement. (par ex. false) |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"tar"` | Yes | Format du fichier de sauvegarde. (par ex. 'tar') |
| `backup_uri` | `""` | **No** | Inutilisé. L'importation lit `backup_file`, un nom de fichier présent dans le bucket des sauvegardes. |

**Ce qui s'applique ici.** LubeLogger n'a pas de base de données Cloud SQL, le socle ne crée donc pas de
CronJob `db-export`. À la place, il crée le CronJob `$SERVICE-files-export`, sur
`backup_schedule`. Chaque exécution effectue un snapshot du disque sous-jacent à `/App/data` (`data-$SERVICE-0`)
pendant que LubeLogger s'exécute, crée un disque temporaire à partir de celui-ci et lance le job `$SERVICE-files-archive`,
qui lit ce disque en lecture seule ; le job, le disque temporaire et le snapshot sont supprimés
ensuite. Le résultat est `backups/backup-<time>.tar.gz` dans `gcs-$SERVICE-backups` : chaque fichier du
disque tel qu'il était à ce moment-là (`nfs_files/`) et, pour chaque base de données SQLite, une copie ouverte et vérifiée (`sqlite_copies/`). Le fichier LiteDB n'est pas au format SQLite : il se trouve dans l'archive tel que le
snapshot l'a capturé (cohérent en cas de crash). Les buckets du site sont copiés dans le même bucket
(`files/storage/` et `files/dpkeys/`).

`backup_retention_days` est appliqué par ce job, et non par une règle de cycle de vie de bucket : une fois qu'une nouvelle archive est terminée, il supprime ses archives dans `backups/` plus anciennes que ce nombre de jours et conserve toujours les trois plus récentes. La copie des buckets dans `files/` n'est jamais purgée.

`enable_backup_import = true` restaure une telle archive dans un **nouveau** site : déployez le nouveau site avec
`deploy_application = false`, copiez l'archive (et le dossier `files/`) dans son bucket de sauvegardes,
puis effectuez une mise à jour avec `deploy_application = true`, `enable_backup_import = true` et `backup_file =
"backups/backup-<time>.tar.gz"`. Le pod bénéficie alors d'une première étape `files-import` qui s'exécute avant
que LubeLogger ne démarre, ne décompresse jamais par-dessus des fichiers existants et effectue son travail une seule fois. Ne l'activez pas pour un site
déjà en cours d'utilisation : l'étape s'arrête avec une erreur sur un disque qui contient déjà des fichiers, et le pod ne
démarre pas. Elle lit uniquement depuis le bucket de sauvegardes (`backup_source = "gcs"`) ; `backup_format` n'est pas
lu par celle-ci, et `backup_uri` est déclaré sur le formulaire de ce module mais n'est jamais transmis au socle.

*Lu dans le code du socle (le [guide App_GKE](../modules/App_GKE.md), Groupe 17, le décrit) ; non exécuté sur LubeLogger.*

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. Seul le paramètre de rétention du job de sauvegarde change ; la charge de travail n'est pas modifiée. ~2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjobs -n "$NS"                                                        # $SERVICE-files-export (no …-db-export)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

**Protection de LubeLogger.** La sauvegarde planifiée ci-dessus place déjà ce disque dans le bucket de
sauvegardes ; ce qui suit constitue une seconde copie à un moment de votre choix. L'état complet de l'application — fichier
LiteDB, documents, images et configuration propre de LubeLogger — réside sur un seul disque, vous devez donc **faire un snapshot du
disque** qui contient `/App/data` :

```bash
PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
gcloud compute snapshots create "lubelogger-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
  --source-disk-zone="$ZONE" --project="$PROJECT"
```

Un instantané d'un fichier LiteDB en cours d'exécution est cohérent en cas de crash, mais pas cohérent au niveau de l'application ; pour une copie propre, redimensionnez d'abord le StatefulSet à 0 (`kubectl scale "$WL" -n "$NS" --replicas=0`), puis remettez-le à 1 ensuite. LubeLogger dispose également de sa propre fonction de téléchargement de sauvegarde dans sa page de paramètres, ce qui génère un fichier à conserver sur votre poste de travail. *Ces deux méthodes relèvent uniquement du code / du comportement du produit, non testé ici.* Le compartiment `dpkeys` n'est pas sur le disque ; sa perte déconnecte seulement les utilisateurs.

#### Points de vigilance {#watch-out-for-15}

- Le bucket de sauvegardes est supprimé avec le déploiement, et les archives planifiées avec lui : copiez d'abord celles que vous souhaitez conserver vers un autre emplacement.
- Les instantanés ne sont **pas** supprimés avec le déploiement — supprimez-les vous-même (Tâche 6).

#### Rétablir {#revert-15}

```hcl
backup_retention_days = 7
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** comprendre que les scripts SQL personnalisés nécessitent une base de données SQL, ce que LubeLogger ne possède pas.

**Vous allez :** comprendre pourquoi cette fonctionnalité ne peut pas s'exécuter ici, et éventuellement observer son application en vert sans effet.
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. Non applicable à LubeLogger (pas de base de données SQL). (ex. : false) |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL personnalisés. Non applicable à LubeLogger. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. Non applicable à LubeLogger. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. Non applicable à LubeLogger. (ex. : false) |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. LubeLogger n'en a pas : sa base de données LiteDB
est un fichier stocké sur son propre disque et n'est pas accessible par SQL depuis un job.

#### Étape 1 — Configurer {#step-1--configure-16}

Facultatif :

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour**. Le plan n'est **pas** refusé sur ce module (le Lab 16 en explique la raison), mais le job de scripts
requiert une instance Cloud SQL découverte et n'est jamais créé. L'autorisation de lecture sur le bucket peut tout de même
être ajoutée au bucket que vous avez nommé. *Code uniquement.*

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
kubectl get jobs -n "$NS" | grep -c custom-sql                     # 0
curl -s -o /dev/null -w "%{http_code}\n" "$URL/Login"             # 200 — LubeLogger unaffected
```

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Comprendre l'équilibreur de charge mondial Gateway API à travers lequel LubeLogger est publié par défaut — son certificat `nip.io`, sa sonde de santé et son IP statique — et le déplacer vers votre propre domaine.

**Vous allez :** relire la passerelle (Gateway) déjà créée par le socle · voir sa sonde de santé refléter la sonde de vivacité (readiness) de LubeLogger · ajouter votre propre domaine · apprendre ce que fait le renommage de l'IP statique.
**Temps :** 40 min (l'émission du certificat représente la majeure partie) · **· Coût :** un équilibreur de charge d'application externe mondial et une IP statique mondiale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds GKE. Le tag 'nfsserver' est requis lorsque enable_nfs est à true. (ex. : ['allow-ingress', 'nfsserver']) Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Activer la configuration d'un domaine personnalisé via Kubernetes Gateway API avec des certificats SSL. (ex. : false) |
| `application_domains` | `[]` | **Non** | Liste des domaines personnalisés pour l'application (par ex., ['lubelogger.example.com']). |
| `reserve_static_ip` | `true` | Oui | Réserver une IP externe statique. Recommandé pour la production. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour une génération automatique. |
| `gateway_backend_stage` | `"dev"` | Oui | Étape Cloud Deploy dont le Service est ciblé par le HTTPRoute de la Gateway. Uniquement pertinent lorsque enable_cloud_deploy est à true. (ex. : 'dev') |

#### Étape 1 — Configurer {#step-1--configure-17}

La configuration de base a déjà activé la Gateway (`enable_custom_domain = true`, `application_domains = []`, `reserve_static_ip = true`), commencez donc directement par l'étape 3 pour la relire. Pour ajouter votre propre domaine :

```hcl
enable_custom_domain = true
application_domains  = ["apps.example.com"]   # your domain
reserve_static_ip    = true
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Mise à jour (Update).** Un certificat Certificate Manager pour votre domaine est ajouté à la mappe de certificats de la passerelle ; l'IP de la passerelle ne change pas. Après l'apply, créez un enregistrement `A` pour le domaine pointant vers l'IP de la passerelle (`$GW_IP`) et naviguez vers le nouvel hôte une fois que le DNS a propagé sa résolution. LubeLogger ne se voit attribuer aucun paramètre d'URL publique par ce module, il dessert donc l'hôte que vous utilisez ; connectez-vous sur l'hôte que vous prévoyez de conserver.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours

# The Gateway health check mirrors liveness_probe (not health_check_config)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /Login

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/Login"   # 200
```

Une nouvelle passerelle (Gateway) peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette fenêtre. *La passerelle, le certificat `nip.io`, les domaines personnalisés et le renommage de l'IP statique sont vérifiés sur `App_GKE` (Groupe 19) ; le chemin de requête `/Login` est lu depuis la configuration de LubeLogger (code sur GKE uniquement). Le baseline LubeLogger du 12/08/2026 a enregistré un 302 final sur la racine de l'application sans indiquer s'il est passé par la passerelle.*

#### Pour aller plus loin {#explore-further-12}

- **Confirmer l'absence de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé comme `ClusterIP`, de sorte que rien n'atteint les pods contournant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne sont pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Désactiver la passerelle** (`enable_custom_domain = false`) : la passerelle, le certificat et l'IP mondiale sont supprimés, une IP régionale `$SERVICE-lb-ip` est réservée, et le Service devient un `LoadBalancer` L4 sur HTTP en clair. Lisez la nouvelle adresse avec `kubectl get svc "$SERVICE" -n "$NS"`. Réactivez-la ensuite. *Code sur LubeLogger uniquement.*
- **Renommage d'IP statique (non sûr pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change : le socle fusionne `network_tags` en une valeur qu'aucun élément ne lit, de sorte qu'aucun nœud ni pod ne reçoit de nouveau tag.

#### Points de vigilance {#watch-out-for-16}

- Activer ou désactiver la Gateway modifie l'adresse publique : activée, l'IP du LB régional est libérée ; désactivée, une nouvelle IP régionale est réservée. Mettez à jour les enregistrements DNS et les favoris en conséquence.
- LubeLogger construit ses liens à partir de la requête, et ce module ne définit aucune variable d'URL publique pour lui, donc un changement d'hôte ne nécessite rien du côté de LubeLogger. Les sessions sont délimitées par un cookie lié à l'hôte, vous devez donc vous reconnecter sur un nouvel hôte.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également l'adresse mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []          # back to the nip.io host
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Si vous avez renommé l'IP statique, le retour arrière (rollback) réadresse à nouveau la passerelle (nouvelle IP, nouvel hôte `nip.io`, nouveau certificat) — relisez `HOST` et `URL` (Tâche 1, étape 4). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la passerelle · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la passerelle active (la valeur par défaut du socle, `enable_custom_domain = true`) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes au moment du plan (plan-time guards) s'activent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Activer l'Identity-Aware Proxy (IAP) pour l'authentification via la Gateway Kubernetes. Nécessite que enable_custom_domain ou enable_cdn soit à true. (ex. : false) |
| `iap_authorized_users` | `[]` | Oui | Liste des adresses e-mail d'utilisateurs autorisés à accéder via IAP (ex. : ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes Google autorisés à accéder via IAP (ex. : ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour IAP. Requis lorsque enable_iap est à true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret du client OAuth pour IAP. Requis lorsque enable_iap est à true. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (APIs et services → Écran de consentement OAuth) : configurez-le (type *Internal* (Interne) si votre projet se trouve dans une organisation, sinon *External* (Externe)), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (APIs et services → Identifiants → Créer des identifiants → ID client OAuth), type **Web application** (Application Web). Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
3. Copiez l'ID client et le secret.

#### Étape 2 — Configurer {#step-2--configure}

```hcl
enable_custom_domain    = true                       # Gateway with HTTPS (the default)
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
```

`iap_support_email` est déclaré sur ce module (annexe) mais n'est pas transmis, il est donc omis ici. Essayez d'abord **sans** l'identifiant/secret client : le plan échoue avec l'erreur *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — et une vérification associée refuse une liste d'autorisations vide. Renseignez-les ensuite et faites une **Mise à jour (Update)**. ~5–10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/Login` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous arrivez sur la propre page de connexion de LubeLogger — IAP est une deuxième barrière, et non un remplacement des comptes LubeLogger. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé d'IAP. *Les gardes au moment du plan ont été vérifiés sur `App_GKE` (Groupe 20) et la redirection 302 vers la connexion Google sur `Odoo_GKE` (Groupe 20) ; non réexécuté sur LubeLogger.*

#### Pour aller plus loin {#explore-further-13}

- Essayez `enable_cdn = true` avec l'IAP activée : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés ensemble.)

#### Points de vigilance {#watch-out-for-17}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée lors du plan plutôt que de bloquer tout le monde.
- La propre API de LubeLogger et tous les liens partagés se trouvent également derrière IAP ; les appelants sans identité Google figurant sur la liste se voient refuser l'accès.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau 200. Supprimez le client OAuth dans la console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor sur la Gateway déjà présente dans le socle · trouver la politique associée au service backend de la Gateway · voir les sondes d'attaque SQLi/XSS passer de 200 à 403 · activer le CDN hors bande.
**Temps :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une politique de sécurité Cloud Armor au backend de l'Ingress GKE. Nécessite que enable_custom_domain soit défini sur true ou que service_type soit défini sur 'LoadBalancer'. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR d'administration autorisées pour un accès privilégié (ex. : ['203.0.113.0/24']). |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Oui | Activer Cloud CDN via GCPBackendPolicy (ex. : false). |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Mise à jour** (avertissement : `enable_cloud_armor` ne peut pas être modifié sans redéployer). La politique est créée et associée au backend de la Gateway existant ; l'adresse ne change pas. ~10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-19}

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/Login"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
# (the probes use "/", which LubeLogger itself answers with a 302 — a 302 means the WAF let it through)
```

*Vérifié sur `Odoo_GKE`, Groupe 21 — 403 XSS/SQLi après ~7 min ; non réexécuté sur LubeLogger.*

Les règles OWASP peuvent également bloquer des requêtes légitimes dont les champs de formulaire ressemblent à du code ou à du SQL (une note contenant des guillemets et `OR`, par exemple). Si l'enregistrement d'une entrée commence à renvoyer 403, lisez le journal des requêtes de l'équilibreur de charge pour identifier la règle qui s'est déclenchée.

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-14}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/Login"; done | sort | uniq -c`) — une fois que la règle basée sur le taux se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-18}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor ne protège que la Gateway. Une IP L4 externe restante sur le Service (section *Pour aller plus loin* du Lab 19) n'est pas protégée.
- La mise en cache CDN en amont de LubeLogger peut servir la réponse d'un utilisateur à un autre si une réponse peut être mise en cache ; laissez le CDN désactivé à moins d'avoir vérifié les en-têtes de cache.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La politique est dissociée et supprimée. La Gateway reste, car `enable_custom_domain` est toujours `true`.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume de Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Activer l'application des périmètres VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la politique Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Activer les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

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

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # a pod start reads secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

*Vérifié sur `App_GKE`, Groupe 22 ; non réexécuté sur LubeLogger.*

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-15}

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

2. **Scale** — pour LubeLogger, ne le faites pas : gardez `min_instance_count = max_instance_count = 1`, car chaque réplica supplémentaire est un LubeLogger distinct et vide sur son propre disque (Lab 4). Sur d'autres modules, vous modifieriez `min_instance_count` / `max_instance_count` et cliqueriez sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail (workload spec) et le HPA, de sorte que le dimensionnement est un changement de configuration et non un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le apply suivant). Le HPA ne descend jamais en dessous de 1 réplica, donc `min_instance_count = 0` ne met pas l'application en veille (parking) ; pour libérer de la capacité dans le cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; l'image wrapper est re-buildée avec Cloud Build et le StatefulSet remplace son pod (courte interruption ; les données restent sur `/App/data` et la nouvelle version les ouvre sur place). Faites d'abord un snapshot du disque (Lab 17). La valeur par défaut de `application_version = "latest"` correspond à la version testée `v1.7.5`, un rebuild ne récupère donc pas un LubeLogger plus récent ; pour effectuer une mise à niveau, définissez le tag exact de la version plus récente.

4. **Redémarrez les pods** pour prendre en compte les secrets renouvelés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"     # none of LubeLogger's own
   kubectl get jobs,cronjobs -n "$NS"                       # your own jobs, and the files-export CronJob
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Vérifiez ce qui utilise le disque** avant qu'il ne soit plein (les reçus et photos importés s'accumulent
   sous `documents` et `images`) :

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'df -h /App/data; du -sh /App/data/* 2>/dev/null'
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # ASP.NET Core startup and request log
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="lubelogger"` pour l'application uniquement, ou `severity>=ERROR` en cas d'échec.

2. **Surveillance** — avec `support_users` configuré (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et consultez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (tests de disponibilité, Lab 10). La page **Kubernetes Engine → Workloads** indique l'utilisation du processeur et de la mémoire ainsi que le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la Gateway active (labs 19 à 21), **Network services → Load balancing** affiche le taux de requête, la latence et l'état des serveurs backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lors des tests du socle App_GKE groupe par groupe sur un projet en direct, et ceux propres à LubeLogger.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes considéraient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* (Le cluster '…' a été découvert… mais son état n'a pas pu être lu) et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde** (probe kill), et non un manque de mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un 200 littéral au niveau du pod (tâche 2, étape 3).
- **Gateway 503 alors que le pod est Ready :** testez `/Login` au niveau du pod (`kubectl port-forward`, Tâche 2). La sonde de santé (health check) de la Gateway nécessite un code 200 littéral ; si quelqu'un a défini `liveness_probe.path = "/"`, la redirection 302 passe par le kubelet mais échoue au niveau de la Gateway.
- **Vos véhicules ont disparu et seul `siteadmin` avec le mot de passe de Secret Manager fonctionne :** le pod a démarré avec un `/App/data` vide — le PVC a été désactivé, redirigé ou remplacé (Lab 7). Vérifiez `kubectl get pvc -n "$NS"` et le chemin de montage avant toute autre chose.
- **Tout le monde est déconnecté après un redémarrage :** le montage du compartiment (bucket) `dpkeys` est absent ou a été vidé, ce qui a amené ASP.NET Core à générer de nouvelles clés de signature de cookies. Vérifiez `gcloud storage ls "gs://gcs-$SERVICE-dpkeys/"` et les volumes du pod (Lab 14). Les données ne sont pas affectées.
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` renvoie `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement en arrière-plan.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (lab 8 ; augmentez le quota ou utilisez des suffixes binaires pour la mémoire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La Gateway renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la Gateway nécessite un `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas instructif ; fiez-vous à la réponse HTTP passant par l'équilibreur de charge.
- **Un paramètre a été "applied" mais rien n'a changé :** consultez la section *Attention à* (Watch out for) du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un module socle), et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur "Missing Resource Identity After Update" :** un bug du fournisseur. Relancez **Update** sans modification ; lors des tests, la deuxième exécution a fonctionné dans les deux cas.
- **La construction ou la mise en miroir de l'image a échoué :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / de permission provenant de l'application :** le pod s'exécute en tant que compte de service Kubernetes (SA) lié par Workload Identity à `gke-sa-<PREFIX>` ; un secret que vous ajoutez (Lab 5) ou un compartiment que vous montez (Lab 14) doit accorder l'accès à ce SA (le module le fait pour les secrets et les compartiments qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy` / `gcloud storage buckets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » le déploiement). Cela supprime tout ce que le module a créé : la charge de travail (workload) et l'espace de noms Kubernetes (ainsi que le disque `/App/data`), les secrets Secret Manager, les compartiments GCS, les jobs Kubernetes, la Gateway et les adresses IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP**
(le VPC, le cluster GKE, le serveur NFS, le registre) sont gérées séparément et ne
sont pas supprimées ici.

**Ce que laissent les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Jobs manuels (`lab-cron-manual`) | Supprimé avec l'espace de noms ; supprimez plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 17 | Snapshots de disque que vous avez pris de `/App/data` | `gcloud compute snapshots list --filter="name~lubelogger-lab"`, puis `gcloud compute snapshots delete` |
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

### Remarques spécifiques à LubeLogger pour les Tâches 3 à 6 {#lubelogger-specific-notes-for-tasks-36}

- **`/App/data` est le déploiement.** Le fichier LiteDB, les documents et images importés, ainsi que
  les paramètres propres à LubeLogger résident tous sur le PVC `data-$SERVICE-0`. Ne désactivez jamais le PVC et ne modifiez jamais
  son chemin de montage sur un LubeLogger en cours d'exécution (Lab 7), et faites-en un snapshot avant les mises à niveau (Lab 17).
- **Un seul secret.** Secret Manager détient le premier mot de passe administrateur ; modifiez-le dans LubeLogger.
  Le seul autre matériel de clés réside dans les clés de protection des données ASP.NET Core situées dans le compartiment `dpkeys` ; les perdre déconnecte
  tout le monde mais ne fait perdre aucune donnée.
- **Un seul réplica.** Chaque réplica de StatefulSet aurait son propre disque et son propre fichier LiteDB,
  et rien dans le module n'empêche `max_instance_count > 1` (Lab 4).
- **Chemin de santé.** `/Login` est public et renvoie 200 ; `/` redirige (302). Utilisez `/Login` pour les sondes
  et les tests de disponibilité (uptime checks).
- **Suppression (Tear-down).** La suppression du déploiement supprime l'espace de noms — et le disque `/App/data` avec
  lui — ainsi que les compartiments (`force_destroy`). Faites d'abord un snapshot du disque si vous souhaitez conserver quelque chose.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **No** | La description du module. (par exemple, "LubeLogger GKE : Déployer le backend open-source LubeLogger sur GKE Autopilot.") |
| `module_documentation` | voir `variables.tf` | **Non** | L'URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Spécifie les noms des modules dont dépend ce module, dans l'ordre où ils doivent être déployés. (par ex., ["Services_GCP"]) |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | `75` | **No** | Spécifie le coût du module. (par exemple, 50) |
| `require_credit_purchases` | `false` | **Non** | Définir sur true pour exiger l'achat de crédits afin de déployer ce module. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Définir sur true pour que le module soit disponible pour tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Le compte de service utilisé par Terraform pour créer des ressources dans le projet de destination. (par ex., "rad-module-creator@PROJECT_ID.iam.gserviceaccount.com") |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `application_description` | `"LubeLogger on GKE Autopilot"` | Yes | Brève description de l'objectif de l'application. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image_source` | `"custom"` | Yes | Détermine la source de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement une URI d'image existante, ou 'custom' pour builder l'image à partir du code source. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image` | `""` | Yes | URI de l'image. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_port` | `8080` | Yes | Port TCP sur lequel le conteneur LubeLogger écoute. Pour LubeLogger, il s'agit toujours de 8080 (défini via LubeLogger_Common) ; cette variable n'est pas transmise à App_GKE et n'a aucun effet. |
| `container_resources` | voir `variables.tf` | Yes | Limites de CPU/mémoire pour le conteneur LubeLogger. Lorsqu'elles sont définies, elles remplacent cpu_limit et memory_limit. Exemple : &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du service Kubernetes. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration du build. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin de montage du socket Cloud SQL Auth Proxy. Non référencé — LubeLogger n'a pas de base de données Cloud SQL. |
| `iap_support_email` | `""` | Oui | E-mail de support pour l'écran de consentement OAuth IAP. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour une découverte automatique. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_multi_cluster_service` | `false` | Oui | Active les services multi-clusters (MCS) pour l'application. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_cpu_requests` | `""` | Oui | Quota total de requêtes CPU pour l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_cpu_limits` | `""` | Oui | Quota total de limites CPU pour l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_memory_requests` | `""` | Oui | Quota total de requêtes mémoire pour l'espace de noms (par ex., '4Gi'). Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_memory_limits` | `""` | Oui | Quota total de limites mémoire pour l'espace de noms (par ex., '8Gi'). Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_max_services` | `""` | Oui | Nombre maximal de Services dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PVC dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `database_type` | `"NONE"` | **No** | Moteur de base de données Cloud SQL. Non référencé — LubeLogger n'a pas de base de données SQL ; database_type est fixé à NONE par LubeLogger_Common. |
| `sql_instance_name` | `""` | **No** | Nom d'une instance Cloud SQL existante. Non référencé — LubeLogger n'a pas de base de données SQL. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Nom de base pour l'instance Cloud SQL intégrée (inline). Non référencé — LubeLogger n'a pas de base de données SQL. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré (inline). Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `application_database_name` | `"lubeloggerdb"` | Yes | Nom de la base de données pour Cloud SQL. Non référencé — LubeLogger n'a pas de base de données SQL. REMARQUE : cette valeur ne donne PAS son nom à la base de données. Les deux modules socles (Foundations) déduisent le nom réel de la base de données à partir du seul NOM DU SERVICE (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"lubeloggeruser"` | Yes | Utilisateur de base de données pour Cloud SQL. Non référencé — LubeLogger n'a pas de base de données SQL. REMARQUE : cette valeur ne donne PAS son nom à l'utilisateur de la base de données. Les deux modules socles (Foundations) déduisent l'utilisateur réel à partir du seul NOM DU SERVICE (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `enable_postgres_extensions` | `false` | Yes | Activer les extensions PostgreSQL. Non référencé — LubeLogger n'a pas de base de données SQL. |
| `postgres_extensions` | `[]` | Yes | Extensions PostgreSQL à installer. Non référencé — LubeLogger n'a pas de base de données SQL. |
| `enable_topology_spread` | `false` | Oui | Ajoute des Kubernetes TopologySpreadConstraints. Non référencé — la définition de cette variable n'a aucun effet. |
| `topology_spread_strict` | `false` | Oui | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition de topologie. Non référencé — la définition de cette variable n'a aucun effet. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_file` | `"backup.tar"` | Yes | Chemin de la sauvegarde de fichiers à restaurer, dans le bucket de sauvegardes de ce déploiement (par exemple `backups/backup-<time>.tar.gz`). Lu uniquement lorsque `enable_backup_import` est à true (Lab 17). |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire des scripts d'initialisation. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_redis` | `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Nécessite un hôte : `redis_host`, ou NFS (vérification au moment du plan). Définissez `false` pour les applications qui n'utilisent pas Redis. |
| `redis_host` | `""` | Oui | Hôte Redis ; vide = l'IP du serveur NFS (Redis est hébergé conjointement sur la VM NFS de Services_GCP). |
| `redis_port` | `"6379"` | Oui | Port ; validé en tant que nombre au moment du plan. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Identité de l'application | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionner le pod LubeLogger, comprendre pourquoi il doit rester à un seul réplica et découvrir quels paramètres de runtime ne prennent effet qu'à la création |
| Lab 5 — Variables d'environnement et secrets | Injectez une configuration en clair et des secrets Secret Manager dans le pod, et observez les valeurs ayant l'apparence d'identifiants être automatiquement déplacées vers un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Verrouiller l'espace de noms avec une NetworkPolicy, vérifier que LubeLogger continue de desservir via la Gateway et ajuster les délais d'arrêt et de déploiement |
| Lab 7 — StatefulSet / PVC | Examiner le StatefulSet et le disque `/App/data` déjà présents dans le socle de base, et **prouver** que les données de LubeLogger survit au remplacement d'un pod |
| Lab 8 — Resource Quota | Activer le ResourceQuota de l'espace de noms et constater que ses limites correspondent aux valeurs par défaut du socle, car les tailles de quotas ne sont pas transmises |
| Lab 9 — Reliability | Comprendre pourquoi un LubeLogger à réplica unique ne dispose d'aucun PodDisruptionBudget et pourquoi les paramètres de répartition par zone n'ont aucun effet ici |
| Lab 10 — Observabilité | Ajustez les sondes de démarrage, de vivacité et de disponibilité (readiness) (qui pilotent également la sonde de santé de la Gateway), et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Monter le partage NFS partagé, prouver que les fichiers survivent à un redémarrage et comprendre pourquoi LubeLogger n'écrit jamais à cet endroit |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire depuis le conteneur applicatif et le chiffrer avec CMEK |
| Lab 15 — Redis Cache | Constatez que LubeLogger n'utilise aucun Redis et que le champ Redis de son formulaire n'a aucun effet |
| Lab 16 — Database Backend | Comprendre la configuration « sans base de données » de LubeLogger et voir que les champs de base de données s'affichent en vert et ne modifient rien |
| Lab 17 — Backup & Maintenance | Découvrir comment la sauvegarde planifiée des fichiers couvre ce site sans base de données, et apprendre à protéger également `/App/data` à l'aide d'un instantané de disque personnel |
| Lab 18 — Custom SQL Scripts | Comprendre pourquoi les scripts SQL personnalisés ne peuvent pas s'exécuter sur LubeLogger, qui ne possède aucune base de données SQL |
| Lab 19 — Access & Networking | Revoir l'équilibreur de charge Gateway API par l'intermédiaire duquel LubeLogger est publié par défaut, son certificat `nip.io` et son test de disponibilité, puis ajouter votre propre domaine |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google en amont de l'application avec IAP |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
