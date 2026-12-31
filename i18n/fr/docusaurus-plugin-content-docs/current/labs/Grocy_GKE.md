---
title: "Grocy sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Grocy sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Grocy_GKE.md @ ce7fdd13 sha256:361df8814029 -->

# Grocy sur GKE Autopilot — Guide de lab {#grocy-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Grocy_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (tâches 1 à 2) environ 40 à 50 minutes, la majeure partie étant consacrée à l'attente du build de l'image et du certificat de la Gateway ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 7 à 8 heures.

Grocy est une application web open source et auto-hébergée pour la gestion du foyer : courses et stock, listes de courses, recettes, corvées et piles. Le module **Grocy sur GKE Autopilot** crée une image wrapper légère avec Cloud Build (`FROM lscr.io/linuxserver/grocy:<GROCY_VERSION>` ; l'élément `application_version = "latest"` par défaut est épinglé à `v4.6.0-ls333` par le module) et l'exécute sous forme de **StatefulSet** à réplica unique sur le cluster GKE Autopilot partagé, en écoute sur le port **80**. L'image LinuxServer exécute nginx et PHP-FPM sous le superviseur s6-overlay (PID 1), rétrograde les privilèges vers `PUID`/`PGID` 1000 et conserve **tout** l'état de Grocy sous **`/config`** : la base de données SQLite intégrée `/config/data/grocy.db`, `config.php`, ainsi que les images et fichiers importés. Grocy ne prenant en charge ni MySQL ni PostgreSQL, le module ne provisionne **aucune base de données Cloud SQL**. `/config` est un disque persistant de 20 GiB (PVC) — un véritable périphérique bloc, nécessaire à SQLite pour son verrouillage de fichiers et ses écritures fréquentes dans le journal. L'application est publiée via une Gateway avec un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`. Il s'agit d'un wrapper léger : les éléments spécifiques à Grocy (le Dockerfile, `PUID`/`PGID`/`TZ`, les sondes `/` et un bucket `storage`) proviennent de la configuration de l'application Grocy partagée, et tout le reste — réseau, secrets, jobs, sécurité et surveillance — provient du socle App_GKE.

Ce lab concerne l'exploitation du **module GKE et de la plateforme Google Cloud**, et non les fonctionnalités de Grocy. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 à 2).** Déployez une base de référence avec les valeurs par défaut, connectez-vous avec le mot de passe généré et prouvez qu'un enregistrement survit à la suppression d'un pod. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Plusieurs groupes n'existent que pour les applications s'appuyant sur une base de données ; sur Grocy, ces labs montrent pourquoi leurs paramètres n'ont aucun effet. Après la base de référence, les labs sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Grocy avec les valeurs par défaut, se connecter avec le mot de passe généré et trouver chaque ressource créée | 40–50 min | Référence | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que les opérateurs voient (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Comprendre pourquoi Grocy s'exécute avec exactement un réplica, quels champs de dimensionnement sont dynamiques et quels paramètres de runtime ne prennent effet qu'à la création | 30 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer la conversion automatique des valeurs ressemblant à des identifiants en Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement et la période de grâce, puis restreindre l'espace de noms avec une NetworkPolicy sans interrompre le trafic | 30 min | Non | Le service mesh nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Prove Grocy's SQLite database survives a pod deletion on the default per-pod disk, and read the StatefulSet's settings | 35 min | Yes (a 10 GiB disk per pod) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec une ResourceQuota dimensionnée pour que les mises à jour progressives (rolling updates) fonctionnent toujours | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprenez pourquoi une application SQLite à réplica unique ne dispose d'aucun PodDisruptionBudget et ce que font les paramètres de répartition avec un seul pod | 20 min | Oui (un deuxième pod) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Montez le partage NFS partagé à côté de `/config`, prouvez que les fichiers survivent à un redémarrage et comprenez pourquoi la base de données de Grocy ne doit pas y être déplacée | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Montez un bucket dans le pod Grocy avec GCS Fuse pour les fichiers, écrivez dedans avec l'utilisateur de Grocy et comprenez pourquoi `/config` ne doit jamais se trouver sur un bucket | 30 min | Petit (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Constatez que le module n'injecte jamais de Redis pour Grocy, ce qui fait que `redis_auth` ne fait rien | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Comprenez la configuration « sans base de données » de Grocy et quels champs de ce groupe sont sans effet | 10 min | Non | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Découvrez comment le socle sauvegarde le disque de Grocy sans base de données, et protégez également `/config` avec un instantané de disque personnel | 15 min | Petit (un instantané de disque) | Aucun |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Comprenez pourquoi les scripts SQL personnalisés ne peuvent pas s'exécuter sur Grocy, qui ne possède pas de base de données SQL | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Relisez le load balancer Gateway par lequel Grocy est publié par défaut (certificat `nip.io`, sonde de santé, IP statique) et déplacez-le vers votre propre domaine | 40 min | Oui (LB global + IP) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployez Grocy depuis la plateforme RAD, connectez-vous, sécurisez le compte par défaut et localisez chaque ressource que le module provisionne dans le cluster et le projet.
- Prouvez que la base de données SQLite de Grocy réside sur un disque de blocs et survit à la suppression d'un pod.
- Modifiez n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouvez que chaque modification a priseffet en relisant la charge de travail déployée, le job, le bucket, le secret ou la règle — ou identifiez le moment où un paramètre n'a aucun effet sur Grocy.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend ; Grocy n'utilise pas Cloud SQL). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- **Propriétaire du projet** (Project Owner) ou rôle IAM équivalent sur le projet, afin de pouvoir lire le cluster, les disques Compute, Secret Manager et Monitoring. `kubectl` a besoin au minimum du rôle **Kubernetes Engine Developer**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="grocy"              # application_name (Group 3) — change if you chose another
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
export WL="sts/$SERVICE"                   # Grocy runs as a StatefulSet (the PVC is on by default)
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

Ce que les valeurs par défaut vous offrent : un pod Grocy (1 vCPU / 1 Gio) et exactement un réplica (`min_instance_count = max_instance_count = 1`) ; un **StatefulSet** (car `stateful_pvc_enabled = true` et `workload_type` sont laissés vides) avec un disque de 20 Gio sur `/config` utilisant la classe `standard-rwo` (SSD) ; pas de base de données Cloud SQL ni de proxy sidecar ; une Gateway avec une IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; un bucket `storage` et un bucket de sauvegardes ; ainsi que ni NFS ni Redis.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Grocy (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id` et laissez tout le reste à sa valeur par défaut. Si un Grocy s'exécute déjà sur le même locataire dans ce projet, définissez `application_name` (Groupe 3) sur une autre valeur, telle que `grocy-lab`, et mettez à jour `APP` dans vos variables de shell en conséquence. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

   > **Projets de lab :** la classe `standard-rwo` par défaut puise dans le quota régional `SSD_TOTAL_GB`, qui est restreint sur les projets de lab. Définissez `stateful_pvc_storage_class = "rad-hdd-rwo"` (Groupe 7) au moment du déploiement pour utiliser un disque HDD à la place — les deux enregistrements de test l'ont fait. Cela ne pourra pas être modifié ultérieurement sur le disque existant.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis construit l'image Grocy avec Cloud Build et crée l'espace de noms, le StatefulSet — dont le PVC est créé avec lui — ainsi que la Gateway. Il n'y a aucun job de base de données. Au premier démarrage, l'image crée `/config/data/grocy.db` et exécute les migrations de schéma de Grocy. Un premier déploiement prend environ **20 à 35 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique un succès, relancez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get sts,pods,pvc,svc,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à un StatefulSet `$SERVICE` avec un pod `$SERVICE-0` affichant `1/1` (Grocy uniquement — pas de proxy), un PVC `data-$SERVICE-0` de 20 Gi, aucun job de base de données et une Gateway `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La Gateway constitue le seul point d'entrée public : lorsqu'elle est activée, le service Grocy est créé en tant que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP (Lab 20) ou Cloud Armor (Lab 21).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `project_id` | *(requis)* | **No** | Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Accessibilité.** Grocy ne possède pas d'endpoint de santé dédié. Sa page de connexion est publique :

   ```bash
   curl -s "$URL/login" | grep -o '<title>[^<]*</title>'     # <title>Login | Grocy</title>
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$URL/"
   ```

   *Le titre de la page de connexion a été observé dans l'enregistrement du test du 15/09/2026, via l'équilibreur de charge L4 utilisé par les fichiers tfvars enregistrés.* Si la Gateway répond `503` à tout alors que le pod est `1/1
   Running`, lisez d'abord le Lab 10 : les sondes, et par conséquent le test de santé de la Gateway, utilisent `/`, et le test de santé de la Gateway nécessite un `200` littéral.

   > Un certificat et une Gateway gérés par Google flambant neufs peuvent nécessiter **5 à 15 minutes** après la fin du déploiement avant que HTTPS ne réponde, et le certificat jusqu'à une heure. En attendant, accédez au pod via un port-forward : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, puis `curl -s http://localhost:8080/login | grep -o '<title>[^<]*</title>'`.

2. **Connexion.** L'utilisateur intégré de Grocy est **`admin`** ; son mot de passe connu publiquement est remplacé par un mot de passe généré avant le démarrage du serveur web. Les **Sorties** (Outputs) du déploiement affichent `admin_password_secret`, le nom du secret Secret Manager qui le contient :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Ouvrez `$URL` et connectez-vous en tant que `admin` avec ce mot de passe. Pour utiliser votre propre mot de passe, ouvrez **Settings → User management** et modifiez `admin`.

3. **Prouver que la base de données se trouve sur le disque et survit à la suppression d'un pod** — le même test qu'ont exécuté les deux enregistrements de test :

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /config            # /dev/nvme… ext4, about 20G
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls -li /config/data/grocy.db   # note the inode
   ```

   Ajoutez un produit ou un élément de liste de courses dans l'interface, puis :

   ```bash
   kubectl delete pod "$SERVICE-0" -n "$NS"
   kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls -li /config/data/grocy.db   # same inode
   ```

   Rechargez l'interface : l'élément est toujours là. *Observé dans l'enregistrement du test du 15/09/2026 : même inœud (393227) et même taille (598016) après la suppression, avec l'enregistrement intact.*

   > Si vous pilotez l'API avec `curl`, passez `--data` **sans** `-X POST` lorsque vous utilisez également `-L`. `-X POST -L` ré-effectue un POST à chaque redirection et fait ressembler une connexion réussie à un `500`.

4. **Voir ce que le socle a provisionné :**

   ```bash
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # grocy only
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo PUID=$PUID PGID=$PGID TZ=$TZ; ps -o pid,user,args | head -5'
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Attendu : un conteneur ; `PUID=1000 PGID=1000 TZ=Etc/UTC` ; le PID 1 est s6 (`s6-svscan`) — *observé
   dans l'enregistrement du test du 09/09/2026* ; et deux buckets, `gcs-$SERVICE-backups` et `gcs-$SERVICE-storage`.
   Avec le PVC activé, rien ne monte le bucket `storage` — c'est le bucket de repli que le module monterait à `/config` si vous désactiviez le PVC, ce que vous ne devez pas faire (Lab 7).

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `Grocy - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

*Vérifié sur `App_GKE`, Groupe 2 ; non rejoué sur Grocy.*

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/login" >/dev/null; done`) pour voir les panneaux de requêtes et de processeur bouger.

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
| `application_name` | `"grocy"` | **Non** | Nom de l'application utilisé dans le nommage des ressources. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des tirets (1 à 20 caractères). (ex. : "grocy") |
| `application_version` | `"latest"` | Oui | Tag de version de l'image Docker Grocy (LinuxServer). Utilisez 'latest' pour la version stable la plus récente, ou épinglez une version spécifique pour des déploiements reproductibles. Les tags LinuxServer suivent le schéma 'vX.Y.Z-lsNNN'. (ex. : 'latest', 'v4.6.0-ls333') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif du déploiement Grocy. Alimente la description de la charge de travail GKE et la documentation de la plateforme. (ex. : 'Grocy pour la gestion des courses ménagères et des corvées') |
| `application_display_name` | `"Grocy"` | Oui | Nom d'application lisible par l'homme à des fins d'affichage. (ex. : "Grocy") |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab Grocy"                 # shows up in the dashboard title
description              = "Grocy lab deployment"      # the foundation's application description
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Grocy"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Vérifié sur `App_GKE`, Groupe 3 ; non rejoué sur Grocy.*

#### Pour aller plus loin {#explore-further-1}

- **Montée de version :** définissez `application_version` sur un autre tag Grocy LinuxServer (`vX.Y.Z-lsNNN` ; vérifiez d'abord qu'il existe sur `lscr.io/linuxserver/grocy` — le build échoue en cas de tag manquant ; `latest` est épinglé à `v4.6.0-ls333` par le module). Grocy migre `grocy.db` au prochain démarrage, effectuez donc d'abord une capture instantanée du disque (Lab 17). Surveillez **Cloud Build → History** pour un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est tout de même récupérée.

#### Points de vigilance {#watch-out-for-1}

- Une montée de version reconstruit l'image — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- Grocy est un StatefulSet à réplica unique, de sorte qu'un déploiement de version entraîne une brève interruption pendant que `$SERVICE-0` est arrêté et remplacé.
- Le formulaire de Grocy comporte `description` plutôt que `application_description` ; `description` est ce qui atteint le socle. Aucun des deux ne modifie le nom d'une ressource.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Grocy"
description              = "<the default shown on the form>"
application_version      = "latest"     # only if you bumped it; triggers another build
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** comprendre pourquoi Grocy exécute exactement un réplica, quels champs de dimensionnement sur son formulaire sont dynamiques, et quels paramètres d'exécution prennent effet uniquement à la création.

**Vous allez :** lire les paramètres de réplicas et de ressources sur le pod en cours d'exécution · modifier `cpu_limit` et voir le pod remplacé · définir le délai d'attente de l'équilibreur de charge · voir l'option VPA.
**Durée :** 20 min · **Coût :** le pod plus grand est facturé pour sa taille jusqu'à ce que vous reveniez en arrière · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Définit sur true pour déployer l'infrastructure de l'application. Si défini sur false, seules les ressources partagées (secrets, stockage, IAM) sont créées sans déployer la charge de travail GKE proprement dite. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (VPA). Lorsqu'il est activé, l'HPA basé sur le CPU/la mémoire est désactivé pour éviter les conflits. Le VPA optimise automatiquement les requêtes de ressources. (par ex., false) |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pod à maintenir en cours d'exécution à tout moment. Définissez sur au moins 1 pour éviter les démarrages à froid. Doit être inférieur ou égal à max_instance_count. (ex. : 1) |
| `max_instance_count` | `1` | Yes | Nombre maximal de réplicas de pods autorisés à s'exécuter simultanément. La base de données SQLite intégrée de Grocy utilise un seul écriture sans backend MySQL/Postgres et sans prise en charge du clustering — maintenez à 1. Doit être supérieur ou égal à min_instance_count. (par ex., 1) |
| `timeout_seconds` | `300` | Oui | Délai d'attente (timeout) de la requête en secondes (0-3600). Durée maximale qu'une requête peut prendre. (par ex., 300) |
| `enable_cloudsql_volume` | `false` | Yes | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE. Grocy n'utilise pas Cloud SQL — cela doit rester faux sauf si vous exécutez un sidecar personnalisé aux côtés de Grocy. |
| `enable_image_mirroring` | `true` | **No** | Met en miroir l'image conteneur Grocy dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des pulls dans les environnements de production. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. (par ex., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Oui | Libellés (labels) personnalisés appliqués spécifiquement à la ressource Service Kubernetes. (par ex., &#123; category = "production", tier = "database" }) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Yes | Tag d'image Cloud SQL Auth Proxy. Non applicable — Grocy n'a pas de base de données Cloud SQL. |
| `cpu_limit` | `"1000m"` | Yes | Limite de CPU allouée au conteneur Grocy. (par ex., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Yes | Limite de mémoire allouée au conteneur Grocy. Grocy est une application légère nginx + php-fpm ; la valeur par défaut offre une marge généreuse pour les uploads d'images et de pièces jointes. (par ex., '512Mi', '1Gi') |

**Ce qui s'applique ici.** Grocy conserve un unique fichier SQLite sur un disque par pod, il doit donc s'exécuter avec **un seul**
réplica : un deuxième pod StatefulSet obtient son propre disque vide et son propre `grocy.db`, et les utilisateurs
verraient des données différentes selon le pod qui répond. Conservez `min_instance_count = max_instance_count
= 1`. La taille du conteneur provient de **`cpu_limit`** et **`memory_limit`**. Le champ masqué
`container_resources` est vide par défaut ; lorsqu'il est défini, il remplace les deux.
`cloud_sql_proxy_version`
et `enable_cloudsql_volume` concernent une base de données que Grocy ne possède pas — désactivez le proxy.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
timeout_seconds = 600        # load-balancer backend timeout
cpu_limit       = "2000m"    # the pod is replaced with this size (see Verify)
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. La politique backend de la Gateway est mise à jour et le pod est remplacé par la nouvelle taille : l'ancien pod s'arrête avant que le nouveau ne démarre, prévoyez donc une courte interruption. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o custom-columns=\
"CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
# CPU_LIM 2   MEM_LIM 1Gi (Autopilot can round a size up to one it allows)
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.timeoutSec}{"\n"}'   # 600
kubectl get hpa -n "$NS"                     # min 1, max 1
```

*Code uniquement pour la nouvelle taille : lu à partir de `Grocy_Common/main.tf` et `App_GKE/container_sizes.tf`. Le
délai d'attente (timeout) du backend est vérifié sur
`App_GKE` (Groupe 4).*

#### Pour aller plus loin {#explore-further-2}

- **Prouver la garde du plan (plan guard) :** définissez `enable_vertical_pod_autoscaling = true`. Avec
  `min_instance_count = 1`, cela s'applique : `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa` et le HPA
  est supprimé. Avec un seul réplica, les recommandations du VPA constituent le résultat utile ; lisez-les
  avec `kubectl describe vpa -n "$NS"`.

#### Points de vigilance {#watch-out-for-2}

- **N'augmentez pas `max_instance_count` au-delà de 1.** Chaque pod supplémentaire obtient son propre disque et sa propre base de données.
- `service_annotations` et `service_labels` ne sont applicables qu'à **la création** sur un
  StatefulSet : apply réussi, aucun diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.

#### Rétablir {#revert-2}

```hcl
timeout_seconds                 = 300
cpu_limit                       = "1000m"
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement simples · observer une valeur nommée comme un token devenir un `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement statiques pour le conteneur Grocy sous forme de paires clé-valeur. (par ex., &#123; TZ = "Etc/UTC" }) |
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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)"      # sentinel replaced with the service URL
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

Un pod qui est `2/2 Running` constitue en soi une preuve ici : un `secretKeyRef` indémoulable empêche un pod de démarrer.

*Vérifié sur `App_GKE`, Groupe 5 ; non réexécuté sur Grocy.*

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double soulignement (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- **`PUID`, `PGID` et `TZ` ne peuvent pas être surchargés ici :** la configuration de Grocy les ajoute après vos valeurs, de sorte que `TZ = "Europe/London"` est remplacé par `Etc/UTC`. Le fuseau horaire et la culture propres à Grocy sont définis dans son interface utilisateur (**Settings**). *Code uniquement.*
- Grocy lui-même ne lit aucune des valeurs de `LAB_*` ; elles démontrent uniquement la distribution.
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

> **Objectif :** façonner la manière dont Grocy est exposé au sein du cluster et dont il se déploie, et isoler l'espace de noms avec une NetworkPolicy sans couper le trafic réel.

**Vous allez :** définir le délai de grâce (grace period) et le délai d'expiration du déploiement (rollout timeout) · activer la segmentation réseau et prouver que Grocy dessert toujours le trafic via la Gateway · apprendre quels paramètres de ce groupe ne modifient rien lorsque la Gateway est active.
**Temps :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** le service mesh nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDR `prereq_*` s'appliquent uniquement à un cluster intégré (et non au chemin du socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. Nécessite l'installation de Cloud Service Mesh ou Anthos Service Mesh sur le cluster. |
| `service_type` | `"LoadBalancer"` | **No** | Type de Service Kubernetes. Grocy étant une interface utilisateur de navigateur (pages de connexion / inventaire), 'LoadBalancer' (accès externe) est la valeur par défaut correcte. Utilisez 'ClusterIP' uniquement pour des déploiements strictement internes, ou 'NodePort'. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain à false, et laissez enable_cdn et enable_cloud_armor désactivés. (par ex., 'LoadBalancer', 'ClusterIP' ou 'NodePort') |
| `workload_type` | `null` | **No** | Type de charge de travail Kubernetes. Utilisez 'StatefulSet' (recommandé pour Grocy) pour une identité de pod stable et des redémarrages ordonnés, ou 'Deployment' pour un fonctionnement sans état (stateless) avec un stockage adossé à GCS. (ex. : 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Yes | Secondes que Kubernetes attend après SIGTERM avant d'interrompre de force. Augmentez cette valeur pour permettre à Grocy d'écrire les données en cours vers sa base de données SQLite. Plage valide : 0–3600. (ex. : 60) |
| `enable_network_segmentation` | `false` | **Non** | Active les NetworkPolicies Kubernetes pour la micro-segmentation. (ex. : false) |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour une découverte automatique. (ex. : 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Espace de noms Kubernetes pour le déploiement. Laissez vide pour un générer un automatiquement à partir de application_name et tenant_id. (ex. : 'grocy-prod'). Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car cela supprimerait le site ainsi que ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez-y une sauvegarde. |
| `session_affinity` | `"None"` | Oui | Mode d'affinité de session pour le Service Kubernetes. (ex. : 'None' ou 'ClientIP') |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. (ex. : 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster GKE cible. (ex. : 'primary') Non affiché dans le formulaire : ce paramètre n'a aucun effet, la plateforme trouve le cluster par elle-même. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement pour le CIDR du sous-réseau principal du VPC intégré. |
| `prereq_gke_pod_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire des pods GKE intégrés. |
| `prereq_gke_service_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire des services GKE intégrés. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

**Ce qui s'applique ici.** Grocy ne nécessite aucune connexion sortante pour fonctionner : ni base de données, ni Redis. Le module définit par défaut `termination_grace_period_seconds` à 60 afin que Grocy puisse terminer les écritures SQLite lors de l'arrêt. `service_type` ne s'applique pas lorsque la passerelle (Gateway) est activée (le Service est `ClusterIP`). `deployment_strategy` ne s'applique qu'aux Deployments ; Grocy est un StatefulSet. (Sa description indique qu'il n'est jamais référencé ; le socle le lit tout de même pour les Deployments.) |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
termination_grace_period_seconds = 90
deployment_timeout               = 2400
enable_network_segmentation      = true    # default-deny with explicit allow rules
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour** (attention : `enable_network_segmentation` ne gère pas la mise à jour en place). Un objet NetworkPolicy est créé et la modification du modèle de pod remplace `$SERVICE-0`. Environ 5 minutes. |

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.terminationGracePeriodSeconds}{"\n"}'   # 90

# The policy did not cut off the Gateway path
curl -s "$URL/login" | grep -o '<title>[^<]*</title>'               # <title>Login | Grocy</title>
```

Le NetworkPolicy autorise l'équilibreur de charge et les plages de sondes de santé, le trafic au sein de l'espace de noms, le DNS et le protocole HTTPS vers les API Google. *Vérifié sur `App_GKE` (Groupe 6) ; non réexécuté sur Grocy.* |

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et tentez d'atteindre Grocy directement — la requête doit expirer (délai dépassé) : `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/login`. |
- Les plugins de recherche de codes-barres de Grocy et les importations de recettes externes appellent des API tierces via HTTPS. Si vous les utilisez, testez-les avec la segmentation activée. |

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne gèrent pas la mise à jour en place : les modifier déplace l'application — un nouvel espace de noms implique un nouveau StatefulSet et un **nouveau disque vide** : vos données Grocy ne suivent pas. Ne les fixez qu'aux valeurs que vous voyez aujourd'hui (`$CLUSTER`, `$NS`). |
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors de l'apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`. |
- N'abaissez pas `termination_grace_period_seconds` en dessous de la valeur par défaut ; une écriture SQLite interrompue par `SIGKILL` est précisément ce que le délai de grâce (grace period) est conçu pour éviter. |

#### Rétablir {#revert-4}

```hcl
termination_grace_period_seconds = 60
deployment_timeout               = 1800
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** prouver que la base de données SQLite de Grocy survit à la suppression d'un pod sur le disque propre au pod que le socle possède déjà, et lire les paramètres du StatefulSet. |

**Vous allez :** lire le disque, la classe et fsGroup du StatefulSet en cours d'exécution · répéter le test d'inode suite à la suppression d'un pod · ajuster la gestion des pods et les politiques de mise à jour · apprendre quels paramètres ne doivent pas changer.
**Temps :** 20 min · **Coût :** le disque de 20 GiB du socle (déjà présent) · **Prérequis / configuration externe :** aucun. |

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **No** | Activer une réclamation de volume persistant (Persistent Volume Claim - PVC) de type stockage par blocs (StatefulSet) pour Grocy. Activé par défaut (true) car Grocy conserve sa base SQLite intégrée grocy.db et tout l'état de l'application (config.php, images/pièces jointes téléchargées, sauvegardes) sous /config, et gcsfuse corrompt SQLite — un véritable PVC de stockage par blocs est requis. Lorsque cette option est activée (true) sans workload_type explicite, la valeur se résout automatiquement en 'StatefulSet'. (ex. : true) |
| `stateful_pvc_size` | `"20Gi"` | Yes | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Dimensionnez le PVC pour contenir le stockage /config (base de données SQLite ainsi que les images, pièces jointes et sauvegardes téléchargées). (ex. : '20Gi', '50Gi') |
| `stateful_pvc_mount_path` | `"/config"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur Grocy où le PVC propre au pod est monté. (ex. : '/config') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes pour les PVC du StatefulSet. 'standard-rwo' (Balanced PD) est la valeur par défaut pour GKE Autopilot. Utilisez 'premium-rwo' pour des IOPS plus élevées. (ex. : 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un service sans tête (headless) pour le StatefulSet afin de permettre des identités réseau stables. (ex. : true) |
| `stateful_pod_management_policy` | `null` | Yes | Contrôle l'ordre dans lequel les pods sont créés et supprimés. 'OrderedReady' est requis pour des redémarrages de Grocy en toute sécurité. (ex. : 'OrderedReady' ou 'Parallel') |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Utilisez 'RollingUpdate' pour des mises à jour sans interruption. (ex. : 'RollingUpdate' ou 'OnDelete') |
| `stateful_fs_group` | `1000` | Yes | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Grocy (image LinuxServer) s'exécute en tant qu'UID 1000/GID 1000 (PUID/PGID) ; le fsGroup 1000 garantit que le PVC est inscriptible par le groupe pour le processus du conteneur. Définissez la valeur à 0 pour laisser fsGroup non défini. (ex. : 1000) |

**Ce qui s'applique ici.** Grocy démarre en tant que StatefulSet : `stateful_pvc_enabled` prend par défaut la valeur `true` et le disque est monté sur **`/config`**, l'emplacement où l'image LinuxServer conserve l'ensemble des données. La valeur par défaut de `stateful_fs_group = 1000` correspond à `PUID`/`PGID` 1000, ce qui permet aux processus de Grocy d'écrire sur le disque. |

#### Étape 1 — Configurer {#step-1--configure-5}

Le test de persistance ne nécessite aucune modification. Pour tester les paramètres qui peuvent être modifiés sans risque sur un StatefulSet en cours d'exécution : |

```hcl
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Le StatefulSet est mis à jour en place. Environ 5 minutes. La mise à jour d'un StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bug du fournisseur) ; la modification a généralement bien été appliquée — exécutez à nouveau **Update** sans modification. |

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                 # sts/$SERVICE 1/1; data-$SERVICE-0 Bound 20Gi
kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.storageClassName}{"\n"}'   # standard-rwo (or standard)
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'df -h /config; ls -ln /config/data/grocy.db'
# a /dev/nvme… ext4 filesystem; grocy.db owned by 1000

kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- stat -c '%i %s' /config/data/grocy.db
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- stat -c '%i %s' /config/data/grocy.db   # same inode
```

*Mesuré sur Grocy dans l'enregistrement de test du 2026-09-09 (`/config` = `/dev/nvme0n2 ext4` ; un enregistrement écrit via l'API a survécu à une suppression de pod) et l'enregistrement de test du 2026-09-15 (même inode 393227 et taille 598016 après la suppression). Tous deux ont utilisé la classe HDD `standard`.* |

#### Pour aller plus loin {#explore-further-5}

- Examinez le contenu du disque : `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /config /config/data` — la base de données, `config.php`, ainsi que les images et fichiers de produits téléchargés. |

#### Points de vigilance {#watch-out-for-5}

- **Ne désactivez jamais le PVC.** Avec `stateful_pvc_enabled = false`, le module monte à la place le compartiment (bucket) `storage` sur `/config` via GCS FUSE. Grocy réécrit son journal SQLite toutes les une à deux secondes ; sur GCS FUSE, ce comportement a provoqué un cycle permanent de plantage et de redémarrage (`BufferedWriteHandler.OutOfOrderError`, erreurs HTTP 429, descripteurs de fichiers périmés) sur la variante Cloud Run de Grocy avant son passage à NFS. Cette modification démarrerait également Grocy sur un compartiment vide. *Code uniquement sur GKE.* |
- **Ne modifiez jamais `stateful_pvc_mount_path`.** Partout ailleurs qu'à l'emplacement `/config`, le disque se monte, rien n'y est écrit, et la base de données réside sur la couche conteneur pour être perdue au redémarrage suivant.
- `stateful_fs_group` s'applique uniquement à la création sur un StatefulSet ; modifier `stateful_pvc_storage_class` ou `stateful_pvc_size` ultérieurement n'affecte que les **nouveaux** PVC.
- La suppression du déploiement ne supprime pas le PVC ; voir la tâche 6.

#### Rétablir {#revert-5}

```hcl
stateful_pod_management_policy = null
stateful_update_strategy       = null
```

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

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` indique le ou les pods en cours d'exécution — l'application et le sidecar proxy — bien en deçà de `Hard`.

*Vérifié sur `App_GKE`, Groupe 8 ; non réexécuté sur Grocy.*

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

> **Objectif :** comprendre pourquoi une application SQLite à réplica unique ne dispose d'aucun PodDisruptionBudget, et ce que cela implique lors des mises à niveau de nœuds.

**Vous allez :** confirmer l'absence de PDB pour un réplica unique, indépendamment des paramètres du PDB · anticiper la courte indisponibilité provoquée par le vidage d'un nœud (drain).
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods disponibles lors des interruptions volontaires (par ex. '1'). |
| `enable_pod_disruption_budget` | `true` | Oui | Crée un objet Kubernetes PodDisruptionBudget pour limiter l'indisponibilité des pods lors des interruptions volontaires. |

**Ce qui s'applique ici.** `enable_pod_disruption_budget` a pour valeur par défaut `true`, mais le module ne crée le PDB que lorsque `max_instance_count` est supérieur à 1 — un PDB exigeant un pod disponible sur un seul bloquerait chaque vidage de nœud et chaque mise à niveau GKE. Grocy doit s'exécuter avec un seul réplica (Lab 4), il n'a donc pas de PDB, et un vidage de nœud ou une mise à niveau Autopilot le redémarre en entraînant une brève interruption. C'est le compromis adapté pour une base de données à écriture unique.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
pdb_min_available = "2"      # more than max_instance_count = 1
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Le plan l'accepte : la vérification du socle selon laquelle `pdb_min_available` est inférieur à `max_instance_count` est ignorée lorsque `max_instance_count` vaut 1, aucun PDB n'étant créé. Rien ne change.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb -n "$NS"                       # No resources found
kubectl get sts "$SERVICE" -n "$NS" -o jsonpath='{.spec.replicas}{"\n"}'   # 1
```

*Code uniquement : lecture à partir de `App_GKE/pdb.tf` et `App_GKE/validation.tf` ; le PDB lui-même est vérifié sur `App_GKE` (Groupe 9) avec deux réplicas.*

#### Points de vigilance {#watch-out-for-7}

- N'augmentez pas le nombre de réplicas pour obtenir un PDB : deux pods Grocy signifient deux bases de données distinctes.
- Planifiez la maintenance disruptive (mises à niveau, montées de version) pendant une période creuse ; l'interruption correspond au temps de redémarrage du pod, généralement inférieur à une minute.

#### Rétablir {#revert-7}

```hcl
pdb_min_available = "1"
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** vérifier que le chemin de sonde de Grocy satisfait la vérification de santé de la passerelle (Gateway), ajuster les sondes, et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée.

**Vous allez :** tester `/` de la même manière que le fait l'équilibreur de charge · déplacer les sondes vers `/login` si nécessaire · créer un test de disponibilité · ajouter une règle d'alerte.
**Durée :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** le composant `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes. Grocy sert sa page de connexion (GET / -> 200) en tant que point de terminaison public sans authentification. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes. Grocy sert sa page de connexion (GET / -> 200, sans authentification) une fois prête. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité. Surveille la disponibilité du service. Exemple : &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage. Grocy sert sa page de connexion (GET / -> 200, sans authentification) une fois prête. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité. Grocy sert sa page de connexion (GET / -> 200), un point de terminaison public sans authentification adapté aux sondes. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Ce qui s'applique ici.** Sur Grocy, **`startup_probe` et `liveness_probe` constituent les paramètres effectifs** : le wrapper les transmet dans la configuration de Grocy, que le socle lit pour la sonde de démarrage ainsi que pour les sondes de vivacité et de disponibilité (readiness), et les réplique dans la vérification de santé de la passerelle. `startup_probe_config` et `health_check_config` sont également transférés, mais le socle les ignore lorsque l'application fournit ses propres sondes. Les deux sondes en direct ont pour valeur par défaut `/`.

Kubernetes accepte n'importe quel code `2xx` ou `3xx` renvoyé par une sonde, mais la vérification de santé de la passerelle exige un code **200 littéral**. Grocy répond à une requête anonyme `/` par sa page de connexion ou par une redirection vers `/login` ; c'est ce comportement qui détermine si le chemin par défaut de la passerelle fonctionne. Les enregistrements de tests n'ont jamais mesuré cela, car les deux s'exécutaient avec la passerelle désactivée.

#### Étape 1 — Configurer {#step-1--configure-8}

Mesurez d'abord `/` tel que le répartiteur de charge le voit (sans suivre les redirections) :

```bash
POD_IP=$(kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.status.podIP}')
kubectl run probe-test -n "$NS" --rm -it --image=curlimages/curl --restart=Never -- \
  sh -c "curl -s -o /dev/null -w '/ %{http_code}\n' http://$POD_IP/; curl -s -o /dev/null -w '/login %{http_code}\n' http://$POD_IP/login"
curl -s -o /dev/null -w "gateway %{http_code}\n" "$URL/login"
```

Si `/` renvoie `302` (ou si la passerelle renvoie `503` alors que le pod est Ready), déplacez les deux sondes vers
`/login`, qui sert la page de connexion avec un code 200 :

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/login"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10
}
liveness_probe = {
  enabled = true, type = "HTTP", path = "/login"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
uptime_check_config = {
  enabled        = true
  path           = "/login"      # a real page that returns 200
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

**Mise à jour**. Le modèle de pod change (`$SERVICE-0` est remplacé), le HealthCheckPolicy suit le nouveau chemin de vivacité, et un test de disponibilité ainsi qu'une règle d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{" "}{.spec.template.spec.containers[0].startupProbe.httpGet.path}{"\n"}'   # /login /login
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /login
curl -s -o /dev/null -w "%{http_code}\n" "$URL/login"                        # 200
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

*La mise en miroir sonde-vers-HealthCheckPolicy, le test de disponibilité et la règle d'alerte sont vérifiés sur
`App_GKE` (Groupe 10). La réponse anonyme `/` de Grocy via
la passerelle n'a pas été mesurée.*

#### Pour aller plus loin {#explore-further-7}

- Définissez `health_check_config.path = "/nope"` et faites un apply : les sondes du pod ne changent pas — ce qui prouve que
  le champ est ignoré sur ce module.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque l'endpoint possède un nom d'hôte public stable ; avec la passerelle,
  il sonde le nom `nip.io`.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées
  sans erreur et la valeur par défaut est utilisée.
- Gardez un budget de démarrage généreux : après un changement de version, Grocy migre `grocy.db` avant de
  servir des pages.

#### Rétablir {#revert-8}

Conservez `/login` si `/` a renvoyé une redirection. Sinon :

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init (Grocy n'a pas de job d'init par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un compagnon `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes pour les tâches d'initialisation. Grocy ne nécessite aucune initialisation par défaut (il crée/migre son schéma SQLite embarqué au premier démarrage) ; ne fournissez des jobs que pour le chargement de données personnalisées ou des tâches de migration. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, pas leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base dormant 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvel essai bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'init s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Liste des CronJobs à déployer aux côtés de Grocy (par exemple pour des instantanés de sauvegarde ou des tâches de maintenance). |
| `additional_services` | `[]` | **Non** | Liste de services Kubernetes supplémentaires à déployer aux côtés de Grocy (par exemple des sidecars, des services d'assistance). Supprimer une entrée disposant d'un persistent_volume supprime ce disque ainsi que ses données. |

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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'wget -q -O - "$NGINX_URL" | head -c 60; echo'
# <!DOCTYPE html>...      (the Grocy image is Alpine-based: busybox wget, no python3)
```

*Vérifié sur `App_GKE`, Groupe 11 ; non réexécuté sur Grocy.*

#### Pour aller plus loin {#explore-further-8}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Grocy n'embarque aucun job d'init (il crée et migre `grocy.db` lui-même au démarrage), votre liste est donc exhaustive ; rien d'autre n'est à préciser.
- Un job ne peut pas partager le disque `/config` de Grocy : un disque `ReadWriteOnce` déjà monté par le pod en cours d'exécution ne peut pas l'être également par un pod de job. Chargez plutôt les données via l'API de Grocy.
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

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la politique du projet exige des attestation **et** que le cluster examine les images. Ces deux paramètres sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), puis s'appliquent à l'ensemble des pods du cluster.

*Vérifié sur `App_GKE`, Groupe 12 ; non réexécuté sur Grocy.*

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

> **Objectif :** monter le partage NFS partagé dans Grocy aux côtés de `/config`, prouver que les fichiers qu'il contient survivent au remplacement d'un pod, et comprendre pourquoi la base de données de Grocy doit rester sur son propre disque.

**Vous allez :** activer NFS sur la valeur par défaut `/mnt/nfs` · écrire, redémarrer et lire à travers lui · comprendre pourquoi déplacer `/config` vers NFS est la solution de Cloud Run, et non celle de GKE.
**Durée :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le réplica GKE (pod) en tant que volume persistant partagé. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (ex. : '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Ce qui s'applique ici.** `enable_nfs` est désactivé par défaut et Grocy n'en a pas besoin. La variante Cloud Run monte `/config` via NFS car Cloud Run ne dispose pas de disques blocs ; sur GKE, le disque propre à chaque pod constitue un meilleur hébergement pour une base de données SQLite, qui repose sur un verrouillage de fichiers que les systèmes de fichiers réseau gèrent mal. Un partage à l'emplacement `/mnt/nfs` ne sert que de zone de dépôt pour les fichiers que vous y copiez ou en extrayez ; Grocy ne le lit pas. Grocy n'utilise pas Redis, rien d'autre ne dépend donc de NFS ici.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs     = true
nfs_mount_path = "/mnt/nfs"       # never /config: the PVC owns that path
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour**. Le modèle de pod reçoit le volume NFS et `$SERVICE-0` est remplacé. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /config and /mnt/nfs
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /mnt/nfs      # an NFS filesystem
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab13-marker > /mnt/nfs/marker.txt && echo WRITE-OK'
kubectl delete pod "$SERVICE-0" -n "$NS" && kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /mnt/nfs/marker.txt   # lab13-marker
```

*Le montage NFS ainsi que ses opérations d'écriture, de redémarrage et de lecture sont vérifiés sur `App_GKE`
(Groupe 13) ; non réexécutés sur Grocy.* `kubectl exec` s'exécute en tant que root
dans cette image ; les processus propres de Grocy s'exécutent avec l'uid 1000, et leur capacité à écrire sur le partage n'a pas
été mesurée.

#### Pour aller plus loin {#explore-further-10}

- Définissez `nfs_mount_path = "/config"` : le plan échoue — le PVC et le partage NFS ne peuvent pas tous les deux monter
  `/config`.

#### Points de vigilance {#watch-out-for-11}

- Ne déplacez **pas** la base de données de Grocy vers NFS sur GKE en désactivant le PVC : vous remplaceriez un disque
  bloqué par un système de fichiers réseau et partiriez d'un partage vide.
- `nfs_instance_name` épingle (pins) une VM NFS spécifique au lieu de découvrir automatiquement celle de Services_GCP ;
  `nfs_volume_name` et `nfs_instance_base_name` ne font que renommer des éléments.

#### Rétablir {#revert-11}

```hcl
enable_nfs = false
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lors de la suppression du
déploiement.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer à l'aide d'une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec versionnage · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Buckets Cloud Storage à créer en plus du bucket de stockage Grocy. |
| `gcs_volumes` | `[]` | **Non** | Montages de volume GCS FUSE via le pilote CSI. Le bucket de stockage Grocy est automatiquement ajouté ; utilisez ceci pour des volumes supplémentaires. |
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
  # mount_options REPLACES the defaults, so restate them; uid/gid make the mount
  # writable by Grocy's user (PUID/PGID 1000)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=1000", "gid=1000", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne résistent pas aux mises à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

*Vérifié sur `App_GKE`, Groupe 14 ; non réexécuté sur Grocy.*

#### Pour aller plus loin {#explore-further-11}

- `kubectl exec` s'exécute en tant que root dans cette image, le test d'écriture prouve donc le montage et non l'accès de Grocy ; les options `uid`/`gid` sont celles qui le rendent accessible en écriture pour les processus de Grocy (uid 1000). *Non mesuré sur Grocy.*
- **Ne montez jamais un bucket sur `/config`.** Le journal SQLite de Grocy est réécrit toutes les une à deux secondes, et GCS FUSE ne pouvait pas supporter cela sur la variante Cloud Run de Grocy (boucle de redémarrage sur crash permanente). Une vérification au moment du plan refuse également un second volume sur un chemin possédé par le PVC.
- Le propre bucket `storage` du module (`gcs-$SERVICE-storage`) est celui qu'il monterait sur `/config` si le PVC était désactivé ; laissez-le inutilisé.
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

> **Objectif :** voir que le module n'injecte jamais de Redis pour Grocy, de sorte que le seul champ Redis de son formulaire n'a aucun effet.

**Vous allez :** confirmer qu'il n'y a pas de variables `REDIS_*` dans le pod · comprendre pourquoi `redis_auth` est inerte ici.
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `redis_auth` | `""` | Oui | Mot de passe d'authentification Redis. Non applicable à Grocy. Transféré au module socle pour des raisons de compatibilité. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL construite par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

**Ce qui s'applique ici.** Grocy n'utilise pas Redis. Le wrapper transmet `enable_redis = false` au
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

*Code uniquement : lu depuis `Grocy_GKE/main.tf`. L'injection Redis elle-même est vérifiée sur `App_GKE`
(Groupe 15).*

#### Points de vigilance {#watch-out-for-13}

- Une valeur dans `redis_auth` est stockée dans les paramètres du déploiement mais n'atteint jamais aucune ressource.

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** comprendre la configuration "sans base de données" de Grocy et les champs de ce groupe qui n'ont aucun effet.

**Vous allez :** confirmer qu'il n'y a pas de base de données Cloud SQL, d'utilisateur ou de proxy · comprendre pourquoi chaque champ de ce groupe est inerte sur Grocy · voir que les protections du socle ne vous protègent pas ici.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — Grocy n'a pas de base de données SQL. Transféré au socle pour des raisons de compatibilité. (par ex., 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière (rollback). Toute connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_mysql_plugins` | `false` | Oui | Activer les plugins MySQL. Non référencé — Grocy n'a pas de base de données SQL. (par ex. false) |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. Non référencé — Grocy n'a pas de base de données SQL. |
| `enable_auto_password_rotation` | `false` | Oui | Activer la rotation automatisée du mot de passe de la base de données. Sans objet — Grocy n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après un événement de rotation du mot de passe de la base de données. Sans objet — Grocy n'a pas de base de données SQL. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour exposer le mot de passe de la base de données. Sans objet — Grocy n'a pas de base de données SQL. |
| `db_name` | `"grocydb"` | Oui | Non référencé — Grocy n'a pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"grocyuser"` | Oui | Non référencé — Grocy n'a pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** La base de données de Grocy est le fichier SQLite situé sur `/config`, et la configuration de Grocy fixe le type de base de données du socle à `NONE`. Le socle ne crée donc ni base de données, ni utilisateur, ni secret de mot de passe, ni proxy sidecar, ni job de base de données. Aucun champ de ce groupe — `db_name`, `db_user`, `database_password_length`, la paire de plugins MySQL, la rotation et les alias `db_*_env_var_name` — n'a d'élément sur lequel agir.

#### Étape 1 — Configurer {#step-1--configure-14}

Rien à modifier. N'activez **pas** `enable_auto_password_rotation` (ou, dans le Groupe 4, `enable_cloudsql_volume`) pour observer une erreur de plan : sur les autres modules « sans base de données », le socle les refuse au moment du plan, mais sur Grocy ces vérifications ne se déclenchent pas.

#### Étape 2 — Appliquer {#step-2--apply-14}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # grocy only — no cloud-sql-proxy
kubectl get jobs -n "$NS"                                                                        # no db-* jobs
gcloud sql databases list --instance="$(gcloud sql instances list --project="$PROJECT" --format='value(name)' --limit=1)" \
  --project="$PROJECT" --format="value(name)" 2>/dev/null | grep -c "${SERVICE//-/_}"             # 0
```

*Un seul conteneur sans proxy a été observé dans l'enregistrement de test du 15-09-2026.* *Code uniquement : Grocy_GKE ne transmet pas `database_type` au socle, de sorte que les vérifications « non NONE » du socle au moment du plan comparent par rapport à sa propre valeur par défaut et ne se déclenchent pas ici.*

#### Points de vigilance {#watch-out-for-14}

- Les paramètres sont acceptés et stockés mais restent sans effet. Ignorez ce groupe sur Grocy.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** voir comment le socle sauvegarde le disque de Grocy sans base de données, et protéger également `/config` à l'aide d'un instantané de disque personnel.

**Vous allez :** trouver le CronJob `files-export` · définir la durée de conservation de ses archives · prendre un instantané du disque `/config`. **Temps :** 15 min · **Coût :** un instantané de disque (quelques centimes par Go-mois) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Planification Cron pour les sauvegardes automatisées (par ex. '0 2 * * *' pour une exécution quotidienne à 2 h). Laissez vide pour désactiver. |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex. 7) |
| `enable_backup_import` | `false` | **No** | Activer l'importation automatique d'une sauvegarde lors du déploiement. (par ex. false) |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"tar"` | Yes | Format du fichier de sauvegarde. (par ex. 'tar') |
| `backup_uri` | `""` | **No** | Inutilisé. L'importation lit `backup_file`, un nom de fichier présent dans le bucket des sauvegardes. |

**Ce qui s'applique ici.** Grocy n'a pas de base de données Cloud SQL, le socle ne crée donc pas de CronJob `db-export`. À la place, il crée le CronJob `$SERVICE-files-export`, sur `backup_schedule`. Chaque exécution prend un instantané du disque situé derrière `/config` (`data-$SERVICE-0`) pendant que Grocy s'exécute, crée un disque temporaire à partir de celui-ci et lance le job `$SERVICE-files-archive`, qui lit ce disque en lecture seule ; le job, le disque temporaire et l'instantané sont ensuite supprimés. Le résultat est `backups/backup-<time>.tar.gz` dans `gcs-$SERVICE-backups` : chaque fichier du disque tel qu'il était à ce moment-là (`nfs_files/`) et, pour chaque base de données SQLite, une copie ouverte et vérifiée (`sqlite_copies/`). Les buckets du site sont copiés dans le même bucket (`files/storage/`).

`backup_retention_days` est appliqué par ce job, et non par une règle de cycle de vie de bucket : une fois qu'une nouvelle archive est terminée, il supprime ses archives dans `backups/` plus anciennes que ce nombre de jours et conserve toujours les trois plus récentes. La copie des buckets dans `files/` n'est jamais purgée.

`enable_backup_import = true` restaure une telle archive dans un **nouveau** site : déployez le nouveau site avec `deploy_application = false`, copiez l'archive (et le dossier `files/`) dans son bucket de sauvegardes, puis mettez à jour avec `deploy_application = true`, `enable_backup_import = true` et `backup_file =
"backups/backup-<time>.tar.gz"`. Le pod effectue alors une première étape `files-import` qui s'exécute avant le démarrage de Grocy, n'écrase jamais de fichiers par décompression et n'effectue son travail qu'une seule fois. Ne l'activez pas pour un site déjà en cours d'utilisation : l'étape s'arrête avec une erreur sur un disque qui contient déjà des fichiers, et le pod ne démarre pas. Il lit uniquement depuis le bucket de sauvegardes (`backup_source = "gcs"`) ; `backup_format` n'est pas lu par celui-ci, et `backup_uri` est déclaré dans le formulaire de ce module mais n'est jamais transmis au socle.

*Lu à partir du code du socle (le [guide App_GKE](../modules/App_GKE.md), Groupe 17, le décrit) ; non exécuté sur Grocy.*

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

**Protection de Grocy.** La sauvegarde planifiée ci-dessus place déjà ce disque dans le bucket de sauvegardes ; ce qui suit constitue une seconde copie à un moment de votre choix. Prenez un instantané du disque qui contient `/config` — base de données, configuration et fichiers téléchargés ensemble :

```bash
PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
gcloud compute snapshots create "grocy-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
  --source-disk-zone="$ZONE" --project="$PROJECT"
gcloud compute snapshots list --project="$PROJECT" --filter="name~grocy-lab"
```

Un instantané d'une base de données SQLite en cours d'exécution est cohérent en cas de panne. Pour obtenir une copie propre, arrêtez d'abord Grocy (`kubectl scale sts "$SERVICE" -n "$NS" --replicas=0`), faites l'instantané, puis remettez le nombre de réplicas à 1. La copie de la base de données seule est également possible : `kubectl cp "$NS/$SERVICE-0:/config/data/grocy.db" ./grocy.db -c "$APP"`. *Code uniquement.*

#### Points de vigilance {#watch-out-for-15}

- Le bucket de sauvegardes est supprimé avec le déploiement, et les archives planifiées avec lui : copiez d'abord celles que vous souhaitez conserver vers un autre emplacement.
- Les instantanés ne sont **pas** supprimés avec le déploiement — supprimez-les vous-même (Tâche 6).
- Un `kubectl scale` manuel est annulé par la prochaine **Mise à jour**, qui rétablit un réplica.

#### Rétablir {#revert-13}

```hcl
backup_retention_days = 7
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** comprendre pourquoi les scripts SQL personnalisés ne peuvent pas s'exécuter sur Grocy.

**Vous allez :** comprendre pourquoi chaque champ de ce groupe est inerte sur Grocy.
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. Non applicable à Grocy (pas de base de données SQL — SQLite intégré uniquement). (ex. : false) |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL personnalisés. Non applicable à Grocy. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe du chemin dans le bucket GCS pour les scripts SQL. Non applicable à Grocy. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter des scripts SQL personnalisés en tant qu'utilisateur root de la base de données. Non applicable à Grocy. (ex. : false) |

**Ce qui s'applique ici.** Le job custom-SQL exécute les fichiers `.sql` sur la base de données Cloud SQL de l'application. Grocy n'en a pas — ses données sont un fichier SQLite à l'intérieur du pod —, le socle ne crée donc aucun job quels que soient ces champs. *Code uniquement : Grocy_GKE ne transmet pas `database_type` au socle, de sorte que les vérifications « non NONE » du socle lors de la phase de plan comparent par rapport à sa propre valeur par défaut et ne se déclenchent pas ici.*

#### Étape 1 — Configurer {#step-1--configure-16}

Rien à modifier. Pour modifier les données de Grocy, utilisez son interface utilisateur ou son API REST (**Settings → Manage API keys**).

#### Étape 2 — Appliquer {#step-2--apply-16}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
kubectl get jobs -n "$NS" | grep -c custom-sql      # 0
```

#### Points de vigilance {#watch-out-for-16}

- Ne pointez jamais un outil SQL vers `/config/data/grocy.db` pendant que Grocy s'exécute ; le verrouillage de SQLite ne protège que les processus qui l'utilisent correctement, et une modification partiellement appliquée n'a pas de retour arrière ici.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre le répartiteur de charge global Gateway API par lequel Grocy est publié par défaut — son certificat `nip.io`, sa sonde de santé et son IP statique — et le basculer vers votre propre domaine.

**Vous allez :** relire la Gateway déjà créée par la configuration de base · confirmer que sa sonde de santé renvoie un 200 · ajouter votre propre domaine · comprendre ce que font le renommage de l'IP statique et la désactivation de la Gateway.
**Durée :** 40 min (l'émission du certificat représente l'essentiel) · **Coût :** un répartiteur de charge d'application externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds GKE. Le tag 'nfsserver' est requis lorsque enable_nfs est à true. (ex. : ['allow-ingress', 'nfsserver']) Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Activer la configuration d'un domaine personnalisé via Kubernetes Gateway API avec des certificats SSL. (ex. : false) |
| `application_domains` | `[]` | **Non** | Liste de domaines personnalisés pour l'application (ex. : ['grocy.example.com']). |
| `reserve_static_ip` | `true` | Oui | Réserver une IP externe statique. Recommandé pour la production. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour une génération automatique. |
| `gateway_backend_stage` | `"dev"` | Oui | Étape Cloud Deploy dont le Service est ciblé par le HTTPRoute de la Gateway. Uniquement pertinent lorsque enable_cloud_deploy est à true. (ex. : 'dev') |

**Ce qui s'applique ici.** La configuration de base a déjà la Gateway activée (`enable_custom_domain = true`, `application_domains = []`, `reserve_static_ip = true`). Les deux enregistrements de test ont tous deux fonctionné avec la Gateway désactivée et un répartiteur de charge L4, ce chemin n'est donc pas mesuré sur Grocy — vérifiez d'abord le test de sonde du lab 10. `network_tags` est calculé par le socle mais aucune ressource ne le lit, il ne change donc rien ; malgré sa description, NFS n'a pas besoin du tag `nfsserver`.

#### Étape 1 — Configurer {#step-1--configure-17}

Pour ajouter votre propre domaine :

```hcl
enable_custom_domain = true
application_domains  = ["grocy.example.com"]   # your domain
reserve_static_ip    = true
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Mise à jour**. Un certificat Certificate Manager pour votre domaine est ajouté à la mappe de certificats de la Gateway ; l'IP de la Gateway ne change pas. Après l'apply, créez un enregistrement `A` pour le domaine pointant vers l'IP de la Gateway (`$GW_IP`). Grocy construit ses liens à partir de la requête, il dessert donc l'hôte que vous utilisez. *Code uniquement.*

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath = the liveness path
curl -s "https://$HOST/login" | grep -o '<title>[^<]*</title>'      # <title>Login | Grocy</title>
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. Une Gateway qui continue de répondre `503` alors que le pod est Ready correspond à un échec de la sonde de santé — voir le lab 10. *Les domaines personnalisés et le renommage de l'IP statique sont vérifiés sur `App_GKE` (groupe 19) ; non réexécuté sur Grocy.*

#### Pour aller plus loin {#explore-further-12}

- **Désactiver la Gateway** (`enable_custom_domain = false`) : la Gateway, le certificat et l'IP globale sont supprimés, une ressource `$SERVICE-lb-ip` régionale est réservée, et le Service devient un `LoadBalancer` L4 en HTTP simple — la configuration avec laquelle les deux enregistrements de test ont fonctionné. Lisez l'adresse avec `kubectl get svc "$SERVICE" -n "$NS"` ; les mots de passe de Grocy traversent alors Internet sans chiffrement.
- **Renommage de l'IP statique (non sûr pour la mise à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat.

#### Points de vigilance {#watch-out-for-17}

- Activer ou désactiver la Gateway modifie l'adresse publique ; mettez à jour les favoris, l'URL du serveur des applications mobiles Grocy et toutes les intégrations de lecteurs de codes-barres.
- Utilisez la forme en **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points se résout également mais n'a pas de certificat.
- `gateway_backend_stage` n'importe qu'avec Cloud Deploy (lab 12).

#### Rétablir {#revert-14}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
```

Supprimez tous les enregistrements DNS que vous avez créés.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la passerelle · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la passerelle active (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes de la phase de plan de l'étape 2 se déclenchent sans celle-ci.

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

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous arrivez sur la propre page de connexion de Grocy, les utilisateurs se connectent donc deux fois. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé IAP.

*Vérifié sur `App_GKE`, groupe 20 ; non réexécuté sur Grocy.*

#### Pour aller plus loin {#explore-further-13}

- Les applications mobiles et les clients API de Grocy ne peuvent pas finaliser une connexion Google. Avec IAP activé, ils cessent de fonctionner à moins de pouvoir envoyer des identifiants IAP. *Code uniquement.*
- Essayez `enable_cdn = true` avec l'IAP activée : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés ensemble.)

#### Points de vigilance {#watch-out-for-18}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée lors du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-15}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` à `https://$HOST/login` renvoie à nouveau la page de connexion de Grocy. Supprimez le client OAuth dans la console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la politique associée au service backend de la Gateway · observer le passage de 200 à 403 des sondes SQLi/XSS · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et le répartiteur de charge global · **Prérequis / configuration externe :** aucun.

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

**Mise à jour** (avertissement : `enable_cloud_armor` n'est pas sûr pour la mise à jour). La Gateway est déjà active dans la configuration de base, la politique est donc associée à son backend. ~10 minutes.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/login"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

*Vérifié sur `App_GKE`, groupe 21 ; non réexécuté sur Grocy.*

#### Pour aller plus loin {#explore-further-14}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/login"; done | sort | uniq -c`) — dès que la règle de limitation de débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor protège uniquement la Gateway. Si vous désactivez la Gateway (lab 19 *Pour aller plus loin*), l'IP du service L4 n'est pas protégée.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-16}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La stratégie est détachée et supprimée ; la Gateway reste, car `enable_custom_domain = true` la maintient.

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

kubectl rollout restart "$WL" -n "$NS"   # the restarted pod reads its secrets again, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

*Vérifié sur `App_GKE`, groupe 22 ; non re-exécuté sur Grocy.*

#### Pour aller plus loin {#explore-further-15}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-20}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) pour chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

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

2. **Conservez un seul réplica.** Grocy est une application SQLite à écriture unique sur un disque par pod, laissez donc `min_instance_count = max_instance_count = 1` (lab 4). Les autres modules **mettent à l'échelle** (scale) en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, la mise à l'échelle relève donc d'un changement de configuration et non d'un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le prochain apply). Le HPA ne descend jamais en dessous de 1 réplica, `min_instance_count = 0` ne gare donc pas l'application ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (tâche 6).

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et `$SERVICE-0` est remplacé (courte interruption). Grocy effectue la migration `grocy.db` au démarrage ; créez d'abord un instantané (snapshot) du disque (lab 17).

4. **Redémarrez les pods** pour prendre en compte les secrets renouvelés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, files-export, your cron jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Inspectez la base de données** — la base de données de Grocy est le fichier SQLite situé sur le disque :

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'ls -l /config/data/grocy.db; df -h /config'
   ```

   Surveillez l'espace disque disponible ; une mise à l'exercice avec un `stateful_pvc_size` plus grand l'augmente. Il ne peut pas diminuer.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # s6 init lines, nginx and PHP-FPM output
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="grocy"` pour l'application uniquement, ou `severity>=ERROR` en cas d'échec.

2. **Surveillance** — `support_users` étant configuré (lab 2), ouvrez **Monitoring → Dashboards → Grocy - GKE Dashboard**, et consultez **Alerting → Policies** (utilisation du processeur et de la mémoire, plus votre alerte du lab 10) ainsi que **Uptime checks** (lab 10). La page **Kubernetes Engine → Workloads** indique l'utilisation du processeur, de la mémoire et le nombre de redémarrages par pod.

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
- **Les données ont disparu après un redémarrage :** vérifiez que `kubectl exec … -- df -h /config` indique un périphérique de bloc et que `stateful_pvc_mount_path` est à `/config` (lab 7).
- **Le pod redémarre avec `terminated Completed exit 0` :** s6 intercepte le signal SIGTERM de la sonde et se termine proprement, un arrêt par la sonde ressemble donc à une sortie normale ; lisez le chemin de la sonde et le lab 10.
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
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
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

**Notes de nettoyage spécifiques à Grocy.** Les données de Grocy résident uniquement sur le disque `data-$SERVICE-0`. Copiez `grocy.db` hors du système (Lab 17) ou créez un instantané du disque avant de supprimer quoi que ce soit, et supprimez vos instantanés `grocy-lab-*` lorsque vous n'en avez plus besoin.


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **No** | La description du module. (par exemple, « Grocy GKE: Deploy Grocy grocery and household ERP on GKE Autopilot. ») |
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
| `application_description` | `"Grocy on GKE Autopilot"` | Yes | Brève description de l'objectif de l'application. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image_source` | `"custom"` | Yes | Détermine la source de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement une URI d'image existante, ou 'custom' pour builder l'image à partir du code source. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image` | `""` | Yes | URI de l'image. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_port` | `80` | Yes | Port TCP sur lequel le conteneur Grocy écoute. Pour Grocy, il s'agit toujours de 80 (défini via Grocy_Common) ; cette variable n'est pas transmise à App_GKE et n'a aucun effet. |
| `container_resources` | `null` | Yes | Limites de CPU/mémoire pour le conteneur Grocy. Lorsqu'elle est définie, remplace cpu_limit et memory_limit. Exemple : &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Vide par défaut, de sorte que cpu_limit et memory_limit s'appliquent. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du service Kubernetes. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration du build. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin de montage du socket Cloud SQL Auth Proxy. Non référencé — Grocy n'a pas de base de données Cloud SQL. |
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
| `database_type` | `"NONE"` | **No** | Moteur de base de données Cloud SQL. Non référencé — Grocy n'a pas de base de données SQL (aucun support de MySQL/Postgres, confirmé par le code source amont) ; le type de base de données est fixé à NONE par Grocy_Common. |
| `sql_instance_name` | `""` | **No** | Nom d'une instance Cloud SQL existante. Non référencé — Grocy n'a pas de base de données SQL. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Nom de base pour l'instance Cloud SQL intégrée. Non référencé — Grocy n'a pas de base de données SQL. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré (inline). Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `application_database_name` | `"grocydb"` | Yes | Nom de la base de données pour Cloud SQL. Non référencé — Grocy n'a pas de base de données SQL. REMARQUE : cette valeur ne donne PAS son nom à la base de données. Les deux modules socles déduisent le vrai nom de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé pour la compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"grocyuser"` | Yes | Utilisateur de base de données pour Cloud SQL. Non référencé — Grocy n'a pas de base de données SQL. REMARQUE : cette valeur ne donne PAS son nom à l'utilisateur de la base de données. Les deux modules socles déduisent le vrai utilisateur du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour la compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `enable_postgres_extensions` | `false` | Yes | Activer les extensions PostgreSQL. Non référencé — Grocy n'a pas de base de données SQL. |
| `postgres_extensions` | `[]` | Yes | Extensions PostgreSQL à installer. Non référencé — Grocy n'a pas de base de données SQL. |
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
| Lab 4 — Runtime & Scaling | Comprendre pourquoi Grocy exécute exactement un réplica, quels champs de dimensionnement sont dynamiques et quels paramètres d'exécution ne prennent effet qu'à la création |
| Lab 5 — Variables d'environnement et secrets | Injectez une configuration en clair et des secrets Secret Manager dans le pod, et observez les valeurs ayant l'apparence d'identifiants être automatiquement déplacées vers un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Façonner le service Kubernetes (ports, affinité), la stratégie de déploiement progressif et le délai de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans perturber le trafic |
| Lab 7 — StatefulSet / PVC | Prouver que la base de données SQLite de Grocy survit à la suppression d'un pod sur le disque par défaut propre au pod, et lire les paramètres du StatefulSet |
| Lab 8 — Quota de ressources | Plafonnez la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les rolling updates continuent de fonctionner |
| Lab 9 — Reliability | Découvrez pourquoi une application SQLite à réplica unique n'a pas de PodDisruptionBudget, et quel est l'effet des paramètres de répartition avec un seul pod |
| Lab 10 — Observabilité | Ajustez les sondes de démarrage, de vivacité et de disponibilité (readiness) (qui pilotent également la sonde de santé de la Gateway), et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Montez le partage NFS partagé à côté de `/config`, prouvez que les fichiers survivent à un redémarrage, et comprenez pourquoi la base de données de Grocy ne doit pas y être déplacée |
| Lab 14 — Cloud Storage | Montez un bucket dans le pod Grocy avec GCS Fuse pour les fichiers, écrivez-y en tant qu'utilisateur de Grocy, et comprenez pourquoi `/config` ne doit jamais se trouver sur un bucket |
| Lab 15 — Redis Cache | Constatez que le module n'injecte jamais de Redis pour Grocy, ce qui fait que `redis_auth` n'a aucun effet |
| Lab 16 — Database Backend | Comprenez la configuration « sans base de données » de Grocy et quels champs de ce groupe n'ont aucun effet |
| Lab 17 — Backup & Maintenance | Découvrez comment le socle sauvegarde le disque de Grocy sans base de données, et protégez également `/config` avec un snapshot de disque personnel |
| Lab 18 — Custom SQL Scripts | Comprenez pourquoi les scripts SQL personnalisés ne peuvent pas s'exécuter sur Grocy, qui ne possède pas de base de données SQL |
| Lab 19 — Access & Networking | Relisez l'équilibreur de charge Gateway par lequel Grocy est publié par défaut (certificat `nip.io`, sonde de santé, IP statique) et déplacez-le vers votre propre domaine |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google en amont de l'application avec IAP |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
