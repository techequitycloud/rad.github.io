---
title: "VictoriaMetrics on GKE Autopilot — Lab Guide"
description: "Lab pratique : déployez VictoriaMetrics sur GKE Autopilot dans votre propre projet Google Cloud (installation guidée, vérification, exploitation, observabilité et suppression)."
---

# VictoriaMetrics on GKE Autopilot — Lab Guide {#victoriametrics-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/VictoriaMetrics_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 30 à 40 minutes, la plus grande partie étant consacrée à l'attente du premier déploiement ; chaque lab thématique dure entre 5 et 35 minutes ; l'ensemble des labs de bout en bout prend environ 6 heures.

VictoriaMetrics est une base de données de séries temporelles rapide et compatible avec Prometheus : elle ingère des métriques via les protocoles d'écriture distante Prometheus (remote-write), d'importation et d'autres protocoles, et répond aux requêtes PromQL/MetricsQL (Grafana l'utilise comme source de données Prometheus). Le module **VictoriaMetrics on GKE Autopilot** déploie le serveur à nœud unique sous forme de **StatefulSet** à un seul réplica sur le cluster GKE Autopilot partagé. Il s'agit d'une surcouche légère : les éléments spécifiques à VictoriaMetrics proviennent de la configuration d'application VictoriaMetrics partagée —

- une image personnalisée construite à partir de `victoriametrics/victoria-metrics` (`v1.148.0` chaque fois que `application_version` est `latest`). VictoriaMetrics tire sa configuration uniquement des arguments en ligne de commande, le point d'entrée (entrypoint) de l'image les fixe donc : `-storageDataPath=/victoria-metrics-data`, `-httpListenAddr=:8428` et `-retentionPeriod=12` (douze mois) ;
- le port **8428** pour tout — ingestion, requêtes, `/health` et son propre `/metrics` ;
- **pas de base de données, pas de secret et pas de job d'initialisation**, et Redis explicitement désactivé.

**Où résident les données.** La base de données de séries temporelles repose sur un **PVC en mode bloc de 20 GiB** (`rad-hdd-rwo`, un disque persistant HDD) monté sur `/victoria-metrics-data` — le chemin exact que le point d'entrée code en dur. C'est l'emplacement de stockage requis par les règles de verrouillage du dépôt : VictoriaMetrics conserve un fichier de verrouillage et des fichiers mappés en mémoire (memory-mapped) dans son répertoire de données pendant toute la durée de vie du processus, ce que le stockage réseau (GCS FUSE, NFS) ne prend pas en charge de manière fiable. Avec un seul réplica et un StatefulSet, l'ancien pod s'arrête et libère le disque avant que le nouveau ne démarre.

**C'est privé par défaut.** VictoriaMetrics ne dispose d'aucune authentification propre : quiconque peut atteindre le port 8428 peut écrire, interroger et supprimer des séries. Le module l'expose par conséquent sur un équilibreur de charge **interne** (une adresse RFC1918 accessible depuis le VPC — autres charges de travail GKE, ou Cloud Run via un accès VPC direct (Direct VPC egress) — jamais depuis Internet), ne réserve aucune IP publique et ne crée aucune passerelle (Gateway). Ses propres contrôles au moment de la planification (plan-time guards) refusent une Gateway publique sans IAP et un LoadBalancer sans l'annotation `Internal`. Vous y accédez depuis votre poste de travail avec `kubectl port-forward`.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur la création de tableaux de bord. Il s'agit de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs thématiques qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 et 2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, y compris un aller-retour écriture-requête. Tout le monde réalise cette partie.
- **Partie 2 — Labs thématiques.** Un lab par groupe de variables sur le formulaire de déploiement, numérotés par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers les étapes de configuration, d'apply, de vérification, d'exploration et de retour arrière. Trois groupes (Redis, base de données, SQL personnalisé) n'ont aucune action pour VictoriaMetrics ; leurs labs sont courts et le signalent.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* (Verify) indique sur quoi elle s'appuie :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer VictoriaMetrics avec les valeurs par défaut, y accéder de manière privée, écrire un échantillon et l'interroger, et identifier chaque ressource créée | 30–40 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers les équipes et attribuer des libellés d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générés | 15 min | Non (alerte / tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Fixer `application_version`, renommer ce que voient les opérateurs, et identifier quel champ d'identité ne modifie rien | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur et la mémoire de VictoriaMetrics, comprendre pourquoi le nombre de réplicas reste fixé à un, et maintenir l'équilibreur de charge en mode interne | 30 min | Oui (davantage de pods) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Transmettre des variables d'environnement en clair et secrètes au pod — et comprendre pourquoi VictoriaMetrics, qui ne lit que les arguments en ligne de commande, les ignore | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Choisir le type de service et le contrôleur de charge de travail en toute sécurité, et isoler l'espace de noms (namespace) avec une NetworkPolicy | 30 min | Non | Le maillage de services (service mesh) requiert ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Inspecter le disque de bloc sur lequel réside la base de données de séries temporelles et **prouver** que les données survivent au remplacement d'un pod | 30 min | Déjà inclus dans la base de référence (disque de 20 GiB) | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms avec un ResourceQuota dimensionné pour que les mises à jour progressives (rolling updates) continuent de fonctionner | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Examiner le PodDisruptionBudget et les paramètres de répartition, et comprendre pourquoi un deuxième réplica de VictoriaMetrics constitue une seconde base de données distincte | 20 min | Oui (un deuxième pod) | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Lire les sondes de VictoriaMetrics (`liveness_probe` étant la sonde de vivacité), et ajouter une alerte basée sur les métriques | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Ajouter un CronJob planifié qui vérifie VictoriaMetrics depuis l'intérieur du cluster, ainsi qu'une chaîne de jobs ordonnés | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS — et comprendre pourquoi la base de données de séries temporelles ne doit jamais y être déplacée | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur applicatif non root, et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Constater que Redis est explicitement désactivé pour VictoriaMetrics et identifier le rôle du champ restant | 5 min | Non | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Constater que VictoriaMetrics ne possède pas de base de données SQL et que les champs de ce groupe sont donc sans effet | 10 min | Non | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Comprendre comment le disque est sauvegardé sans base de données, et effectuer vous-même un instantané de disque (snapshot) | 20 min | Un instantané de disque | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Constater que les scripts SQL personnalisés n'ont aucune base de données sur laquelle s'exécuter | 5 min | Non | Aucune |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Comprendre l'absence d'adresse publique et les prérequis pour activer la passerelle (Gateway) | 20 min | Uniquement si vous activez la Gateway | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Placer VictoriaMetrics derrière une Gateway avec authentification Google — la seule exposition publique autorisée par le module | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Constater que Cloud Armor et le CDN nécessitent également IAP ici, et ce que le WAF apporte en amont | 35 min | Oui (politique Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'enregistrement des audits du projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer VictoriaMetrics sur GKE Autopilot depuis la plateforme RAD et identifier chaque ressource créée par le module.
- Atteindre en toute sécurité un service privé et non authentifié avec `kubectl port-forward`, y écrire une métrique et l'interroger.
- Expliquer où résident les données de séries temporelles — un PVC en mode bloc à `/victoria-metrics-data` — et prouver qu'elles survivent au remplacement d'un pod.
- Expliquer pourquoi le module refuse un point de terminaison public sans IAP, et l'exposer avec IAP si nécessaire.
- Modifier n'importe quel groupe de paramètres avec **Update**, vérifier le changement sur les objets Kubernetes et Google Cloud en direct, et l'annuler — tout en reconnaissant les paramètres qui ne changent rien ici.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Filestore, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que l'`gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Cloud SQL, Secret Manager et Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="victoriametrics"             # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # Deployment / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy)
export WL="sts/$SERVICE"                   # the baseline is a StatefulSet (Lab 7)
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --limit=1)
export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

`NS`, `SERVICE` et `PREFIX` sont vides tant que le premier déploiement n'est pas terminé ; réexécutez le bloc après la tâche 1. Ce module ne possède pas de base de données : `INSTANCE` et `DB_SECRET` (qui peuvent récupérer l'instance ou le secret d'une autre application dans un projet partagé) ne sont utilisés nulle part ci-dessous.
La tâche 1 lance un port-forward et définit `VM=http://localhost:8428`, l'adresse qu'utilisent tous les labs ci-dessous ; plusieurs labs écrits pour le formulaire générique du socle font référence à `LB_IP`, qui correspond sur ce module à l'adresse **interne** du LoadBalancer, accessible uniquement depuis l'intérieur du VPC.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres nommés dans le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Mises à jour sans risque vs avec risque.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ signalé comme sûr pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **ne disposant pas** de ce fanion affiche un avertissement avant toute modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement en production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors d'une mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet apporté par vos soins.
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** en affichant un message d'erreur qui nomme les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un exemple.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis **Revert** (ou conservez les modifications si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'un changement.
- **Vérifiez en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` du point de terminaison, ou un cycle écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres se sont appliqués avec succès (vert) sans rien modifier (ces cas sont signalés dans la section *Watch out for* de chaque lab). Un apply réussi ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

Le profil de base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer ; il est donc traité ici plutôt que dans un lab dédié.

Ce que les valeurs par défaut vous procurent : un pod VictoriaMetrics (1 vCPU / 1 Gio) dans un **StatefulSet** — l'`workload_type = null` par défaut se résout en un StatefulSet car `stateful_pvc_enabled = true` — avec un PVC de 20 Gio (HDD) `rad-hdd-rwo` à `/victoria-metrics-data` et `fsGroup 3000` ; un Service de type `LoadBalancer` annoté avec `networking.gke.io/load-balancer-type: Internal` ; aucune pas de passerelle (Gateway), aucune IP réservée, aucun proxy Cloud SQL, aucune base de données, aucun secret propre et aucun job d'initialisation. Le socle crée tout de même son bucket `gcs-<service>-backups`. Parce que `max_instance_count = 1`, le HPA fixe le nombre de réplicas à un et aucun PodDisruptionBudget n'est créé.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **VictoriaMetrics (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste sur ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, complétez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis compile l'image VictoriaMetrics avec Cloud Build, crée l'espace de noms et le bucket de sauvegarde, puis le StatefulSet, son PVC et le LoadBalancer interne. Un premier déploiement prend environ **15 à 25 minutes**.

3. Lorsque le déploiement indique qu'il a réussi, réexécutez le bloc de variables d'environnement de la section **Prerequisites**, puis listez le contenu de l'espace de noms et ouvrez un tunnel privé vers le pod :

   ```bash
   kubectl get sts,pods,svc,hpa,pvc -n "$NS"
   export LB_IP=$(kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
   echo "Internal address: $LB_IP"            # RFC1918: reachable from the VPC only

   kubectl port-forward -n "$NS" "pod/$SERVICE-0" 8428:8428 >/dev/null 2>&1 &
   export VM="http://localhost:8428"
   ```

   Le Service écoute sur le port 80 et redirige vers le port 8428, de sorte que les clients situés à l'intérieur du VPC utilisent `http://$LB_IP/` (ou `http://$SERVICE.$NS.svc.cluster.local/` à l'intérieur du cluster) ; le tunnel mène directement au port 8428 du pod. Redémarrez le `port-forward` chaque fois que le pod est remplacé.

Paramètres du groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex. 'us-central1'). Utilisée en secours lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `project_id` | *(requis)* | **No** | Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques en minuscules, sans tirets (par ex. prod, dev, t1) — la limite est fixée par la contrainte de 30 caractères maximum de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que VictoriaMetrics fonctionne :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$VM/health"     # 200
   kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.metadata.annotations}{"\n"}'
   # contains networking.gke.io/load-balancer-type: Internal
   ```

   L'exécution du 2026-08-12 a enregistré le Service répondant avec 200 et le pod `1/1` sans redémarrage. Il a utilisé une adresse publique ; l'adresse interne est la valeur par défaut actuelle et n'a pas été appliquée lors d'une exécution enregistrée.

2. **Écrivez un échantillon et interrogez-le.** Il n'y a pas de connexion : VictoriaMetrics accepte tout ce qui l'atteint. Utilisez son point de terminaison d'importation au format texte Prometheus, puis effectuez un flush pour que l'échantillon soit immédiatement consultable :

   ```bash
   curl -s -X POST "$VM/api/v1/import/prometheus" --data-binary 'lab_marker{lab="task2"} 42'
   curl -s "$VM/internal/force_flush"
   curl -s "$VM/api/v1/query?query=lab_marker"; echo
   # a JSON result containing "lab_marker" and the value "42"
   ```

   Ce sont les points de terminaison documentés à nœud unique de VictoriaMetrics ; cet aller-retour n'a pas été enregistré pour ce lab.

3. Vérifiez où les données sont écrites et comment le processus a été démarré :

   ```bash
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.containers[0].volumeMounts}{"\n"}'   # /victoria-metrics-data
   kubectl get pvc -n "$NS"                                                                       # Bound 20Gi rad-hdd-rwo
   curl -s "$VM/metrics" | grep -E '^vm_(free_disk_space_bytes|data_size_bytes)' | head -5
   curl -s "$VM/flags" | grep -E 'storageDataPath|retentionPeriod|httpListenAddr'
   ```

   `/flags` liste les indicateurs (flags) passés au serveur en cours d'exécution — les trois fixés par le point d'entrée (entrypoint).

4. **Connectez un client depuis l'intérieur du VPC.** Un serveur Prometheus, `vmagent` ou Grafana dans le même VPC écrit dans `http://$LB_IP/api/v1/write` et interroge `http://$LB_IP/` en tant que source de données Prometheus ; un service Cloud Run atteint la même adresse via un accès VPC direct (Direct VPC egress). Tout ce qui se trouve dans le VPC et peut atteindre `$LB_IP` peut également supprimer des données (`/api/v1/admin/tsdb/delete_series`) — gardez le réseau restreint ou placez IAP en amont (Lab 20).

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un Deployment et un compartiment (bucket) **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels l'accès au projet Google Cloud, aux alertes de surveillance et aux notifications doit être accordé (par ex., ['admin@example.com', 'ops@example.com']). |
| `resource_labels` | `{}` | Oui | Libellés fusionnés avec les libellés de chaque ressource (aux côtés des libellés `application`, `deployment`, `tenant`, `managed-by`, `module` propres au module). |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms, le Deployment, les objets de compte de service et les compartiments (buckets). Rien n'est remplacé. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `Homepage_GKE` (exécution représentative du 2026-11-18)*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une seconde adresse et confirmez qu'un second canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$VM/health" >/dev/null; done`) pour voir les panneaux de requêtes et de processeur bouger.

#### Points de vigilance {#watch-out-for}

- Les clés et valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé invalide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité (uptime check) ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils s'affichent · comprendre pourquoi `application_name` est figé · voir ce que fait `application_version` sur un build personnalisé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** l'élément `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `application_name` | `"victoriametrics"` | **Non** | Nom de l'application utilisé dans la dénomination des ressources. Doit commencer par une lettre et contenir uniquement des lettres minuscules, des chiffres et des tirets (1 à 20 caractères). (par ex., "victoriametrics") |
| `application_version` | `"latest"` | Oui | Tag de version de l'image Docker de VictoriaMetrics. Utilisez 'latest' pour la version stable la plus récente, ou épinglez une version spécifique pour des déploiements reproductibles. (par ex., 'latest', 'v1.9.0') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif du déploiement VictoriaMetrics. Alimente la description de la charge de travail GKE et la documentation de la plateforme. (par ex., 'VictoriaMetrics time-series metrics store') |
| `application_display_name` | `"VictoriaMetrics"` | Oui | Nom d'application lisible par l'humain à des fins d'affichage. (par ex., "VictoriaMetrics") |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab Metrics Store"                  # shows up in the dashboard title
description              = "VictoriaMetrics lab deployment"     # see the note below — changes nothing
```

**`description` sur ce module.** Son texte indique qu'il "alimente la description de la charge de travail GKE". Ce n'est pas le cas : la valeur atteint la description de l'application du socle, qu'aucune ressource ne lit, de sorte que rien dans le cluster ou le projet ne change.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `Homepage_GKE` (exécution représentative du 2026-11-18)*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Metrics Store"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Pour aller plus loin {#explore-further-1}

- **Montée de version (version bump) :** définissez `application_version` sur un tag de version de VictoriaMetrics tel que `v1.148.0` (celui que `latest` compile déjà) ; le tag devient l'argument de build `VM_VERSION` de l'image, il doit donc s'agir d'un tag publié par VictoriaMetrics, avec le `v` initial. L'exemple `v1.9.0` de la description est une version très ancienne. Surveillez **Cloud Build → History** pour un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image recompilée sous un tag réutilisé est tout de même récupérée (pulled).

#### Points de vigilance {#watch-out-for-1}

- Une montée de version recompile l'image — elle teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- Le profil de base (baseline) est un StatefulSet à un seul réplica (replica), de sorte qu'un déploiement de version arrête l'ancien pod avant que le nouveau ne démarre : l'ingestion s'interrompt pendant cet intervalle, et les clients tels que `vmagent` mettent en cache (buffer) et réessayent.

#### Rétablir {#revert-1}

```hcl
application_display_name = "VictoriaMetrics"
description              = "VictoriaMetrics — a fast, Prometheus-compatible time-series database for metrics storage"
application_version      = "latest"     # only if you bumped it; triggers another build
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner le CPU et la mémoire de VictoriaMetrics, comprendre pourquoi le service reste sur un seul réplica et voir quels paramètres d'exécution ne sont appliqués qu'à la création de la charge de travail.

**Vous allez :** lire les ressources du pod · modifier `memory_limit` et voir le pod remplacé · lire l'annotation interne de LoadBalancer · constater que le plan refuse un LoadBalancer public.
**Durée :** 25 min · **Coût :** le pod plus grand est facturé à sa taille jusqu'à ce que vous fassiez un retour arrière · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Définissez sur true pour déployer l'infrastructure de l'application. Lorsque cette valeur est fausse, seules les ressources partagées (secrets, stockage, IAM) sont créées sans déployer la charge de travail GKE proprement dite. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (VPA). Lorsqu'il est activé, le HPA basé sur le CPU/la mémoire est désactivé pour éviter les conflits. Le VPA optimise automatiquement les requêtes de ressources. (par ex. false) |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods à maintenir en permanence. Pour VictoriaMetrics, définissez au moins sur 1 pour éviter les démarrages à froid lors du chargement de l'index. Doit être inférieur ou égal à max_instance_count. (par ex. 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas de pods autorisés à s'exécuter simultanément. Pour VictoriaMetrics sans mode distribué, 1 est typique. Doit être supérieur ou égal à min_instance_count. (par ex. 1, 3) |
| `timeout_seconds` | `300` | Oui | Délai d'attente (timeout) des requêtes en secondes (0-3600). Temps maximal qu'une requête peut prendre. (par ex. 300) |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE. VictoriaMetrics n'utilise pas Cloud SQL — cela doit rester faux sauf si vous exécutez un sidecar personnalisé aux côtés de VictoriaMetrics. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image du conteneur VictoriaMetrics dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des récupérations dans les environnements de production. |
| `service_annotations` | voir `variables.tf` | Oui | Annotations sur le service Kubernetes. La valeur par défaut rend le LoadBalancer INTERNAL : une adresse RFC1918 accessible depuis le VPC (charges de travail sur GKE, ou sur Cloud Run via un accès VPC direct) et jamais depuis Internet. VictoriaMetrics ne dispose pas de sa propre authentification, un LoadBalancer public est donc refusé au moment du plan. |
| `service_labels` | `{}` | Oui | Libellés (labels) personnalisés appliqués spécifiquement à la ressource de service Kubernetes. (par ex. &#123; category = "production", tier = "database" }) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Oui | Tag de l'image Cloud SQL Auth Proxy. Non applicable — VictoriaMetrics n'a pas de base de données Cloud SQL. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée au conteneur VictoriaMetrics. (par ex. '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée au conteneur VictoriaMetrics. VictoriaMetrics bénéficie d'une marge de cache de pages du système d'exploitation pour la vitesse des requêtes ; maintenez sa propre utilisation sous ~50 % de la mémoire disponible. ~1 Go de RAM par million de séries temporelles actives constitue la directive de mise à l'échelle en amont. (par ex. '1Gi', '4Gi') |

**Ce que font réellement ces paramètres.** `cpu_limit` et `memory_limit` dimensionnent le conteneur (l'objet `container_resources` du groupe 0 est déclaré mais non transmis — utilisez ces deux-là). `min_instance_count` / `max_instance_count` pilotent le HPA, et tous deux ont pour valeur par défaut `1` — conservez-les ainsi : chaque réplica StatefulSet obtient son **propre** PVC, de sorte qu'un deuxième réplica serait une deuxième base de données vide derrière le même Service, et les écritures et requêtes seraient partagées entre elles. `service_annotations` porte l'annotation de répartiteur de charge `Internal` — sa suppression est refusée au moment du plan (Étape 1). `enable_cloudsql_volume` et `cloud_sql_proxy_version` n'ont aucune base de données sur laquelle agir ; gardez le volume désactivé. `enable_image_mirroring` met l'image de base en amont en miroir dans Artifact Registry.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
memory_limit = "2Gi"     # upstream guidance: about 1 GiB per million active series
cpu_limit    = "1000m"
```

Ensuite, essayez séparément la protection — soumettez ceci et lisez l'erreur du plan :

```hcl
service_annotations = {}   # drop the Internal annotation
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. La première modification remplace le pod par la nouvelle taille : l'ancien pod s'arrête avant que le nouveau ne démarre, attendez-vous donc à une courte interruption. La seconde échoue au niveau du plan avec le message *"A LoadBalancer Service without the networking.gke.io/load-balancer-type = Internal annotation … puts VictoriaMetrics on the internet unauthenticated."* et ne modifie rien.

#### Étape 3 — Vérifier {#step-3--verify-2}

*La nouvelle taille est lue à partir du code (`App_GKE/container_sizes.tf`) ; la protection par annotation a été testée au niveau du plan lors de son ajout (18-11-2026). Non réexécuté pour ce lab.*

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.containers[0].resources}{"\n"}'
# limits: cpu 1, memory 2Gi (Autopilot can round a size up to one it allows)
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 1  MAXPODS 1
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.metadata.annotations}{"\n"}'
```

#### Pour aller plus loin {#explore-further-2}

- `curl -s "$VM/metrics" | grep -E '^process_resident_memory_bytes|^vm_cache_size_bytes'` indique la proportion de la limite utilisée par VictoriaMetrics ; l'amont recommande de maintenir sa propre utilisation en dessous d'environ la moitié de la mémoire, laissant le reste au cache de pages.

#### Points de vigilance {#watch-out-for-2}

- Une modification de `cpu_limit`/`memory_limit` remplace le pod : les métriques ne sont pas collectées pendant la courte interruption.
- N'augmentez pas `max_instance_count` au-dessus de 1 — voir la note ci-dessus.
- `enable_vertical_pod_autoscaling = true` supprime le HPA ; avec un seul réplica, cela est autorisé, mais ce n'est pas testé sur ce module.

#### Rétablir {#revert-2}

```hcl
memory_limit = "1Gi"
cpu_limit    = "1000m"
service_annotations = { "networking.gke.io/load-balancer-type" = "Internal" }
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — des valeurs textuelles en tant que variables d'environnement, des secrets de Secret Manager via la synchronisation GKE Secret Manager, et des valeurs textuelles ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement textuelles · observer une valeur nommée comme un jeton (token) devenir un `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques pour le conteneur VictoriaMetrics sous forme de paires clé-valeur. (par ex. &#123; QDRANT__LOG_LEVEL = "INFO" }) |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associe le nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création ou la mise à jour d'un secret avant de procéder aux opérations dépendantes. (par ex. 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets. (par ex. '2592000s' pour 30 jours) |

**VictoriaMetrics ne lit pas les variables d'environnement.** Il est configuré uniquement par des arguments en ligne de commande, et le point d'entrée (entrypoint) de l'image transmet un ensemble fixe (`-storageDataPath`, `-httpListenAddr`, `-retentionPeriod`) sans `-envflag.enable`, le paramètre qui lui permettrait de lire des arguments depuis l'environnement. Ce lab illustre par conséquent le mécanisme de transmission du socle — les variables atteignent la spécification du pod — mais VictoriaMetrics les ignore lui-même. L'exemple de la description, `QDRANT__LOG_LEVEL`, appartient à un autre produit. Modifier la rétention ou tout autre argument nécessite une modification du point d'entrée de l'image, ce qui ne figure pas sur le formulaire.

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant entraîne l'échec du déploiement). Éinglez le réplica sur votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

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

**Mise à jour**. Le secret est ajouté au SecretSync, les secrets Kubernetes sont mis à jour et le pod est redémarré (rolling update). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `Homepage_GKE` (exécuté le 18-11-2026)*, qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   <the service URL>/health
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe lab-gke-api-key --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `1/1 Running` constitue en soi une preuve ici : un élément `secretKeyRef` impossible à résoudre empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes effectue une rotation toutes les **120 s** environ, de sorte qu'en ~1 à 2 minutes, `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom comportant un double souligné (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait tourner (rotate) rien du tout — il planifie uniquement des notifications.
- Les valeurs modifiées par rotation atteignent le secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

<!-- translated-from: docs/labs/VictoriaMetrics_GKE.md @ ce7fdd13 sha256:5aae1e308e50 -->

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** choisir le type de Service et le contrôleur de charge de travail en toute sécurité pour une base de données non authentifiée, et isoler l'espace de noms avec une NetworkPolicy sans couper le trafic légitime.

**Vous allez :** voir quels types de Service le module accepte · configurer le délai de grâce (grace period) et l'affinité de session · activer la segmentation réseau et prouver que VictoriaMetrics dessert toujours les requêtes au sein de l'espace de noms.
**Durée :** 25 min · **Coût :** nul · **Prérequis / configuration externe :** le service mesh nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDR `prereq_*` s'appliquent uniquement à un cluster intégré (inline).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection d'Istio service mesh pour l'espace de noms de l'application. Nécessite que Cloud Service Mesh ou Anthos Service Mesh soit installé sur le cluster. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes. Utilisez 'ClusterIP' pour un accès interne au cluster (recommandé pour les charges de travail de base de données), 'LoadBalancer' pour un accès externe, ou 'NodePort'. (ex. : 'ClusterIP', 'LoadBalancer' ou 'NodePort') |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes. Utilisez 'StatefulSet' (recommandé pour VictoriaMetrics) pour une identité de pod stable et des redémarrages ordonnés, ou 'Deployment' pour un fonctionnement sans état (stateless) avec un stockage adossé à GCS. (ex. : 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Oui | Secondes pendant lesquelles Kubernetes attend après un SIGTERM avant une fermeture forcée. Augmentez cette valeur pour permettre à VictoriaMetrics de vider ses écritures en cours (flush). Plage valide : 0 à 3600. (ex. : 60) |
| `enable_network_segmentation` | `false` | **Non** | Active les NetworkPolicies Kubernetes pour la micro-segmentation. (ex. : false) |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE sur lequel déployer. Laissez vide pour une découverte automatique. (ex. : 'gke-cluster-1') |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour le déploiement. Laissez vide pour le générer automatiquement à partir de application_name et tenant_id. (ex. : 'victoriametrics-prod'). Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site et ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"None"` | Oui | Mode d'affinité de session pour le Service Kubernetes. (ex. : 'None' ou 'ClientIP') |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes que Terraform attend pour que le déploiement Kubernetes se termine. (ex. : 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster GKE cible. (ex. : 'primary') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; la plateforme trouve le cluster par elle-même. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement pour le CIDR du sous-réseau primaire VPC intégré. |
| `prereq_gke_pod_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire des pods GKE intégrés. |
| `prereq_gke_service_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire des services GKE intégrés. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez null pour deviner : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

**Type de Service et contrôleur sur ce module.**

- `service_type` : `LoadBalancer` (par défaut) n'est sûr qu'avec l'annotation `Internal` (Lab 4) ;
  `ClusterIP` supprime l'adresse VPC et ne laisse que l'accès intra-cluster et `port-forward`.
  `NodePort` n'est pas couvert par la protection du module — évitez-le : il ouvre un port sur chaque nœud.
- `workload_type` : laissez-le à `null`. Avec le PVC activé, cela se résout en `StatefulSet`, ce qui arrête
  l'ancien pod avant de lancer le nouveau, de sorte que le verrou du répertoire de données de VictoriaMetrics est toujours libéré.
  `"Deployment"` avec le PVC activé fait échouer le plan. La suggestion de la description d'un Deployment avec
  un « stockage adossé à GCS » n'est pas une configuration fonctionnelle (Lab 7).
- `deployment_strategy` n'affecte qu'un Deployment, il n'a donc aucun effet sur la configuration de base ; le wrapper
  le transmet toutefois au module socle bien que sa description indique « Non référencé ».
- `extra_service_ports` est déclaré sur ce module mais n'est pas transmis (il n'apparaît pas sur le
  formulaire).

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
session_affinity                 = "None"
termination_grace_period_seconds = 90     # let VictoriaMetrics flush to disk on shutdown
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Update**. Une NetworkPolicy est créée et la modification du modèle de pod (délai de grâce) redémarre le pod —
redémarrez votre `port-forward` ensuite. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `Homepage_GKE` (exécuté de référence du 18/11/2026)*, qui appelle le même code socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get networkpolicy -n "$NS"                                   # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.terminationGracePeriodSeconds}{"\n"}'   # 90

# Same-namespace clients still reach it
kubectl run vm-np -n "$NS" --rm -i --restart=Never --image=curlimages/curl:8.11.1 -- \
  curl -s -o /dev/null -w '%{http_code}\n' "http://$SERVICE/health"                  # 200
```

#### Pour aller plus loin {#explore-further-4}

- Répétez la dernière commande avec `-n default` (et le nom complet
  `http://$SERVICE.$NS.svc.cluster.local/health`) : avec la segmentation activée, elle devrait expirer (timeout).
  **Cela inclut Prometheus ou Grafana dans d'autres espaces de noms** — cartographiez d'abord vos clients réels.
- Définissez `service_type = "ClusterIP"` : l'adresse interne disparaît ; `port-forward` fonctionne toujours.

#### Points de vigilance {#watch-out-for-4}

- N'activez la segmentation qu'après avoir cartographié qui écrit et effectue des requêtes vers VictoriaMetrics. La politique
  autorise le trafic à l'intérieur de l'espace de noms ainsi qu'en provenance des plages du load-balancer et des sondes de santé de Google.
  Le fait qu'elle admette un client VPC du LoadBalancer interne n'a pas été testé.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors de l'apply avec
  l'erreur `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** comprendre le disque de blocs sur lequel repose la base de données de séries temporelles, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** inspecter le StatefulSet, le PVC et `fsGroup` créés par la configuration de base · écrire un échantillon, remplacer le pod et relire l'échantillon par une requête · comprendre pourquoi le chemin du PVC et le repli (fallback) GCS ne doivent pas être modifiés.
**Durée :** 30 min · **Coût :** le disque de 20 GiB fait déjà partie de la configuration de base · **Prérequis / configuration externe :** la redirection de port (port-forward) de la tâche 1.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **Non** | Active un Persistent Volume Claim pour le StatefulSet. OBLIGATOIRE pour VictoriaMetrics — ses fichiers de données sur disque local mappés en mémoire (mmap) ne sont pas compatibles avec GCS FUSE ; cela doit rester vrai pour que VictoriaMetrics puisse fonctionner. Lorsqu'il est vrai sans workload_type explicite, se résout automatiquement en 'StatefulSet'. (ex. : true) |
| `stateful_pvc_size` | `"20Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Dimensionnez le PVC pour contenir toute la fenêtre de rétention des données de séries temporelles ingérées plus la marge de fusion (overhead de ~20 % d'espace libre recommandé). (ex. : '20Gi', '50Gi') |
| `stateful_pvc_mount_path` | `"/victoria-metrics-data"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur VictoriaMetrics où le PVC par pod est monté. (ex. : '/victoriametrics/storage') |
| `stateful_pvc_storage_class` | `"rad-hdd-rwo"` | **Non** | StorageClass Kubernetes pour les PVC du StatefulSet. Vaut par défaut 'rad-hdd-rwo' (HDD pd-standard ; une classe créée par le module, car un disque de la classe 'standard' propre à GKE ne peut pas prendre l'instantané (snapshot) requis par la sauvegarde) : VictoriaMetrics tolère de faibles IOPS, et le disque dur (HDD) pioche dans le quota beaucoup plus large DISKS_TOTAL_GB au lieu du quota strict SSD_TOTAL_GB. Utilisez 'standard-rwo' (Balanced PD) ou 'premium-rwo' pour des IOPS plus élevées. La classe du disque d'un site est fixée lors de sa création. (ex. : 'rad-hdd-rwo', 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un service sans tête (headless service) pour le StatefulSet afin de permettre des identités réseau stables. (ex. : true) |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés et supprimés. 'OrderedReady' est requis pour des redémarrages sécurisés de VictoriaMetrics. (ex. : 'OrderedReady' ou 'Parallel') |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Utilisez 'RollingUpdate' pour des mises à jour sans interruption. (ex. : 'RollingUpdate' ou 'OnDelete') |
| `stateful_fs_group` | `3000` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. VictoriaMetrics s'exécute en tant qu'UID 1000/GID 2000 ; le fsGroup 3000 (valeur par défaut du chart Helm de VictoriaMetrics) garantit que le PVC dispose des droits d'écriture pour le groupe. Définissez à 0 pour laisser fsGroup non défini. (ex. : 3000) |

**Pourquoi un disque de blocs.** VictoriaMetrics conserve un fichier de verrouillage et des parties mappées en mémoire dans son répertoire de données pendant toute la durée de vie du processus. Les règles de verrouillage du dépôt placent ce type d'état sur un PVC de blocs, jamais sur GCS FUSE ou NFS ; la description `stateful_pvc_enabled` dit la même chose (« REQUIRED … must stay true »). Les valeurs par défaut les suivent : un disque `rad-hdd-rwo` (HDD) de 20 GiB à `/victoria-metrics-data`, avec `fsGroup 3000` pour que le disque soit accessible en écriture pour le groupe.

**Trois paramètres de ce groupe peuvent rompre ce comportement silencieusement.**

- `stateful_pvc_mount_path` n'est pas update-safe : le point d'entrée (**entrypoint**) **intègre en dur**
  `-storageDataPath=/victoria-metrics-data`. Montez le disque n'importe où ailleurs et VictoriaMetrics continue
  d'écrire dans `/victoria-metrics-data` sur le disque éphémère du pod — sain, mais vide après chaque
  redémarrage. Laissez-le sur la valeur par défaut.
- `stateful_pvc_enabled = false` bascule la configuration vers un volume GCS FUSE au même chemin,
  ce qui correspond exactement au stockage que VictoriaMetrics ne peut pas utiliser. Le module ne crée par ailleurs aucun compartiment (bucket) pour ce volume (sa liste de compartiments de stockage est vide), de sorte que le point de montage ne pointe vers rien. Non testé ;
  ne l'utilisez pas.
- `stateful_pvc_storage_class` : la valeur par défaut est `rad-hdd-rwo` (HDD, `pd-standard`). Ne définissez pas
  `standard` : un tel disque ne peut pas prendre l'instantané de la sauvegarde. Le disque dur (HDD) est le choix le plus économique et consomme le
  quota `DISKS_TOTAL_GB` le plus large ; un changement n'affecte que les nouveaux PVC.

`stateful_pvc_size` doit pouvoir contenir toute la fenêtre de rétention de **12 mois** plus environ 20 % d'espace libre pour les fusions. La rétention est fixée par l'image ; ce n'est pas une variable.

#### Étape 1 — Configurer {#step-1--configure-5}

Rien à modifier — ce sont les valeurs par défaut de la configuration de base :

```hcl
stateful_pvc_enabled       = true
stateful_pvc_size          = "20Gi"
stateful_pvc_mount_path    = "/victoria-metrics-data"   # must match the entrypoint's -storageDataPath
stateful_pvc_storage_class = "rad-hdd-rwo"
stateful_fs_group          = 3000
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Rien à appliquer. Passez directement à Verify.

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `Homepage_GKE` (exécuté de référence du 18/11/2026)*, qui appelle le même code socle,
pour le câblage du StatefulSet et du PVC. Le test d'écriture-remplacement-lecture ci-dessous n'a pas été exécuté sur ce module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 20Gi rad-hdd-rwo
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 3000

# Write, replace the pod, read back
curl -s -X POST "$VM/api/v1/import/prometheus" --data-binary 'lab_marker{lab="7"} 7'
curl -s "$VM/internal/force_flush"
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl port-forward -n "$NS" "pod/$SERVICE-0" 8428:8428 >/dev/null 2>&1 &
sleep 3
curl -s "$VM/api/v1/query?query=lab_marker" | grep -o '"lab":"7"'            # "lab":"7"
```

Un échantillon récupéré après le remplacement du pod a bien été lu depuis le PVC, et non depuis la mémoire.

#### Pour aller plus loin {#explore-further-5}

- `curl -s "$VM/metrics" | grep -E '^vm_free_disk_space_bytes'` — l'espace libre que VictoriaMetrics
  perçoit sur le PVC. Il cesse d'accepter les écritures lorsque cet espace devient insuffisant, surveillez-le donc (Lab 10).
- `kubectl get pv "$(kubectl get pvc data-$SERVICE-0 -n "$NS" -o jsonpath='{.spec.volumeName}')" -o jsonpath='{.spec.csi.volumeHandle}{"\n"}'`
  nomme le disque persistant sous-jacent à la réclamation (le Lab 17 en prend des instantanés).

#### Points de vigilance {#watch-out-for-5}

- Une valeur de `stateful_pvc_size` plus grande agrandit le disque existant lors de la mise à jour suivante. Un disque ne peut pas rétrécir :
  une taille plus petite bloque l'exécution du plan.
- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet.
- La suppression du déploiement (Task 6) supprime le PVC et tous les échantillons qu'il contient.
- Une mise à jour de StatefulSet échoue parfois avec le message *"Missing Resource Identity After Update"* (un bogue du fournisseur). Exécutez **Update** à nouveau sans modification.

#### Rétablir {#revert-5}

Rien à annuler.

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner le nombre total de processeurs, de mémoire et d'objets que l'espace de noms peut utiliser, avec une taille suffisante pour que les déploiements normaux passent toujours.

**Vous allez :** créer un ResourceQuota avec une marge de sécurité · lire l'utilisation en direct par rapport à celui-ci · voir le plan rejeter une valeur de mémoire sous forme d'entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application. |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
quota_max_pods        = "20"
quota_max_services    = "10"
quota_max_pvcs        = "5"
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `Homepage_GKE` (exécuté de référence du 18/11/2026)*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` montre le ou les pods en cours d'exécution — l'application plus le sidecar proxy — largement en dessous de `Hard`.

#### Pour aller plus loin {#explore-further-6}

- Définir `quota_memory_requests = "8"` : le plan échoue sur la validation de variable avant que quoi que ce soit ne change.
- Réduire le quota juste au-dessus de l'utilisation actuelle (par exemple `quota_cpu_requests` égal à la valeur utilisée) et effectuer une montée de version ou un `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surtension est refusé (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Dimensionnez pour le pic, pas pour l'état stable.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les mises à jour progressives (rolling updates).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Maintenir l'application en service lors de perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas entre domaines de défaillance.

**Vous allez :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · ajouter des contraintes de répartition topologique (topology spread constraints) et les voir sur le spec du pod · apprendre quelles valeurs de PDB bloquent les drains indéfiniment.
**Durée :** 20 min · **Coût :** un deuxième pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods disponibles lors de perturbations volontaires. (par exemple, '1') |
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget Kubernetes pour limiter l'indisponibilité des pods lors de perturbations volontaires. |

**Pour VictoriaMetrics spécifiquement**, deux réplicas correspondent à deux pods StatefulSet dotés de disques **distincts** — deux bases de données indépendantes derrière un même Service, chacune recevant environ la moitié des écritures et répondant aux requêtes à partir de sa propre moitié. Ce lab passe à deux uniquement pour montrer le PDB et les paramètres de répartition ; revenez en arrière immédiatement et supprimez le deuxième disque. Une version hautement disponible de VictoriaMetrics est la version cluster, que ce module ne déploie pas.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
enable_topology_spread       = true
topology_spread_strict       = false  # safe with few replicas/zones
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Le PDB est mis à jour, le modèle de pod intègre les contraintes de répartition (un déploiement progressif ou rollout), et le HPA passe à 2. ~5–10 minutes. Sur un StatefulSet (si vous avez conservé le Lab 7), vous risquez de voir l'erreur du fournisseur « Missing Resource Identity » — relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `Homepage_GKE` (exécuté de référence du 18/11/2026)*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Pour aller plus loin {#explore-further-7}

- Définir `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica arrondi à l'entier supérieur donne un, donc un seul pod ne peut jamais être évincé volontairement.
- Définir `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant tous les réplicas bloquerait définitivement les drains de nœuds.
- `topology_spread_strict = true` avec deux réplicas s'exécute généralement toujours sur Autopilot ; avec plus de réplicas que de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque chaque drain et chaque mise à niveau GKE. Conservez une marge.
- `pdb_min_available = "1"` sur un réplica unique autorise zéro perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 1
max_instance_count     = 1
pdb_min_available      = "1"
enable_topology_spread = false
```

Supprimez le disque du deuxième pod : `kubectl delete pvc data-$SERVICE-1 -n "$NS"`.

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Comprendre quels paramètres de sonde (probe) sont actifs sur VictoriaMetrics et ajouter une surveillance basée sur les métriques qui ne dépend pas d'un point de terminaison public.

**Vous allez :** lire les sondes en direct · voir quelles variables les pilotent · ajouter une règle d'alerte · comprendre pourquoi aucun test de disponibilité (uptime check) n'est créé sur un service privé.
**Durée :** 20 min · **Coût :** aucun · **Prérequis / configuration externe :** l'élément `support_users` du Lab 2 si vous souhaitez que l'alerte notifie quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes. Utilise /health (le point de terminaison de vivacité dédié de VictoriaMetrics). Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes. VictoriaMetrics expose /health. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). Surveille la disponibilité du service. Exemple : &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage. VictoriaMetrics expose /health une fois totalement prêt à traiter les requêtes. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité. VictoriaMetrics dispose d'un seul point de terminaison /health partagé par les vérifications de démarrage et de vivacité — il n'existe pas de chemin distinct dédié uniquement à la disponibilité (readiness). Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le pod via la configuration de VictoriaMetrics : toutes deux sont des requêtes HTTP `/health` sur le port 8428 — la sonde de démarrage autorise 10 × 10 secondes après 15 secondes, la sonde de vivacité s'exécute toutes les 30 secondes après 30 secondes. `liveness_probe` pilote également la sonde de disponibilité (readiness) et, si vous activez un jour la Gateway (Lab 20), sa vérification de santé — qui requiert un code HTTP 200 littéral ; `/health` répond par `200 OK`. `startup_probe_config` et `health_check_config` contiennent les mêmes chemins mais ne sont **pas utilisés** sur ce module. L'exécuté du 12/08/2026 a défini les sondes sur `/health` précisément pour cette raison de code 200 littéral.

**`uptime_check_config` n'a rien à vérifier par défaut.** Un test de disponibilité (uptime check) nécessite un hôte public ; le LoadBalancer interne n'en a pas, le socle l'ignore donc.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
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

**Update**. Une règle d'alerte est créée ; le pod n'est pas modifié. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `Homepage_GKE` (exécuté de référence du 18/11/2026)*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.containers[0].livenessProbe.httpGet.path}{"  "}{.spec.containers[0].readinessProbe.httpGet.path}{"  "}{.spec.containers[0].startupProbe.httpGet.path}{"\n"}'
# /health  /health  /health
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE"   # none
```

#### Pour aller plus loin {#explore-further-8}

- VictoriaMetrics se supervise lui-même sur `$VM/metrics` (taux d'ingestion, séries actives, disque libre). Scrapez-le avec `vmagent` ou Prometheus dans VictoriaMetrics lui-même, et déclenchez une alerte sur `vm_free_disk_space_bytes` — une saturation du disque stoppe l'ingestion.
- Modifiez `health_check_config` et appliquez : les sondes du pod ne changent pas — ce qui confirme quelle variable est active.

#### Points de vigilance {#watch-out-for-8}

- **Ne pointez pas `liveness_probe` vers un chemin qui redirige ou renvoie 204** : le pod reste Ready (Prêt) et seul la Gateway (si activée) échoue.
- Activer `uptime_check_config` ne change rien tant que le service est privé.

#### Rétablir {#revert-8}

```hcl
alert_policies = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objective:** exécutez vos propres jobs dans un ordre contrôlé et un CronJob planifié qui vérifie VictoriaMetrics depuis l'intérieur du cluster.

**Vous allez :** ajouter une chaîne de deux jobs ordonnés · ajouter un CronJob qui interroge `/health` et l'exécuter à la demande · ajouter un service jumeau `nginx` et lire l'URL injectée par le socle.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes pour les tâches d'initialisation. VictoriaMetrics ne nécessite aucune initialisation par défaut ; ne fournissez des jobs que pour des tâches de migration ou de chargement de données personnalisées. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, pas leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut est ici false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 s et son dépendant ont tous deux affiché active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou donnez au dépendant une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les init jobs s'y terminent avant la création du service. |
| `cron_jobs` | `[]` | Oui | Liste des CronJobs à déployer aux côtés de VictoriaMetrics (par exemple, pour les tâches de maintenance de rétention/compaction). |
| `additional_services` | `[]` | **Non** | Liste des services Kubernetes supplémentaires à déployer aux côtés de VictoriaMetrics (par exemple, sidecars, services d'assistance). La suppression d'une entrée dotée d'un persistent_volume entraîne la suppression de ce disque et de ses données. |

VictoriaMetrics ne nécessite aucun job d'initialisation et la liste par défaut est vide, il n'y a donc rien à reformuler. Aucun des deux jobs ci-dessous ne touche à une base de données : définissez `needs_db = false` afin qu'aucun proxy Cloud SQL ne soit attaché. L'exécution du 2026-08-12 a créé un vrai CronJob suspendu sur ce module.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {
    name             = "lab-base"
    image            = "curlimages/curl:8.11.1"
    command          = ["sh", "-c"]
    args             = ["echo base start; sleep 45; echo base done"]
    execute_on_apply = true           # Terraform WAITS for it -> dependents start after it COMPLETES
    needs_db         = false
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
  name     = "lab-vm-check"
  schedule = "0 3 * * *"              # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  args     = ["curl -fsS http://<service-name>/health"]   # paste the value of $SERVICE
}]
additional_services = [{
  name  = "nginx"                     # -> Service <SERVICE>-nginx, env NGINX_URL
  image = "nginx:alpine"
  port  = 80
}]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour**. De nouveaux jobs, un CronJob, un déploiement + un service pour `nginx`, et un redémarrage de VictoriaMetrics (qui intègre `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE

kubectl get cronjob "$SERVICE-lab-vm-check" -n "$NS"
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-vm-check -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                               # the /health response

kubectl get deploy,svc -n "$NS" | grep nginx                            # <SERVICE>-nginx
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}={.value}{"\n"}{end}' | grep NGINX_URL
```

Le CronJob s'exécute dans l'espace de noms de VictoriaMetrics, de sorte que le nom de service nu se résout ; le service écoute sur le port 80. Remplacez `<service-name>` par la sortie de `echo $SERVICE` avant de soumettre.

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et réexécutez (modifiez son `args` pour que le job soit recréé) : les deux jobs démarrent désormais à la même seconde — `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` fait en sorte que Terraform attende leur **achèvement**.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- VictoriaMetrics n'utilise pas `NGINX_URL` ; le service jumeau illustre uniquement le mécanisme.
- Les pods jumeaux sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`).

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objective:** Activez l'autorisation binaire (Binary Authorization) pour cette application, observez ce qu'elle fait et ne fait pas, et comprenez la configuration du pipeline Cloud Build déclenché par GitHub et du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre du cluster ainsi que la politique du projet · constater que la politique par défaut ne bloque rien · parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Activer le déclencheur automatisé Cloud Build pour la CI/CD (par exemple, false). |
| `github_repository_url` | `""` | Oui | URL du dépôt GitHub pour la CI/CD automatisée (par exemple, 'https://github.com/username/repo'). |
| `github_token` | `""` | Oui | Jeton d'accès personnel GitHub (PAT). Requis lorsque enable_cicd_trigger est défini sur true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration du déclencheur Cloud Build pour le pipeline CI/CD automatisé. Exemple : &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Automated build and deployment trigger", substitutions = &#123; } }. |
| `enable_cloud_deploy` | `false` | **Non** | Activer Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes du pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les vérifie et que la politique du projet exige des attestations. Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (le formulaire prévient : paramètre non update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. ~5-8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Homepage_GKE` (exécution représentative du 2026-11-18)*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster vérifie les images. Les deux sont définis dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une politique exigeant des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestateur de la politique, y compris lors des retours arrière. `Services_GCP` possède son propre attestateur, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. Testez ceci uniquement dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus `image policy webhook`.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte l'ensemble des charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur de CI/CD est refusé au moment du plan — les versions proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms dédiés à chaque étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS partagé où l'application écrit, prouver que les fichiers survivent au remplacement d'un pod, et comprendre que la VM NFS fournit également Redis.

**Vous allez :** déplacer le point de montage vers un nouveau chemin et un nouveau nom de volume · écrire, redémarrer, lire · comparer `NFS_SERVER_IP` avec `REDIS_HOST` · définir l'échéance du job (Job deadline).
**Temps :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE en tant que volume persistant partagé. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (ex. : '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Ne déplacez jamais la base de données de séries temporelles sur ce partage.** Le fichier de verrouillage et les parties mappées en mémoire de VictoriaMetrics nécessitent un appareil à blocs (Lab 7) ; le NFS est la classe de stockage exclue par les règles de verrouillage du dépôt. VictoriaMetrics n'utilise le partage pour rien, ce lab montre donc uniquement le mécanisme. Les outils propres à l'image ne sont pas nécessaires : le lab lit le point de montage à partir de la spécification du pod et écrit via un pod jetable.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
job_active_deadline_seconds = 1800
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour**. Le modèle de pod change et le StatefulSet remplace son pod — redémarrez votre `port-forward`. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Homepage_GKE` (exécuté de référence le 18/11/2026)*, qui appelle le même code du module socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared               lab-nfs-vol
# /victoria-metrics-data    (the PVC — unchanged)
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].env[*]}{.name}={.value}{"\n"}{end}' | grep NFS_SERVER_IP
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-11}

- Confirmez que les données de séries temporelles n'ont pas bougé : `curl -s "$VM/flags" | grep storageDataPath` affiche toujours `/victoria-metrics-data`, le PVC.

#### Points de vigilance {#watch-out-for-11}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Les stockages basés sur le verrouillage (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-11}

```hcl
enable_nfs                  = false
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
job_active_deadline_seconds = 3600
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root, et le chiffrer avec une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec gestion des versions · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Temps :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

**VictoriaMetrics lui-même n'a besoin d'aucun bucket et ne doit pas conserver ses données sur l'un d'eux.** Les descriptions `storage_buckets` et `gcs_volumes` indiquent qu'un « bucket de stockage VictoriaMetrics » est ajouté automatiquement ; il n'en est rien — la liste des buckets du module est vide, et le seul bucket présent dans le socle de base est le `gcs-<service>-backups` du module socle (Foundation). Ce lab montre le mécanisme GCS Fuse avec un bucket que vous ajoutez, monté à un endroit où VictoriaMetrics n'écrit pas.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Buckets Cloud Storage à créer en plus du bucket de stockage VictoriaMetrics. |
| `gcs_volumes` | `[]` | **Non** | Montages de volumes GCS FUSE via le pilote CSI. Le bucket de stockage VictoriaMetrics est ajouté automatiquement ; utilisez ceci pour des volumes supplémentaires. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés (keyring) CMEK KMS et une clé de chiffrement de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK des images de conteneurs dans Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneurs sans tag d'Artifact Registry. (ex. : true) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement basé sur le module socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. Définissez sur 0 pour désactiver. (ex. : 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement basé sur le module socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |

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
  # mount_options REPLACES the defaults, so restate them
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `Homepage_GKE` (exécuté de référence le 18/11/2026)*, qui appelle le même code du module socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
gcloud storage cp - "gs://gcs-$SERVICE-assets/probe.txt" <<< "hello-gcs"
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\n"}{end}'   # includes /srv/gcs
```

VictoriaMetrics ne lit jamais le point de montage, ce lab prouve donc seulement que le bucket est provisionné, chiffré et monté. L'écriture à travers le point de montage depuis l'intérieur du conteneur n'a pas été testée sur ce module.

#### Pour aller plus loin {#explore-further-12}

- **Ne montez jamais un bucket sur `/victoria-metrics-data`.** Un montage GCS à cet endroit remplacerait le PVC en tant que répertoire de données de VictoriaMetrics — le stockage qu'il ne peut pas utiliser. Le plan refuse un chemin de montage GCS égal au chemin du PVC.
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **ainsi que son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé gère sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification lors du plan).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** constater que Redis est désactivé pour VictoriaMetrics et comprendre le rôle du seul champ restant.

**Vous allez :** confirmer qu'aucune variable Redis n'atteint le pod · découvrir pourquoi `redis_auth` ne change rien.
**Temps :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `redis_auth` | `""` | Yes | Mot de passe d'authentification Redis. Non applicable à VictoriaMetrics. Transmis au module socle pour des raisons de compatibilité. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que Secret plutôt que sous forme de variable d'environnement en clair et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

VictoriaMetrics n'utilise pas Redis, et le wrapper transmet `enable_redis = false` au socle de
manière inconditionnelle — les champs `enable_redis` et `redis_host`/`redis_port` n'apparaissent même pas
sur le formulaire. Le seul champ restant, `redis_auth`, est transmis "pour des raisons de
compatibilité" ; avec Redis désactivé, le socle n'en injecte rien.

#### Étape 1 — Configurer {#step-1--configure-13}

Rien à configurer.

#### Étape 2 — Appliquer {#step-2--apply-13}

Rien à appliquer.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep -c REDIS   # 0
```

*Code uniquement : `enable_redis = false` est défini en dur dans l'appel du wrapper au socle.*

#### Rétablir {#revert-13}

Rien à annuler.

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** comprendre la configuration "sans base de données" de VictoriaMetrics et voir quels champs de ce groupe n'ont par conséquent aucun effet.

**Vous allez :** confirmer l'absence de base de données Cloud SQL, d'utilisateur, de secret de mot de passe ou de proxy · comprendre pourquoi les champs ici sont inactifs.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Longueur du mot de passe de la base de données généré aléatoirement. Non référencé — VictoriaMetrics n'a pas de base de données SQL. Transmis au socle pour des raisons de compatibilité. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, ce qui rend tout retour arrière impossible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même mécanisme que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de la longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_mysql_plugins` | `false` | Yes | Activer les plugins MySQL. Non référencé — VictoriaMetrics n'a pas de base de données SQL. (ex. : false) |
| `mysql_plugins` | `[]` | Yes | Liste des plugins MySQL à installer. Non référencé — VictoriaMetrics n'a pas de base de données SQL. |
| `enable_auto_password_rotation` | `false` | Yes | Activer la rotation automatisée du mot de passe de la base de données. Non applicable — VictoriaMetrics n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Yes | Secondes à attendre après un événement de rotation du mot de passe de la base de données. Non applicable — VictoriaMetrics n'a pas de base de données SQL. |
| `db_password_env_var_name` | `""` | Yes | Variable d'environnement supplémentaire pour exposer le mot de passe de la base de données. Non applicable — VictoriaMetrics n'a pas de base de données SQL. |
| `db_name` | `"victoriametricsdb"` | Yes | Non référencé — VictoriaMetrics n'a pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"victoriametricsuser"` | Yes | Non référencé — VictoriaMetrics n'a pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire transportant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire transportant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire transportant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire transportant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** VictoriaMetrics gère son propre stockage de séries temporelles (TSDB) ; la
configuration de VictoriaMetrics définit `database_type = "NONE"`, et le champ `database_type` du
groupe 0 n'est pas transmis. En l'absence de base de données, le socle ne crée aucune base de données,
aucun utilisateur, aucun secret de mot de passe, aucun sidecar proxy ni aucun job de base de
données. Par conséquent, `db_name` et `db_user` (décrits comme "Non référencés") ne modifient
rien, `database_password_length` n'a pas de mot de passe à dimensionner, la paire `mysql_plugins` n'a pas de
MySQL, les alias `db_*_env_var_name` n'ont aucune connexion à associer à un alias, et `rotation_propagation_delay_sec`
n'est lu que par la rotation. **Laissez `enable_auto_password_rotation` désactivé** : les vérifications du socle
concernant l'"absence de base de données" contrôlent une saisie `database_type` que ce wrapper ne définit
jamais, ce module n'obtient donc pas leur refus au moment du plan (plan-time), et le comportement de la
rotation dans ce cas n'est pas testé.

#### Étape 1 — Configurer {#step-1--configure-14}

Rien à configurer.

#### Étape 2 — Appliquer {#step-2--apply-14}

Rien à appliquer.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep -c -E '^DB_'   # 0
kubectl get jobs,cronjobs -n "$NS"                                                                # no db-* jobs
```

*L'exécution du 12-08-2026 sur ce module a enregistré le Groupe 16 comme
"PARTIAL: VictoriaMetrics is its own TSDB and uses no Cloud SQL", avec le pod `1/1` — aucun proxy.*

#### Rétablir {#revert-14}

Rien à annuler.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** voir comment le socle sauvegarde un site dépourvu de base de données (via une archive planifiée de son disque), et effectuer vous-même un instantané (snapshot) de disque.

**Vous allez :** confirmer le CronJob `files-export` · définir la durée de conservation de ses archives · effectuer un instantané (snapshot) du PVC.
**Temps :** 20 min · **Coût :** un instantané de disque (quelques centimes par Go et par mois) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Planification Cron pour les sauvegardes automatisées (ex. : '0 2 * * *' pour tous les jours à 2h du matin). Laisser vide pour désactiver. |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (ex. : 7) |
| `enable_backup_import` | `false` | **No** | Activer l'importation automatique d'une sauvegarde lors du déploiement. (ex. : false) |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit uniquement le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"tar"` | Yes | Format du fichier de sauvegarde. (ex. : 'tar') |
| `backup_file` | `"backup.tar"` | Yes | Nom du fichier de sauvegarde à restaurer, situé dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, et non un URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true. (ex. : 'backup.sql', '2024-01-15-dump.sql.gz') |

**Ce qui s'applique ici.** VictoriaMetrics n'ayant pas de base de données Cloud SQL, le socle ne
crée pas le CronJob `db-export`. Un site sans base de données se voit attribuer à la place le CronJob
`$SERVICE-files-export`, exécuté sur `backup_schedule`. Son pod réalise un instantané (snapshot) du disque
`data-$SERVICE-0`, crée un disque temporaire à partir de celui-ci et lance le job `$SERVICE-files-archive`,
qui lit ce disque en lecture seule et écrit `backups/backup-<time>.tar.gz` dans `gcs-$SERVICE-backups` (chaque
fichier du disque, sous `nfs_files/`). L'instantané, le disque temporaire et le job sont
ensuite supprimés ; l'application en cours d'exécution n'est pas modifiée. Les fichiers se trouvent
dans l'état où ils étaient au moment de l'instantané, comme après une coupure de courant.
`backup_retention_days` est appliqué par ce job : après la finalisation d'une nouvelle archive, il
supprime ses propres archives plus anciennes que cette valeur et conserve les trois plus récentes. Il
ne s'agit pas d'une règle de cycle de vie (lifecycle) du bucket.

`enable_backup_import = true` permet de restaurer une telle archive, uniquement sur un site **neuf** :
déployez-le avec `deploy_application = false`, copiez l'archive dans son bucket de sauvegardes, puis définissez
`deploy_application = true`, `enable_backup_import = true` et `backup_file = "backups/backup-<time>.tar.gz"`. Le
pod exécute une première étape `files-import` qui s'exécute avant l'application, n'écrase
jamais de fichiers existants lors de la décompression et effectue son travail une seule fois.
`backup_source` doit rester `"gcs"`. **Ne l'activez pas sur un site en cours
d'exécution** : l'étape s'arrête avec une erreur si le disque contient déjà des fichiers ou si le
fichier ne correspond pas à une telle archive, empêchant le démarrage du pod. *Extrait du code du
socle (`App_GKE/files_backup.tf`) ; non exécuté sur ce module.*

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. Seul le paramètre de rétention du job de sauvegarde change ; la charge de travail n'est pas touchée. Environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Extrait du code du socle ; cette étape n'a pas été exécutée sur ce module.*

```bash
kubectl get cronjobs -n "$NS"                                                        # …-files-export, no …-db-export
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

**Un instantané (snapshot) personnel.** En plus de la sauvegarde planifiée, vous pouvez effectuer vous-même un instantané du disque associé à `/victoria-metrics-data` :

```bash
PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
gcloud compute snapshots create "victoriametrics-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
  --source-disk-zone="$ZONE" --project="$PROJECT"
```

Un instantané d'une instance VictoriaMetrics en cours d'exécution est cohérent en cas de plantage (crash-consistent). VictoriaMetrics propose également des instantanés instantanés (`$VM/snapshot/create`) et l'outil distinct `vmbackup` pour des copies cohérentes vers le stockage objet ; aucun d'eux ne fait partie de ce module. *Code uniquement ; non testé.*

#### Points de vigilance {#watch-out-for-13}

- Le bucket de sauvegardes est supprimé avec le déploiement, tout comme les archives qu'il contient. Copiez-les ailleurs si vous souhaitez les conserver.
- Les instantanés ne sont **pas** supprimés avec le déploiement — supprimez-les vous-même (Tâche 6).

#### Rétablir {#revert-15}

```hcl
backup_retention_days = 7
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** comprendre que les scripts SQL personnalisés n'ont pas de base de données sur laquelle s'exécuter sur ce module.

**Vous allez :** lire pourquoi cette fonctionnalité ne fait rien ici.
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. Non applicable à VictoriaMetrics (pas de base de données SQL). (ex. false) |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL personnalisés. Non applicable à VictoriaMetrics. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. Non applicable à VictoriaMetrics. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. Non applicable à VictoriaMetrics. (ex. false) |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. VictoriaMetrics n'en a pas et ne gère pas le SQL. Laissez `enable_custom_sql_scripts` désactivé : comme dans le lab 16, la vérification « nécessite une base de données » du socle évalue une entrée que ce wrapper ne définit jamais, ce qui ne vous bloquera pas, et le résultat n'est pas testé. `custom_sql_scripts_bucket`, `custom_sql_scripts_path` et `custom_sql_scripts_use_root` ne sont lus que par ce job.

#### Étape 1 — Configurer {#step-1--configure-16}

Rien à configurer.

#### Rétablir {#revert-16}

Rien à annuler.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre pourquoi VictoriaMetrics n'a pas d'adresse publique et ce que l'activation de la Gateway implique.

**Vous allez :** lire les valeurs par défaut de mise en réseau · soumettre une Gateway sans IAP et lire le refus · découvrir le rôle de `reserve_static_ip` et `network_tags` ici.
**Durée :** 20 min · **Coût :** aucun, sauf si vous enchaînez avec le lab 20 · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds GKE. Le tag 'nfsserver' est requis lorsque enable_nfs est à true. (ex. ['allow-ingress', 'nfsserver']) Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `enable_custom_domain` | `false` | **Non** | Place une Gateway publique devant VictoriaMetrics (nip.io ou vos domaines). Valeur par défaut false : VictoriaMetrics n'a pas d'authentification propre, une Gateway publique permettrait donc à n'quiconque de l'utiliser. L'activer nécessite enable_iap = true (vérification lors du plan). |
| `application_domains` | `[]` | **Non** | Liste de domaines personnalisés pour l'application (ex. ['victoriametrics.example.com']). |
| `reserve_static_ip` | `false` | Oui | Réserve une IP externe statique globale pour le Service. Valeur par défaut false : l'adresse statique est externe, elle ne peut donc pas servir de backend à un LoadBalancer interne. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour une génération automatique. |
| `gateway_backend_stage` | `"dev"` | Oui | Étape Cloud Deploy dont le Service est ciblé par le HTTPRoute de la Gateway. Uniquement pertinent lorsque enable_cloud_deploy est à true. (ex. 'dev') |

**Les valeurs par défaut la maintiennent privée.** `enable_custom_domain = false` (pas de Gateway, pas de certificat `nip.io`), `reserve_static_ip = false` (l'adresse réservée serait externe, ce qui ne peut pas servir de backend à un LoadBalancer interne) et aucun `application_domains`. Toute Gateway publique (domaine personnalisé, Cloud Armor ou CDN) est refusée sauf si `enable_iap = true` (lab 20). `network_tags` (par défaut `["nfsserver"]`) n'est pas appliqué aux nœuds Autopilot et ne modifie rien. `gateway_backend_stage` n'a d'importance qu'avec Cloud Deploy.

#### Étape 1 — Configurer {#step-1--configure-17}

Soumettez ceci et lisez l'erreur du plan :

```hcl
enable_custom_domain = true
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Update**. Le plan échoue avec le message : *"VictoriaMetrics has no authentication of its own: a public Gateway (enable_custom_domain/enable_cdn/enable_cloud_armor) would let anyone use it. Set enable_iap = true, or keep the default (no Gateway)."* Rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Testé par plan sur ce module lors de l'ajout de la vérification (18-11-2026) ; non réexécuté pour ce lab.*

```bash
kubectl get gateway -n "$NS"                                       # No resources found
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # none reserved
kubectl get svc "$SERVICE" -n "$NS" -o wide                        # LoadBalancer with an RFC1918 EXTERNAL-IP
```

#### Points de vigilance {#watch-out-for-14}

- Une Gateway est le **seul** chemin public autorisé, et uniquement avec IAP. Ne contournez pas la vérification avec `service_type = "NodePort"`.
- L'adresse interne est éphémère ; si un client a besoin d'une adresse fixe, pointez-le vers le nom DNS du Service à l'intérieur du cluster ou notez l'adresse après chaque recréation.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = false
```

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque d'accéder à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la Gateway active (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les vérifications de l'étape 2 s'exécutent au moment du plan sans elle.

**Sur ce module, IAP est ce qui rend une Gateway autorisée** (lab 19). Notez à quoi cela correspond : IAP demande une connexion Google, ce qui permet à un utilisateur dans un navigateur (l'interface de requête intégrée `vmui` de VictoriaMetrics à l'adresse `/vmui`) de passer, mais les clients automatisés — `vmagent`, remote-write de Prometheus, source de données de Grafana — ne peuvent pas finaliser cette connexion. Conservez-les sur l'adresse interne.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Activer l'Identity-Aware Proxy (IAP) pour l'authentification via la Gateway Kubernetes. Requiert que enable_custom_domain ou enable_cdn soit à true. (ex. false) |
| `iap_authorized_users` | `[]` | Oui | Liste des adresses e-mail d'utilisateurs autorisés à accéder via IAP (ex. ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes Google autorisés à accéder via IAP (ex. ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour IAP. Requis lorsque enable_iap est à true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth pour IAP. Requis lorsque enable_iap est à true. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services (APIs et services) → OAuth consent screen (Écran de consentement OAuth)** : configurez-le (type *Internal* si votre projet appartient à une organisation, sinon *External*), avec votre e-mail de support.
2. **APIs & Services (APIs et services) → Credentials (Identifiants) → Create credentials (Créer des identifiants) → OAuth client ID (ID client OAuth)**, type **Web application (Application Web)**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant le nouvel ID client).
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

Essayez d'abord **sans** l'ID client ni le secret : le plan échoue avec le message : *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que la vérification associée pour une identité autorisée. Saisissez-les ensuite et faites un **Update**. Comptez ~5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Définissez d'abord `HOST` depuis la Gateway (`GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}'); export HOST="$(echo "$GW_IP" | tr . -).nip.io"`). Ouvrez `https://$HOST/vmui` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion, vous accédez à l'interface de requêtes de VictoriaMetrics. Un utilisateur ne figurant pas sur la liste voit s'afficher une page de refus d'accès IAP.

#### Pour aller plus loin {#explore-further-13}

- `curl -s "https://$HOST/whoami"` depuis une session de navigateur autorisée affiche `X-Goog-Iap-Jwt-Assertion` parmi les **noms** d'en-têtes — l'assertion d'identité signée qu'une application peut vérifier.
- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-15}

- IAP ne protège que le chemin de la **Gateway**. Lorsque la Gateway est activée, un Service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir la section *Explore further* du lab 19) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, ce qui ouvre également d'autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisation vide est refusée au moment du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la passerelle avec un certificat `nip.io` même sans le lab 19) · trouver la stratégie associée au service de backend de la passerelle · observer les sondes SQLi/XSS passer de 200 à 403 · activer Cloud CDN hors bande.
**Durée :** 35 min (propagation des règles ~5-10 min) · **Coût :** une stratégie Cloud Armor (frais mensuels et par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

**Sur ce module, Cloud Armor et CDN nécessitent également IAP** : l'un ou l'autre crée une passerelle publique, ce que le module refuse sans `enable_iap = true` (lab 19). Exécutez ce lab par-dessus le lab 20. Le CDN n'a rien d'utile à mettre en cache sur une API de requêtes.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une stratégie de sécurité Cloud Armor au backend de l'Ingress GKE. Nécessite que enable_custom_domain soit à true ou que service_type soit défini sur 'LoadBalancer'. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR admin autorisées pour l'accès privilégié. (ex. : ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Avec Armor activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; sans Armor, aucune stratégie n'est associée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN via GCPBackendPolicy. (ex. : false) |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Mise à jour** (avertissement : `enable_cloud_armor` n'est pas update-safe). Si la passerelle n'était pas déjà active (lab 19 annulé), elle est créée maintenant avec un certificat `nip.io`, et l'IP du LB régional est libérée. ~10 minutes, plus le temps d'émission du certificat.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/"     # with IAP on, anonymous requests answer 302 to Google sign-in
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez le CDN vous-même (le module ne le peut pas), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-14}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant qu'`admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-16}

- Les règles mettent **5 à 10 minutes** à se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de stratégie — seule la stratégie propre au module est toujours associée.
- Armor protège uniquement la passerelle. Une IP L4 externe restante sur le Service (*Explore further* du lab 19) n'est pas protégée.
- Un paramètre CDN que vous ajoutez hors bande est géré par le contrôleur de passerelle de GKE, qui peut le réinitialiser lors d'une réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La stratégie est dissociée et supprimée. Annulez également le lab 20 pour supprimer la passerelle et revenir à la configuration de référence privée.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit Cloud détaillés pour le projet, et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** augmentation du volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'opérateur du déploiement a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'activation des journaux d'audit ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR du sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont enregistrées dans les journaux mais pas bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la stratégie Access Context Manager de VPC-SC. |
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

#### Étape 2 — Appliquer {#step-2--apply-18}

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-19}

*Vérifié sur `Homepage_GKE` (exécution représentative du 18/11/2026)*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$VM/health" >/dev/null     # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'application contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-15}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service configurées par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-17}

- Les configurations d'audit s'appliquent **à l'échelle du projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut interrompre simultanément les téléchargements d'images, le proxy Cloud SQL et les lectures de Secret Manager.

#### Rétablir {#revert-20}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — contrôleur, pods, autoscaler, budget de perturbation (disruption budget) et volumes :

   ```bash
   kubectl get sts,pods,hpa,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Mettre à l'échelle (scaler)** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module détient la spécification de la charge de travail et le HPA, la mise à l'échelle relève donc d'une modification de configuration et non d'un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le prochain apply). Le HPA ne réduit jamais la taille en dessous de 1 réplica, `min_instance_count = 0` ne met donc pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est compilée et le StatefulSet remplace son pod unique (attendez-vous à une courte interruption de l'ingestion ; redémarrez votre `port-forward`).

4. **Redémarrer les pods** pour prendre en compte les secrets renouvelés ou une image redéployée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, files-export, your cron jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Vérifier la marge de stockage** — VictoriaMetrics cesse d'accepter les écritures lorsque son disque arrive à saturation :

   ```bash
   curl -s "$VM/metrics" | grep -E '^vm_(free_disk_space_bytes|data_size_bytes)'
   kubectl get pvc -n "$NS"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis `kubectl` ou l'Explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # VictoriaMetrics' own log
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'Explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="victoriametrics"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

2. **Monitoring** — avec `support_users` activé (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, plus votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19–21), **Network services → Load balancing** indique le taux de requêtes, la latence et l'état de santé des backends, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque ce module a été testé groupe par groupe sur un projet en direct.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son statut en empruntant l'identité (impersonation) de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture du statut échoue. Les anciennes versions traitaient cela comme « aucun cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec l'erreur *"Cluster '…' was discovered … but its status could not be read"* et la commande exacte `gcloud … --impersonate-service-account` pour reproduire le problème. Corrigez l'autorisation d'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` indique un **arrêt par la sonde** (probe kill), et non un dépassement de mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un 200 littéral au niveau du pod (Task 2, étape 3).
- **Les clients ne peuvent pas écrire ou effectuer de requêtes :** VictoriaMetrics est privé — vérifiez que le client se trouve dans le VPC et utilise `http://$LB_IP/` (port 80), ou le nom du Service à l'intérieur du cluster. Lorsque la segmentation réseau est activée (Lab 6), les clients des autres espaces de noms sont bloqués.
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un Job qui atteint `job_active_deadline_seconds` signale `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est décompté du budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de l'exécuter silencieusement sans action.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes binaires pour la mémoire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille d'autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP interne / `<pending>` :** les événements `kubectl describe svc "$SERVICE" -n "$NS"` expliquent pourquoi l'équilibreur de charge interne n'a pas été créé (sous-réseau ou quota). `port-forward` continue de fonctionner entre-temps.
- **La passerelle renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la passerelle nécessite un `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` indiquant `EMPTY` n'est pas informatif ; fiez-vous à la réponse HTTP passant par l'équilibreur de charge (LB).
- **Un paramètre a fait l'objet d'un apply mais rien n'a changé :** consultez la section *Watch out for* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un module socle) et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec « Missing Resource Identity After Update » :** un bug du fournisseur. Relancez **Update** sans modifier les paramètres ; lors des tests, la deuxième exécution s'est déroulée avec succès dans les deux cas.
- **Échec du build ou de la mise en miroir d'image :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / d'autorisation de la part de l'application :** le pod s'exécute avec le compte de service Kubernetes (SA) lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module effectue cette opération pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**,ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela amène RAD à oublier le déploiement). Cette action supprime tout ce que le module a créé : la charge de travail et l'espace de noms Kubernetes,
la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS,
les Jobs Kubernetes, la passerelle et les adresses IP statiques, la politique Cloud Armor
et les objets de surveillance. Les ressources appartenant à **Services_GCP**
(le VPC, le cluster GKE, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont
pas supprimées ici.

**Ce que les labs de fonctionnalités laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez rétabli le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau de clés KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 17 | Instantané de disque `victoriametrics-lab-<date>` | `gcloud compute snapshots delete victoriametrics-lab-<date> --project="$PROJECT"` |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la passerelle |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagés avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes propres à VictoriaMetrics pour les tâches 3 à 6 {#victoriametrics-specific-notes-for-tasks-36}

- **Mise à niveau.** Éinglez `application_version` à un tag de version incluant son préfixe `v` (Lab 3). Le format sur disque à nœud unique est mis à niveau sur place par les versions plus récentes ; effectuez d'abord un instantané de disque (Lab 17).
- **Les données disparaissent après un redémarrage.** VictoriaMetrics a écrit sur son disque éphémère : vérifiez que le PVC est lié et monté exactement sur `/victoria-metrics-data` (Lab 7) et que `$VM/flags` affiche le même `storageDataPath`.
- **Un nouveau pod ne parvient pas à démarrer pendant que l'ancien est en cours de suppression.** VictoriaMetrics conserve un verrou sur son répertoire de données pendant toute la durée de vie du processus ; le StatefulSet arrête d'abord l'ancien pod, cela ne devrait donc pas se produire sauf si la charge de travail a été transformée en Deployment.
- **Disque plein.** L'ingestion s'arrête lorsque l'espace libre est épuisé. Augmentez `stateful_pvc_size` sur un nouveau déploiement, ou réduisez la rétention en modifiant le point d'entrée de l'image (`-retentionPeriod`), ce qui ne se fait pas via le formulaire.
- **Suppression (Tear-down).** La suppression du déploiement supprime le PVC et tous les échantillons qu'il contient. Effectuez d'abord un instantané du disque (Lab 17) si vous pensez avoir besoin des données ; les instantanés ne sont pas supprimés avec le déploiement.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | La description du module. (par exemple, "VictoriaMetrics GKE: Deploy VictoriaMetrics, a fast Prometheus-compatible time-series database, on GKE Autopilot.") |
| `module_documentation` | voir `variables.tf` | **Non** | L'URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Spécifiez les noms des modules dont dépend ce module dans l'ordre où ils doivent être déployés. (par exemple, ["Services_GCP"]) |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation du déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est celle que reçoit chaque déploiement automatisé ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | `75` | **Non** | Spécifie le coût du module. (par exemple, 50) |
| `require_credit_purchases` | `false` | **Non** | Définir sur true pour exiger l'achat de crédits afin de déployer ce module. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement efface toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Définir sur true pour permettre au module d'être accessible à tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définir sur false pour autoriser un déploiement autonome avec des ressources préalables intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les requêtes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Le compte de service utilisé par terraform pour créer des ressources dans le projet de destination. (par exemple, "rad-module-creator@PROJECT_ID.iam.gserviceaccount.com") |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service à emprunter (impersonation) lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par exemple, 'deployer@my-project.iam.gserviceaccount.com') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image_source` | `"custom"` | Oui | Détermine la source de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement un URI d'image existant, ou 'custom' pour compiler l'image à partir du code source. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image` | `""` | Oui | URI de l'image. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_port` | `8428` | Oui | Port TCP sur lequel le conteneur VictoriaMetrics écoute. Pour VictoriaMetrics, il s'agit toujours de 8428 (défini via VictoriaMetrics_Common) ; cette variable n'est pas transmise à App_GKE et n'a aucun effet. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire pour le conteneur VictoriaMetrics. Lorsqu'elles sont définies, elles remplacent cpu_limit et memory_limit. Exemple : &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration du build. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage du socket Cloud SQL Auth Proxy. Non référencé — VictoriaMetrics n'a pas de base de données Cloud SQL. |
| `iap_support_email` | `""` | Oui | E-mail de support pour l'écran de consentement OAuth IAP. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour une découverte automatique. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_multi_cluster_service` | `false` | Oui | Active les services multi-clusters (MCS) pour l'application. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_cpu_requests` | `""` | Oui | Quota total de requêtes de CPU pour l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_cpu_limits` | `""` | Oui | Quota total de limites de CPU pour l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_memory_requests` | `""` | Oui | Quota total de requêtes de mémoire pour l'espace de noms (par exemple, '4Gi'). Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_memory_limits` | `""` | Oui | Quota total de limites de mémoire pour l'espace de noms (par exemple, '8Gi'). Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_max_services` | `""` | Oui | Nombre maximal de Services dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PVC dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Non référencé — VictoriaMetrics n'a pas de base de données SQL ; database_type est défini sur NONE par VictoriaMetrics_Common. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante. Non référencé — VictoriaMetrics n'a pas de base de données SQL. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée. Non référencé — VictoriaMetrics n'a pas de base de données SQL. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `application_database_name` | `"victoriametricsdb"` | Oui | Nom de la base de données pour Cloud SQL. Non référencé — VictoriaMetrics n'a pas de base de données SQL. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles (Foundations) dérivent le nom réel de la base de données du NOM DE SERVICE uniquement (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"victoriametricsuser"` | Oui | Utilisateur de base de données pour Cloud SQL. Non référencé — VictoriaMetrics n'a pas de base de données SQL. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles (Foundations) dérivent l'utilisateur réel du NOM DE SERVICE uniquement (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `enable_postgres_extensions` | `false` | Oui | Active les extensions PostgreSQL. Non référencé — VictoriaMetrics n'a pas de base de données SQL. |
| `postgres_extensions` | `[]` | Oui | Extensions PostgreSQL à installer. Non référencé — VictoriaMetrics n'a pas de base de données SQL. |
| `enable_topology_spread` | `false` | Oui | Ajoute des TopologySpreadConstraints Kubernetes. Non référencé — la définition de cette variable n'a aucun effet. |
| `topology_spread_strict` | `false` | Oui | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition de topologie. Non référencé — la définition de cette variable n'a aucun effet. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin vers le répertoire des scripts d'initialisation. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'importation lit backup_file, un nom de fichier simple dans le compartiment (bucket) des sauvegardes. La modification de ce paramètre ne change rien ; il est conservé afin que les configurations existantes continuent d'être analysées. |
| `enable_redis` | `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Nécessite un hôte : `redis_host`, ou NFS (vérification au moment du plan). Définissez `false` pour les applications qui n'utilisent pas Redis. |
| `redis_host` | `""` | Oui | Hôte Redis ; vide = l'IP du serveur NFS (Redis est hébergé conjointement sur la machine virtuelle NFS de Services_GCP). |
| `redis_port` | `"6379"` | Oui | Port ; validé en tant que nombre au moment du plan. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'avorter, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai maximal externe du build. Réglez cette valeur au moins sur le temps d'exécution propre du job plus une marge. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reflète la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa définition n'a aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget de temps réel pour un Job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, donc le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives de backoff_limit. Déclaré ici pour refléter le socle ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique — le même modèle inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminer les alertes de surveillance vers des personnes et apposer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Identité de l'application | Épingler `application_version`, renommer ce que voient les opérateurs et constater quel champ d'identité ne change rien |
| Lab 4 — Runtime et mise à l'échelle | Dimensionner le processeur et la mémoire de VictoriaMetrics, comprendre pourquoi il reste à un seul réplica et garder son LoadBalancer interne |
| Lab 5 — Variables d'environnement et secrets | Transmettre des variables d'environnement en clair et secrètes au pod — et voir pourquoi VictoriaMetrics, qui ne lit que des indicateurs, les ignore |
| Lab 6 — Configuration du backend GKE | Choisir en toute sécurité le type de Service et le contrôleur de charge de travail, et isoler l'espace de noms avec une NetworkPolicy |
| Lab 7 — StatefulSet / PVC | Inspecter le disque de stockage par blocs sur lequel repose la base de données de séries temporelles et **prouver** que les données survivent au remplacement d'un pod |
| Lab 8 — Quota de ressources | Plafonner ce que l'espace de noms peut consommer avec un ResourceQuota dimensionné pour que les mises à jour glissantes continuent de fonctionner |
| Lab 9 — Fiabilité | Examiner le PodDisruptionBudget et les paramètres de répartition, et comprendre pourquoi un deuxième réplica de VictoriaMetrics est une deuxième base de données distincte |
| Lab 10 — Observabilité | Lire les sondes de VictoriaMetrics (`liveness_probe` est celle de vivacité) et ajouter une alerte basée sur les métriques |
| Lab 11 — Automatisation des charges de travail | Ajouter un CronJob planifié qui vérifie VictoriaMetrics depuis l'intérieur du cluster, ainsi qu'une chaîne de jobs ordonnée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — Stockage NFS | Monter le partage NFS partagé — et comprendre pourquoi la base de données de séries temporelles ne doit jamais y être déplacée |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur applicatif non-root et le chiffrer avec des clés CMEK |
| Lab 15 — Cache Redis | Constater que Redis est désactivé pour VictoriaMetrics et voir à quoi sert le champ restant |
| Lab 16 — Backend de base de données | Constater que VictoriaMetrics n'a pas de base de données SQL et que les champs de ce groupe n'ont donc aucun effet |
| Lab 17 — Sauvegarde et maintenance | Voir comment le disque est sauvegardé sans base de données et effectuer vous-même un snapshot de disque |
| Lab 18 — Scripts SQL personnalisés | Constater que les scripts SQL personnalisés n'ont pas de base de données sur laquelle s'exécuter |
| Lab 19 — Accès et mise en réseau | Comprendre pourquoi il n'y a pas d'adresse publique et ce que l'activation de la Gateway requiert |
| Lab 20 — Proxy conscient de l'identité (IAP) | Placer VictoriaMetrics derrière une Gateway avec authentification Google — la seule exposition publique autorisée par le module |
| Lab 21 — Cloud Armor et CDN | Constater que Cloud Armor et le CDN nécessitent également l'IAP ici, et voir ce que le WAF ajoute en amont |
| Lab 22 — VPC Service Controls et journalisation d'audit | Activer la journalisation d'audit du projet ; étudier un périmètre VPC Service Controls en mode simulation (dry-run) |
