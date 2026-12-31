---
title: "Loki sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Loki sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---
<!-- translated-from: docs/labs/Loki_GKE.md @ ce7fdd13 sha256:924566776dde -->

# Loki sur GKE Autopilot — Guide de lab {#loki-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Loki_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** parcours principal (tâches 1 à 2) environ 40 à 50 minutes, dont une grande partie passée à attendre le build de l'image et le premier déploiement ; chaque lab de fonctionnalité prend 10 à 40 minutes, plus jusqu'à une heure pour un certificat dans les labs qui activent la Gateway (5, 19 et 21) ; chaque lab de bout en bout prend environ 8 heures.

Grafana Loki est un système d'agrégation de logs : des agents tels que Promtail, Grafana Alloy ou Fluent Bit y **poussent** (*push*) des lignes de log via HTTP, et Grafana (ou `curl`) les **interroge** avec LogQL. Loki **ne possède pas d'interface utilisateur propre** — vous le vérifiez en poussant une ligne et en la relisant. Le module **Loki on GKE Autopilot** exécute Loki en **mode monolithique** (tous les composants Loki dans un seul processus). Il construit une image de wrapper légère avec Cloud Build (`FROM grafana/loki:<version>`, où la valeur par défaut `latest` est épinglée à `3.6.12` ; le wrapper ajoute un fichier `busybox` statique et un script de démarrage qui écrit le nom du bucket dans la configuration de Loki) et l'exécute en tant que **Deployment** Kubernetes sur le cluster GKE Autopilot partagé : **exactement un** pod (1 vCPU / 512 Mo) desservant HTTP sur le port **3100** en tant qu'UID **10001**. Les blocs de logs et l'index TSDB sont écrits dans un bucket de module `gcs-<service>-storage` via le client Google Cloud Storage natif de Loki (le module accorde au compte `gke-sa-…` du locataire `roles/storage.objectAdmin` sur ce bucket) ; tout le reste que Loki conserve localement — l'index actif, son cache, le répertoire de travail du compactor, le répertoire des règles et le journal d'écriture préalable (*write-ahead log*) de l'ingester — réside sous `/loki` sur le disque **éphémère** du pod, à moins de lui fournir un disque persistant (Lab 7). La rétention est de 30 jours (`720h`), appliquée par le compactor. Le pod est accessible via un équilibreur de charge **interne** : une adresse au sein du VPC, sans adresse publique, de Gateway ou de certificat.

**Lisez ceci avant de déployer :** la configuration de Loki définit `auth_enabled: false`, et le module n'intègre aucune authentification devant l'adresse interne. **Quiconque se trouve dans le VPC et atteint cette adresse peut pousser des lignes de log dans votre Loki et interroger n'importe quelle ligne qu'il contient.** Internet ne peut pas l'atteindre, et la formule refuse une adresse publique sans une authentification Google (IAP) en amont. La tâche 2 vous montre comment vérifier cela, et les labs 5, 6, 19 et 21 présentent les choix qui s'offrent à vous.

Il s'agit d'un wrapper léger : les éléments spécifiques à Loki (le Dockerfile du wrapper et le script de démarrage, la configuration de Loki, le port 3100, le chemin de sonde `/ready`, le bucket de stockage, `database_type = "NONE"` et le réplica unique codé en dur) proviennent de la configuration de l'application Loki partagée ; tout le reste — réseau, jobs, sécurité et surveillance — provient du socle App_GKE.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur LogQL ou la création de tableaux de bord. C'est un ensemble de labs en un : tout le monde déploie et vérifie un socle, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 à 2).** Déployer une base avec les valeurs par défaut et la vérifier en poussant une ligne de log et en l'interrogeant. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Sur ce module, les groupes ne sont **pas** dans l'ordre habituel : les paramètres de variables d'environnement sont dans le Groupe 6, l'IAP est dans le Groupe 5, le calendrier de sauvegarde est dans le Groupe 7 et les paramètres SQL personnalisés sont dans le Groupe 9. Ces labs les traitent donc là où le formulaire les affiche. Les groupes 18 et 20 n'ont aucun paramètre et donc aucun lab. Après le socle, les labs sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observation, dépannage, suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Loki avec les valeurs par défaut, pousser une ligne de log et l'interroger, et retrouver chaque ressource créée | 30–40 min | Socle | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des libellés d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générés | 15 min | Non (alerte/tableau de bord uniquement) | Aucun |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, épingler la version de Loki et comprendre quels champs d'identité sont immuables | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le pod Loki, comprendre pourquoi il ne peut jamais évoluer au-delà d'un seul réplica, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création | 25 min | Oui (pod plus grand) | Aucun |
| [Lab 5](#lab-5--identity-aware-proxy-group-5) | 5 | Attribuer à Loki une adresse publique derrière une authentification Google (Gateway et IAP, activés conjointement) — et voir pourquoi cela bloque les expéditeurs de logs | 30 min + certificat | Oui (équilibreur de charge global + IP) | **Écran de consentement OAuth + client OAuth** |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Transmettre la configuration de Loki via des variables d'environnement et des secrets, constater que Loki est privé sur le VPC, le restreindre au cluster et isoler son espace de noms avec une NetworkPolicy | 35 min | Non | Aucun |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Fournir à Loki un disque persistant à l'emplacement `/loki` afin que son journal d'écriture préalable et son index survivent au remplacement d'un pod, et le **prouver** avec une séquence push-delete pod-query | 35 min | Oui (disque de 10 Go) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec un ResourceQuota dimensionné pour que les mises à jour progressives fonctionnent toujours | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Observer l'effet d'un PodDisruptionBudget sur un Loki à réplica unique et constater le refus de la fonctionnalité SQL personnalisée par manque de base de données | 15 min | Non | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de Loki (sur ce module, `startup_probe_config` / `health_check_config` sont actives), ajouter une alerte personnalisée et comprendre pourquoi un Loki privé ne dispose pas de test de disponibilité | 25 min | Non | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob qui pousse vers Loki selon un calendrier, et un service frère que l'application atteint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi l'état propre de Loki ne doit pas y résider | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Trouver les blocs de logs de Loki dans son bucket de stockage, ajouter un deuxième bucket monté avec GCS Fuse, et chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Découvrir précisément quelles variables Redis le module injecte et pourquoi Loki maintient Redis désactivé | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Comprendre la configuration « sans base de données » de Loki et les vérifications au moment de la planification qui en garantissent la cohérence | 10 min | Non | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Examiner l'action de la sauvegarde de fichiers sur Loki, comprendre pourquoi l'importation ne s'adresse pas à un site en cours d'exécution et où résident les données réelles et la rétention de Loki | 10 min | Non | Aucun |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Activer l'équilibreur de charge Gateway API (uniquement conjointement avec IAP), inspecter son certificat HTTPS `nip.io` sans configuration, le basculer vers votre propre domaine et contrôler son IP statique | 40 min | Oui (équilibreur de charge global + IP) | **Client OAuth (Lab 5)** ; domaine personnel optionnel (enregistrement DNS) |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un pare-feu applicatif (WAF) Cloud Armor et une limite de débit (uniquement conjointement avec IAP), et constater qu'il filtre les requêtes sans déterminer qui est autorisé à pousser vers Loki | 35 min + certificat | Oui (règle Armor, LB) | **Client OAuth (Lab 5)** |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit du projet ; étudier un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer Loki depuis la plateforme RAD, y envoyer une ligne de journal, l'interroger et localiser toutes les ressources qu'il provisionne dans le cluster et le projet.
- Expliquer où Loki conserve ses données (morceaux de journaux et index dans un bucket GCS ; journal des transactions (*write-ahead log*) et index actif sur le disque local) et pourquoi il s'exécute avec exactement un réplica.
- Décider de la manière d'accéder à Loki — à l'intérieur du VPC (par défaut), à l'intérieur du cluster uniquement, ou depuis l'extérieur via une authentification Google — étant donné qu'il ne dispose pas de sa propre authentification.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en consultant la charge de travail, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépannner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` terminés.
- Les permissions IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Secret Manager, Cloud Storage et Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — est modifié ultérieurement à l'aide de **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` sur votre poste de travail (toutes les vérifications utilisent l'API HTTP de Loki). Grafana est optionnel.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="loki"               # application_name (Group 3) — change if you chose another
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
export BUCKET="gcs-${SERVICE}-storage"     # Loki's chunk and index store
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  Bucket=$BUCKET"
```

Deux petites fonctions shell permettent d'envoyer une ligne de test et de la relire ; chaque étape de vérification ci-dessous les utilise :

```bash
loki_push() {   # loki_push <base-url> <text>
  curl -s -o /dev/null -w "push %{http_code}\n" -X POST "$1/loki/api/v1/push" \
    -H "Content-Type: application/json" \
    --data-raw "{\"streams\":[{\"stream\":{\"job\":\"lab\"},\"values\":[[\"$(date +%s)000000000\",\"$2\"]]}]}"
}
loki_find() {   # loki_find <base-url> <text>   (searches the last hour)
  curl -s -G "$1/loki/api/v1/query_range" --data-urlencode 'query={job="lab"}' | grep -o "$2" | head -1
}
```

Exécutez à nouveau le bloc de noms dérivés après la tâche 1, une fois que l'espace de noms existe. Deux variables supplémentaires sont définies dans la tâche 1 : `ILB` (l'adresse interne de Loki) et `URL` (votre propre `kubectl port-forward` vers Loki, utilisé par tous les labs ci-dessous). Une troisième, `HOST`, n'existe que dans les labs qui activent la passerelle (5, 19 et 21).

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis validez. La plateforme recalcule le plan (*re-plans*) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Modifiable à chaud (*Update-safe*) ou non.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées propres au module. Un champ marqué comme modifiable à chaud peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce repère affiche un avertissement avant sa modification, car le changement peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non marqués sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (*bring-your-own project*).
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** en affichant un message d'erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis effectuez un **Revert** (ou conservez les modifications si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'un changement.
- **Vérifiez en lisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou un cycle écriture-redémarrage-lecture pour le stockage. Lorsque le socle App_GKE a été testé groupe par groupe, plusieurs paramètres se sont appliqués avec succès sans rien modifier (ils sont signalés dans la section *Points de vigilance* de chaque lab). Un apply réussi ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

Le socle de base (*baseline*) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc traité ici plutôt que dans un lab dédié.

Ce que les valeurs par défaut vous apportent : un pod Loki (1 vCPU / 512 Mo) dans un Deployment avec la stratégie `RollingUpdate`, un HPA fixé à 1 réplica (minimum 1, maximum 1 — le maximum est codé en dur par le module), et un PodDisruptionBudget uniquement si le maximum est supérieur à 1 (ce n'est pas le cas, il n'y en a donc pas) ; un Service de type `LoadBalancer` avec une adresse **interne** (`service_annotations` définit `networking.gke.io/load-balancer-type = "Internal"`) ; le bucket `gcs-<service>-storage` contenant les morceaux et l'index de Loki, avec un octroi `objectAdmin` pour le compte de service `gke-sa-…` du tenant ; et `gcs-<service>-backups`, que le socle crée toujours. Il n'y a **aucune** passerelle (*Gateway*), **aucun** certificat ni adresse IP réservée (`enable_custom_domain = false`, `reserve_static_ip = false`), **aucune** base de données Cloud SQL, **aucun** utilisateur ni proxy sidecar, **aucun** Redis, **aucun** montage NFS, **aucun** disque persistant, **aucun** job d'initialisation, **aucun** CronJob d'export de base de données et **aucun** secret Secret Manager propre à Loki.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Loki (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Configurez `project_id` et laissez tout le reste par défaut. Si un Loki s'exécute déjà sur le même tenant dans ce projet, définissez `application_name` (Groupe 3) sur une autre valeur, telle que `loki-lab`, et mettez à jour `APP` dans vos variables shell en conséquence. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis compile l'image Loki avec Cloud Build, crée l'espace de noms, le compte de service Kubernetes lié au compte de service Google `gke-sa-…` du tenant, les deux buckets et l'octroi de stockage, le Deployment et l'équilibreur de charge interne. Il n'y a aucun job de base de données à attendre. Un premier déploiement prend environ **20 à 35 minutes**, la majeure partie de ce temps étant consacrée à la compilation de l'image.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique un succès, réexécutez le bloc de variables shell de la section **Prerequisites** afin que `NS`, `SERVICE`, `PREFIX` et `BUCKET` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à trouver un Deployment `$SERVICE` avec un pod prêt (*Ready*), un HPA avec `MINPODS 1` et `MAXPODS 1`, **aucun** PDB, **aucun** Job, le CronJob `$SERVICE-files-export` (sauvegarde des fichiers, Lab 7 ; lu depuis le code), un Service `$SERVICE` de type `LoadBalancer` et **aucun** objet Gateway (la seconde commande ne renvoie rien).

4. Trouvez l'adresse et ouvrez votre propre accès. Le Service dispose d'une adresse à l'intérieur du VPC ; les **Outputs** du déploiement l'affichent sous la forme `api_url` (le premier apply peut encore afficher le nom interne au cluster, car Google attribue l'adresse un peu plus tard) :

   ```bash
   export ILB=$(kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
   echo "http://$ILB"                                 # a private address, e.g. 10.x.x.x
   ```

   Votre ordinateur portable et Cloud Shell se trouvent à l'extérieur du VPC et ne peuvent pas ouvrir cette adresse. Utilisez plutôt un transfert de port (*port-forward*) via le cluster. Dans un **second terminal**, exécutez le bloc de variables shell de la section **Prerequisites**, puis laissez cette commande s'exécuter :

   ```bash
   # kubectl stops when the pod is replaced; the loop starts it again
   while true; do kubectl port-forward -n "$NS" svc/"$SERVICE" 3100:80; sleep 2; done
   ```

   Dans le premier terminal :

   ```bash
   export URL="http://localhost:3100"
   ```

   De nombreux labs remplacent le pod. Si une commande utilisant `$URL` échoue juste après, patientez quelques secondes et réessayez.


Paramètres du groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (ex. 'us-central1'). |
| `project_id` | *(requis)* | **Non** | ID du projet GCP où les ressources sont déployées (ex. 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant du tenant utilisé pour nommer les ressources. Partagé par tous les modules déployés sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (ex. prod, dev, t1) — la limite est fixée par la contrainte de 30 caractères maximum de GCP pour les ID de compte de service. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Health.** Loki répond sur `GET /ready` avec `200` et le corps `ready` une fois que ses composants ont
   démarré ; les sondes de démarrage, de vivacité et de disponibilité (readiness) l'interrogent toutes sur le port 3100. Vérifiez-le via le port-forward de la tâche 1, étape 4 :

   ```bash
   curl -s -w " %{http_code}\n" "$URL/ready"                          # ready 200
   ```

2. **Prouvez que cela fonctionne : envoyez une ligne et relisez-la.** Loki n'a pas d'interface graphique ni de connexion ; son API est le
   produit. En utilisant les fonctions de **Prérequis** :

   ```bash
   loki_push "$URL" "hello-from-lab-$(date +%s)"     # push 204
   sleep 5
   loki_find "$URL" "hello-from-lab"                 # hello-from-lab-<timestamp>
   ```

   `204` lors de l'envoi et votre texte dans le résultat de la requête constituent toute la vérification. *Vérifié sur
   Loki_GKE dans l'enregistrement du 16-09-2026 (envoi 204, `query_range` a renvoyé le canary à l'identique).*

   Pour parcourir les journaux, ajoutez Loki comme source de données dans un Grafana que vous exécutez (sans authentification). Un Grafana situé
   dans le même VPC et la même région utilise `http://$ILB`, un autre dans le même cluster
   `http://$SERVICE.$NS.svc.cluster.local` et un autre sur votre poste de travail `$URL`. Grafana ne fait pas partie
   de ce module.

3. **Vérifiez qui d'autre peut faire cela.** Vous ne vous êtes pas authentifié à l'étape 2 : la configuration de Loki définit
   `auth_enabled: false`, de sorte qu'il accepte chaque requête en tant que client unique intégré. Ce qui le protège,
   c'est l'endroit d'où il peut être joint. Confirmez que l'adresse est interne et ne vous répond pas
   directement :

   ```bash
   kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.metadata.annotations.networking\.gke\.io/load-balancer-type}{"\n"}'   # Internal
   curl -s -m 5 "http://$ILB/ready" || echo "not reachable from here"      # you are outside the VPC
   ```

   À l'intérieur du VPC, **quiconque atteint l'adresse peut envoyer des requêtes et les exécuter**, y compris lire tous les secrets enregistrés par vos applications. Décidez dès maintenant de ce dont vous avez besoin, et appliquez-le avant d'expédier de vrais logs :

   | Si vos sources de log et Grafana sont… | Faites ceci |
   |---|---|
   | dans le même cluster GKE | utilisez l'adresse intra-cluster `http://$SERVICE.$NS.svc.cluster.local` ; définissez `service_type = "ClusterIP"` (Lab 6) si rien d'autre dans le VPC n'a besoin de Loki |
   | ailleurs dans le même VPC et la même région (VM, Cloud Run avec sortie VPC) | conservez la valeur par défaut et utilisez `http://$ILB` |
   | en dehors du VPC | pour les utilisateurs dans un navigateur, activez la passerelle avec IAP (Lab 5) ; les expéditeurs de logs ordinaires ne peuvent pas franchir cette connexion, connectez donc leur réseau au VPC (par exemple avec un VPN) ou placez votre propre proxy d'authentification devant Loki |

   *À lire dans le code du module (`auth_enabled: false` de Loki, l'annotation de Service par défaut et les
   vérifications au moment du plan) ; les options du tableau sont couvertes dans les labs mentionnés.*

4. **Voyez ce que le socle a provisionné.** L'image Loki n'a pas de shell utilisable pour `kubectl exec`
   (l'enregistrement du 16-09-2026 a vu `sh: executable file not found in $PATH`), lisez donc tout depuis la
   spécification du pod, les logs et les ressources cloud :

   ```bash
   # Workload, autoscaler, update strategy
   kubectl get deploy,hpa,pdb -n "$NS"
   kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # RollingUpdate

   # One container, its user and its probes
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'
   kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{" "}{.spec.template.spec.containers[0].startupProbe.httpGet.path}{"\n"}'   # /ready /ready

   # The bucket Loki was told to use, and the buckets that exist
   kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].env[?(@.name=="LOKI_GCS_BUCKET")].value}{"\n"}'
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud storage buckets get-iam-policy "gs://$BUCKET" --format="table(bindings.role,bindings.members)" | grep objectAdmin

   # After a few minutes of running, Loki has written to the bucket
   gcloud storage ls "gs://$BUCKET/"

   # Loki's own log: the index shipper and table manager work in the background
   kubectl logs -n "$NS" "$WL" --tail=40
   ```

   Attendu : un conteneur ; chemins de sonde `/ready` et `/ready` ; `LOKI_GCS_BUCKET` égal à
   `gcs-$SERVICE-storage`, qui existe aux côtés de `gcs-$SERVICE-backups` ; le compte `gke-sa-…`
   détenant `roles/storage.objectAdmin` sur le bucket de stockage ; des objets qui y apparaissent une fois que Loki
   effectue un flush ; et aucun secret d'application. *La correspondance du bucket et le chargement de l'index en arrière-plan
   (`uploading tables` dans les logs) ont été enregistrés le 16-09-2026 ; la structure "sans base de données" (sans
   proxy, sans jobs) a été vérifiée sur Homepage_GKE (exécution représentative du 18-11-2026).*


---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des étiquettes d'imputation des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un Deployment et un bucket **déjà existants**.
**Temps :** 15 min · **Coût :** aucun au-delà des objets d'alerte/tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels l'accès au projet et aux alertes de surveillance doit être accordé. |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. (ex. &#123; environment = "dev", team = "platform" }) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update** (Mettre à jour). Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les étiquettes soient **mises à jour sur place** sur l'espace de noms, le Deployment, les objets de compte de service et les buckets. Rien n'est remplacé. ~5 minutes.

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

Attendu : les deux étiquettes présentes sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `… - GKE Dashboard (…)` pour ce service. Google envoie un e-mail de vérification aux nouvelles adresses de notification. *Vérifié sur `App_GKE`, Groupe 2 ; non réexécuté sur Loki.*

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/ready" >/dev/null; done`) pour voir bouger les panneaux de CPU et de réseau.

#### Points de vigilance {#watch-out-for}

- Les étiquettes doivent être des clés/valeurs en minuscules (règles des étiquettes GCP). Une étiquette invalide fait échouer l'apply sur la première ressource GCP qui la rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 5 sur ce module), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

La rétrogradation supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils apparaissent · comprendre pourquoi `application_name` est fixe · voir ce que fait `application_version` sur un build personnalisé.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** Le `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"loki"` | **Non** | Identifiant interne de l'application. (ex. 'loki', 'loki-analytics') |
| `application_display_name` | `"Loki"` | Oui | Nom lisible par l'homme pour l'application. (ex. 'Loki', 'Loki Analytics') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (ex. 'Loki on GKE') |
| `application_version` | `"latest"` | Oui | Version de Loki à compiler. `latest` (la valeur par défaut) est épinglée par le module à Loki **3.6.12** ; toute autre valeur est utilisée comme tag d'image `grafana/loki` (par exemple `3.6.12`). L'ancien texte du formulaire demande un "tag préfixé par postgresql" — cela appartient à un autre produit et ne s'applique pas à Loki. |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Loki (lab)"                    # shows up in the dashboard title
application_description  = "Loki lab deployment"           # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update** (Mettre à jour). Seul le tableau de bord est mis à jour sur place ; aucun changement de charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Loki (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Vérifié sur `App_GKE`, Groupe 3 ; non réexécuté sur Loki.*

#### Pour aller plus loin {#explore-further-1}

- **Montée de version :** définissez `application_version` sur une autre version de Loki provenant de sa [liste des versions](https://github.com/grafana/loki/releases), écrite sans le `v` (comme `3.6.12`). Surveillez **Cloud Build → History** pour un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, une image recompilée sous un tag réutilisé est donc toujours tirée (pulled).

#### Points de vigilance {#watch-out-for-1}

- Une montée de version recompile l'image — elle teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- Le socle utilise la stratégie **RollingUpdate**, de sorte qu'un déploiement de version exécute brièvement deux pods Loki (le Lab 6 explique pourquoi `Recreate` convient mieux à Loki).
- `latest` n'est **pas** un tag mobile ici : le module le transforme en Loki `3.6.12`. Pour effectuer une mise à niveau, définissez la version exacte que vous souhaitez.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Loki"
application_description  = "Loki log aggregation system on GKE Autopilot"
application_version      = "latest"     # only if you bumped it; triggers another build
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner le pod Loki, comprendre pourquoi il ne monte jamais à plus d'un réplica et découvrir quels paramètres d'exécution ne prennent effet qu'au moment de la création de la charge de travail.

**Vous allez :** augmenter la limite de mémoire et voir le pod être remplacé · essayer d'augmenter le plafond de réplicas et constater qu'il est bloqué à 1 · voir le plan refuser un proxy Cloud SQL pour un module sans base de données.
**Durée :** 25 min · **Coût :** le pod plus volumineux est facturé selon sa taille jusqu'à ce que vous reveniez en arrière · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure sous-jacente. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active le dimensionnement automatique vertical des pods (VPA). Recommandé pour les clusters GKE Autopilot afin de réduire les coûts. |
| `container_image_source` | `"custom"` | **Non** | Détermine l'origine de l'image de conteneur. Utilisez 'custom' (par défaut) pour builder une image wrapper via Cloud Build, ou 'prebuilt' pour déployer directement l'image officielle de Loki. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods. Définit le champ minReplicas du HPA (par ex., 1, 2). |
| `max_instance_count` | `1` | **Non** | Nombre maximal de réplicas de pods. **Fixé à 1 par ce module** : le compacteur de Loki (rétention et suppression) devant être une instance unique, la configuration de l'application Loki force en dur le maximum à 1 et ignore cette valeur pour l'autoscaler. (La définir au-dessus de 1 pousse tout de même le socle à créer un PodDisruptionBudget — voir le lab 9.) |
| `container_image` | `""` | Oui | URI de l'image déployée sur GKE (par ex., 'us-docker.pkg.dev/cloudrun/container/hello'). |
| `container_port` | `3100` | Oui | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. Loki utilise le port 3100 par défaut. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire pour le conteneur Loki. Exemple : &#123; cpu_limit = "1000m", memory_limit = "512Mi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pendant laquelle l'équilibreur de charge de la Gateway attend la réponse d'un pod backend. Sans effet sans Gateway, donc aucun sur le niveau de base. Plage valide : 0 à 3600 (par ex., 300). |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' pour HTTP/1.1 ou 'h2c' pour HTTP/2. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration du build. Dockerfile/Context pour les builds personnalisés. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur depuis son registre source vers Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux du registre. |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE pour des connexions sécurisées par socket Unix vers Cloud SQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté (par ex., '/cloudsql'). |
| `service_annotations` | `{ "networking.gke.io/load-balancer-type" = "Internal" }` | Oui | Annotations sur le Service Kubernetes. La valeur par défaut attribue à l'équilibreur de charge une adresse située uniquement dans le VPC. Conservez cette entrée lorsque vous ajoutez la vôtre : sans elle, le plan refuse `service_type = "LoadBalancer"`. |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués à la ressource Service Kubernetes. |
| `workload_type` | `"Deployment"` | **Non** | Contrôleur de charge de travail Kubernetes : `Deployment` (par défaut pour Loki — état local sur disque éphémère) ou `StatefulSet` (requis pour le disque persistant à l'emplacement `/loki` dans le lab 7). Non update-safe : sa modification remplace la charge de travail. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
container_resources = {
  cpu_limit    = "1000m"
  memory_limit = "1Gi"          # Loki's query and ingest memory grows with volume
  cpu_request  = "500m"
  mem_request  = "1Gi"          # mem_request — a misspelt key is silently dropped
}
max_instance_count = 3          # try it: the autoscaler stays at 1
timeout_seconds    = 300        # used only with a Gateway (Labs 5, 19, 21): long LogQL queries need time
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 1  MAXPODS 1
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl get pdb -n "$NS"                                              # a PDB appears (see Lab 9)
```

Attendu : `MAXPODS` reste à **1** — la configuration de l'application Loki force le maximum en dur, la valeur du formulaire n'atteint donc jamais l'autoscaler. Les colonnes de ressources affichent les tailles que vous avez définies (`1` CPU / limites à `1Gi`, requêtes `500m` / `1Gi` ; Autopilot peut arrondir une taille à la hausse selon les valeurs autorisées) : le pod est remplacé par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`).* *Le maximum codé en dur est consigné dans le registre Loki du 16/09/2026.*

#### Pour aller plus loin {#explore-further-2}

- **Prouver une protection du plan :** définissez `enable_cloudsql_volume = true`. Le plan échoue, car `database_type` vaut `"NONE"` et qu'aucune instance n'est accessible par un proxy.
- **Image précompilée :** `container_image_source = "prebuilt"` ignore le build du wrapper — mais c'est le wrapper qui écrit le nom du bucket dans la configuration de Loki. Une image `grafana/loki` standard démarrerait donc avec la propre configuration par défaut de Loki et **n'utiliserait pas** le bucket du module. Conservez `custom`. *Code uniquement.*

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` ne s'appliquent qu'**au moment de la création** sur une charge de travail en cours d'exécution : apply vert, aucun diff, aucun changement.
- Un paramètre `max_instance_count` supérieur à 1 ne change rien pour l'autoscaler mais **crée** un PodDisruptionBudget susceptible de bloquer les vidages de nœuds (lab 9). Laissez-le à 1.
- `min_instance_count = 0` ne met pas Loki en veille : l'autoscaler ne descend jamais en dessous de 1.

#### Rétablir {#revert-2}

```hcl
container_resources = { cpu_limit = "1000m", memory_limit = "512Mi" }
max_instance_count  = 1
timeout_seconds     = 300
```

---

### Lab 5 — Identity-Aware Proxy (Groupe 5) {#lab-5--identity-aware-proxy-group-5}

> **Objectif :** attribuer à Loki une adresse publique nécessitant une connexion Google, restreinte à des utilisateurs ou groupes nommés, et comprendre l'impact sur les expéditeurs de logs qui y publient.

**Sur ce module, l'IAP correspond au groupe 5**, et non au groupe 20 comme sur la plupart des modules GKE.

**Vous allez :** créer un client OAuth · voir le plan refuser une Gateway sans IAP · activer simultanément la Gateway et l'IAP lors d'une seule mise à jour · observer la redirection d'une requête anonyme vers la page de connexion Google et la réussite d'une session de navigateur autorisée.
**Durée :** 30 min, plus 10 à 60 min pour le certificat · **Coût :** un équilibreur de charge d'application externe mondial et une IP statique mondiale · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; `enable_cdn = false`. Le niveau de base ne comporte pas de Gateway ; ce lab l'active. Vous pouvez lire ce lab sans configuration externe — les vérifications du plan à l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active l'Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à Loki. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés à accéder via l'IAP. S'applique uniquement lorsque enable_iap est à true (par ex., ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Google Groups autorisés à accéder via l'IAP. S'applique uniquement lorsque enable_iap est à true (par ex., ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth 2.0 pour l'IAP. Requis lorsque enable_iap est à true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth 2.0 pour l'IAP. Requis lorsque enable_iap est à true. |
| `iap_support_email` | `""` | Oui | Non affiché dans le formulaire et inutile : ce paramètre n'a aucun effet. L'e-mail du support appartient à l'écran de consentement configuré à l'étape 1. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs et services → Écran de consentement OAuth** : configurez-le (type *Interne* si votre projet appartient à une organisation, sinon *Externe*), avec votre e-mail de support.
2. **APIs et services → Identifiants → Créer des identifiants → ID client OAuth**, type **Application Web**. Créez-le, puis modifiez-le pour ajouter l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant le nouvel ID client).
3. Copiez l'ID client et le secret.

#### Étape 2 — Configurer {#step-2--configure}

```hcl
enable_custom_domain    = true                       # Group 19 field: Gateway with HTTPS
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
```

La Gateway et l'IAP doivent être activés **lors de la même mise à jour** ; c'est la seule façon de doter Loki d'une adresse publique. Testez d'abord les refus :

- `enable_custom_domain = true` sans `enable_iap` : le plan échoue avec le message *"Loki has no authentication of its own: a public Gateway (enable_custom_domain/enable_cdn/enable_cloud_armor) … Set enable_iap = true, or keep the default internal LoadBalancer with no Gateway."*
- `enable_iap = true` sans l'ID client ou le secret : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. …"*
- `enable_iap = true` sans utilisateur ni groupe : le plan échoue, car personne ne pourrait se connecter.

Renseignez ensuite tous les champs et effectuez une mise à jour (**Update**, attention : `enable_custom_domain` n'est pas update-safe). Environ 10 minutes, puis jusqu'à une heure pour le certificat. L'adresse interne `$ILB` disparaît : avec la Gateway active, le Service est créé sous le type `ClusterIP`. Votre redirection de port (`$URL`) continue de fonctionner.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"

GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.state)"             # wait for ACTIVE
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/ready` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous voyez s'afficher `ready`. Un utilisateur absent de la liste voit une page de refus d'accès de l'IAP. *Vérifié sur `App_GKE`, groupe 20 (les vérifications au moment du plan et la redirection ; le parcours du navigateur est [EXT]) ; non retesté sur Loki.*

Essayez maintenant d'envoyer des logs depuis la tâche 2 vers l'adresse publique :

```bash
loki_push "https://$HOST" "after-iap"   # not 204 — IAP redirects or refuses the unauthenticated request
loki_push "$URL" "after-iap"            # push 204 — the port-forward does not pass through the Gateway
```

**C'est là que le bât blesse.** L'IAP laisse passer un utilisateur dans un navigateur. Un expéditeur de logs (Promtail, Grafana Alloy, Fluent Bit) ou une source de données Grafana devrait présenter un jeton d'identité signé par Google pour un principal figurant sur la liste d'autorisations à chaque requête, ce que ces clients ne font pas avec leur configuration ordinaire. Ils ne peuvent donc pas acheminer les données via la Gateway. Les agents qui utilisaient l'adresse interne cessent également d'envoyer des données, cette adresse n'étant plus disponible ; seuls les appelants situés à l'intérieur du cluster parviennent encore à joindre Loki, à l'adresse `http://$SERVICE.$NS.svc.cluster.local`. N'utilisez la configuration de ce lab sur Loki que si chaque appelant extérieur au cluster est en mesure d'envoyer un tel jeton ; conservez sinon l'adresse interne par défaut (tâche 2, étape 3).
*Le comportement de l'expéditeur n'est pas testé ici.*

#### Pour aller plus loin {#explore-further-3}

- Essayez d'activer `enable_cdn = true` alors que l'IAP est actif : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-3}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est active, un service `LoadBalancer` est créé sous la forme `ClusterIP`, il n'y a donc pas de seconde adresse (voir l'exploration du lab 19), mais les pods du même cluster accèdent toujours au Service sans authentification ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les associez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, ce qui expose également d'autres applications protégées par l'IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de bloquer l'accès à tout le monde.

#### Rétablir {#revert-3}

```hcl
enable_custom_domain    = false     # together with IAP: the plan refuses a Gateway without it
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
```

La Gateway, son certificat et l'IP globale sont supprimés, et le Service récupère une adresse interne, généralement une nouvelle : exécutez à nouveau la tâche 1, étape 4 pour actualiser `ILB`, puis la vérification des annotations de la tâche 2, étape 3 (qui doit indiquer `Internal`). Supprimez le client OAuth dans la console si vous n'en avez plus l'utilité.

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** transmettre la configuration de Loki via des variables d'environnement et des secrets, vérifier que Loki est privé sur le VPC, le restreindre au cluster et isoler son espace de noms avec une NetworkPolicy.

**Vous allez :** ajouter une variable d'environnement simple et une secrète, puis les lire depuis la spec du pod · basculer le rollout vers `Recreate` · inspecter le LoadBalancer interne, puis restreindre Loki au cluster avec `ClusterIP` · activer la segmentation réseau.
**Durée :** 35 min · **Coût :** aucun · **Prérequis / configuration externe :** un secret Secret Manager que vous créez (étape 1). Multi-Cluster Services et le service mesh sont optionnels et ne sont pas utilisés ici.

**Dans ce module, les paramètres des variables d'environnement et des secrets se trouvent dans le groupe 6**, en même temps que les paramètres du cluster, et non dans le groupe 5 comme sur la plupart des modules GKE.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en clair injectées dans le pod au moment de l'exécution. À utiliser pour les configurations de Loki non sensibles (par ex., &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secret Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Oui | Temps en secondes à attendre après la création d'un secret avant de continuer. Plage valide : 0–300. (par ex., 30) |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE Autopilot cible. Laissez vide pour découvrir automatiquement un cluster géré par Services_GCP. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes dans lequel la charge de travail Loki est déployée. Laissez vide pour générer automatiquement à partir de application_name et tenant_id. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes. (par ex., 'ClusterIP', 'NodePort', 'LoadBalancer') Avec la valeur par défaut `service_annotations` (groupe 4), l'équilibreur de charge est interne au VPC. |
| `session_affinity` | `"None"` | Oui | Affinité de session du Service Kubernetes. Utilisez 'None' pour le sans état ou 'ClientIP' pour épingler les requêtes au même pod. |
| `enable_multi_cluster_service` | `false` | Oui | Enregistre le service auprès de GKE Multi Cluster Services pour le routage inter-cluster. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Injecte des proxys sidecar Anthos Service Mesh (Istio) dans le pod. |
| `termination_grace_period_seconds` | `30` | Oui | Secondes pendant lesquelles Kubernetes attend que le pod se termine avant de le forcer (kill). (par ex., 30) |
| `deployment_timeout` | `1800` | Oui | Secondes maximales à attendre pour que le déploiement GKE atteigne un état sain avant de signaler un échec. (par ex., 600) |
| `network_tags` | `[]` | Oui | Balises (tags) réseau GCE. Le socle les calcule mais ne les applique jamais aux nœuds ou aux pods, cela ne change donc rien. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des balises de ses machines. |
| `enable_network_segmentation` | `false` | **Non** | Applique les règles Kubernetes NetworkPolicy pour restreindre le trafic de pod à pod au sein de l'espace de noms. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (deux pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien pod avant de démarrer le nouveau). Laissez null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon — donc RollingUpdate pour Loki. **Transmis au socle** — l'ancien texte du formulaire indiquait qu'il n'était pas référencé ; ce n'est plus vrai. |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez un secret à injecter :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Première mise à jour — variables, secrets et stratégie de mise à jour :

```hcl
environment_variables = {
  LAB_GROUP     = "6"
  LAB_API_TOKEN = "not-really-secret"     # name ends in _TOKEN -> moved into a Kubernetes Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"          # env var name -> Secret Manager secret name
}
deployment_strategy              = "Recreate"   # never two Loki pods at once
termination_grace_period_seconds = 60           # time to flush in-memory chunks on shutdown
```

Loki ignore les variables `LAB_*` ; elles indiquent uniquement la livraison. L'image Loki lit ses paramètres à partir du fichier de configuration fourni par le module, et non à partir des variables d'environnement. Ce groupe est donc principalement utile pour les valeurs qu'une configuration personnalisée référencerait. *Non testé avec une configuration Loki personnalisée.*

#### Étape 2 — Appliquer {#step-2--apply-3}

**Mise à jour**. Un Secret Kubernetes est synchronisé depuis Secret Manager et le pod est remplacé — avec `Recreate`, l'ancien Loki s'arrête avant que le nouveau ne démarre, ce qui fait échouer les envois (pushes) pendant une minute ou deux.
~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
# Names and sources, from the pod spec (this image has no shell for printenv)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep LAB_
# LAB_GROUP      6
# LAB_API_TOKEN  <PREFIX>-explicit-secrets      (moved out of the plain env)
# LAB_API_KEY    <a synced Kubernetes Secret>
kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'          # Recreate
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'   # 60
```

*Vérifié sur `App_GKE`, groupe 5 (transmission des variables et des secrets) ; non réexécuté sur Loki.* *Le renvoi `deployment_strategy` est lu depuis `Loki_GKE/main.tf` ; code uniquement.*

**Pourquoi `Recreate` pour Loki.** Loki conserve son anneau en mémoire (`kvstore: inmemory`) et exécute le compacteur en interne (in-process) ; le module fixe précisément un réplica, car deux compacteurs ne doivent pas s'exécuter en même temps. Un `RollingUpdate` démarre le nouveau pod avant que l'ancien ne s'arrête. Par conséquent, pendant le chevauchement, deux processus Loki écrivent dans le même bucket. Les deux enregistrements ci-dessus ont mis à jour Loki sans dommage visible, mais n'ont pas cherché à en provoquer ; `Recreate` élimine la question au prix d'une courte interruption d'ingestion.
*Non mesuré.*

**Loki est déjà privé sur le VPC.** Les valeurs par défaut demandent à GKE un équilibreur de charge de transit interne (internal passthrough load balancer) ; il n'y a rien à modifier :

```hcl
service_type        = "LoadBalancer"                                             # the default
service_annotations = { "networking.gke.io/load-balancer-type" = "Internal" }    # the default (Group 4 field)
```

```bash
kubectl get svc "$SERVICE" -n "$NS"     # TYPE LoadBalancer, EXTERNAL-IP a 10.x / RFC 1918 address
export ILB=$(kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
```

Depuis une machine virtuelle (VM) ou un service Cloud Run disposant d'une sortie VPC (egress) sur le même réseau et dans la même région, `http://$ILB/ready` répond et les fonctions d'envoi/interrogation (push/query) fonctionnent avec `http://$ILB`. Rien sur Internet ne peut l'atteindre. La définition de `service_annotations = {}` est refusée lors de la phase de plan (plan time).
**`service_annotations` s'applique uniquement à la création** sur un Service existant. Si le Service en direct ne comporte pas l'annotation (vérifiez avec la commande de la tâche 2, étape 3), supprimez le Service (`kubectl delete svc "$SERVICE" -n "$NS"`) et appliquez à nouveau pour qu'il soit recréé avec celle-ci. *Code uniquement pour Loki ; le modèle internal-LoadBalancer est la correction de plateforme documentée pour un producteur GKE desservant des consommateurs Cloud Run.*

Deuxième mise à jour — **restreindre Loki au cluster**, pour le cas où chaque expéditeur (shipper) et Grafana s'y exécutent :

```hcl
service_type = "ClusterIP"
```

```bash
kubectl get svc "$SERVICE" -n "$NS"     # TYPE ClusterIP, EXTERNAL-IP <none>
loki_push "$URL" "lab6-clusterip"       # push 204: the port-forward does not need the load balancer
```

Les appelants du cluster utilisent `http://$SERVICE.$NS.svc.cluster.local` ; l'adresse interne a disparu.
*Code uniquement.*

Troisième mise à jour — **segmentation réseau** (conservez `service_type = "ClusterIP"` de la deuxième mise à jour) :

```hcl
enable_network_segmentation = true
```

```bash
kubectl get networkpolicy -n "$NS"
kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- \
  curl -m 5 -s -o /dev/null -w '%{http_code}\n' "http://${SERVICE}.${NS}.svc.cluster.local/ready"   # times out
```

La politique autorise le trafic à l'intérieur de l'espace de noms, depuis les plages d'équilibreurs de charge et de vérifications de santé (health checks) de Google, ainsi que le DNS. Avec `service_type = "LoadBalancer"`, elle permet également à n'importe quelle adresse IP d'atteindre le port 3100, afin que les appelants situés ailleurs dans le VPC continuent de fonctionner ; l'adresse interne y reste la limite.
**Avec `ClusterIP`, elle bloque les expéditeurs de logs exécutés dans d'autres espaces de noms du même cluster** — exactement les agents qu'un Loki à l'échelle du cluster est censé desservir — de sorte que sur Loki, vous laisseriez normalement cette option désactivée ou vous l'extendriez vous-même. La sortie (egress) de Loki vers Cloud Storage doit également continuer de fonctionner ; effectuez un envoi et une requête une fois l'apply terminé. *Vérifié sur `Odoo_GKE`, groupe 6 (forme de la politique) ; non réexécuté sur Loki.*

#### Points de vigilance {#watch-out-for-4}

- Modifier `service_type` (ou activer la passerelle (Gateway), lab 5) modifie l'adresse vers laquelle tout le monde envoie des données. Mettez à jour chaque expéditeur (shipper) et source de données Grafana.
- `protect_sensitive_environment_variables` déplace toute variable simple dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN` ou `KEY` dans un Secret Kubernetes, ce qui explique pourquoi `LAB_API_TOKEN` a été déplacé.
- `secret_rotation_period` programme uniquement des notifications ; il ne fait aucune rotation.
- `network_tags` est calculé par le socle mais n'est jamais appliqué à quoi que ce soit.

#### Rétablir {#revert-4}

```hcl
environment_variables            = {}
secret_environment_variables     = {}
deployment_strategy              = null
termination_grace_period_seconds = 30
service_type                     = "LoadBalancer"   # internal again; the address may be new: re-run Task 1, step 4
enable_network_segmentation      = false
```

Supprimez le secret que vous avez créé : `gcloud secrets delete lab-gke-api-key --project="$PROJECT"`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** donner à Loki un disque persistant à `/loki` afin que le journal des transactions (write-ahead log) et l'index actif survivent au remplacement d'un pod, et le **prouver** avec push → suppression de pod → requête.

**Vous allez :** passer à un StatefulSet avec un disque de 10 Gio à `/loki`, appartenant au groupe 10001 · envoyer une ligne, supprimer le pod et réinterroger la ligne · observer le rôle des deux champs de sauvegarde de ce groupe sur un module sans base de données.
**Durée :** 35 min · **Coût :** un disque persistant de 10 Gio · **Prérequis / configuration externe :** aucun.

**Sur ce module, le calendrier de sauvegarde et la rétention se trouvent dans le groupe 7.**

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Modifiable sans recréer | Rôle |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Planification Cron de la sauvegarde. Loki n'ayant pas de base de données, il n'y a pas de CronJob d'export de base de données ; le socle crée à la place le CronJob `<service>-files-export` pour ses fichiers (voir « Les deux champs de sauvegarde » ci-dessous). Vide : pas de CronJob. |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives : une fois qu'une nouvelle archive est terminée, il supprime les plus anciennes et conserve les trois plus récentes. Il ne s'agit pas d'une règle de cycle de vie de bucket. Sur la configuration de base (sans disque), il n'y a pas d'archive et rien à supprimer ; avec le disque de ce lab, cela s'applique aux archives du disque. La rétention propre des logs de Loki est le paramètre de 30 jours `retention_period` dans sa configuration. |
| `stateful_pvc_enabled` | `null` | **Non** | Attribue un disque persistant au pod (un PVC de type block, et non gcsfuse) — nécessite `workload_type = "StatefulSet"` (groupe 4). Sur Loki, le disque doit être monté sur `/loki`, là où résident le journal des transactions, l'index actif, le compactor et les règles. (L'ancien texte du formulaire décrit un « cache SQLite éphémère » et `/var/cache/loki` ; aucun des deux n'existe dans Loki.) |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true (par ex., '20Gi'). |
| `stateful_pvc_mount_path` | `"/loki"` | **Non** | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC par pod est monté. Pour Loki, il doit s'agir de /loki, son path_prefix configuré : l'index tsdb, le cache d'index, le répertoire de travail du compactor et les répertoires du ruler y résident tous. Les chunks de logs proprement dits vont vers GCS via le stockage d'objets natif de Loki, ce volume contient donc l'état de fonctionnement plutôt que la copie principale. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet (par ex., 'standard-rwo', 'premium-rwo'). |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) aux côtés du StatefulSet. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés, mis à jour et supprimés dans le StatefulSet (par ex., 'OrderedReady' ou 'Parallel'). |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet ('RollingUpdate' ou 'OnDelete'). |
| `stateful_fs_group` | `10001` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet, afin que le PVC soit accessible en écriture par l'utilisateur non-root du conteneur. Loki s'exécute avec l'uid/gid 10001 ; laisser cette valeur à 0 (non définie) empêche Loki de démarrer lorsque le PVC est monté sur son répertoire de données. |

Sans ce lab, tout ce qui se trouve sous `/loki` réside sur le disque éphémère du pod. Les chunks que Loki a
déjà vidés (flushed) vers le bucket survivent au remplacement d'un pod ; les lignes encore détenues par
l'ingester (en mémoire, protégées uniquement par le journal des transactions sous `/loki`) n'y survivent pas.

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
workload_type              = "StatefulSet"   # Group 4 field — required, the plan refuses a PVC on a Deployment
stateful_pvc_enabled       = true
stateful_pvc_size          = "10Gi"
stateful_pvc_mount_path    = "/loki"         # the default; Loki's path_prefix
stateful_pvc_storage_class = "standard-rwo"  # or "rad-hdd-rwo" (HDD) to spare SSD quota
stateful_fs_group          = 10001           # the default; Loki runs as uid/gid 10001
```

Essayez d'abord **sans** `workload_type` : le plan échoue et indique le paramètre manquants.

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour** (attention : `workload_type` et `stateful_pvc_enabled` ne sont pas modifiables sans recréer). Le
Deployment est remplacé par un StatefulSet `$SERVICE` avec le pod `$SERVICE-0` et un PVC
`data-$SERVICE-0`. Attendez-vous à une courte interruption de l'ingestion. ~8 minutes.

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                                   # $SERVICE 1/1; data-$SERVICE-0 Bound 10Gi
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{" "}{.spec.containers[0].volumeMounts[?(@.mountPath=="/loki")].name}{"\n"}'   # 10001 data

# Push, replace the pod, query
loki_push "$URL" "lab7-persist"                                # push 204
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
until curl -sf "$URL/ready" >/dev/null; do sleep 3; done       # the port-forward reconnects to the new pod
loki_find "$URL" "lab7-persist"                                # lab7-persist
kubectl get pvc -n "$NS"                                       # the same data-$SERVICE-0, re-bound
```

*Vérifié sur Loki_GKE dans l'enregistrement du 09/09/2026 : le disque à `/loki` avec chaque répertoire appartenant à 10001, `/ready` prêt, les opérations push
et query fonctionnelles, et — après la suppression du pod et la réaffectation du même disque — la requête
renvoyant toujours la ligne.* La valeur par défaut `10001` de `fsGroup` est le correctif issu de cet enregistrement : sans
elle, le disque appartient à root et Loki entre dans une boucle de plantage (crash-loop) avec `mkdir /loki/rules: permission denied`.

**Les deux champs de sauvegarde.** Avec `database_type = "NONE"`, il n'y a pas de CronJob d'export de base de données.
Un site sans base de données se voit attribuer à la place le CronJob `$SERVICE-files-export` sur `backup_schedule`.
Sur la configuration de base (sans disque), il copie le bucket `gcs-$SERVICE-storage` dans `files/storage/` de
`gcs-$SERVICE-backups` : une copie que chaque exécution met à jour et dans laquelle rien n'est jamais
supprimé, de sorte que les chunks supprimés par le compactor de Loki après 30 jours restent dans la copie. Cela
double à peu près le stockage des logs et la copie ne cesse de croître ; définissez `backup_include_buckets = false`
si vous ne le souhaitez pas. Il n'y a alors pas d'archive, et `backup_retention_days` n'a rien à
supprimer. Avec le disque de ce lab, le pod planifié effectue également un instantané du disque
(`data-$SERVICE-0`), en crée un disque temporaire, et le job `$SERVICE-files-archive` y écrit
`backups/backup-<time>.tar.gz` ; l'instantané, le disque temporaire et le job sont ensuite supprimés.
Une fois qu'une nouvelle archive est terminée, le job supprime ses propres archives de plus de
`backup_retention_days` et conserve les trois plus récentes. *Lu à partir du code du socle
(`App_GKE/files_backup.tf`, `export-files-backup.sh`) ; non exécuté sur Loki.*

#### Pour aller plus loin {#explore-further-4}

- Définissez `stateful_fs_group = 0` sur un **nouveau** StatefulSet (c'est uniquement possible à la création sur un StatefulSet existant) et observez le pod entrer dans une boucle de plantage avec `permission denied` — l'échec que l'enregistrement du 09/09/2026 a corrigé.
- Comparez `kubectl get pvc` avant et après une mise à niveau de version : le disque reste lié à `$SERVICE-0`.

#### Points de vigilance {#watch-out-for-5}

- **Conservez le point de montage à `/loki`.** Tout autre chemin vous donnera un disque sain et vide, tandis que l'état de Loki restera sur le stockage éphémère.
- `stateful_fs_group` n'est modifiable qu'à la création sur un StatefulSet.
- Ne déplacez pas `/loki` vers NFS (lab 13) ou un bucket Fuse : le journal des transactions et l'index nécessitent un véritable système de fichiers local.
- **Les PVC ne sont pas supprimés avec le StatefulSet.** Après le retour arrière, supprimez-les pour cesser de payer : `kubectl delete pvc -n "$NS" -l app="$APP"`.

#### Retour arrière {#revert-5}

```hcl
workload_type        = "Deployment"
stateful_pvc_enabled = null
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). Les lignes non encore vidées
vers le bucket sont perdues lors de ce changement ; les chunks vidés restent interrogeables.

---

### Lab 8 — Quota de ressources (groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner l'utilisation totale par l'espace de noms en matière de CPU, de mémoire et de nombre d'objets, avec un dimensionnement permettant aux déploiements normaux de tenir.

**Vous allez :** créer une ResourceQuota avec une marge de sécurité (headroom) · lire l'utilisation en direct par rapport à ce quota · constater le rejet par le plan d'une valeur mémoire exprimée sous forme d'entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Modifiable sans recréer | Rôle |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée un objet ResourceQuota Kubernetes dans l'espace de noms de l'application. |
| `quota_cpu_requests` | `""` | Oui | Requêtes CPU totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota (par ex., '4', '4000m'). |
| `quota_cpu_limits` | `""` | Oui | Limites CPU totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota (par ex., '8', '8000m'). |
| `quota_memory_requests` | `""` | Oui | Requêtes mémoire totales autorisées sur l'ensemble des pods de l'espace de noms. Doit utiliser des suffixes d'unités binaires (par ex., '4Gi', '8192Mi'). |
| `quota_memory_limits` | `""` | Oui | Limites mémoire totales autorisées sur l'ensemble des pods de l'espace de noms. Doit utiliser des suffixes d'unités binaires (par ex., '8Gi', '16384Mi'). |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
```

Le quota plafonne également l'espace de noms à 20 pods, 10 Services et 5 PVC. Ce sont les valeurs par défaut
du socle ; ce module ne comporte aucun champ pour les modifier.

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` indique que le pod Loki en cours d'exécution (il n'y a pas de sidecar proxy) se trouve bien en deçà de `Hard`. Dimensionnez le quota pour au moins l'équivalent des requêtes de **deux** pods si vous conservez la stratégie `RollingUpdate`, afin que le pod de surcapacité (surge) puisse être admis. *Vérifié sur `App_GKE`, groupe 8 ; non réexécuté sur Loki.*

#### Pour aller plus loin {#explore-further-5}

- Définissez `quota_memory_requests = "8"` : le plan échoue sur la validation de la variable avant que quoi que ce soit ne change.
- Réduisez le quota juste au-dessus de l'utilisation actuelle (par ex., `quota_cpu_requests` égal à la valeur utilisée) et effectuez une montée de version ou un `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surcapacité est refusé (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (lab 11). Dimensionnez pour le pic, pas pour l'état stable.
- Un quota qui correspond exactement à l'ensemble des pods en cours d'exécution bloque les mises à jour progressives (rolling updates).

#### Retour arrière {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** voir l'effet d'un PodDisruptionBudget sur un Loki qui doit s'exécuter avec exactement un réplica, et voir la fonctionnalité de SQL personnalisé refusée, car Loki n'a pas de base de données.

**Vous allez :** comprendre pourquoi le socle n'a pas de PDB · voir le PDB apparaître (et bloquer les drains) lorsque le plafond de réplica est relevé · soumettre la fonctionnalité de SQL personnalisé et lire l'erreur du plan.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucune.

**Sur ce module, les paramètres de SQL personnalisé se trouvent dans le Groupe 9**, aux côtés des paramètres de fiabilité.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL. Requis lorsque enable_custom_sql_scripts a la valeur true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin au sein du bucket GCS pour les scripts SQL. Requis lorsque enable_custom_sql_scripts a la valeur true. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur de base de données root. |
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget (PDB) Kubernetes qui limite le nombre de pods pouvant être indisponibles simultanément lors d'interruptions volontaires. |
| `pdb_min_available` | `"1"` | Oui | Nombre ou pourcentage minimal de pods qui doivent rester disponibles lors d'interruptions volontaires (par ex., '1', '50%'). |
| `enable_topology_spread` | `false` | Oui | Ajoute des contraintes TopologySpreadConstraints Kubernetes pour répartir les pods de manière homogène entre les zones de nœuds GKE. |
| `topology_spread_strict` | `false` | Oui | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition topologique. Lorsque défini sur true, les pods sont rejetés si la contrainte de répartition ne peut pas être satisfaite. |

#### Étape 1 — Configurer {#step-1--configure-6}

Première mise à jour :

```hcl
enable_pod_disruption_budget = true    # the default
max_instance_count           = 2       # Group 4 field — only to show its effect on the PDB
enable_topology_spread       = true
topology_spread_strict       = false
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update** (Mise à jour). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb -n "$NS"                 # $PREFIX-pdb  MIN AVAILABLE 1  ALLOWED DISRUPTIONS 0
kubectl get hpa "$SERVICE" -n "$NS"      # still MAXPODS 1
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
```

Le socle ne comporte **aucun** PDB : le socle l'ignore lorsque `max_instance_count` vaut 1, car un budget "un sur un" bloquerait chaque drain de nœud. Faire passer la valeur du formulaire à 2 réintroduit le PDB — mais Loki continue de n'exécuter qu'un seul pod (le maximum est codé en dur dans la configuration de Loki, Lab 4). Par conséquent, le budget autorise **zéro** interruption et un drain de nœud ou une mise à niveau GKE attend qu'un Loki se libère. *Lu à partir de `App_GKE/pdb.tf` et `Loki_Common` ; code uniquement.* La répartition topologique est enregistrée sur la spécification du pod et n'a rien à répartir avec un seul pod. *Vérifié sur `App_GKE`, Groupe 9 — contraintes de répartition ; non réexécuté sur Loki.*

Seconde mise à jour — SQL personnalisé :

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

Le plan échoue : *"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not "NONE")."* Rien n'est modifié ; `custom_sql_scripts_use_root` est lu uniquement par ce job. *Vérifié sur Homepage_GKE (exécution représentative du 18-11-2026), la référence pour la configuration « sans base de données » sur GKE ; non réexécuté sur Loki.*

#### Points de vigilance {#watch-out-for-7}

- Conservez `max_instance_count = 1` sur Loki. Au-delà de 1, cela n'apporte rien et crée un PDB qui bloque les drains.
- Pour un seul pod Loki, un drain de nœud constitue dans tous les cas une courte interruption ; l'ingestion reprend lorsque le pod redémarre ailleurs.

#### Rétablir {#revert-7}

```hcl
max_instance_count        = 1          # removes the PDB again
enable_topology_spread    = false
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** ajuster les sondes de Loki, ajouter une règle d'alerte et comprendre pourquoi un Loki privé ne dispose pas de test de disponibilité.

**Vous allez :** modifier les minutages des sondes et les relire depuis le pod · créer une alerte CPU · demander un test de disponibilité et constater qu'il est ignoré.
**Temps :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** aucune.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | **Actif sur ce module.** Le wrapper Loki transmet cette valeur à la configuration de l'application Loki en tant que sonde de vivacité (liveness), qui pilote les sondes de vivacité **et** de disponibilité (readiness) du pod, ainsi que le test de santé de la Gateway lorsqu'une Gateway est présente. Défaut : HTTP `/ready`, délai initial 30 s, délai d'attente (timeout) 10 s, période 30 s, 3 échecs. |
| `startup_probe_config` | voir `variables.tf` | Oui | **Actif sur ce module.** Transmis à la configuration de l'application Loki en tant que sonde de démarrage (startup). Défaut : HTTP `/ready`, délai initial 30 s, délai d'attente (timeout) 10 s, période 10 s, 30 échecs (jusqu'à ~5 minutes). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (Uptime Check). Google effectue des sondes depuis Internet, de sorte que le module ne crée le test que pour un hôte public ; sur l'adresse interne par défaut, il est ignoré. Exemple : &#123; enabled = true, path = "/ready", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

**Sur Loki, `startup_probe_config` et `health_check_config` constituent les paramètres de sonde actifs.** Sur la plupart des modules GKE, ces deux champs sont ignorés et les sondes proviennent de variables distinctes `startup_probe` / `liveness_probe` ; le wrapper Loki associe à la place `startup_probe_config` à la sonde de démarrage et `health_check_config` à la sonde de vivacité (lues depuis `Loki_GKE/loki.tf`). Conservez le chemin `/ready` : il renvoie un littéral `200` avec le corps `ready`, ce qui est également nécessaire pour le test de santé d'une Gateway (Labs 5, 19 et 21).

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
startup_probe_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/ready"
  initial_delay_seconds = 15
  timeout_seconds       = 5
  period_seconds        = 10
  failure_threshold     = 30
}
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/ready"
  initial_delay_seconds = 30
  timeout_seconds       = 5
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true          # skipped on the internal address; see Step 3
  path           = "/ready"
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

**Update** (Mise à jour). La modification de sonde redémarre le pod ; la règle d'alerte est créée. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}'   # periodSeconds 20, failureThreshold 5
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].startupProbe}{"\n"}'    # initialDelaySeconds 15
gcloud monitoring uptime list-configs --project="$PROJECT" --format="table(displayName,httpCheck.path,period)"
# no <SERVICE>-uptime-check: there is no public host to probe
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" --format="value(displayName)"
```

La mise à jour passe au vert bien qu'aucun test de disponibilité n'existe : le module n'en crée un que derrière une Gateway, ou pour un équilibreur de charge doté d'une IP externe réservée ou d'un domaine (*lu à partir de `App_GKE/monitoring.tf` ; code uniquement*). *Vérifié sur `App_GKE`, Groupe 10 ; non réexécuté sur Loki.* *Le fait que le mappage du wrapper Loki rende `health_check_config` actif se lit dans le code ; le chemin de sonde `/ready` était utilisé dans les deux enregistrements Loki.*

#### Pour aller plus loin {#explore-further-6}

- Lorsque la Gateway et IAP sont activés (Lab 5), le test de disponibilité est créé, mais ses requêtes ne portent aucune authentification : elles atteignent l'IAP et non Loki, de sorte que le test n'indique rien sur la santé de Loki. Les sondes et une alerte constituent ici un meilleur signal. *Code uniquement.*
- Ne configurez pas `application_domains` (Groupe 19) sans Gateway : le test de disponibilité serait alors créé pour un hôte incapable de répondre.
- Une alerte basée sur les journaux (logs) s'associe naturellement à Loki : alertez lorsque le pod consigne des lignes `level=error` (`kubectl logs` illustre le format de journal propre à Loki).

#### Points de vigilance {#watch-out-for-8}

- Un chemin de sonde qui renvoie 3xx ou 204 maintient kubelet satisfait mais fait échouer un test de santé de Gateway (Labs 5, 19 et 21), lequel requiert un code HTTP 200 littéral. `/ready` renvoie 200 ; conservez-le.
- Une fenêtre de démarrage trop courte risque de tuer Loki pendant qu'il relit son journal d'écriture anticipée (WAL) après un redémarrage avec un disque persistant (Lab 7). La valeur par défaut autorise environ cinq minutes.
- `uptime_check_config` utilise `check_interval` et non `period`.

#### Rétablir {#revert-8}

```hcl
startup_probe_config = { enabled = true, path = "/ready" }
health_check_config  = { enabled = true, path = "/ready" }
uptime_check_config  = { enabled = false, path = "/ready" }
alert_policies       = []
```

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** exécuter des Jobs d'initialisation ordonnés, un CronJob qui pousse des données vers Loki selon un planning, et un service auxiliaire que l'application rejoint via une URL injectée.

**Vous allez :** ajouter deux Jobs d'initialisation où le second attend le premier · ajouter un CronJob qui pousse une ligne de battement de cœur (heartbeat) vers Loki via l'adresse interne au cluster · ajouter un auxiliaire nginx et lire son URL injectée depuis la spécification du pod.
**Temps :** 30 min · **Coût :** faible (un pod supplémentaire) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes à exécuter en parallèle du déploiement. **Loki n'en fournit aucun.** (L'ancien texte du formulaire mentionne un job `db-init` qui pré-crée une base de données et un utilisateur — Loki n'a pas de base de données ni de tel job.) |
| `cron_jobs` | `[]` | Oui | Tâches de cluster planifiées (par ex., '0 2 * * *'). |
| `additional_services` | `[]` | **Non** | Services GKE sidecar ou d'assistance. La suppression d'une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
initialization_jobs = [
  {                                   # Loki has no default jobs to restate
    name             = "lab-base"
    image            = "busybox:1.36"
    command          = ["sh", "-c", "echo base done"]
    needs_db         = false          # there is no database on this module
    execute_on_apply = true
  },
  {
    name             = "lab-dependent"
    image            = "busybox:1.36"
    command          = ["sh", "-c", "echo dependent done"]
    needs_db         = false
    depends_on_jobs  = ["lab-base"]
    execute_on_apply = true
  }
]
cron_jobs = [{
  name     = "lab-heartbeat"
  schedule = "*/5 * * * *"
  image    = "curlimages/curl:8.10.1"
  command  = ["sh", "-c", "curl -sf -X POST http://<SERVICE>.<NS>.svc.cluster.local/loki/api/v1/push -H 'Content-Type: application/json' --data-raw '{\"streams\":[{\"stream\":{\"job\":\"heartbeat\"},\"values\":[[\"'$(date +%s)'000000000\",\"heartbeat\"]]}]}' && echo pushed"]
}]
additional_services = [{
  name  = "nginx"
  image = "nginx:1.27-alpine"
  port  = 80
}]
```

Remplacez `<SERVICE>` et `<NS>` par vos valeurs. Le CronJob illustre un cas d'usage réel de Loki : un client interne au cluster qui pousse des données via l'adresse du Service, et non votre redirection de port (port-forward). Imbriquer du JSON dans du HCL au sein d'une commande shell est source d'erreurs — si les logs du Job n'indiquent pas `pushed`, corrigez d'abord les guillemets.
*Le corps du CronJob n'est pas testé.*

#### Étape 2 — Appliquer {#step-2--apply-8}

**Update**. Les deux Jobs s'exécutent dans l'ordre, le CronJob est créé, et le Deployment ainsi que le Service de l'auxiliaire apparaissent ; l'ajout d'un auxiliaire modifie le modèle de pod, ce qui entraîne le remplacement du pod de Loki. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
kubectl get jobs -n "$NS"                                     # lab-base, lab-dependent  COMPLETIONS 1/1
kubectl logs -n "$NS" job/"$SERVICE"-lab-dependent            # dependent done
kubectl get cronjob -n "$NS"                                  # ...-lab-heartbeat  */5 * * * *
kubectl create job lab-hb-now --from=cronjob/"$SERVICE"-lab-heartbeat -n "$NS"
kubectl logs -n "$NS" job/lab-hb-now                          # pushed
curl -s -G "$URL/loki/api/v1/query_range" --data-urlencode 'query={job="heartbeat"}' | grep -o heartbeat | head -1
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].env[?(@.name=="NGINX_URL")].value}{"\n"}'   # http://<SERVICE>-nginx:80
```

*Vérifié sur `App_GKE`, Groupe 11 (ordonnancement des jobs, CronJob, URL de l'auxiliaire injectée) ; non réexécuté sur Loki.* Loki ignore `NGINX_URL` ; l'auxiliaire sert uniquement à démontrer l'injection. Loki ne dispose pas de shell, l'auxiliaire ne peut donc pas être appelé depuis l'intérieur du conteneur de Loki.

#### Points de vigilance {#watch-out-for-9}

- `depends_on_jobs` ordonne la **création** des jobs, et non leur achèvement, à moins que le job précédent ne dispose de `execute_on_apply = true`.
- Les Jobs dotés de `needs_db = true` (la valeur par défaut du socle) n'ont aucune base de données à joindre sur ce module.
- Un Job avec `execute_on_apply = false` est créé mais Terraform n'attend pas sa fin.
- Supprimez les Jobs manuels par la suite : `kubectl delete job lab-hb-now -n "$NS"`.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer Binary Authorization pour cette application, observer ce qu'il fait et ne fait pas, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre du cluster ainsi que la politique du projet · constater que la politique par défaut ne bloque rien · parcourir les paramètres de CI/CD et de Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur (trigger) Cloud Build qui compile et déploie automatiquement l'application lorsque du code est poussé sur le dépôt GitHub configuré. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui | Jeton d'accès personnel (PAT) GitHub utilisé pour authentifier Cloud Build auprès du dépôt GitHub. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Recommandé pour les dépôts au niveau d'une organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. Utilisé uniquement lorsque enable_cicd_trigger est à true. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer le pipeline de CI/CD vers un pipeline Google Cloud Deploy géré. Nécessite que enable_cicd_trigger soit à true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Stages Cloud Deploy. Définit le pipeline de promotion. Supprimer un stage de la liste supprime la base de données et les buckets de ce stage. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les contrôle et que la politique du projet exige des attestations. Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Action de la politique : `ALWAYS_ALLOW` ne bloque rien, `REQUIRE_ATTESTATION` n'admet que les images signées, `ALWAYS_DENY` bloque toutes les images. Utilisé uniquement avec `enable_binary_authorization = true`, et seulement là où Services_GCP n'a pas défini la politique. Appliqué une seule fois, lors de la première configuration de Binary Authorization pour le projet : une modification ultérieure n'a aucun effet. La politique s'applique à l'ensemble du projet. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_binary_authorization = true
binauthz_evaluation_mode    = "ALWAYS_ALLOW"   # every image runs; nothing is blocked
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Update** (le formulaire avertit : non update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

*Vérifié sur `App_GKE`, Groupe 12 ; non réexécuté sur Loki.*

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster contrôle les images. Les deux sont définis dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). Cloud Deploy nécessite également un changement d'adresse : le plan refuse `enable_cloud_deploy = true` avec la valeur par défaut `service_type = "LoadBalancer"`. Définissez `service_type = "ClusterIP"` (Groupe 6) lors de la même mise à jour, ou utilisez la passerelle (Gateway) avec IAP (Lab 5). L'ajout de `enable_cloud_deploy = true` avec `service_type = "ClusterIP"` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par stage ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-7}

- Une politique exigeant des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestor de la politique, retours arrière (rollbacks) compris. `Services_GCP` possède son propre attestator, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. À n'essayer que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus liés à `image policy webhook`.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : la durcir affecte toutes les charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur de CI/CD est refusé au moment du plan — les versions (releases) proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms par stage.

#### Rétablir {#revert-10}

```hcl
binauthz_evaluation_mode    = "ALWAYS_ALLOW"
enable_binary_authorization = false
# only if you tried the CI/CD walkthrough:
enable_cloud_deploy         = false
enable_cicd_trigger         = false
service_type                = "LoadBalancer"     # internal address again
```

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** monter le partage NFS partagé dans le pod Loki, prouver que le partage conserve les fichiers et comprendre pourquoi l'état propre de Loki n'y a pas sa place.

**Vous allez :** activer le NFS sur un chemin de votre choix · lire le point de montage depuis la spécification du pod · prouver la persistance avec deux jobs ponctuels (l'image de Loki n'a pas de shell) · observer le changement de stratégie de mise à jour.
**Durée :** 20 min · **Coût :** aucun (le serveur NFS est partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs est à true. (ex. : '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). L'identifiant de déploiement est ajouté pour garantir l'unicité. (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_nfs      = true                # off by default for Loki
nfs_mount_path  = "/srv/shared"       # NOT /loki
nfs_volume_name = "lab-nfs-vol"
initialization_jobs = [
  { name = "lab-nfs-write", image = "busybox:1.36", mount_nfs = true, needs_db = false, execute_on_apply = true,
    command = ["sh", "-c", "echo lab13-marker > /srv/shared/marker.txt && echo written"] },
  { name = "lab-nfs-read",  image = "busybox:1.36", mount_nfs = true, needs_db = false, execute_on_apply = true,
    depends_on_jobs = ["lab-nfs-write"],
    command = ["sh", "-c", "cat /srv/shared/marker.txt"] }
]
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (avertissement : `enable_nfs` n'est pas update-safe). Le modèle de pod reçoit le volume NFS et,
le NFS étant désormais monté, la stratégie de mise à jour inférée bascule vers `Recreate`. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'   # /srv/shared  lab-nfs-vol
kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'       # Recreate
kubectl logs -n "$NS" job/"$SERVICE"-lab-nfs-read                                      # lab13-marker
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

*Vérifié sur `App_GKE`, Groupe 13 — montage et écriture-redémarrage-lecture ; non réexécuté sur Loki.* Le fait que les jobs d'initialisation montent le partage au même chemin que celui depuis lequel l'application lit est déterminé par le modèle de job du socle ; *la variante à deux jobs n'est pas testée sur Loki.*

#### Points de vigilance {#watch-out-for-11}

- **Ne pointez pas l'état de Loki vers NFS.** Le journal d'écriture préalable (WAL) et l'index TSDB de Loki nécessitent un système de fichiers local doté d'un verrouillage de fichiers fonctionnel ; le stockage réseau ne le garantit pas de manière fiable. Pour un état local durable, utilisez le disque persistant (Lab 7) et rappelez-vous que les chunks eux-mêmes résident déjà dans le bucket.
- Avec NFS activé, `enable_redis = true` (Lab 15) possède un hôte par défaut — le serveur NFS exécute également Redis.

#### Rétablir {#revert-11}

```hcl
enable_nfs          = false
nfs_mount_path      = "/mnt/nfs"
nfs_volume_name     = "nfs-data-volume"
initialization_jobs = []
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** trouver les données de journal de Loki dans son bucket, ajouter un second bucket monté avec le pilote GCS Fuse et chiffrer les buckets du module avec une clé gérée par le client.

**Vous allez :** lister les chunks et l'index écrits par Loki · ajouter un bucket `assets` monté sur `/srv/gcs` · activer CMEK et relire la clé.
**Durée :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Crée les buckets du module, **y compris le magasin de chunks propre à Loki**. Laissez `true` : avec `false`, il n'y a pas de bucket de stockage dans lequel Loki peut écrire. |
| `storage_buckets` | `[]` | **Non** | Buckets supplémentaires pour ce déploiement. Le propre bucket de Loki, `gcs-<service>-storage`, est fourni par la configuration de l'application Loki et créé en plus de ceux-ci — Loki en **a** besoin : il contient chaque chunk de journal et l'index. (Le texte plus ancien du formulaire indique que Loki ne requiert pas de stockage de fichiers.) |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse. Monte des buckets GCS via CSI. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés KMS CMEK et accorde au compte de service GCS le rôle d'chiffreur/déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, crée une clé KMS pour Artifact Registry et active le chiffrement au repos des images de conteneurs. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs les plus récentes à conserver dans Artifact Registry. Définir à 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Si défini sur true, supprime automatiquement les images de conteneurs sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à 30 pour Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées d'Artifact Registry. Définir à 0 pour désactiver. (ex. : 30) REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à 30 pour Services_GCP. |

**Loki utilise déjà Cloud Storage — de manière native.** Loki écrit les chunks et l'index TSDB dans
`gs://$BUCKET` via son propre client GCS, authentifié en tant que Workload Identity du pod ; aucun
montage Fuse n'est impliqué. C'est l'architecture adaptée pour Loki, et ce lab ne la modifie pas.

```bash
gcloud storage ls "gs://$BUCKET/"                        # e.g. fake/ (chunks of the single tenant) and index/
gcloud storage du -s "gs://$BUCKET"                      # grows with ingest
```

*Lu à partir de la configuration de Loki (`object_store: gcs`, `auth_enabled: false`, dont le locataire unique
se nomme `fake`) ; la correspondance du bucket a été enregistrée le 16-09-2026. Les noms de préfixes sont ceux de Loki, pas ceux du
module ; vérifiez-les par rapport à la liste obtenue.*

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets
  versioning_enabled = true
}]
gcs_volumes = [{
  name       = "assets"                # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"              # never /loki
  readonly   = true                    # Loki does not write here; read-only is enough to inspect
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (avertissement : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket
et éventuellement une clé KMS sont créés, et le pod est recréé avec le conteneur secondaire (sidecar) Fuse. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced
gcloud storage buckets describe "gs://$BUCKET" --format="value(default_kms_key)"      # the same key
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
loki_push "$URL" "lab14-after-cmek"; sleep 5; loki_find "$URL" "lab14-after-cmek"     # Loki still writes
```

*Vérifié sur `App_GKE`, Groupe 14 (bucket, montage Fuse, CMEK) ; non réexécuté sur Loki.* L'image de Loki n'ayant pas de shell, la
vérification par écriture à travers le montage du socle ne peut pas être exécutée ici ; la dernière commande prouve que les écritures
propres de Loki fonctionnent toujours sous CMEK. *Cette dernière étape n'est pas testée sur Loki.*

#### Points de vigilance {#watch-out-for-12}

- **Ne supprimez ni ne renommez jamais le bucket `storage` de Loki**, et ne définissez jamais `create_cloud_storage = false` : les données de Loki et l'octroi de stockage du module en dépendent tous les deux.
- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **avec son contenu**.
- Un montage Fuse par-dessus `/loki` placerait le journal d'écriture préalable (WAL) de Loki sur du stockage objet — ne le faites pas.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne changent rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets; Loki's storage bucket stays
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** découvrir exactement quelles variables Redis le module injecte, avec et sans mot de passe, et pourquoi Loki désactive Redis.

**Vous allez :** modifier le port Redis · définir `redis_auth` et observer `REDIS_URL` disparaître tandis que `REDIS_AUTH` apparaît sous forme de secret.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** Redis est **désactivé** par défaut pour Loki et doit le rester ; effectuez ce lab uniquement pour consulter les variables, puis revenez en arrière immédiatement. **Remarque :** avec `enable_nfs = false` (la valeur par défaut de Loki) et en l'absence de `redis_host`, `enable_redis = true` est refusé lors du plan, car l'hôte Redis par défaut est le serveur NFS — définissez `enable_nfs = true` (Lab 13) pour la durée du lab.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Nécessite un hôte : `redis_host` ou NFS (vérification au moment du plan). Définissez `false` pour les applications qui n'utilisent pas Redis. |
| `redis_host` | `""` | Oui | Hôte Redis ; vide = IP du serveur NFS (Redis est hébergé sur la VM NFS de Services_GCP). |
| `redis_port` | `"6379"` | Oui | Port ; validé en tant que nombre au moment du plan. |
| `redis_auth` | `""` | Oui | Mot de passe Redis. Lorsqu'il est défini, `REDIS_AUTH` est injecté à partir du Secret Kubernetes `<PREFIX>-explicit-secrets` et `REDIS_URL` n'est **plus injecté**. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_nfs   = true                        # the default Redis host is the NFS server
enable_redis = true                        # off by default for Loki
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update**. Le Secret explicite est mis à jour et le pod effectue un redémarrage progressif (rolling update) (et, le NFS étant désormais monté, la stratégie de mise à jour inférée devient `Recreate`). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Avec `enable_redis = true` et sans mot de passe, `REDIS_URL=redis://<nfs-ip>:<port>` est présent et `REDIS_AUTH` absent ; la configuration de base de Loki ne contient aucun de ces éléments. *Vérifié sur `App_GKE`, Groupe 15 ; non retesté sur Loki.*

**Loki l'utilise-t-il ?** Non. La configuration de Loki conserve son anneau en mémoire et aucun élément n'y lit les variables `REDIS_*` ; elles resteraient non lues dans l'environnement du pod. *Lu à partir du code du module (`Loki_Common/scripts/loki-config.yaml`) ; non testé sur Loki.*

#### Pour aller plus loin {#explore-further-8}

- Définir `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le comportement par défaut de Loki.
- Pointer `redis_host` vers l'IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour utiliser un Redis managé — toujours sans effet sur Loki.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit `REDIS_URL` doit la construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL plutôt que d'y intégrer le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie sans erreur et échoue uniquement au sein de l'application. Lorsque la segmentation réseau (Lab 6) est activée, la NetworkPolicy autorise le trafic sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
enable_nfs   = false
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** comprendre la configuration « sans base de données » de Loki et les mécanismes de protection qui garantissent sa cohérence.

**Vous allez :** confirmer l'absence de base de données, d'utilisateur ou de proxy Cloud SQL · voir le plan refuser la rotation et le proxy · découvrir quels champs de ce groupe n'ont aucun effet sur Loki.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **Non** | Moteur de base de données. Loki n'a pas de base de données externe — les blocs (chunks) et l'index sont stockés de manière durable dans un bucket GCS natif, et non dans une base de données SQL. Valeur par défaut : NONE. (ex. : 'NONE') |
| `application_database_name` | `"loki"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. (ex. : 'loki') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules Socle (Foundations) déduisent le vrai nom de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"loki"` | Oui | Nom de l'utilisateur de base de données créé pour l'application. (ex. : 'loki') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules Socle (Foundations) déduisent le vrai utilisateur du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Terraform régénère le mot de passe et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, rendant tout retour arrière impossible. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de longueur ne comporte aucune étape de propagation. Définissez-la une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation des extensions PostgreSQL listées dans postgres_extensions. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application. (ex. : ['uuid-ossp', 'pg_trgm']) |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation des plugins MySQL. Non applicable à Loki (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL. Non applicable à Loki (PostgreSQL uniquement). |
| `enable_auto_password_rotation` | `false` | Oui | Active la rotation automatique du mot de passe de l'utilisateur de base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Temps d'attente en secondes, après l'écriture d'un nouveau mot de passe de base de données dans Secret Manager, avant de redémarrer les pods GKE. (ex. : 90) |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'hôte de la BD (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le nom de la BD. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la BD. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le port de la BD. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'utilisateur de la BD. |

**Ce qui s'applique ici.** `database_type = "NONE"` est défini par la configuration de l'application Loki : Loki stocke tout dans son bucket et sur le disque local et n'a aucune utilité pour Cloud SQL. Avec `database_type = "NONE"`, le socle (foundation) ne crée ni
base de données, ni utilisateur, ni secret de mot de passe, ni sidecar proxy, ni job de base de données. Par conséquent,
`application_database_name`, `application_database_user` et `database_password_length` ne
changent rien ; les paires `postgres_extensions` et `mysql_plugins` n'ont aucune base de données sur laquelle agir ; les
alias `db_*_env_var_name` n'ont aucune connexion à aliaser ; et `rotation_propagation_delay_sec` est
uniquement lu par la rotation.

#### Étape 1 — Configurer {#step-1--configure-13}

Soumettez chacune de ces commandes, une par une, et lisez l'erreur du plan :

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

```hcl
enable_cloudsql_volume = true            # Group 4 field; refused: no instance for the proxy
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update**. Chaque commande échoue lors du plan avec un message mentionnant `database_type` `"NONE"` ; rien ne change.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl get jobs,cronjobs -n "$NS"                                                                 # no db-* jobs
```

*Vérifié sur Homepage_GKE (exécuté de manière représentative le 2026-11-18), la référence pour la configuration « sans base de données » sur GKE ; non retesté sur Loki.* Les deux mécanismes de protection se trouvent dans la validation du socle (`App_GKE/validation.tf`).

#### Points de vigilance {#watch-out-for-14}

- **Ne modifiez pas `database_type`.** Un moteur Cloud SQL créerait une base de données que Loki ne lit jamais, ajouterait un sidecar proxy ainsi que des jobs de base de données, et activerait la rotation et les sauvegardes pour rien.

#### Rétablir {#revert-14}

```hcl
enable_auto_password_rotation = false
enable_cloudsql_volume        = false
```

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** voir ce que fait la sauvegarde de fichiers sur Loki et pourquoi l'importation ne sert pas pour un site en cours d'exécution, et apprendre où résident les vraies données et la rétention de Loki.

**Vous allez :** trouver le CronJob `files-export` et sa copie · découvrir le fonctionnement d'une restauration · consulter les paramètres de rétention propres à Loki. **Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Modifiable sans redéploiement (Update-safe) | Ce qu'elle fait |
|---|---|---|---|
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'importation de base de données lors du déploiement. |
| `backup_source` | `"gcs"` | Oui | Laisser sur `gcs` : sur GKE, l'importation lit uniquement le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_file` | `"backup.sql"` | Oui | Nom du fichier de sauvegarde à importer. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. (ex. 'sql', 'tar', 'gz', 'auto') |

Sur ce module, le groupe 17 ne contient que les champs d'importation ; le planning de sauvegarde et la rétention se trouvent dans le groupe 7 (Lab 7). Loki n'a pas de base de données, l'importation correspond donc à la restauration de la sauvegarde des fichiers : avec `enable_backup_import = true`, le pod se voit attribuer une première étape, `files-import`, qui s'exécute avant le démarrage de Loki. Sur la configuration de base, elle copie `files/storage/` du bucket de sauvegardes dans `gcs-$SERVICE-storage`, uniquement si ce bucket est vide, et une seule fois. Elle est conçue pour un **nouveau** site : déployez-le avec `deploy_application = false`, copiez le dossier (`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), puis mettez à jour avec `deploy_application = true` et `enable_backup_import = true` (`backup_file` reste à sa valeur par défaut ; un site disposant uniquement d'un bucket n'a pas d'archive à nommer). Un site doté du disque du Lab 7 nomme également son archive : `backup_file = "backups/backup-<time>.tar.gz"`. La restauration lit uniquement le bucket de sauvegardes, et non Google Drive.

#### Étape 1 — Configurer {#step-1--configure-14}

Rien à modifier. **Laissez `enable_backup_import = false` sur ce site** : son bucket contient des fichiers, l'étape `files-import` s'arrêterait donc avec une erreur, le nouveau pod ne démarrerait pas, et la mise à jour échouerait après son délai d'attente. **`backup_uri` est déclaré dans le formulaire de ce module (groupe 0) mais n'est jamais transmis au socle** — il reste sans effet quelle que soit la valeur saisie.

#### Étape 2 — Appliquer {#step-2--apply-14}

Rien à appliquer.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjobs -n "$NS"                               # $SERVICE-files-export
gcloud storage ls "gs://gcs-$SERVICE-backups/files/storage/" | head   # the copy, after the first run
```

*Lu à partir du code du socle (`App_GKE/files_backup.tf`, `import-files-backup.sh`) ; non exécuté sur Loki.*

**Protection des données de Loki.** Les données de Loki correspondent au bucket `gs://$BUCKET`. Sa configuration conserve les logs pendant **30 jours** (`retention_period: 720h`, appliqué par le compactor) et refuse les lignes de plus d'une semaine. Pour conserver les logs plus longtemps, copiez le bucket ou modifiez la rétention dans `Loki_Common/scripts/loki-config.yaml` (modification de code, et non paramètre de formulaire). N'oubliez pas que la suppression du déploiement supprime le bucket (tâche 6).

#### Rétablir {#revert-15}

Rien à annuler.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Exposer Loki en HTTPS via l'équilibreur de charge global de l'API Gateway, derrière une connexion Google (Google sign-in) — avec un certificat `nip.io` sans configuration ou votre propre domaine — et contrôler son IP statique.

**Vous allez :** activer la Gateway conjointement avec l'IAP · observer le certificat géré devenir ACTIVE et consulter `https://<a-b-c-d>.nip.io` · vérifier que la sonde de santé de la Gateway reflète votre sonde de vivacité · apprendre l'effet d'un renommage de l'IP statique.
**Durée :** 40 min (l'émission du certificat représente l'essentiel) · **Coût :** un équilibreur de charge applicatif externe global et une IP statique globale · **Prérequis / configuration externe :** **[Configuration externe requise]** le client OAuth du Lab 5, étape 1 ; pour un nom d'hôte personnalisé, un domaine ainsi que la capacité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Modifiable sans redéploiement (Update-safe) | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_domain` | `false` | **Non** | Place une Gateway publique avec HTTPS devant Loki, sur votre domaine ou un nom d'hôte `nip.io`. Nécessite `enable_iap = true` (vérification au moment du plan). |
| `application_domains` | `[]` | **Non** | Noms de domaine personnalisés à associer à l'Ingress de l'application. Utilisé uniquement lorsque enable_custom_domain est défini sur true. (ex. ['analytics.example.com']) |
| `reserve_static_ip` | `false` | Oui | Réserve une IP statique **externe** pour un Service `LoadBalancer`. Laissez-la à `false` : une adresse externe ne peut pas prendre en charge l'équilibreur de charge interne par défaut, et la Gateway réserve sa propre IP globale indépendamment de ce paramètre. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laisser vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_custom_domain    = true      # Gateway + managed certificate
application_domains     = []        # empty -> zero-config <a-b-c-d>.nip.io host
enable_iap              = true      # Group 5 fields: required with a Gateway
iap_authorized_users    = ["user:<your-email>"]
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
```

**La configuration de base ne comporte pas de Gateway**, et le plan en refuse une sans l'IAP. Si vous avez conservé les paramètres du Lab 5, la Gateway est déjà active et ce bloc ne modifie rien. Pour utiliser votre propre domaine, définissez `application_domains = ["loki.example.com"]` et, après l'apply, créez un enregistrement `A` pointant vers l'IP de la Gateway. L'IAP reste obligatoire.

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour** (attention : `enable_custom_domain` n'est pas modifiable sans redéploiement). Les objets suivants sont créés : une IP globale `$SERVICE-gateway-ip`, une Gateway `$PREFIX-gateway`, un objet HTTPRoute `$PREFIX-route`, un `HealthCheckPolicy`, un `GCPBackendPolicy`, ainsi que des objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. Le Service devient `ClusterIP`, l'adresse interne `$ILB` disparaît donc. Comptez environ 10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors the liveness probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /ready

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/ready"   # 302 https://accounts.google.com/... (IAP)
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].env[?(@.name=="GKE_SERVICE_URL")].value}{"\n"}'   # https://<a-b-c-d>.nip.io
```

Dans un navigateur, connecté en tant qu'utilisateur autorisé, `https://$HOST/ready` affiche `ready`. Si vous utilisez votre propre domaine, utilisez ce nom au lieu de `$HOST`.

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le protocole TLS pendant 5 à 15 minutes après avoir signalé l'état `PROGRAMMED`, et l'émission du certificat prend généralement de 10 à 60 minutes. Ne diagnostiquez pas le module pendant cet intervalle. *Vérifié sur `App_GKE`, groupe 19 ; non réexécuté sur Loki.*

#### Pour aller plus loin {#explore-further-9}

- **Comparer avec les options privées.** Sans la Gateway, Loki dispose uniquement d'une adresse interne (valeur par défaut), ou d'aucune adresse hors du cluster avec `service_type = "ClusterIP"` (Lab 6). Pour les expéditeurs de logs (log shippers), l'une ou l'autre option est préférable car ils ne peuvent pas franchir l'authentification (Lab 5). *Code uniquement.*
- **Confirmer l'absence de deuxième porte d'accès.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé en tant que `ClusterIP`, empêchant tout élément extérieur au cluster d'atteindre les pods contournant l'IAP ou Cloud Armor. L'adresse interne est libérée lorsque vous activez la Gateway, et une adresse interne (généralement une nouvelle) lui est réattribuée lorsque vous la désactivez. `NodePort` n'est pas converti et ses ports de nœud ne se trouvent pas derrière la Gateway — évitez cette configuration avec l'IAP ou Cloud Armor.
- Lorsque la Gateway est active, `uptime_check_config = { enabled = true, path = "/ready" }` (Lab 10) sonde `https://<a-b-c-d>.nip.io/ready`, mais la requête atteint l'IAP et non Loki.
- **Renommage de l'IP statique (non modifiable sans redéploiement) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Tout ce qui utilise l'adresse publique doit suivre la nouvelle IP statique (ou nécessiter la désactivation puis la réactivation de la Gateway).

#### Points de vigilance {#watch-out-for-15}

- Activer ou désactiver la Gateway modifie la manière d'accéder à Loki : activée, un nom d'hôte public protégé par l'IAP et aucune adresse interne ; désactivée, une adresse interne et aucune adresse publique. Mettez à jour les expéditeurs de logs, les sources de données Grafana, les enregistrements DNS et les favoris en conséquence.
- Utilisez le format avec **tiret** `nip.io` (`1-2-3-4.nip.io`) ; le format avec des points résout également l'adresse mais ne dispose pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste à l'état `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-16}

```hcl
enable_custom_domain    = false
application_domains     = []
static_ip_name          = ""
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
```

Il s'agit de la configuration de base : la Gateway, son certificat et l'IP globale sont supprimés, et le Service se voit réattribuer une adresse interne. Réexécutez l'étape 4 de la tâche 1 pour actualiser `ILB`, puis vérifiez l'annotation à l'étape 3 de la tâche 2 (elle doit indiquer `Internal`). Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et comprendre pourquoi Loki ne peut pas utiliser `enable_cdn`.

**Vous allez :** activer Cloud Armor avec IAP, ce qui crée également la Gateway · trouver la règle associée au service backend de la Gateway · voir les sondes d'injection SQL et XSS obtenir une erreur 403 · voir le plan refuser le CDN.
**Durée :** 35 min (propagation des règles ~5 à 10 min), plus 10 à 60 min pour le certificat · **Coût :** une règle Cloud Armor (frais mensuels et par règle) et l'équilibreur de charge mondial · **Prérequis / configuration externe :** **[Configuration externe requise]** le client OAuth du lab 5, étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Modifiable sans redéployer | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend de la Gateway et active la Gateway. Nécessite `enable_iap = true` (vérification lors du plan). |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR administrateur. Adresses IP autorisées pour l'accès privilégié. (par ex. ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre règle `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune règle n'est associée. |
| `enable_cdn` | `false` | Oui | **Inutilisable sur Loki.** Active la Gateway, ce qui nécessite IAP, et IAP ne peut pas être combiné avec Cloud CDN. Le plan le refuse dans les deux cas. |

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_cloud_armor      = true                   # also switches the Gateway on
admin_ip_ranges         = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_iap              = true                   # Group 5 fields: required with a Gateway
iap_authorized_users    = ["user:<your-email>"]
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
```

Cloud Armor sans `enable_iap` est refusé lors du plan.

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour** (attention : `enable_cloud_armor` n'est pas modifiable sans redéployer). La Gateway, son certificat `nip.io` et la règle sont créés, et la règle est associée au service backend de la Gateway. Le service devient `ClusterIP`, l'adresse interne disparaît donc. Comptez environ 10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules.priority,rules.action,rules.description)"
# 100 allow (admin), 1000-1005 deny(403), 2000 rate_based_ban, 2147483647 allow

BS=$(gcloud compute backend-services list --project="$PROJECT" --global \
  --filter="securityPolicy~$SERVICE-waf-policy" --format="value(name)")
echo "Backend service: $BS"
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="yaml(securityPolicy,iap.enabled)"
# securityPolicy: .../<SERVICE>-waf-policy   iap enabled: true

export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
# once the certificate is ACTIVE (Lab 19, Step 3):
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/ready"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/ready?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/ready?id=1%27%20OR%20%271%27=%271"
# normal 302 (Google sign-in); xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

*Vérifié sur `Odoo_GKE`, groupe 21 — erreur 403 sur les sondes XSS/SQLi après ~7 min ; non rejoué sur Loki.* Cloud Armor vérifie les requêtes avant IAP, de sorte qu'une sonde bloquée reçoit une erreur 403 et n'atteint jamais la mire de connexion ; *cette combinaison n'est pas testée ici.*

**Pas de CDN sur Loki.** `enable_cdn = true` sans IAP est refusé car cela activerait une Gateway sans authentification ; avec IAP, il est refusé avec le message *"Cloud CDN and IAP cannot be enabled together."* De toute façon, les requêtes de journaux ne tireraient aucun parti d'un cache.

#### Pour aller plus loin {#explore-further-10}

- Envoyer 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/ready"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajouter votre propre adresse IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors une redirection 302 (la mire de connexion) au lieu de 403, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-16}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque ne signifie pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de règle — seule la règle propre au module est systématiquement associée.
- Armor protège uniquement la Gateway. Les appelants situés à l'intérieur du cluster atteignent directement le Service et contournent à la fois Armor et IAP.
- **Armor ne décide pas qui peut envoyer des données à Loki.** La dernière règle de la politique autorise tout ce que le WAF et la limitation de débit ne bloquent pas, et `admin_ip_ranges` ajoute une règle *d'autorisation* qui contourne le WAF pour ces adresses — elle ne refuse l'accès à personne d'autre. C'est IAP qui détermine qui obtient l'accès (lab 5), raison pour laquelle le plan l'exige.
- **Les clients peuvent être bannis.** Cela s'applique aux appelants capables de passer IAP et d'utiliser la Gateway. La règle de débit autorise 500 requêtes par minute et par adresse cliente, puis bannit pendant 300 s au-delà ; un client très actif, ou de nombreux clients situés derrière une même adresse NAT, peuvent dépasser ce seuil et obtenir une erreur `429`. Les règles du WAF peuvent également correspondre à du texte de journal ressemblant à du SQL ou à un script et renvoyer `403`. Ajoutez la plage de sortie de vos clients à `admin_ip_ranges` pour les exempter. *Code uniquement.*

#### Rétablir {#revert-17}

```hcl
enable_cloud_armor      = false
admin_ip_ranges         = []
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
```

La règle est détachée et supprimée, et la Gateway, son certificat ainsi que l'IP globale sont supprimés en même temps. Le service récupère une adresse interne : relancez la tâche 1, étape 4 pour actualiser `ILB`, puis la vérification d'annotation de la tâche 2, étape 3 (qui doit afficher `Internal`).

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module crée — ou refuse honnêtement de créer — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** augmentation du volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur doit disposer du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'activation des journaux d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Modifiable sans redéployer | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique des périmètres VPC Service Controls autour des API GCP utilisées par ce module. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR du sous-réseau VPC pour le niveau d'accès réseau VPC-SC. Découverte automatique si vide. (par ex. ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur Vrai, les violations VPC-SC sont enregistrées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la règle Access Context Manager de VPC-SC. Découvert automatiquement à partir du projet s'il est vide. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge dans le projet. |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Mise à jour** (avertissement sur `enable_audit_logging`). Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/ready" >/dev/null   # any request; data-access entries appear within a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

*Vérifié sur `App_GKE`, groupe 22 ; non rejoué sur Loki.*

Si vous avez également demandé VPC-SC, le journal de déploiement contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-11}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service configurées par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-17}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux de simulation (dry-run) peut interrompre simultanément le téléchargement d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-18}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspect the workload** — controller, pods, autoscaler, disruption budget and volumes:

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Scale** — sur Loki, il n'y a rien à scaler horizontalement : le nombre de réplicas est fixé à 1 (Lab 4). Dimensionnez plutôt le réplica unique en modifiant `container_resources` et en cliquant sur **Update** (mettre à jour) sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, le dimensionnement constitue donc une modification de configuration et non un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou par le apply suivant). Le HPA ne descend jamais en dessous de 1 réplica, `min_instance_count = 0` ne met donc pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Task 6).

3. **Update the application version** en modifiant `application_version` via **Update** (mettre à jour) sur la page des détails du déploiement ; une nouvelle image est construite et le pod est remplacé par un RollingUpdate (ou `Recreate`, si vous l'avez choisi au Lab 6). `latest` reste sur Loki 3.6.12 ; définissez une version exacte pour effectuer une mise à niveau.

4. **Restart pods** pour appliquer des secrets pivotés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # the files-export CronJob, plus any jobs you added (Lab 11)
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Rien à relancer sur une base de données** — Loki n'en a pas. La vérification utile pour le jour 2 (Day-2) est celle de
   la Task 2, étape 2 : poussez une ligne et interrogez-la pour vérifier.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Loki's own log (logfmt: level=, msg=)
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="gkeapp"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

2. **Monitoring** — avec `support_users` activé (Lab 2), ouvrez le tableau de bord GKE pour ce service sous **Monitoring → Dashboards**, et examinez **Alerting → Policies** (utilisation du CPU et de la mémoire, ainsi que votre alerte du Lab 10). Un Loki privé ne dispose pas de test de disponibilité (Lab 10). La page **Kubernetes Engine → Workloads** affiche le CPU, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — l'équilibreur de charge interne du socle est répertorié sous **Network services → Load balancing** (Services réseau → Équilibrage de charge). Uniquement lorsque la passerelle (Gateway) est active (Labs 5, 19 et 21), la même page affiche le taux de requêtes, la latence et l'état des serveurs backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lors des tests de ce module groupe par groupe sur un projet en direct.

- **Le apply a réussi mais il n'y a pas de charge de travail (aucun espace de noms, aucun pod).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes considéraient cela comme « aucun cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* ainsi que la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité, ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` indique un **arrêt par une sonde**, et non un dépassement de mémoire (qui indique `OOMKilled`). Vérifiez que le chemin de la sonde renvoie littéralement 200 au niveau du pod (Task 2, étape 1).
- **La poussée (push) renvoie `204` mais les requêtes sont vides :** consultez les notes spécifiques à Loki ci-dessous (libellés et horodatages).
- **Erreurs de stockage des journaux Loki `403` :** le compte `gke-sa-…` a perdu `roles/storage.objectAdmin` sur `gs://$BUCKET` (Task 2, étape 4).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un Job qui atteint `job_active_deadline_seconds` indique `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est décompté du budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan plutôt que de ne pas s'exécuter silencieusement.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes mémoire binaires), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota CPU du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **`$URL` ne répond pas :** la redirection de port (port-forward) dans votre second terminal s'est arrêtée, ou le pod est en cours de remplacement (Task 1, étape 4).
- **`http://$ILB` expire (timeout) :** comportement attendu depuis votre poste de travail ou Cloud Shell. Depuis une machine virtuelle (VM), vérifiez qu'elle se trouve dans le même VPC et la même région que le cluster.
- **Pas d'adresse / `<pending>` sur le Service :** `kubectl describe svc "$SERVICE" -n "$NS"` indique la raison, par exemple aucune adresse libre dans le sous-réseau du cluster ou un quota d'équilibreur de charge épuisé. Avec `service_type = "ClusterIP"` ou une passerelle (Gateway), `EXTERNAL-IP <none>` est correct.
- **La passerelle renvoie 503 / 404 / pas de TLS (uniquement si vous l'avez activée, Labs 5, 19 et 21) :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé sur le pod — la vérification de santé de la passerelle nécessite un code littéral `200`, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est d'aucune utilité ; fiez-vous à la réponse HTTP passant par l'équilibreur de charge.
- **Un paramètre a été « appliqué » mais rien n'a changé :** consultez la section *Attention à* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle), et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec « Missing Resource Identity After Update » :** un bug du fournisseur. Relancez **Update** (mettre à jour) sans modification ; lors des tests, la deuxième tentative a fonctionné dans les deux cas.
- **La construction ou la mise en miroir de l'image a échoué :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / de permission de la part de l'application :** le pod s'exécute en tant que compte de service (SA) Kubernetes lié via Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module s'en charge pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Pièges de configuration* du guide de configuration pour connaître les spécificités propres à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete** (supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela amène RAD à oublier le déploiement). Cela supprime tout ce que le module a créé — la charge de travail
et l'espace de noms Kubernetes, les buckets GCS — **y compris `gcs-<service>-storage` avec tous les blocs de journaux qu'il contient** —
les Jobs Kubernetes, l'équilibreur de charge interne, toute passerelle (Gateway), l'adresse IP globale et la politique Cloud Armor que vous avez activées, ainsi que les objets de surveillance.
Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le serveur NFS, le registre) sont gérées
séparément et ne sont pas supprimées ici.

**Ce que les labs de fonctionnalités laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez rétabli le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Job manuel `lab-hb-now` | Supprimé avec l'espace de noms ; supprimez-le plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les auprès de votre fournisseur DNS |
| Labs 5, 19, 21 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

La libération d'une adresse IP statique ou d'une adresse VPC après la suppression de son équilibreur de charge peut prendre 20 à 30 minutes ; si la suppression échoue sur une adresse encore en cours d'utilisation, patientez et réessayez.

### Notes spécifiques à Loki pour les tâches 3 à 6 {#loki-specific-notes-for-tasks-36}

- **Pas de shell dans le conteneur.** Chaque étape `kubectl exec` des tâches 3 à 5 échoue sur cette image. Utilisez plutôt la configuration du pod (`kubectl get … -o jsonpath`), `kubectl logs` et l'API HTTP via un port-forward.
- **Mise à niveau de Loki.** L'élément `application_version = "latest"` par défaut installe Loki **3.6.12**, et non la version glissante `latest` en amont ; définissez une version exacte de Loki pour effectuer la mise à niveau (lab 3). La mise à jour est un RollingUpdate, de sorte que deux pods Loki s'exécutent brièvement — voir le lab 6 pour comprendre pourquoi `Recreate` constitue le choix le plus sûr pour un Loki à réplica unique.
- **Où vont les logs lorsque le pod est remplacé.** Les blocs déjà vidés (flushed) dans le bucket survivent. Les lignes encore présentes dans l'ingester (mémoire et journal d'écriture anticipée sous `/loki`) sont perdues avec le disque éphémère du pod, à moins que le disque persistant du lab 7 ne soit en place.
- **Dépannage : pod Ready, les requêtes ne renvoient rien.** Vérifiez que le push a bien renvoyé 204, que les libellés de flux de votre requête correspondent à ceux que vous avez poussés, et que l'horodatage se situe dans la dernière semaine — la configuration rejette les échantillons datant de plus de 168 heures (`reject_old_samples_max_age`).
- **Dépannage : boucle de plantage (crash-loop) après l'activation d'un disque persistant.** `permission denied` sur `/loki/rules` signifie que le disque appartient à root : `stateful_fs_group` doit rester `10001` (lab 7).
- **Dépannage : `302`, `403` ou `429` pour un expéditeur de logs.** Il utilise l'adresse publique de la Gateway. `302` correspond à la connexion IAP (lab 5) ; `403` peut également être l'IAP, ou une règle WAF Cloud Armor qui a correspondu au texte du log ; `429` signifie plus de 500 requêtes par minute provenant de la même adresse (lab 21). Les expéditeurs doivent utiliser l'adresse interne ou intra-cluster (tâche 2, étape 3).
- **La suppression (tear-down) supprime vos logs.** Les deux buckets sont créés avec `force_destroy`, de sorte que la suppression du déploiement supprime tous les blocs de logs dans `gs://$BUCKET`. Copiez d'abord tout ce que vous devez impérativement conserver (`gcloud storage cp -r "gs://$BUCKET" <destination>`).


## Annexe — Variables de câblage de la plateforme Groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Sécurisé pour les mises à jour | Rôle |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif et les fonctionnalités du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. Affichée dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette carte (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour déterminer quels indicateurs create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent les noms des variables booléennes de Services_GCP selon un rapport de 1:1. create_redis et create_filestore_nfs doivent rester à false pour le chemin de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est obtenue par tout déploiement automatisé ; basculer vers Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `40` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde des crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque cette option est activée (true), le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs pouvant afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Métadonnées uniquement. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Laissez vide pour une découverte automatique. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Compte de service du créateur. Liaisons IAM (par exemple, 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com'). |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service dont il faut emprunter l'identité lors de l'appel aux API GCP depuis des scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour une découverte automatique. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster cible. Non référencé. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré. Non référencé. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secret Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Non référencé. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué échoue rapidement lors de l'apply au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez cette valeur au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement du sous-réseau VPC intégré. Intégré uniquement. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reflète la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, sa modification n'a donc aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le même Service que celui généré auparavant par ce module. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré. Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget de temps réel pour un Job Kubernetes, mesuré à partir de la CRÉATION DU JOB et non du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le module socle ; main.tf ne le transmet pas, c'est donc la valeur par défaut propre à App_GKE qui s'applique — le même modèle inerte que job_execution_wait_timeout. |

## Vue d'ensemble {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Router les alertes de surveillance vers les personnes concernées et étiqueter chaque ressource pour l'attribution des coûts, puis observer le tableau de bord et les alertes générées |
| Lab 3 — Application Identity | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, épingler la version de Loki et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionner le pod Loki, comprendre pourquoi il ne peut jamais dépasser un réplica et apprendre quels paramètres d'exécution ne prennent effet qu'à la création |
| Lab 5 — Identity-Aware Proxy | Attribuer à Loki une adresse publique protégée par une authentification Google (Gateway et IAP, activés conjointement) — et constater pourquoi cela bloque les expéditeurs de logs |
| Lab 6 — GKE Backend & Cluster | Transmettre la configuration de Loki via des variables d'environnement et des secrets, constater que Loki est privé au VPC, le restreindre au cluster et isoler son espace de noms avec une NetworkPolicy |
| Lab 7 — StatefulSet / PVC | Fournir à Loki un disque persistant à l'emplacement `/loki` afin que son journal d'écriture anticipée et son index survivent au remplacement d'un pod, et le **prouver** grâce au cycle push–delete pod–query |
| Lab 8 — Resource Quota | Plafonner ce que l'espace de noms peut consommer avec un ResourceQuota dimensionné pour que les mises à jour progressives (rolling updates) continuent de fonctionner |
| Lab 9 — Reliability | Observer l'effet d'un PodDisruptionBudget sur un Loki à réplica unique et constater le refus de la fonction SQL personnalisée faute de base de données |
| Lab 10 — Observability | Ajuster les sondes de Loki (sur ce module, `startup_probe_config` / `health_check_config` sont les sondes actives), ajouter une alerte personnalisée et comprendre pourquoi un Loki privé ne dispose pas de test de disponibilité |
| Lab 11 — Workload Automation | Exécuter des jobs d'initialisation ordonnés, un CronJob qui pousse des données vers Loki selon un calendrier, et un service compagnon que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Monter le partage NFS partagé, prouver que les fichiers survivent à un redémarrage et comprendre pourquoi l'état propre de Loki ne doit pas y résider |
| Lab 14 — Cloud Storage | Trouver les blocs de logs de Loki dans son bucket de stockage, ajouter un deuxième bucket monté avec GCS Fuse et chiffrer avec CMEK |
| Lab 15 — Redis Cache | Découvrir précisément quelles variables Redis le module injecte et pourquoi Loki maintient Redis désactivé |
| Lab 16 — Database Backend | Comprendre la configuration « sans base de données » de Loki et les vérifications au moment du plan qui garantissent sa cohérence |
| Lab 17 — Backup & Maintenance | Découvrir l'action de la sauvegarde des fichiers sur Loki, pourquoi l'importation n'est pas conçue pour un site en cours d'exécution et où résident les données réelles et la rétention de Loki |
| Lab 19 — Access & Networking | Activer l'équilibreur de charge Gateway API (uniquement conjointement avec l'IAP), inspecter son certificat HTTPS `nip.io` sans configuration préalable, le déplacer vers votre propre domaine et contrôler son IP statique |
| Lab 21 — Cloud Armor & CDN | Associer un WAF Cloud Armor et une limite de taux (uniquement conjointement avec l'IAP), et constater qu'il filtre les requêtes mais ne décide pas qui est autorisé à envoyer (push) des données à Loki |
| Lab 22 — VPC Service Controls & Audit Logging | Activer la journalisation d'audit du projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) |
