---
title: "Prowlarr sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Prowlarr sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Prowlarr_GKE.md @ 3ab7d334 sha256:f8534378ac56 -->

# Prowlarr sur GKE Autopilot — Guide de lab {#prowlarr-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Prowlarr_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (tâches 1 et 2) environ 30 à 45 minutes, dont une grande partie à attendre le certificat de la Gateway (il n'y a pas de build d'image) ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble du lab de bout en bout environ 7 à 8 heures.

Prowlarr est un gestionnaire d'indexeurs open-source pour la suite d'automatisation multimédia *arr (Sonarr, Radarr, Lidarr, Readarr et autres) : vous configurez les trackers torrent et les indexeurs Usenet une seule fois dans Prowlarr, et celui-ci les interroge et synchronise leurs définitions avec chaque application connectée. Le module **Prowlarr sur GKE Autopilot** exécute l'image officielle LinuxServer.io **`lscr.io/linuxserver/prowlarr`** sans modification — `container_image_source = "prebuilt"`, il n'y a donc pas d'étape Cloud Build ; l'image est copiée dans Artifact Registry car `enable_image_mirroring = true` — sous forme de **StatefulSet** à réplica unique sur le cluster GKE Autopilot partagé, à l'écoute sur le port **9696**. L'image LinuxServer exécute Prowlarr sous le superviseur s6-overlay (PID 1) et conserve **tout** son état sous **`/config`** : ses bases de données SQLite intégrées et `config.xml` (qui contient la clé API et les paramètres d'authentification). Le module ne provisionne **aucune base de données Cloud SQL, aucun Redis et aucun NFS**. `/config` est un disque persistant (PVC) de 20 Gio sur la classe `rad-hdd-rwo` (HDD) — un véritable périphérique de bloc, dont SQLite a besoin pour le verrouillage de ses fichiers. L'application est publiée par le biais d'une Gateway dotée d'un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`. Il s'agit d'une fine surcouche : les éléments spécifiques à Prowlarr (l'image, le port 9696, les sondes `/ping`, le montage `/config` et un bucket `storage`, le mot de passe du premier administrateur et le script de démarrage qui le définit) proviennent de la configuration d'application Prowlarr partagée, et tout le reste — réseau, secrets, jobs, sécurité et surveillance — provient du socle App_GKE.

Ce lab concerne l'exploitation du **module GKE et de la plateforme Google Cloud**, et non les fonctionnalités d'indexeur de Prowlarr. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1 et 2).** Déployez une base de référence avec les valeurs par défaut, connectez-vous à Prowlarr et prouvez que ses données résident sur le disque persistant. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Plusieurs groupes n'existent que pour les applications s'appuyant sur une base de données ; sur Prowlarr, ces labs montrent pourquoi leurs paramètres n'ont aucun effet. Après la base de référence, les labs sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été conçu à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Prowlarr avec les valeurs par défaut, vous connecter en tant qu'administrateur et trouver chaque ressource créée | 30–45 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et apposer des labels d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes qui apparaissent | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Comprendre pourquoi Prowlarr s'exécute avec exactement un réplica, quels champs de dimensionnement sont dynamiques et quels paramètres d'exécution ne prennent effet qu'à la création | 30 min | Oui (plus de pods) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer les valeurs ayant l'apparence de secrets être déplacées automatiquement dans un Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Mettre en forme le Service Kubernetes (ports, affinité), la stratégie de déploiement progressif et le délai de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans interrompre le trafic | 30 min | Non | Le service mesh nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Prouver que les données SQLite de Prowlarr survivent à la suppression d'un pod sur le disque par défaut propre au pod, et lire les paramètres du StatefulSet | 35 min | Déjà inclus dans la base de référence (disque HDD de 20 Gio) | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec une ResourceQuota dimensionnée pour que les mises à jour progressives continuent de fonctionner | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi une application SQLite à réplica unique ne bénéficie d'aucun PodDisruptionBudget, et à quoi servent les paramètres de répartition avec un seul pod | 10 min | Non | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des Jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS partagé aux côtés de `/config`, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi la base de données de Prowlarr ne doit pas y être déplacée | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Monter un bucket dans le pod Prowlarr avec GCS Fuse, y écrire, et comprendre pourquoi `/config` ne doit jamais se trouver sur un bucket | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Constater que le module n'injecte jamais de Redis pour Prowlarr, de sorte que `redis_auth` n'a aucun effet | 5 min | Non | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Comprendre la configuration "sans base de données" de Prowlarr et quels champs de ce groupe n'ont aucun effet | 10 min | Non | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Découvrir comment le socle sauvegarde le disque de Prowlarr sans base de données, et protéger également `/config` avec un instantané de disque personnel | 15 min | Faible (instantané de disque) | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Comprendre pourquoi les scripts SQL personnalisés ne peuvent pas s'exécuter sur Prowlarr, qui ne possède pas de base de données SQL | 5 min | Non | Aucune |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Relire le load balancer Gateway par lequel Prowlarr est publié par défaut (certificat `nip.io`, vérification de santé, IP statique) et le déplacer vers votre propre domaine | 40 min | Oui (LB global + IP) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher une WAF Cloud Armor qui bloque les injections SQL et XSS ainsi que le trafic abusif (rate-limiting), et observer ce que `enable_cdn` fait et ne fait pas | 35 min | Oui (règle Armor, LB) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit du projet ; examiner un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de journaux) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Prowlarr depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser chaque ressource provisionnée par le module dans le cluster et le projet.
- Prouver que les données SQLite de Prowlarr résident sur un disque persistant de type bloc et survivent à la suppression d'un pod.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a bien pris effet en consultant la charge de travail déployée, le job, le bucket, le secret ou la règle — ou reconnaître lorsqu'un paramètre n'a aucun effet sur Prowlarr.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` complétés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) (ou équivalent) sur le projet, afin de pouvoir lire le cluster, les disques Compute, Secret Manager et Surveillance. `kubectl` requiert au moins **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation de déploiement vous demande de prouver que vous le contrôlez (**Obtenir le code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Vérifier** (**Verify**)) et d'attribuer le rôle **Propriétaire** (**Owner**) au compte de service de l'agent de déploiement RAD. Un projet créé par RAD pour vous ne requiert ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque paramètre des labs de fonctionnalités ci-dessous — se modifie par la suite à l'aide du bouton **Mettre à jour** (**Update**) sur la page du déploiement, après avoir coché **Activer le mode avancé** (**Enable advanced mode**), qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="prowlarr"           # application_name (Group 3) — change if you chose another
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
export WL="sts/$SERVICE"                   # Prowlarr runs as a StatefulSet (the PVC is on by default)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Exécutez à nouveau le bloc de noms dérivés après la Tâche 1, une fois que l'espace de noms existe. Deux variables supplémentaires proviennent du déploiement en cours et sont définies dans la Tâche 1 : `HOST` (le nom d'hôte HTTPS public) et `URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour.** Ouvrez le déploiement depuis la page **Déploiements** (**Deployments**), cliquez sur **Mettre à jour** (**Update**), cochez **Activer le mode avancé** (**Enable advanced mode**) pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plans) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité de la mise à jour vs non sécurisée.** Le tableau des paramètres de chaque lab comporte une colonne **Mise à jour sécurisée** (**Update-safe**) issue des métadonnées propres au module. Un champ signalé comme sécurisé pour la mise à jour peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce fanion affiche un avertissement avant que vous ne le modifiiez, car la modification peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Appliquer la mise à jour sécurisée** (**Enforce Update Safe**), les champs non signalés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont supprimés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors d'une mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet apporté par vos soins.
- **La validation au moment de la planification fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en montrent délibérément un exemple.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis effectuez un **Retour arrière** (**Revert**) (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'un changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'URL de terminaison, ou une séquence écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres sont passés au vert sans rien modifier (ils sont signalés dans la section *Points de vigilance* (*Watch out for*) de chaque lab). Une application réussie (verte) n'est pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La version de base correspond aux valeurs par défaut du module. Le Groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer ; il est donc traité ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous procurent : un pod Prowlarr (1 vCPU / 1 Gio) et exactement un réplica (`min_instance_count = max_instance_count = 1`) ; un **StatefulSet** (car `stateful_pvc_enabled = true` et `workload_type` sont laissés vides) avec un disque de 20 Gio à `/config` utilisant la classe `rad-hdd-rwo` (disque dur / HDD) ; l'image en amont mise en miroir dans Artifact Registry, sans build ; pas de base de données Cloud SQL ni de side-car proxy ; une passerelle (Gateway) avec une adresse IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; un bucket `storage` et un bucket de sauvegardes ; ainsi que ni NFS ni Redis.

1. Ouvrez **Solutions** → **Catalogue de solutions** (**Solution Catalog**) → **Modules RAD** (**RAD modules**) dans la navigation supérieure de la plateforme RAD, ouvrez **Prowlarr (GKE)** depuis la liste des **Modules de la plateforme** (**Platform Modules**), et choisissez **Formulaire de configuration** (**Configuration Form**) sous *Comment souhaitez-vous configurer ce déploiement ?* (*How would you like to configure this deployment?*) (le formulaire s'ouvre sur l'**Assistant conversationnel** (**Conversational Assistant**) si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste par défaut. Si un Prowlarr s'exécute déjà sur le même tenant dans ce projet, définissez `application_name` (Groupe 3) sur une autre valeur, telle que `prowlarr-lab`, et mettez à jour `APP` dans vos variables d'environnement en conséquence. Cliquez sur **Déployer le module** (**Deploy Module**), examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** (**Deployment Confirmation**) et cliquez sur **Soumettre** (**Submit**) (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirmer** (**Confirm**)). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne le possède pas, puis copie l'image de Prowlarr dans Artifact Registry et crée le secret du premier mot de passe administrateur, l'espace de noms, le StatefulSet — dont le PVC est créé en même temps — et la passerelle (Gateway). Il n'y a pas de base de données ni de job d'initialisation. Lors de son premier démarrage, Prowlarr crée ses bases de données et `config.xml` sous `/config`. Un premier déploiement prend généralement entre **15 et 30 minutes** lorsque Services_GCP existe déjà.

   > Sur un cluster tout neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un deuxième apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux. Si un apply échoue avec l'erreur *"Missing Resource Identity After Update"* sur le StatefulSet, réexécutez **Mettre à jour** (**Update**) sans rien changer — l'enregistrement de base a connu ce comportement une fois.

3. Lorsque le déploiement indique un succès, réexécutez le bloc de noms dérivés de la section **Prérequis** (**Prerequisites**) afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get sts,pods,pvc,svc,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à trouver un StatefulSet `$SERVICE` avec un pod `$SERVICE-0` affichant `1/1` (Prowlarr uniquement — pas de proxy), un PVC `data-$SERVICE-0` de 20Go, aucun job et une passerelle `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les **Sorties** (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la passerelle :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La passerelle (Gateway) est le seul point d'entrée public : lorsqu'elle est activée, le service Prowlarr est créé en tant que `ClusterIP` même si `service_type` a pour valeur par défaut `LoadBalancer`, afin que rien ne puisse contourner l'IAP (Lab 20) ou Cloud Armor (Lab 21).

Paramètres du Groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Mise à jour sécurisée | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `project_id` | *(requis)* | **Non** | Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID de projet d'un projet GCP externe. Vous devez octroyer le rôle de propriétaire (Owner) au compte de service de l'agent de projet GCP RAD lors d'un déploiement dans un projet externe. (par exemple, 'mon-projet-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant du tenant utilisé dans la nomenclature des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par exemple, prod, dev, t1) — la limite supérieure est imposée par la limite de 30 caractères des ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Accessibilité.** L'endpoint `/ping` de Prowlarr est public et correspond à ce que les sondes appellent :

   ```bash
   curl -s "$URL/ping"                                     # {"status":"OK"}
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"       # 200
   ```

   *`/ping` renvoyant 200 à la fois via le Service et la Gateway a été observé dans le compte rendu de test
   du 12-08-2026 ; le corps `{"status":"OK"}` est celui
   qu'enregistre la description de sonde du module lors des tests de conteneur locaux.*

   > Un certificat géré par Google et une Gateway tout juste créés peuvent prendre **5 à 15 minutes** après la fin du
   > déploiement avant de répondre en HTTPS, et le certificat jusqu'à une heure. En attendant, accédez au pod
   > via un port-forward : `kubectl port-forward -n "$NS" svc/"$SERVICE" 9696:80` (le Service écoute sur le port 80 et redirige vers le port 9696 du conteneur), puis
   > `curl -s http://localhost:9696/ping`.

2. **Connectez-vous en tant qu'administrateur.** Au démarrage, avant que le site ne soit public, le conteneur active
   la connexion par formulaire de Prowlarr avec l'utilisateur `admin` et un mot de passe généré. Les **Sorties** (Outputs)
   du déploiement affichent `admin_password_secret`, le nom du secret Secret Manager qui le contient :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Ouvrez `$URL` et connectez-vous en tant que `admin` avec ce mot de passe. Vous pouvez le modifier sous **Settings →
   General → Security**. *IAP (Lab 20) ajoute un second filtre en amont.*

3. **Lisez la clé API** — les autres applications *arr et scripts l'utilisent pour communiquer avec Prowlarr. Elle est générée
   au premier démarrage et stockée dans `/config/config.xml` (également affichée sous **Settings → General**) :

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c "grep -o '<ApiKey>[^<]*' /config/config.xml"
   ```

4. **Prouvez que les données se trouvent sur le disque et survivent à une suppression de pod :**

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /config        # /dev/… ext4, about 20G
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls -li /config        # note the inode of prowlarr.db
   ```

   Ajoutez un indexeur, un libellé (tag) ou modifiez un paramètre dans l'interface, puis :

   ```bash
   kubectl delete pod "$SERVICE-0" -n "$NS"
   kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls -li /config        # same inode for prowlarr.db
   ```

   Rechargez l'interface : votre modification et votre connexion sont toujours là. Si le nouveau pod reste bloqué à `0/1` pendant
   une minute ou deux, il attend que l'ancien pod libère le disque (Multi-Attach) — le compte rendu de test
   a observé exactement cela et le problème s'est résolu de lui-même. *Le mécanisme d'écriture, redémarrage et lecture du PVC est
   vérifié sur `Odoo_GKE`, Groupe 7 ; il n'a pas
   été exécuté sur les données propres de Prowlarr.*

5. **Examinez ce que le socle a provisionné :**

   ```bash
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # prowlarr only
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.containers[0].image}{"\n"}'             # the Artifact Registry copy
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'tr "\0" " " < /proc/1/cmdline; echo'
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Attendu : un conteneur ; une image sous l'Artifact Registry de votre projet plutôt que
   `lscr.io` ; le PID 1 est l'init de s6-overlay (*non enregistré dans le socle*) ; et deux buckets,
   `gcs-$SERVICE-backups` et `gcs-$SERVICE-storage`. Le PVC étant activé, rien ne monte le
   bucket `storage` — il s'agit de la solution de repli que le module monterait à `/config` si vous désactiviez le
   PVC, ce que vous ne devez pas faire (Lab 7).

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un Deployment et un bucket **déjà existants**.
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

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux politiques d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour en place** sur l'espace de noms, le Deployment, les objets de compte de service et les buckets. Rien n'est remplacé. ~5 minutes.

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

Attendu : les deux libellés présents sur les trois éléments ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `Prowlarr - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

*Vérifié sur `App_GKE`, Groupe 2 ; non re-testé sur Prowlarr.*

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/ping" >/dev/null; done`) pour voir les panneaux de requêtes et de CPU bouger.

#### Points de vigilance {#watch-out-for}

- Les clés et valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé invalide fait échouer l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils apparaissent · comprendre pourquoi `application_name` est fixe · voir ce que fait `application_version` sur une image préconstruite et mise en miroir.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** le `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où s'affiche le nom d'affichage.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"prowlarr"` | **Non** | Nom de l'application utilisé dans le nommage des ressources. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des tirets (1 à 20 caractères). (par ex., "prowlarr") |
| `application_version` | `"latest"` | Oui | Version de Prowlarr à exécuter, sous forme de tag exact de son image. 'latest' désigne la version testée '3.2.1.5871-ls174', afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif du déploiement de Prowlarr. Remplit la description de la charge de travail GKE et la documentation de la plateforme. (par ex., 'Prowlarr indexer manager') |
| `application_display_name` | `"Prowlarr"` | Oui | Nom d'application lisible par l'homme à des fins d'affichage. (par ex., "Prowlarr") |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab Prowlarr"              # shows up in the dashboard title
description              = "Prowlarr lab deployment"   # the foundation's application description
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Seul le tableau de bord est mis à jour en place ; aucune modification de la charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Prowlarr"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Vérifié sur `App_GKE`, Groupe 3 ; non re-testé sur Prowlarr.*

#### Pour aller plus loin {#explore-further-1}

- **Montée de version :** définissez `application_version` sur un tag LinuxServer Prowlarr spécifique (vérifiez d'abord qu'il existe sur `lscr.io/linuxserver/prowlarr` — l'étape de mise en miroir échoue en cas de tag manquant). Il n'y a pas de build Cloud Build pour une image préconstruite : le module copie le tag dans l'Artifact Registry et le StatefulSet est mis à jour vers la nouvelle référence. Confirmez-le avec `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Prowlarr migre sa base de données au prochain démarrage, effectuez donc une capture instantanée du disque au préalable (Lab 17). *Le chemin de mise en miroir préconstruit est vérifié sur Homepage_GKE (exécution représentative du 18-11-2026).*
- **Description :** `description` est le nom du champ de formulaire pour la description de l'application. Le wrapper la transmet à la configuration de Prowlarr et au socle ; elle ne modifie aucun nom de ressource ni rien à l'intérieur de Prowlarr. Sa valeur par défaut est le texte du catalogue décrivant Prowlarr. *Code uniquement.*

#### Points de vigilance {#watch-out-for-1}

- Le `application_version = "latest"` par défaut désigne la version testée `3.2.1.5871-ls174`, de sorte que l'image que vous obtenez ne dépend pas du moment où l'étape de mise en miroir a été exécutée. Un tag mobile peut toujours être défini manuellement, mais cela n'est pas recommandé.
- Prowlarr est un StatefulSet à réplica unique, de sorte qu'un déploiement de version entraîne une brève interruption pendant que `$SERVICE-0` est arrêté et remplacé.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Prowlarr"
description              = "<the default shown on the form>"
application_version      = "latest"     # only if you pinned a tag
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** comprendre pourquoi Prowlarr s'exécute avec exactement un réplica, quels champs de dimensionnement de son formulaire sont pris en compte en direct, et quels paramètres d'exécution ne prennent effet qu'à la création.

**Vous allez :** lire les paramètres de réplicas et de ressources sur le pod en direct · modifier `cpu_limit` et voir le pod remplacé · définir le délai d'expiration (timeout) de l'équilibreur de charge · observer l'option VPA.
**Durée :** 20 min · **Coût :** le pod plus grand est facturé à sa taille jusqu'à ce que vous le révertiez · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Définir sur true pour déployer l'infrastructure de l'application. Lorsque faux, seules les ressources partagées (secrets, stockage, IAM) sont créées sans déployer la charge de travail GKE proprement dite. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Activer l'autoscaling vertical des pods (VPA). Lorsqu'il est activé, le HPA basé sur le CPU/la mémoire est désactivé pour éviter les conflits. Le VPA optimise automatiquement les requests de ressources. (par ex. false) |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods à maintenir en permanence. Pour Prowlarr, définir au moins sur 1 pour éviter les démarrages à froid lors du chargement des index. Doit être inférieur ou égal à max_instance_count. (par ex. 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas de pods autorisés à s'exécuter simultanément. Pour Prowlarr sans mode distribué, 1 est typique. Doit être supérieur ou égal à min_instance_count. (par ex. 1, 3) |
| `timeout_seconds` | `300` | Oui | Délai d'expiration (timeout) de la request en secondes (0-3600). Temps maximal qu'une request peut prendre. (par ex. 300) |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE. Prowlarr n'utilise pas Cloud SQL — cela doit rester faux sauf si vous exécutez un sidecar personnalisé aux côtés de Prowlarr. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur Prowlarr dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des tirages (pulls) dans les environnements de production. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. (par ex. &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués spécifiquement à la ressource Service Kubernetes. (par ex. &#123; category = "production", tier = "database" }) |
| `container_image_source` | `"prebuilt"` | **Non** | Détermine l'origine de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement l'image officielle lscr.io/linuxserver/prowlarr, ou 'custom' pour compiler l'image à partir des sources. Par défaut à 'prebuilt' — Prowlarr ne prend en charge que l'image officielle. |
| `cloud_sql_proxy_version` | `"2-alpine"` | Oui | Tag d'image Cloud SQL Auth Proxy. Non applicable — Prowlarr n'a pas de base de données Cloud SQL. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée au conteneur Prowlarr. (par ex. '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée au conteneur Prowlarr. Prowlarr est léger ; 512Mi sont généralement suffisants. (par ex. '1Gi', '4Gi') |

**Ce qui s'applique ici.** Prowlarr conserve ses bases de données SQLite sur un disque par pod, il doit donc s'exécuter avec **un seul** réplica : un second pod StatefulSet obtiendrait son propre disque vide et ses propres bases de données, et les utilisateurs verraient des indexeurs différents selon le pod qui a répondu. Conservez `min_instance_count =
max_instance_count = 1`. La taille du conteneur provient des champs visibles **`cpu_limit`** et **`memory_limit`** : le wrapper les transmet dans la configuration de Prowlarr, qui en déduit les ressources du conteneur. Le champ masqué `container_resources` n'est **pas** transmis par ce wrapper, il n'a donc aucun effet ici. Modifier `cpu_limit` ou `memory_limit` remplace le pod par la nouvelle taille. `cloud_sql_proxy_version` et `enable_cloudsql_volume` concernent une base de données que Prowlarr ne possède pas — laissez le proxy désactivé. `container_image_source` doit rester `prebuilt` : la configuration de Prowlarr n'embarque aucun Dockerfile.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
timeout_seconds = 600        # load-balancer backend timeout
cpu_limit       = "2000m"    # the pod is replaced with this size (see Verify)
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. La stratégie du backend Gateway est mise à jour, et le pod est remplacé par la nouvelle taille : l'ancien pod s'arrête avant que le nouveau ne démarre, prévoyez donc une courte coupure. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o custom-columns=\
"CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
# CPU_LIM 2   MEM_LIM 1Gi (Autopilot can round a size up to one it allows)
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.timeoutSec}{"\n"}'   # 600
kubectl get hpa -n "$NS"                     # min 1, max 1
```

*Le timeout du backend est vérifié sur `App_GKE` (Groupe 4) ; il n'est pas réexécuté sur Prowlarr. Le fait que `cpu_limit` et `memory_limit` (et non `container_resources`) alimentent le conteneur, et qu'une modification remplace le pod, relève uniquement du code : lecture depuis `Prowlarr_GKE/main.tf`, `Prowlarr_Common/main.tf` et `App_GKE/container_sizes.tf`.*

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan (plan guard) :** définissez `enable_vertical_pod_autoscaling = true`. Avec `min_instance_count = 1`, cela s'applique : `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa` et le HPA est supprimé. Avec un seul réplica, les recommandations du VPA constituent le résultat utile ; lisez-les avec `kubectl describe vpa -n "$NS"`.
- Essayez `container_image_source = "custom"` : la configuration de Prowlarr ne contient pas de Dockerfile, le plan ou le build échoue donc. *Code uniquement.*

#### Points de vigilance {#watch-out-for-2}

- **N'augmentez pas `max_instance_count` au-dessus de 1.** Chaque pod supplémentaire obtient son propre disque et ses propres bases de données.
- `service_annotations` et `service_labels` s'appliquent **uniquement à la création** sur un StatefulSet en cours d'exécution : apply vert, pas de diff, aucune modification.
- Sur Autopilot, vous payez pour les **requests**. Laisser les requests non définies les rend égales aux limites.

#### Rétablir {#revert-2}

```hcl
timeout_seconds                 = 300
cpu_limit                       = "1000m"
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ressemblant à des identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter comme variable d'environnement · ajouter des variables d'environnement en clair · voir une valeur nommée comme un token devenir un `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques pour le conteneur Prowlarr sous forme de paires clé-valeur. (par ex. &#123; QDRANT__LOG_LEVEL = "INFO" }) |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associe le nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création ou la mise à jour d'un secret avant de poursuivre les opérations dépendantes. (par ex. 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets. (par ex. '2592000s' pour 30 jours) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)"      # sentinel replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
```

Un pod qui est `2/2 Running` constitue en soi une preuve ici : un élément `secretKeyRef` résolu empêche un pod de démarrer.

*Vérifié sur `App_GKE`, Groupe 5 ; non réexécuté sur Prowlarr.*

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes effectue une rotation environ toutes les **120 s**, donc en ~1 à 2 minutes, `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double underscore (`LAB__KEY`) et observez la synchronisation le rejeter.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- **Les variables LinuxServer vous appartiennent.** La configuration de Prowlarr n'injecte aucun environnement propre, de sorte que `TZ`, `PUID` et `PGID` définis ici parviennent inchangés à l'init s6 de l'image (par exemple `TZ = "Europe/London"` pour les horodatages de logs). Modifier `PUID`/`PGID` sur un déploiement en cours d'exécution amène l'init à ré-attribuer la propriété de `/config` au prochain démarrage. *Code uniquement ; non exécuté sur Prowlarr.*
- Prowlarr lui-même ne lit aucune des valeurs `LAB_*` ; elles démontrent uniquement la transmission.
- `secret_rotation_period` ne fait tourner (rotate) rien du tout — il planifie uniquement des notifications.
- Les valeurs ayant subi une rotation atteignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** façonner la manière dont Prowlarr est exposé au sein du cluster et dont il se met à jour, et isoler l'espace de noms avec une NetworkPolicy sans couper le trafic dont Prowlarr dépend.

**Vous allez :** définir le délai de grâce et le délai d'expiration des mises à jour · activer la segmentation réseau et prouver que Prowlarr dessert toujours les requêtes via la Gateway · voir laquelle des connexions sortantes de Prowlarr la règle autorise · apprendre quels paramètres de ce groupe restent sans effet lorsque la Gateway est active.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** le maillage de services (service mesh) requiert Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDR `prereq_*` s'appliquent uniquement à un cluster intégré (et non au chemin du socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'il fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection du maillage de services Istio pour l'espace de noms de l'application. Requiert l'installation de Cloud Service Mesh ou Anthos Service Mesh sur le cluster. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de service Kubernetes. Utilisez 'LoadBalancer' pour un accès externe à l'interface web de Prowlarr (par défaut — Prowlarr est une application interactive et non une charge de travail de type base de données), 'ClusterIP' pour un accès interne uniquement au cluster, ou 'NodePort'. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain sur false, et laissez enable_cdn et enable_cloud_armor désactivés. (ex. : 'ClusterIP', 'LoadBalancer' ou 'NodePort') |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes. Utilisez 'StatefulSet' (recommandé pour Prowlarr) pour une identité de pod stable et des redémarrages ordonnés, ou 'Deployment' pour un fonctionnement sans état avec un stockage adossé à GCS. (ex. : 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Oui | Secondes que Kubernetes attend après un signal SIGTERM avant une terminaison forcée. Augmentez cette valeur pour permettre à Prowlarr de vider ses écritures en cours. Plage valide : 0–3600. (ex. : 60) |
| `enable_network_segmentation` | `false` | **Non** | Active les NetworkPolicies Kubernetes pour la micro-segmentation. (ex. : false) |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour une découverte automatique. (ex. : 'gke-cluster-1') |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour le déploiement. Laissez vide pour une génération automatique à partir de application_name et tenant_id. (ex. : 'prowlarr-prod'). Un site installé conserve son espace de noms : toute mise à jour visant à le modifier est refusée, car cela supprimerait le site ainsi que ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez-y une sauvegarde. |
| `session_affinity` | `"None"` | Oui | Mode d'affinité de session pour le service Kubernetes. (ex. : 'None' ou 'ClientIP') |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes que Terraform attend pour que le déploiement Kubernetes se termine. (ex. : 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de sélection du cluster GKE cible. (ex. : 'primary') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; la plateforme trouve le cluster par elle-même. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement pour le CIDR du sous-réseau primaire du VPC intégré. |
| `prereq_gke_pod_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire des pods GKE intégrés. |
| `prereq_gke_service_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire des services GKE intégrés. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du déploiement Kubernetes : 'RollingUpdate' (zéro interruption, deux pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien pod avant de démarrer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

**Ce qui s'applique ici.** Contrairement à la plupart des applications à conteneur unique, la tâche de Prowlarr est **sortante** : il interroge vos indexeurs sur Internet et transmet les définitions d'indexeurs à Sonarr, Radarr et aux autres applications que vous connectez. Il ne nécessite ni base de données ni Redis. La valeur par défaut du module `termination_grace_period_seconds` est 60 afin que Prowlarr puisse terminer ses écritures SQLite lors de son arrêt.
`service_type` ne s'applique pas lorsque la Gateway est active (le service est `ClusterIP`).
`deployment_strategy` s'applique uniquement aux Deployments ; Prowlarr est un StatefulSet. (Sa description indique toujours qu'il n'est pas référencé, mais depuis novembre 2026, le wrapper le transmet.)

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
termination_grace_period_seconds = 90
deployment_timeout               = 2400
enable_network_segmentation      = true    # default-deny with explicit allow rules
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Update** (attention : `enable_network_segmentation` n'est pas modifiable en toute sécurité). Une NetworkPolicy est créée et la modification du modèle de pod remplace `$SERVICE-0`. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.terminationGracePeriodSeconds}{"\n"}'   # 90

# The policy did not cut off the Gateway path
curl -s "$URL/ping"                                                  # {"status":"OK"}
```

La NetworkPolicy autorise le répartiteur de charge (load balancer) et les plages de test de santé (health-check), le trafic au sein de l'espace de noms, le DNS et le trafic sortant **TCP 443 vers n'importe quelle destination**. *Vérifié sur `App_GKE` (Groupe 6) ; non réexécuté sur Prowlarr.*

#### Pour aller plus loin {#explore-further-4}

- Lancez un pod jetable dans un autre espace de noms et essayez d'atteindre Prowlarr directement — cela devrait expirer (délai dépassé) : `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/ping`.
- Dans Prowlarr, utilisez **Test** sur un indexeur HTTPS : cela doit toujours réussir. Un indexeur ou une application *arr contactée via du HTTP en clair ou sur un autre port (le port 8989 de Sonarr, le port 7878 de Radarr) est **bloqué** — la seule règle de trafic sortant générale de la politique est TCP 443. *Code uniquement : lu depuis `App_GKE/network_policy.tf`.*

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne sont pas modifiables en toute sécurité : les modifier déplace l'application — un nouvel espace de noms signifie un nouveau StatefulSet et un **disque nouveau et vide** ; vos indexeurs et paramètres Prowlarr ne suivent pas. Ne les fixez qu'aux valeurs que vous voyez aujourd'hui (`$CLUSTER`, `$NS`).
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors du apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`.
- Ne baissez pas `termination_grace_period_seconds` en dessous de la valeur par défaut ; une écriture SQLite interrompue par `SIGKILL` est précisément ce que le délai de grâce (grace period) permet d'éviter.
- Laissez la segmentation désactivée si Prowlarr doit joindre des applications *arr sur des ports autres que le port 443.

#### Rétablir {#revert-4}

```hcl
termination_grace_period_seconds = 60
deployment_timeout               = 1800
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** prouver que les données SQLite de Prowlarr survivent à la suppression d'un pod sur le disque propre au pod que la base de référence possède déjà, et lire les paramètres du StatefulSet.

**Vous allez :** lire le disque, la classe et le fsGroup sur le StatefulSet actif · répéter le test d'inodes lors d'une suppression de pod · ajuster la gestion des pods et les politiques de mise à jour · apprendre quels paramètres ne doivent pas changer.
**Durée :** 20 min · **Coût :** le disque HDD de 20 GiB de la base de référence (déjà présent) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'il fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **Non** | Active la réclamation de volume persistant (PVC) pour le StatefulSet. Vaut par défaut true pour Prowlarr : sa base de données SQLite intégrée située dans /config nécessite un PVC en mode bloc (et non GCS FUSE) pour un verrouillage correct des fichiers. Lorsque true sans workload_type explicite, se résout automatiquement en 'StatefulSet'. (ex. : true) |
| `stateful_pvc_size` | `"20Gi"` | Oui | Taille de stockage pour chaque PVC approvisionné par le StatefulSet. Dimensionnez le PVC pour contenir l'ensemble des collections Prowlarr ainsi que la marge nécessaire. (ex. : '20Gi', '50Gi') |
| `stateful_pvc_mount_path` | `"/config"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur Prowlarr où le PVC propre au pod est monté. Prowlarr y conserve sa base de données SQLite intégrée. (ex. : '/config') |
| `stateful_pvc_storage_class` | `"rad-hdd-rwo"` | **Non** | StorageClass Kubernetes pour les PVC du StatefulSet. Vaut par défaut 'rad-hdd-rwo' (HDD pd-standard ; une classe créée par le module, car un disque de la classe 'standard' propre à GKE ne peut pas prendre l'instantané requis par la sauvegarde) — l'état de configuration / SQLite de Prowlarr est de petite taille sans besoin d'IOPS élevés, et les HDD puisent dans le quota DISKS_TOTAL_GB (beaucoup plus vaste) au lieu du quota strict SSD_TOTAL_GB. Utilisez 'standard-rwo' (PD/SSD équilibré) ou 'premium-rwo' uniquement si vous avez besoin d'un plus grand nombre d'IOPS. (ex. : 'rad-hdd-rwo', 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un service sans tête (headless service) pour le StatefulSet afin de permettre des identités réseau stables. (ex. : true) |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés et supprimés. 'OrderedReady' est requis pour des redémarrages de Prowlarr en toute sécurité. (ex. : 'OrderedReady' ou 'Parallel') |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Utilisez 'RollingUpdate' pour des mises à jour sans interruption. (ex. : 'RollingUpdate' ou 'OnDelete') |
| `stateful_fs_group` | `3000` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Prowlarr s'exécute en tant qu'UID 1000 / GID 2000 ; le fsGroup 3000 (valeur par défaut du chart Helm Prowlarr) garantit que le PVC dispose des droits d'écriture pour le groupe. Définissez sur 0 pour laisser fsGroup non défini. (ex. : 3000) |

**Ce qui s'applique ici.** Prowlarr démarre en tant que StatefulSet : `stateful_pvc_enabled` prend par défaut la valeur `true` et le disque est monté sur **`/config`**, là où l'image LinuxServer conserve l'ensemble des éléments. La classe prend par défaut la valeur `rad-hdd-rwo` (HDD), ce qui puise dans le quota étendu `DISKS_TOTAL_GB` plutôt que dans le quota restreint `SSD_TOTAL_GB`. Le paramètre `fsGroup` du pod prend par défaut la valeur `3000` ; l'initialisation s6 de l'image réattribue la propriété de `/config` à son propre utilisateur `abc` à chaque démarrage, de sorte que Prowlarr peut écrire sur le disque indépendamment de tout le reste. Deux descriptions de ce tableau sont copiées à partir d'un autre module : `stateful_pvc_size` mentionne des "collections" et `stateful_fs_group` prétend que Prowlarr s'exécute en tant qu'UID 1000 / GID 2000 à partir d'un "chart Helm Prowlarr" — aucune de ces affirmations n'est vraie pour l'image LinuxServer exécutée par ce module.

#### Étape 1 — Configurer {#step-1--configure-5}

Le test de persistance ne nécessite aucune modification. Pour tester les paramètres qui peuvent être modifiés en toute sécurité sur un StatefulSet en cours d'exécution :

```hcl
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Le StatefulSet est mis à jour sur place. ~5 minutes. Une mise à jour de StatefulSet échoue parfois avec le message *"Missing Resource Identity After Update"* (un bogue du fournisseur, rencontré une seule fois dans l'historique de test de Prowlarr) ; la modification a généralement bien été appliquée — exécutez à nouveau **Update** sans modifier les paramètres.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                 # sts/$SERVICE 1/1; data-$SERVICE-0 Bound 20Gi
kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.storageClassName}{"\n"}'   # rad-hdd-rwo
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 3000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'df -h /config; ls -ln /config'
# a block-device ext4 filesystem holding prowlarr.db, logs.db and config.xml

kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- stat -c '%i %s' /config/prowlarr.db
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- stat -c '%i %s' /config/prowlarr.db   # same inode
```

*L'écriture, le redémarrage et la lecture du StatefulSet + PVC HDD ont été vérifiés sur `Odoo_GKE`, Groupe 7 ; non réexécutés sur Prowlarr. Sur Prowlarr, l'historique de test du 12-08-2026 a indiqué que le pod de remplacement patientait environ deux minutes pour que l'ancien pod libère le disque (Multi-Attach) avant de devenir Ready. Les noms de fichiers sous `/config` correspondent à la structure de l'image amont (upstream) et n'ont pas été consignés.*

#### Pour aller plus loin {#explore-further-5}

- Examinez ce qui réside sur le disque : `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls -la /config` — les bases de données, `config.xml`, les journaux (logs) et les sauvegardes planifiées de Prowlarr (accessibles sous **System → Backup** dans l'interface utilisateur).

#### Points de vigilance {#watch-out-for-5}

- **Ne désactivez jamais le PVC.** Avec `stateful_pvc_enabled = false`, le module monte à la place le compartiment `storage` sur `/config` via GCS FUSE. SQLite nécessite un verrouillage par plage d'octets que le stockage d'objets ne fournit pas ; sur d'autres applications SQLite de LinuxServer dans ce catalogue, ce montage a corrompu la base de données. Ce changement démarre également Prowlarr sur un compartiment vide. *Code uniquement sur Prowlarr.*
- **Ne modifiez jamais `stateful_pvc_mount_path`.** Partout ailleurs que sur `/config` où le disque se monte, rien n'y est écrit, et les bases de données résident sur la couche conteneur pour être perdues au redémarrage suivant.
- `stateful_fs_group` s'applique uniquement au moment de la création sur un StatefulSet ; modifier `stateful_pvc_storage_class` ou `stateful_pvc_size` ultérieurement n'affecte que les **nouveaux** PVC.
- La suppression du déploiement ne supprime pas le PVC ; reportez-vous à la Tâche 6.

#### Rétablir {#revert-5}

```hcl
stateful_pod_management_policy = null
stateful_update_strategy       = null
```

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner le total des vCPU, de la mémoire et du nombre d'objets que l'espace de noms peut consommer, avec une taille suffisante pour permettre les déploiements normaux (rollouts).

**Ce que vous allez faire :** créer une ResourceQuota avec une marge de sécurité · lire l'utilisation en direct par rapport à celle-ci · constater que le plan rejette une valeur de mémoire sans unité.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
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

**Mise à jour**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` indique que le pod Prowlarr unique (il n'y a pas de sidecar proxy) est largement en deçà de `Hard`.

*Vérifié sur `App_GKE`, Groupe 8 ; non réexécuté sur Prowlarr.*

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_memory_requests = "8"` : le plan échoue lors de la validation de la variable avant que quoi que ce soit ne change.
- Réduisez le quota juste au-dessus de l'utilisation actuelle (par exemple, `quota_cpu_requests` égal à la valeur utilisée) et effectuez une modification de version ou un `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surtension (surge pod) est refusé (`kubectl get events -n "$NS" | grep -i quota` indique `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Dimensionnez pour le pic, et non pour l'état stable.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les mises à jour progressives.

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** comprendre pourquoi une application SQLite à réplica unique ne dispose d'aucun PodDisruptionBudget, et ce que cela implique lors des mises à niveau de nœuds.

**Ce que vous allez faire :** confirmer qu'aucun PDB n'existe avec un seul réplica, quels que soient les paramètres du PDB · planifier la courte interruption causée par le drainage d'un nœud.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods disponibles lors des perturbations volontaires (ex. : '1'). |
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget Kubernetes pour limiter l'indisponibilité des pods lors des perturbations volontaires. |

**Ce qui s'applique ici.** `enable_pod_disruption_budget` a pour valeur par défaut `true`, mais le module crée
le PDB uniquement lorsque `max_instance_count` est supérieur à 1 — un PDB exigeant un pod disponible sur un seul
bloquerait chaque drainage de nœud et chaque mise à niveau GKE. Prowlarr doit exécuter un seul réplica (Lab 4), il n'a donc pas
de PDB, et un drainage de nœud ou une mise à niveau Autopilot le redémarre avec une courte interruption. C'est le bon
compromis pour une base de données à écriture unique.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
pdb_min_available = "2"      # more than max_instance_count = 1
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Le plan l'accepte : la vérification du socle indiquant que `pdb_min_available` est inférieur à
`max_instance_count` est ignorée lorsque `max_instance_count` vaut 1, car aucun PDB n'est créé.
Rien ne change.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb -n "$NS"                       # No resources found
kubectl get sts "$SERVICE" -n "$NS" -o jsonpath='{.spec.replicas}{"\n"}'   # 1
```

*Code uniquement : lu depuis `App_GKE/pdb.tf` et `App_GKE/validation.tf` ; le PDB en lui-même est vérifié sur `App_GKE` (Groupe 9) avec deux réplicas.*

#### Points de vigilance {#watch-out-for-7}

- N'augmentez pas le nombre de réplicas pour obtenir un PDB : deux pods Prowlarr signifient deux bases de données distinctes.
- Planifiez la maintenance disruptive (mises à niveau, changements de version) pendant une période creuse ; l'interruption correspond au temps de redémarrage
  du pod, généralement inférieur à une minute.

#### Rétablir {#revert-7}

```hcl
pdb_min_available = "1"
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** confirmer que le chemin de sonde de Prowlarr satisfait la vérification de santé de la Gateway, affiner les sondes, et ajouter un test de disponibilité (uptime check) et une alerte personnalisée.

**Ce que vous allez faire :** tester `/ping` de la même manière que l'équilibreur de charge le fait · lire les sondes et la HealthCheckPolicy depuis le cluster · affiner la temporisation des sondes · créer un test de disponibilité · ajouter une règle d'alerte.
**Temps :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** le `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes. Utilise /ping (l'endpoint de vivacité dédié de Prowlarr). Exemple : &#123; enabled = true, type = "HTTP", path = "/ping", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes. Prowlarr expose /ping. Exemple : &#123; enabled = true, type = "HTTP", path = "/ping", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). Surveille la disponibilité du service. Exemple : &#123; enabled = true, path = "/ping", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage. Prowlarr répond à GET /ping par 200 (&#123;"status":"OK"}) une fois prêt — une vérification de vivacité simple et non authentifiée, confirmée par des tests de conteneur locaux. Exemple : &#123; enabled = true, type = "HTTP", path = "/ping", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité. Utilise GET /ping (l'endpoint de santé public et non authentifié de Prowlarr renvoyant 200). Exemple : &#123; enabled = true, type = "HTTP", path = "/ping", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Ce qui s'applique ici.** Sur Prowlarr, **`startup_probe` et `liveness_probe` sont les paramètres
actifs** : le wrapper les transmet à la configuration de Prowlarr, que le socle lit pour
la sonde de démarrage et pour les sondes de vivacité/disponibilité (readiness), et les met en miroir dans la vérification de santé
de la Gateway. `startup_probe_config` et `health_check_config` sont également transférés, mais le socle
les ignore lorsque l'application fournit ses propres sondes. Les deux sondes actives ont pour valeur par défaut
**`/ping`**, l'endpoint de vivacité non authentifié de Prowlarr : démarrage toutes les 10 s après 15 s, jusqu'à 10
échecs ; vivacité toutes les 30 s après 30 s, 3 échecs. Kubernetes accepte n'importe quel `2xx` ou `3xx` provenant d'une
sonde, mais la vérification de santé de la Gateway nécessite un **200 littéral** — `/ping` en renvoie un, il n'y a donc rien à déplacer. Le test de disponibilité utilise également `/ping` par défaut.

#### Étape 1 — Configurer {#step-1--configure-8}

Mesurez d'abord `/ping` de la manière dont l'équilibreur de charge le perçoit (aucune redirection suivie) :

```bash
POD_IP=$(kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.status.podIP}')
kubectl run probe-test -n "$NS" --rm -it --image=curlimages/curl --restart=Never -- \
  curl -s -o /dev/null -w '/ping %{http_code}\n' "http://$POD_IP:9696/ping"
curl -s -o /dev/null -w "gateway %{http_code}\n" "$URL/ping"
```

Augmentez ensuite le budget de démarrage (utile après un changement de version, lorsque Prowlarr migre sa
base de données avant de répondre) et ajoutez la surveillance :

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/ping"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 30
}
uptime_check_config = {
  enabled        = true
  path           = "/ping"       # a real endpoint that returns 200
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

**Mise à jour**. Le modèle de pod change (`$SERVICE-0` est remplacé), et un test de disponibilité ainsi qu'une règle
d'alerte sont créés. ~5–8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].startupProbe.failureThreshold}{" "}{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{"\n"}'   # 30 /ping
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /ping
curl -s -o /dev/null -w "%{http_code}\n" "$URL/ping"                         # 200
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

*`/ping` renvoyant 200 au niveau du Service et via la Gateway a été observé dans l'enregistrement du test
du 12-08-2026. La mise en miroir de la sonde vers la HealthCheckPolicy, le
test de disponibilité et la règle d'alerte sont vérifiés sur `App_GKE`
(Groupe 10) ; non réexécuté sur Prowlarr.*

#### Pour aller plus loin {#explore-further-7}

- Définissez `health_check_config.path = "/nope"` et appliquez : les sondes du pod ne changent pas — preuve que
  le champ est ignoré sur ce module.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque l'endpoint dispose d'un nom d'hôte public stable ; avec la Gateway dessus,
  il sonde le nom `nip.io`.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées
  sans erreur et la valeur par défaut est utilisée.
- `/ping` prouve que le processus est actif, et non que vos indexeurs fonctionnent. La page **System →
  Status** propre à Prowlarr et ses tests d'indexeurs constituent la vérification fonctionnelle.

#### Rétablir {#revert-8}

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/ping"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10
}
uptime_check_config = { enabled = false, path = "/ping" }
alert_policies      = []
```

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objective :** Exécuter des jobs de configuration ponctuels dans un ordre contrôlé, un CronJob planifié et un service connexe (sibling) que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init (Prowlarr n'a pas de job d'init par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un service connexe `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Kubernetes pour les tâches d'initialisation. Prowlarr ne nécessite aucune initialisation par défaut ; ne fournissez des jobs que pour le chargement de données personnalisées ou des tâches de migration. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT (COMPLETION). execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative (retry) bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'init s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Yes | Liste de CronJob à déployer aux côtés de Prowlarr (par exemple, pour des instantanés de collection ou des tâches de maintenance). |
| `additional_services` | `[]` | **No** | Liste de services Kubernetes supplémentaires à déployer aux côtés de Prowlarr (par exemple, des sidecars ou des services d'assistance). La suppression d'une entrée dotée d'un persistent_volume entraîne la suppression de ce disque et de ses données. |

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

**Update**. Nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'wget -q -O - "$NGINX_URL" | head -c 60; echo'
# <!DOCTYPE html>...      (uses the image's busybox wget; not verified on the Prowlarr image)
```

*Vérifié sur `App_GKE`, Groupe 11 ; non réexécuté sur Prowlarr.*

#### Pour aller plus loin {#explore-further-8}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** du job ; seul `execute_on_apply = true` force Terraform à attendre son **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → chaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Prowlarr ne livre aucun job d'init (il crée et migre ses bases de données lui-même au démarrage), votre liste se résume donc à cela ; rien d'autre n'est à ajouter.
- Un job ne peut pas partager le disque `/config` de Prowlarr : un disque `ReadWriteOnce` déjà monté par le pod en cours d'exécution ne peut pas l'être également par un pod de job. Chargez plutôt les données via l'API de Prowlarr (`/api/v1/…` avec l'en-tête `X-Api-Key` de la tâche 2).
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans changement laisse les jobs terminés tranquilles.
- Les pods connexes comptent dans un ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objective :** Activer Binary Authorization pour cette application, voir ce qu'il fait et ne fait pas, et comprendre comment sont configurés le pipeline Cloud Build déclenché par GitHub et le pipeline de promotion Cloud Deploy.

**You will :** activer Binary Authorization et relire le paramètre du cluster ainsi que la politique du projet · constater que la politique par défaut ne bloque rien · parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous possédez un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (PAT) (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Activer le déclencheur (trigger) Cloud Build automatisé pour la CI/CD (par exemple, false). |
| `github_repository_url` | `""` | Yes | URL du dépôt GitHub pour la CI/CD automatisée (par exemple, 'https://github.com/username/repo'). |
| `github_token` | `""` | Yes | Token d'accès personnel (PAT) GitHub. Requis lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | Configuration du déclencheur Cloud Build pour le pipeline CI/CD automatisé. Exemple : &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Automated build and deployment trigger", substitutions = &#123; } }. |
| `enable_cloud_deploy` | `false` | **No** | Activer Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Liste ordonnée des étapes du pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter chaque image. Les images ne sont refusées que lorsque le cluster les vérifie et que la politique du projet exige des attestations. Les deux sont définis dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update** (le formulaire prévient : non update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster vérifie les images. Les deux sont définis dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et comptent alors pour chaque pod du cluster.

*Vérifié sur `App_GKE`, Groupe 12 ; non réexécuté sur Prowlarr. L'enregistrement de test du 2026-08-12 a exercé le Groupe 12 sur Prowlarr lui-même et a constaté la création du déclencheur Cloud Build.*

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un token, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-9}

- Une politique exigeant des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestor de la politique, y compris lors des retours arrière. `Services_GCP` possède son propre attestor, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. À n'essayer que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus `image policy webhook`.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est refusé au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms par étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** monter le partage NFS partagé dans Prowlarr aux côtés de `/config`, prouver que les fichiers qui s'y trouvent surviennent au remplacement d'un pod et comprendre pourquoi la base de données de Prowlarr doit rester sur son propre disque.

**Vous allez :** activer le NFS sur le paramètre par défaut `/mnt/nfs` · écrire, redémarrer et lire à travers celui-ci · comprendre pourquoi déplacer `/config` vers NFS n'est pas la solution sur GKE.
**Durée :** 20 min · **Coût :** nul si le serveur NFS partagé existe déjà ; sinon, la plateforme le provisionne · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE sous forme de volume persistant partagé. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (par ex. '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (par ex. 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (par ex. 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Ce qui s'applique ici.** `enable_nfs` est désactivé par défaut et Prowlarr n'en a pas besoin : le disque par pod est l'emplacement idéal pour une base de données SQLite, qui repose sur un verrouillage de fichiers que les systèmes de fichiers réseau gèrent mal. Un partage à l'adresse `/mnt/nfs` n'est utile que comme zone de dépôt pour les fichiers que vous copiez vers ou depuis l'extérieur ; Prowlarr ne le lit pas. Prowlarr n'utilise pas Redis, donc rien d'autre ne dépend du NFS ici.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs     = true
nfs_mount_path = "/mnt/nfs"       # never /config: the PVC owns that path
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour (Update).** Le modèle de pod reçoit le volume NFS et `$SERVICE-0` est remplacé. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /config and /mnt/nfs
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /mnt/nfs      # an NFS filesystem
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab13-marker > /mnt/nfs/marker.txt && echo WRITE-OK'
kubectl delete pod "$SERVICE-0" -n "$NS" && kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /mnt/nfs/marker.txt   # lab13-marker
```

*Le montage NFS ainsi que ses opérations d'écriture, de redémarrage et de lecture sont vérifiés sur `App_GKE` (Groupe 13) ; ils ne sont pas relancés sur Prowlarr. L'enregistrement de test du 2026-08-12 indique que le Groupe 13 a réussi sur Prowlarr, à une époque où la plateforme provisionnait encore le serveur NFS pour ce module.* `kubectl exec` s'exécute en tant que root dans cette image ; la question de savoir si l'utilisateur `abc` propre à Prowlarr peut écrire sur le partage n'a pas été mesurée.

#### Pour aller plus loin {#explore-further-10}

- Définissez `nfs_mount_path = "/config"` : le plan échoue — le PVC et le partage NFS ne peuvent pas tous deux monter `/config`.

#### Points de vigilance {#watch-out-for-11}

- Ne déplacez **pas** la base de données de Prowlarr vers NFS en désactivant le PVC : vous remplaceriez un disque bloc par un système de fichiers réseau et repartiriez d'un partage vide.
- `nfs_instance_name` épingle une VM NFS spécifique au lieu de découvrir automatiquement celle de Services_GCP ; `nfs_volume_name` et `nfs_instance_base_name` ne font que renommer des éléments.

#### Rétablir {#revert-11}

```hcl
enable_nfs = false
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer à l'aide d'une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec le versionnement · le monter sur `/srv/gcs` avec les options de montage des droits de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer le chiffrement CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Contrôle si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Buckets Cloud Storage à créer en plus du bucket de stockage Prowlarr. |
| `gcs_volumes` | `[]` | **Non** | Montages de volumes GCS FUSE via le pilote CSI. Le bucket de stockage Prowlarr est ajouté automatiquement ; utilisez ceci pour des volumes supplémentaires. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés (keyring) KMS CMEK et une clé de chiffrement de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK des images de conteneurs dans Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (par ex. 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneurs sans tag d'Artifact Registry. (par ex. true) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours, conformément à Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. Définissez sur 0 pour désactiver. (par ex. 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours, conformément à Services_GCP. |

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
  # mount_options REPLACES the defaults, so restate them; uid/gid make the mount
  # writable by the image's abc user (LinuxServer default 911 when PUID/PGID are unset)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=911", "gid=911", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour (Update)** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket et potentiellement une clé KMS sont créés, et le pod est recréé avec le conteneur secondaire (sidecar) Fuse. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et non pas seulement réussir dans le conteneur — la dernière commande le prouve.

*Vérifié sur `App_GKE`, Groupe 14 ; non relancé sur Prowlarr. L'enregistrement de test du 2026-08-12 indique que le Groupe 14 a réussi sur Prowlarr.*

#### Pour aller plus loin {#explore-further-11}

- `kubectl exec` s'exécute en tant que root dans cette image, de sorte que le test d'écriture prouve le montage, mais pas l'accès par Prowlarr ; ce sont les options `uid`/`gid` qui le rendent accessible en écriture pour les processus de Prowlarr. L'uid est celui par défaut de LinuxServer, *non mesuré sur Prowlarr* — vérifiez-le avec `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- id abc`.
- **Ne montez jamais un bucket sur `/config`.** SQLite nécessite un verrouillage par plage d'octets (byte-range locking) que GCS FUSE ne fournit pas. Une vérification au moment du plan refuse également un second volume sur un chemin déjà possédé par le PVC.
- Le propre bucket `storage` du module (`gcs-$SERVICE-storage`) est celui qu'il monterait sur `/config` si le PVC était désactivé ; laissez-le inutilisé.
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et répertoriez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : supprimer une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` ainsi que les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle (foundation) Services_GCP, dont le registre partagé possède sa propre politique.
- Le chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** constater que le module n'injecte jamais de Redis pour Prowlarr, de sorte que l'unique champ Redis de son formulaire n'a aucun effet.

**Vous allez :** confirmer l'absence de variables `REDIS_*` dans le pod · comprendre pourquoi `redis_auth` est sans effet ici.
**Temps :** 5 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `redis_auth` | `""` | Oui | Mot de passe d'authentification Redis. Non applicable à Prowlarr. Transmis au module socle pour des raisons de compatibilité. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH sous forme de SECRET plutôt que de simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**Ce qui s'applique ici.** Prowlarr n'utilise pas Redis. Le wrapper transmet `enable_redis = false` au
socle sans condition, et les autres champs Redis sont masqués, si bien que le seul présent sur le formulaire,
`redis_auth`, n'a rien à authentifier : le configurer ne change rien.

#### Étape 1 — Configurer {#step-1--configure-13}

Rien à modifier.

#### Étape 2 — Appliquer {#step-2--apply-13}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep -c '^REDIS_'   # 0
```

*Code uniquement : lecture depuis `Prowlarr_GKE/main.tf`. L'injection Redis elle-même est vérifiée sur `App_GKE`
(Groupe 15).*

#### Points de vigilance {#watch-out-for-13}

- Une valeur saisie dans `redis_auth` est enregistrée dans les paramètres du déploiement mais n'atteint jamais aucune ressource.

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** comprendre la configuration « sans base de données » de Prowlarr et identifier les champs de ce groupe qui sont sans effet.

**Vous allez :** confirmer l'absence de base de données, d'utilisateur ou de proxy Cloud SQL · comprendre pourquoi chaque champ de ce groupe est inerte sur Prowlarr · constater que les protections du socle ne vous protègent pas ici.
**Temps :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — Prowlarr n'a pas de base de données SQL. Transmis au socle pour des raisons de compatibilité. (par ex. 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Terraform régénère le mot de passe et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, ce qui empêche tout retour arrière. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job de création de base de données (db-create) soit relancé manuellement (il est idempotent). Ce comportement est DIFFÉRENT de enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `enable_mysql_plugins` | `false` | Oui | Activer les plugins MySQL. Non référencé — Prowlarr n'a pas de base de données SQL. (par ex. false) |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. Non référencé — Prowlarr n'a pas de base de données SQL. |
| `enable_auto_password_rotation` | `false` | Oui | Activer la rotation automatisée du mot de passe de la base de données. Non applicable — Prowlarr n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données. Non applicable — Prowlarr n'a pas de base de données SQL. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour exposer le mot de passe de la base de données. Non applicable — Prowlarr n'a pas de base de données SQL. |
| `db_name` | `"prowlarrdb"` | Oui | Non référencé — Prowlarr n'a pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"prowlarruser"` | Oui | Non référencé — Prowlarr n'a pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire contenant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire contenant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire contenant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire contenant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** Les bases de données de Prowlarr sont des fichiers SQLite stockés sur `/config`, et la configuration de Prowlarr fixe le type de base de données du socle à `NONE`. Le socle ne crée par conséquent aucune base de données Cloud SQL, aucun utilisateur, aucun secret de mot de passe, aucun conteneur secondaire (sidecar) proxy et aucun job de base de données. Chacun des champs de ce groupe — `db_name` (`prowlarrdb`), `db_user` (`prowlarruser`), `database_password_length`,
la paire de plugins MySQL, la rotation ainsi que les alias `db_*_env_var_name` — n'a aucun élément sur lequel agir. Le
wrapper transmet bien `db_name` et `db_user` au socle, mais uniquement en tant que noms pour une base de données qui n'est jamais créée.

#### Étape 1 — Configurer {#step-1--configure-14}

Rien à modifier. N'activez **pas** `enable_auto_password_rotation` (ou, dans le Groupe 4,
`enable_cloudsql_volume`) pour observer une erreur de plan : sur d'autres modules « sans base de données », le socle
les refuse lors de la phase de plan, mais ces vérifications ne se déclenchent pas pour Prowlarr.

#### Étape 2 — Appliquer {#step-2--apply-14}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # prowlarr only — no cloud-sql-proxy
kubectl get jobs -n "$NS"                                                                        # no db-* jobs
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"          # no db-password secret
```

*Un unique conteneur `1/1` a été observé dans l'enregistrement de test du 12-08-2026. Le parcours « sans base de données » lui-même est vérifié sur Homepage_GKE (exécution
représentative du 18-11-2026).* *Code uniquement : `Prowlarr_GKE` ne transmet pas `database_type` au socle, si bien que les
vérifications du socle au moment du plan (« non NONE ») comparent par rapport à sa propre valeur par défaut et ne se déclenchent pas ici.*

#### Points de vigilance {#watch-out-for-14}

- Les paramètres sont acceptés et enregistrés mais sont sans effet. Ignorez ce groupe sur Prowlarr.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** découvrir comment le socle sauvegarde le disque de Prowlarr sans base de données, et protéger également `/config` à l'aide d'un instantané de disque personnel.

**Vous allez :** trouver le CronJob `files-export` · définir la durée de conservation de ses archives · effectuer un instantané du disque `/config`. **Temps :** 15 min · **Coût :** un instantané de disque (quelques centimes par Go et par mois) ·
**Prerequisites / external setup :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour les sauvegardes automatisées (par ex., '0 2 * * *' pour tous les jours à 2h du matin). Laisser vide pour désactiver. |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex. 7) |
| `enable_backup_import` | `false` | **No** | Activer l'importation automatique d'une sauvegarde lors du déploiement. (par ex. false) |
| `backup_source` | `"gcs"` | Oui | Laisser sur `gcs` : sur GKE, l'importation lit uniquement le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"tar"` | Oui | Format du fichier de sauvegarde. (par ex. 'tar') |
| `backup_file` | `"backup.tar"` | Oui | Nom du fichier de sauvegarde à restaurer dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, et non un URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true. (par ex. 'backup.sql', '2024-01-15-dump.sql.gz') |

**Ce qui s'applique ici.** Prowlarr ne possède pas de base de données Cloud SQL, le socle ne crée donc aucun CronJob `db-export`. À la place, il crée le CronJob `$SERVICE-files-export` sur `backup_schedule`. Chaque exécution
prend un instantané du disque situé derrière `/config` (`data-$SERVICE-0`) pendant que Prowlarr tourne, crée un disque
temporaire à partir de celui-ci et lance le job `$SERVICE-files-archive`, qui lit ce disque en lecture seule ;
le job, le disque temporaire et l'instantané sont supprimés par la suite. Le résultat est
`backups/backup-<time>.tar.gz` dans `gcs-$SERVICE-backups` : chaque fichier du disque tel qu'il était à ce
moment précis (`nfs_files/`) et, pour chaque base de données SQLite, une copie ouverte et vérifiée
(`sqlite_copies/`). Les buckets du site sont copiés dans le même bucket (`files/storage/`).

`backup_retention_days` est appliqué par ce job, et non par une règle de cycle de vie de bucket : une fois qu'une nouvelle archive
est terminée, elle supprime ses archives dans `backups/` plus anciennes que ce nombre de jours et conserve toujours les trois
plus récentes. La copie des buckets dans `files/` n'est jamais purgée.

`enable_backup_import = true` restaure une telle archive dans un **nouveau** site : déployez le nouveau site avec
`deploy_application = false`, copiez l'archive (ainsi que le dossier `files/`) dans son bucket de sauvegardes,
puis effectuez une mise à jour avec `deploy_application = true`, `enable_backup_import = true` et `backup_file =
"backups/backup-<time>.tar.gz"`. Le pod exécute alors une première étape `files-import` avant le
démarrage de Prowlarr, qui ne décompresse jamais par-dessus des fichiers existants et effectue son travail une seule fois. Ne l'activez pas pour un site
en cours d'utilisation : l'étape s'arrête avec une erreur sur un disque qui contient déjà des fichiers, et le pod ne
démarre pas. Elle lit exclusivement depuis le bucket de sauvegardes (`backup_source = "gcs"`) ; `backup_format` n'est pas lu
par elle, et `backup_uri` est déclaré sur le formulaire de ce module mais n'est jamais transmis au socle.

Le disque de ce module utilise par défaut la classe de stockage `rad-hdd-rwo` : un disque dur
(`pd-standard`) d'une catégorie créée par le socle, car un disque de la classe propre à GKE `standard` ne peut pas
faire l'objet d'un instantané. Un site créé avant ce changement conserve son disque `standard`, et son job de sauvegarde
échoue avec un message se terminant par « THIS SITE HAS NO BACKUP » ; consultez le [guide du
module](../modules/Prowlarr_GKE.md). La sauvegarde par instantané d'un nouveau disque `rad-hdd-rwo` a été exécutée sur
Radicale, et non sur Prowlarr ; consultez la première exécution planifiée : `kubectl get jobs -n "$NS" -l
job-type=files-export`.

*Extrait du code du socle (le [guide App_GKE](../modules/App_GKE.md), Groupe 17, le décrit) ;*
*non exécuté sur Prowlarr.*

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour (Update)**. Seul le paramètre de rétention du job de sauvegarde est modifié ; la charge de travail n'est pas touchée. Environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjobs -n "$NS"                                                        # $SERVICE-files-export (no …-db-export)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

**Protection de Prowlarr.** La sauvegarde planifiée ci-dessus place déjà ce disque dans le bucket de sauvegardes ;
ce qui suit permet de réaliser une seconde copie au moment de votre choix. Prowlarr effectue ses propres sauvegardes planifiées (fichiers zip
situés sous `/config`, répertoriés dans **System → Backup**), mais ceux-ci résident sur le même disque. Effectuez un instantané du
disque qui héberge `/config` — les bases de données, `config.xml` et ces sauvegardes combinées :

```bash
PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
gcloud compute snapshots create "prowlarr-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
  --source-disk-zone="$ZONE" --project="$PROJECT"
gcloud compute snapshots list --project="$PROJECT" --filter="name~prowlarr-lab"
```

L'instantané d'une base de données SQLite en cours d'exécution est cohérent en cas de plantage (crash-consistent). Pour obtenir une copie propre, arrêtez d'abord
Prowlarr (`kubectl scale sts "$SERVICE" -n "$NS" --replicas=0`), réalisez l'instantané, puis remettez le nombre de réplicas à 1. Vous
pouvez également télécharger un fichier zip de sauvegarde depuis **System → Backup** dans l'interface utilisateur et le conserver en dehors du cluster.
*Code uniquement.*

#### Points de vigilance {#watch-out-for-15}

- Le bucket de sauvegardes est supprimé avec le déploiement, de même que les archives planifiées : commencez par copier celles que vous souhaitez conserver vers un autre emplacement.
- Les instantanés ne sont **pas** supprimés avec le déploiement — supprimez-les vous-même (Tâche 6).
- Un `kubectl scale` manuel est annulé par la **Mise à jour (Update)** suivante, qui rétablit un réplica.

#### Rétablir {#revert-13}

```hcl
backup_retention_days = 7
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** comprendre pourquoi les scripts SQL personnalisés ne peuvent pas s'exécuter sur Prowlarr.

**Vous allez :** apprendre pourquoi chaque champ de ce groupe est inerte sur Prowlarr.
**Temps :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'il fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. Non applicable à Prowlarr (pas de base de données SQL). (par ex., false) |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL personnalisés. Non applicable à Prowlarr. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. Non applicable à Prowlarr. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL personnalisés en tant qu'utilisateur racine de la base de données. Non applicable à Prowlarr. (par ex., false) |

**Ce qui s'applique ici.** Le job SQL personnalisé exécute des fichiers `.sql` sur la base de données Cloud SQL de l'application.
Prowlarr n'en a pas — ses données se trouvent dans des fichiers SQLite à l'intérieur du pod —, le socle ne crée donc aucun job
quels que soient ces champs. *Code uniquement : `Prowlarr_GKE` ne transmet pas `database_type` au
socle, les vérifications « non NONE » du socle au moment du plan se comparent donc à sa propre valeur par défaut et ne
s'activent pas ici.*

#### Étape 1 — Configurer {#step-1--configure-16}

Rien à modifier. Pour modifier les données de Prowlarr, utilisez son interface utilisateur ou son API REST (la clé API se trouve sous
**Settings → General** (Paramètres → Général)).

#### Étape 2 — Appliquer {#step-2--apply-16}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
kubectl get jobs -n "$NS" | grep -c custom-sql      # 0
```

#### À surveiller {#watch-out-for-16}

- Ne pointez jamais un outil SQL vers `/config/prowlarr.db` pendant que Prowlarr est en cours d'exécution ; le verrouillage de SQLite ne
  protège que les processus qui l'utilisent correctement, et une modification partiellement appliquée ne dispose d'aucun retour arrière ici.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre l'équilibreur de charge mondial de l'API Gateway à travers lequel Prowlarr est publié par défaut — son certificat `nip.io`, sa sonde de santé et son IP statique — et le déplacer vers votre propre domaine.

**Vous allez :** relire la Gateway déjà créée par la baseline · confirmer que sa sonde de santé obtient un code 200 · ajouter votre propre domaine · comprendre l'effet du renommage de l'IP statique et de la désactivation de la Gateway.
**Temps :** 40 min (l'émission du certificat représente l'essentiel) · **Coût :** un équilibreur de charge d'application externe mondial et une IP statique mondiale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'il fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Balises réseau appliquées aux nœuds GKE. La balise 'nfsserver' est requise lorsque enable_nfs est défini sur true. (par ex., ['allow-ingress', 'nfsserver']) Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les balises de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Activer la configuration d'un domaine personnalisé via l'API Gateway de Kubernetes avec des certificats SSL. (par ex., false) |
| `application_domains` | `[]` | **Non** | Liste des domaines personnalisés pour l'application (par ex., ['prowlarr.example.com']). |
| `reserve_static_ip` | `true` | Oui | Réserver une IP externe statique. Recommandé pour la production. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour une génération automatique. |
| `gateway_backend_stage` | `"dev"` | Oui | Étape Cloud Deploy dont le Service est ciblé par le HTTPRoute de la Gateway. Uniquement pertinent lorsque enable_cloud_deploy est true. (par ex., 'dev') |

**Ce qui s'applique ici.** La baseline active déjà la Gateway (`enable_custom_domain = true`,
`application_domains = []`, `reserve_static_ip = true`), et l'enregistrement de test du 2026-08-12 a vu
la Gateway répondre par `200` avec la sonde de santé `/ping`. `network_tags` est calculé par le socle mais aucune ressource ne le lit, il ne
change donc rien ; malgré sa description, NFS n'a pas besoin de la balise `nfsserver`.

#### Étape 1 — Configurer {#step-1--configure-17}

Pour ajouter votre propre domaine :

```hcl
enable_custom_domain = true
application_domains  = ["prowlarr.example.com"]   # your domain
reserve_static_ip    = true
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update** (Mise à jour). Un certificat Certificate Manager pour votre domaine est ajouté à la mappe de certificats de la Gateway ; l'IP de la Gateway ne change pas. Après l'apply, créez un enregistrement `A` pour le
domaine pointant vers l'IP de la Gateway (`$GW_IP`). Prowlarr ne nécessite aucun paramètre d'URL de base pour cela ; il
sert quel que soit l'hôte que vous utilisez. *Code uniquement.*

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath = the liveness path
curl -s "https://$HOST/ping"                                           # {"status":"OK"}
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le protocole TLS pendant 5 à 15 minutes après avoir indiqué qu'elle était
Ready (`PROGRAMMED`), et le certificat prend généralement 10 à 60 minutes. Une Gateway qui continue de répondre
`503` alors que le pod est Ready indique que la sonde de santé échoue — voir le Lab 10. *Les domaines personnalisés et
le renommage de l'IP statique sont vérifiés sur `App_GKE` (Group 19) ; non
réexécutés sur Prowlarr.*

#### Pour aller plus loin {#explore-further-12}

- **Désactiver la Gateway** (`enable_custom_domain = false`) : la Gateway, le certificat et l'IP mondiale sont supprimés, une IP régionale `$SERVICE-lb-ip` est réservée,
  et le Service devient un Service L4 `LoadBalancer` sur le port HTTP standard 80. Lisez l'adresse avec
  `kubectl get svc "$SERVICE" -n "$NS"` ; les mots de passe Prowlarr et la clé API traversent alors
  l'Internet sans chiffrement.
- **Renommage de l'IP statique (non modifiable sans risque) :** `static_ip_name = "lab-gke-ip"` réattribue la
  Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat.

#### À surveiller {#watch-out-for-17}

- Activer ou désactiver la Gateway modifie l'adresse publique ; mettez à jour les favoris et l'adresse du serveur Prowlarr
  configurée dans toute application *arr ou script qui l'appelle.
- Utilisez la forme avec des **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec des points résout également mais n'a pas de
  certificat.
- `gateway_backend_stage` n'a d'importance qu'avec Cloud Deploy (Lab 12).

#### Retour arrière {#revert-14}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
```

Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est obsolète) ; la Gateway active (`enable_custom_domain = true` du Lab 19, ou `enable_cloud_armor = true` du Lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les vérifications au moment du plan de l'étape 2 s'activent sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'il fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Activer Identity-Aware Proxy (IAP) pour l'authentification via la passerelle Kubernetes (Gateway). Nécessite que enable_custom_domain ou enable_cdn soit défini sur true. (par ex., false) |
| `iap_authorized_users` | `[]` | Oui | Liste des adresses e-mail des utilisateurs autorisés à accéder via IAP (par ex., ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes Google autorisés à accéder via IAP (par ex., ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour IAP. Requis lorsque enable_iap est true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth pour IAP. Requis lorsque enable_iap est true. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (APIs et services → Écran de consentement OAuth) : configurez-le (type *Internal* si votre projet se trouve dans une organisation, sinon *External*), avec votre e-mail de support.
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

Testez d'abord **sans** l'ID client / le secret : le plan échoue avec l'erreur *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (Lorsque enable_iap est défini sur true, iap_oauth_client_id et iap_oauth_client_secret doivent tous deux être fournis. Sans identifiants, IAP est désactivé silencieusement et l'application est exposée sans authentification.) — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et lancez un **Update**. Comptez environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous arrivez sur la propre page de connexion de Prowlarr, les utilisateurs se connectent donc deux fois. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé d'IAP.

*Vérifié sur `App_GKE`, Group 20 ; non réexécuté sur Prowlarr.*

#### Pour aller plus loin {#explore-further-13}

- Sonarr, Radarr et d'autres applications qui appellent l'API de Prowlarr via l'adresse publique ne peuvent pas finaliser une connexion Google. Avec IAP activé, elles cessent de fonctionner à moins d'accéder à Prowlarr à l'intérieur du cluster ou d'envoyer les identifiants IAP. *Code uniquement.*
- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés en même temps.)

#### À surveiller {#watch-out-for-18}

- IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est active, un Service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir *Pour aller plus loin* du Lab 19) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il ouvre donc également d'autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de bloquer l'accès à tout le monde.

#### Retour arrière {#revert-15}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

Passer `curl` à `https://$HOST/ping` renvoie à nouveau `{"status":"OK"}`. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément le rôle de `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la passerelle avec un certificat `nip.io` même sans le Lab 19) · trouver la règle associée au service backend de la passerelle · observer le passage des sondes SQLi/XSS de 200 à 403 · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une règle Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend de l'Ingress GKE. Nécessite que enable_custom_domain soit défini sur true ou que service_type soit réglé sur 'LoadBalancer'. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR d'administration autorisées pour l'accès privilégié. (ex. : ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre règle `<SERVICE>-waf-policy` ; lorsqu'il est désactivé, aucune règle n'est associée. |
| `enable_cdn` | `false` | Oui | Activer Cloud CDN via GCPBackendPolicy. (ex. : false) |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Mise à jour** (avertissement : `enable_cloud_armor` n'est pas update-safe). La passerelle est déjà active dans le socle de base, la règle est donc associée à son backend. ~10 minutes.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/ping"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

*Vérifié sur `App_GKE`, Groupe 21 ; non rejoué sur Prowlarr.*

#### Pour aller plus loin {#explore-further-14}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/ping"; done | sort | uniq -c`) — une fois que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- Le trafic API propre à Prowlarr (provenant des applications *arr appelant l'adresse publique) est pris en compte par la règle de débit ; une application qui se synchronise fréquemment depuis une seule IP peut être bridée. *Code uniquement.*
- `cloud_armor_policy_name` ne sélectionne pas de règle — seule la règle propre au module est systématiquement associée.
- Armor ne protège que la passerelle. Si vous désactivez la passerelle (section *Explore further* du Lab 19), l'IP du service L4 n'est pas protégée.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de passerelle de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-16}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La règle est dissociée et supprimée ; la passerelle est conservée, car `enable_custom_domain = true` la maintient.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'opérateur du déploiement a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet niché dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'audit logging ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Activer l'application des périmètres VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si activé, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la règle Access Context Manager VPC-SC. |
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

kubectl rollout restart "$WL" -n "$NS"   # the restarted pod reads its secrets again, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'application contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

*Vérifié sur `App_GKE`, Groupe 22 ; non rejoué sur Prowlarr.*

#### Pour aller plus loin {#explore-further-15}

- Dans **IAM & Admin → Audit Logs** (IAM et administration > Journaux d'audit), consultez les cases à cocher par service configurées par le module.
- Avec un périmètre en mode simulation, examinez une journée de journaux de violation avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-20}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer les contrôles VPC-SC sans examiner les journaux de simulation peut interrompre simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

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

2. **Conserver un réplica.** Prowlarr est une application SQLite à écriture unique stockée sur un disque par pod, conservez donc `min_instance_count = max_instance_count = 1` (Lab 4). Les autres modules **mettent à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, la mise à l'échelle relève donc d'une modification de configuration et non d'un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou par le apply suivant). Le HPA ne descend jamais en dessous d'un réplica, `min_instance_count = 0` ne met donc pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; le nouveau tag est copié dans Artifact Registry (sans build) et `$SERVICE-0` est remplacé (courte interruption). Prowlarr migre sa base de données au démarrage ; effectuez d'abord un snapshot du disque (Lab 17). Le système de mise à jour intégré de Prowlarr n'est pas la bonne méthode pour mettre à niveau un conteneur — le démarrage du pod suivant réexécute la version de l'image.

4. **Redémarrer les pods** pour intégrer des secrets pivotés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # the files-export CronJob, and jobs you added (Lab 11)
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Inspecter la base de données** — les bases de données de Prowlarr sont des fichiers SQLite stockés sur le disque :

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'ls -l /config/*.db; df -h /config'
   ```

   Surveillez l'espace disque disponible ; une mise à jour avec un paramètre `stateful_pvc_size` plus grand l'agrandit. Il ne peut pas rétrécir.

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # s6 init lines, then Prowlarr's own log
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="prowlarr"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

2. **Monitoring** — avec `support_users` activé (Lab 2), ouvrez **Monitoring → Dashboards → Prowlarr - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation processeur et mémoire, plus votre alerte du Lab 10) et **Uptime checks** (tests de disponibilité - Lab 10). La page **Kubernetes Engine → Workloads** (Charges de travail) affiche l'utilisation du processeur et de la mémoire ainsi que le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19 à 21), **Network services → Load balancing** indique le taux de requêtes, la latence et l'état de santé du backend. Les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les types d'incidents observés lors des tests de ce module groupe par groupe sur un projet en direct.

- **L'apply a réussi mais il n'y a aucune charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt est refusé, la lecture de l'état échoue. Les versions antérieures traitaient ce cas comme « aucun cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** (fail the plan) avec le message *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'attribution de l'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` correspond à un **arrêt par la sonde** (probe kill), et non à un dépassement de mémoire (out-of-memory), lequel indique `OOMKilled`. Vérifiez que le chemin de la sonde renvoie littéralement un code 200 au niveau du pod (Lab 10, étape 1).
- **Les données ont disparu après un redémarrage :** vérifiez que `kubectl exec … -- df -h /config` indique un périphérique de bloc et que `stateful_pvc_mount_path` est à `/config` (Lab 7).
- **Le nouveau pod reste bloqué à `0/1` après un redémarrage ou une mise à jour :** `kubectl describe pod` affiche `Multi-Attach error` pendant que l'ancien pod retient encore le disque `ReadWriteOnce`. Patientez ; lors du test du 12-08-2026, la situation s'est résorbée d'elle-même en deux minutes environ.
- **Les tests d'indexeur échouent mais `/ping` fonctionne correctement :** Prowlarr est opérationnel et le problème provient du trafic sortant — vérifiez `enable_network_segmentation` (le Lab 6 n'autorise que le trafic TCP 443 sortant), Cloud NAT ou l'indexeur lui-même.
- **Utilisation de Prowlarr sur Cloud Run :** il n'existe pas de module `Prowlarr_CloudRun`. Son exclusion a été enregistrée sous le bac à sable gen1 (gVisor) de Cloud Run, où le processus d'initialisation s6 de l'image ne produisait aucune sortie ; tous les modules Cloud Run utilisent désormais gen2 par défaut, où une image LinuxServer sœur démarre, et Prowlarr n'y a pas été retesté. Utilisez ce module GKE.
- **Le pod redémarre avec `terminated Completed exit 0` :** s6 intercepte le signal SIGTERM de la sonde et s'arrête proprement, si bien qu'un arrêt par la sonde ressemble à une sortie normale ; consultez le chemin de la sonde et le Lab 10.
- **Le job d'initialisation (Init job) a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` signale `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan plutôt que de s'interrompre silencieusement sans s'exécuter.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` en indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes mémoire binaires), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota processeur du projet — réduisez d'autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'adresse IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle (Gateway) renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la passerelle nécessite un code littéral `200`, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte aucune information utile ; fiez-vous à la réponse HTTP passant par l'équilibreur de charge.
- **Un paramètre a été appliqué ("applied") mais rien n'a changé :** consultez la section *Attention* (Watch out for) du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle) et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur "Missing Resource Identity After Update" :** un bug du fournisseur. Relancez **Update** sans modifier les paramètres ; lors des tests, la deuxième exécution a réussi les deux fois.
- **Échec du build ou de la mise en miroir de l'image :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / de permissions provenant de l'application :** le pod s'exécute sous le compte de service Kubernetes (SA) lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA la permission `secretAccessor` (le module s'en charge pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du guide de configuration pour connaître les spécificités liées à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » ainsi le déploiement). Cette action supprime tout ce qui a été créé par le module : la charge de travail
et l'espace de noms Kubernetes, le StatefulSet, les secrets Secret Manager, les buckets GCS, les jobs Kubernetes,
la passerelle et les IP statiques, la règle Cloud Armor et les objets de surveillance. Prowlarr ne possède pas de base de données
Cloud SQL, il n'y a donc ni base de données ni utilisateur à supprimer. Les ressources gérées par **Services_GCP**
(le VPC, le cluster GKE, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne
sont pas supprimées ici.

**Ce que les labs de fonctionnalités laissent derrière eux — à supprimer vous-même :**

| Laissé par | Élément | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques associés) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Job manuel `lab-cron-manual` | Supprimé avec l'espace de noms ; supprimez-le plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 17 | Snapshots de disques `prowlarr-lab-*` | `gcloud compute snapshots delete <name> --project="$PROJECT"` |
| Lab 14 | Trousseau KMS (keyring) et `storage-key` (GCP ne supprime jamais les clés) | Aucune action requise ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les auprès de votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la passerelle |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; règle de projet | Partagés avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez que :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

La libération d'une adresse IP statique ou d'une adresse VPC peut prendre 20 à 30 minutes après la suppression de son équilibreur de charge ; si la suppression échoue en raison d'une adresse toujours utilisée, patientez et réessayez.

---

**Notes de suppression spécifiques à Prowlarr.** Les indexeurs, connexions d'applications, clés API et historiques de Prowlarr
n'existent que sur le disque `data-$SERVICE-0`. Téléchargez une sauvegarde depuis **System → Backup** ou réalisez un instantané (snapshot)
du disque (Lab 17) avant de supprimer quoi que ce soit, et supprimez vos snapshots `prowlarr-lab-*` lorsque vous
n'en avez plus besoin. Supprimez la connexion Prowlarr de toute application *arr pointant vers ce
déploiement.

- **Premier administrateur.** Connectez-vous en tant que `admin` (Task 2). Un site disposant déjà d'une connexion n'est
  pas modifié. Un site qui n'en avait aucune se voit attribuer celle-ci lors de son prochain démarrage.
- **Le mot de passe généré ne permet pas la connexion :** il s'agit du *premier* mot de passe. Le déploiement
  ne modifie jamais un compte existant, et le secret ne suit pas un mot de passe que vous choisissez dans
  Prowlarr.


## Annexe — Variables de câblage de la plateforme du Groupe 0 {#appendix--group-0-platform-wiring-variables}

Elles ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | La description du module. (par ex., « Prowlarr GKE : Déployer le gestionnaire d'indexeurs Prowlarr sur GKE Autopilot. ») |
| `module_documentation` | voir `variables.tf` | **Non** | L'URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Spécifie les noms des modules dont ce module dépend, dans l'ordre où ils doivent être déployés. (par ex., ["Services_GCP"]) |
| `requires_services` | voir `variables.tf` | **Non** | Table explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette table (et non module_services, qui est une liste lisible par l'homme pour l'UI de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester à false pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis gratuite de Compute Engine (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander d'elle-même. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | `40` | **Non** | Spécifie le coût du module. (par ex., 50) |
| `require_credit_purchases` | `false` | **Non** | À définir sur true pour exiger l'achat de crédits afin de déployer ce module. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | À définir sur true pour permettre au module d'être disponible pour tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsqu'il est défini sur true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. À définir sur false pour permettre un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Le compte de service utilisé par terraform pour créer des ressources dans le projet de destination. (par ex., « rad-module-creator@PROJECT_ID.iam.gserviceaccount.com ») |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité (impersonate) lors de l'appel des API GCP depuis des scripts shell. Laisser vide pour utiliser les propres identifiants de l'exécuteur. (par ex., « deployer@my-project.iam.gserviceaccount.com ») |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image` | `""` | Oui | URI de l'image. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_port` | `9696` | Oui | Port TCP sur lequel le conteneur Prowlarr écoute. Pour Prowlarr, il s'agit toujours de 9696 (défini via Prowlarr_Common) ; cette variable n'est pas transmise à App_GKE et n'a aucun effet. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire pour le conteneur Prowlarr. Lorsqu'il est défini, remplace cpu_limit et memory_limit. Exemple : &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration du build. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage du socket Cloud SQL Auth Proxy. Non référencé — Prowlarr n'a pas de base de données Cloud SQL. |
| `iap_support_email` | `""` | Oui | E-mail de support pour l'écran de consentement OAuth IAP. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laisser vide pour une découverte automatique. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_multi_cluster_service` | `false` | Oui | Active les services multi-clusters (MCS) pour l'application. Non référencé — définir cette variable n'a aucun effet. |
| `quota_cpu_requests` | `""` | Oui | Quota total de requêtes CPU pour l'espace de noms. Non référencé — définir cette variable n'a aucun effet. |
| `quota_cpu_limits` | `""` | Oui | Quota total de limites CPU pour l'espace de noms. Non référencé — définir cette variable n'a aucun effet. |
| `quota_memory_requests` | `""` | Oui | Quota total de requêtes de mémoire pour l'espace de noms (par ex., « 4Gi »). Non référencé — définir cette variable n'a aucun effet. |
| `quota_memory_limits` | `""` | Oui | Quota total de limites de mémoire pour l'espace de noms (par ex., « 8Gi »). Non référencé — définir cette variable n'a aucun effet. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet. |
| `quota_max_services` | `""` | Oui | Nombre maximal de Services dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PVC dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet. |
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Non référencé — Prowlarr n'a pas de base de données SQL ; database_type est défini sur NONE par Prowlarr_Common. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante. Non référencé — Prowlarr n'a pas de base de données SQL. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline). Non référencé — Prowlarr n'a pas de base de données SQL. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré (inline). Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `application_database_name` | `"prowlarrdb"` | Oui | Nom de la base de données pour Cloud SQL. Non référencé — Prowlarr n'a pas de base de données SQL. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles dérivent le nom réel de la base de données à partir du NOM DU SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour la compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"prowlarruser"` | Oui | Utilisateur de la base de données pour Cloud SQL. Non référencé — Prowlarr n'a pas de base de données SQL. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles dérivent l'utilisateur réel à partir du NOM DU SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour la compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `enable_postgres_extensions` | `false` | Oui | Active les extensions PostgreSQL. Non référencé — Prowlarr n'a pas de base de données SQL. |
| `postgres_extensions` | `[]` | Oui | Extensions PostgreSQL à installer. Non référencé — Prowlarr n'a pas de base de données SQL. |
| `enable_topology_spread` | `false` | Oui | Ajoute Kubernetes TopologySpreadConstraints. Non référencé — définir cette variable n'a aucun effet. |
| `topology_spread_strict` | `false` | Oui | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition topologique (topology spread constraint). Non référencé — définir cette variable n'a aucun effet. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secret Kubernetes, en contournant les lectures de source de données Secret Manager. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire des scripts d'initialisation. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'importation lit backup_file, un nom de fichier simple dans le compartiment (bucket) de sauvegardes. Définir ceci ne change rien ; il est conservé pour que les configurations existantes puissent toujours être analysées. |
| `enable_redis` | `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Nécessite un hôte : `redis_host`, ou NFS (vérification au moment du plan). Définissez `false` pour les applications qui n'utilisent pas Redis. |
| `redis_host` | `""` | Oui | Hôte Redis ; vide = l'IP du serveur NFS (Redis est hébergé conjointement sur la VM NFS de Services_GCP). |
| `redis_port` | `"6379"` | Oui | Port ; validé en tant que nombre au moment du plan. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job de configuration de base de données (db-create) se termine avant d'abandonner, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution du job elle-même plus une marge. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reflète la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc le définir n'a aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget calendaire pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB — et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, donc le premier job après une période d'inactivité attend qu'un nœud soit approvisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique — le même modèle inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers les personnes concernées et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui apparaissent |
| Lab 3 — Identité de l'application | Renommez ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprenez quels champs d'identité sont immuables |
| Lab 4 — Exécution et dimensionnement | Comprenez pourquoi Prowlarr s'exécute avec exactement un réplica, quels champs de dimensionnement sont dynamiques et quels paramètres d'exécution ne prennent effet qu'à la création |
| Lab 5 — Variables d'environnement et secrets | Injectez des configurations en clair et des secrets Secret Manager dans le pod, et observez les valeurs ayant l'apparence d'identifiants être automatiquement déplacées dans un Secret Kubernetes |
| Lab 6 — Configuration du backend GKE | Structurez le Service Kubernetes (ports, affinité), la stratégie de déploiement et le délai de grâce, et verrouillez l'espace de noms avec une NetworkPolicy sans interrompre le trafic |
| Lab 7 — StatefulSet / PVC | Prouvez que les données SQLite de Prowlarr survivent à la suppression d'un pod sur le disque par défaut par pod, et lisez les paramètres du StatefulSet |
| Lab 8 — Quota de ressources | Plafonnez ce que l'espace de noms peut consommer avec un ResourceQuota dimensionné pour que les mises à jour progressives fonctionnent toujours |
| Lab 9 — Fiabilité | Découvrez pourquoi une application SQLite à réplica unique ne dispose d'aucun PodDisruptionBudget, et quel est le rôle des paramètres de répartition avec un seul pod |
| Lab 10 — Observabilité | Ajustez les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service compagnon que l'application joint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — Stockage NFS | Montez le partage NFS partagé à côté de `/config`, prouvez que les fichiers survivent à un redémarrage, et comprenez pourquoi la base de données de Prowlarr ne doit pas y être déplacée |
| Lab 14 — Cloud Storage | Montez un bucket dans le pod Prowlarr avec GCS Fuse, écrivez dedans, et comprenez pourquoi `/config` ne doit jamais se trouver sur un bucket |
| Lab 15 — Cache Redis | Constatez que le module n'injecte jamais de Redis pour Prowlarr, de sorte que `redis_auth` n'a aucun effet |
| Lab 16 — Backend de base de données | Comprenez la configuration « sans base de données » de Prowlarr et quels champs de ce groupe sont sans effet |
| Lab 17 — Sauvegarde et maintenance | Découvrez comment le socle sauvegarde le disque de Prowlarr sans base de données, et protégez également `/config` avec un instantané de disque personnel |
| Lab 18 — Scripts SQL personnalisés | Comprenez pourquoi les scripts SQL personnalisés ne peuvent pas s'exécuter sur Prowlarr, qui ne possède pas de base de données SQL |
| Lab 19 — Accès et réseau | Relisez l'équilibreur de charge Gateway par l'intermédiaire duquel Prowlarr est publié par défaut (certificat `nip.io`, vérification de santé, IP statique) et déplacez-le vers votre propre domaine |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google en amont de l'application avec IAP |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le taux de requêtes, et comprenez ce que fait et ne fait pas `enable_cdn` |
| Lab 22 — Périmètres VPC Service Controls et journaux d'audit | Activez les journaux d'audit du projet ; parcourez un périmètre VPC Service Controls en mode simulation (dry-run) |
