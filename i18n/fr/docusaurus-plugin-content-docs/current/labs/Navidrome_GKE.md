---
title: "Navidrome sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Navidrome sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Navidrome_GKE.md @ ce7fdd13 sha256:dc1b624c7ebe -->

# Navidrome sur GKE Autopilot — Guide de lab {#navidrome-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Navidrome_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 40 à 60 minutes, dont la majeure partie passée à attendre le premier déploiement et le certificat Gateway ; chaque lab de fonctionnalité prend 10 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 8 à 9 heures.

Navidrome est un serveur de streaming musical auto-hébergé et compatible Subsonic : il analyse une bibliothèque musicale, propose un lecteur Web et répond à l'API Subsonic utilisée par les clients mobiles et de bureau. Le module **Navidrome sur GKE Autopilot** le déploie sous la forme d'un **StatefulSet** à réplica unique sur le cluster GKE Autopilot partagé, en écoute sur le port 4533, avec une passerelle (Gateway) et un certificat géré par Google sur un nom d'hôte `nip.io` en amont. L'image est un wrapper d'une ligne construit `FROM deluan/navidrome` (épinglé à `0.54.5` lorsque `application_version` est `latest`). Navidrome ne nécessite **aucun Cloud SQL** : l'intégralité de son état — une base de données **SQLite** embarquée (`navidrome.db`), le cache de métadonnées et les pochette d'album — réside sous `ND_DATAFOLDER = /data`, et sur GKE, ce chemin correspond à un **disque persistant en mode bloc** par pod (`stateful_pvc_enabled = true`, 20 GiB). La musique elle-même est lue depuis `ND_MUSICFOLDER = /music`, que le module ne provisionne **pas** : vous fournissez vous-même une bibliothèque (Lab 14). Avec `enable_admin_password = true` (valeur par défaut), le module génère un mot de passe de 24 caractères dans Secret Manager et l'injecte sous la forme `ND_DEVAUTOCREATEADMINPASSWORD`, de sorte que Navidrome crée son utilisateur `admin` dès le premier démarrage au lieu de laisser l'assistant de première configuration ouvert. Il n'y a aucun job d'initialisation ni aucun Redis. Tout le reste — mise en réseau, identité, sécurité et surveillance — provient du socle App_GKE.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités propres de Navidrome. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Part 1 — Core (Tasks 1–2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, y compris la première connexion et la vérification que la base de données se trouve sur le disque persistant. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalité.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers les étapes de configuration, d'apply, de vérification, d'exploration et de retour arrière. Plusieurs groupes (13, 15 à 18) configurent des éléments que cette application n'utilise pas — NFS, Redis, une base de données SQL ; ces labs montrent ce que le module fait à la place.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Task 1 | 1 | Déployez Navidrome avec les valeurs par défaut, connectez-vous en tant que `admin` avec le mot de passe généré et trouvez toutes les ressources créées | 40–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommez ce que les opérateurs voient (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprenez quels champs d'identité — y compris le mot de passe généré — n'ont d'importance qu'au premier démarrage | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le pod, identifier les paramètres d'exécution qui ne prennent effet qu'à la création et comprendre pourquoi cette application reste à un seul réplica | 25 min | Oui (pod plus grand) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer la conversion automatique des valeurs ressemblant à des identifiants en Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Configurer le Service, le délai de grâce (grace period) et le déploiement du StatefulSet, et verrouiller l'espace de noms avec une NetworkPolicy sans perturber l'application | 30 min | Non | Le maillage de services nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Inspectez le StatefulSet et son disque persistant, et **prouvez** que la base de données de Navidrome survit au remplacement d'un pod | 25 min | No (le disque fait partie de la base de référence) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms avec un ResourceQuota et identifier les valeurs de quota réellement appliquées par ce module | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi une application avec état à réplica unique n'a pas de PodDisruptionBudget, et ce qu'un second réplica modifierait réellement | 15 min | Non | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajustez les sondes de démarrage/de vivacité/de disponibilité `/ping` (qui pilotent également la vérification de santé de la Gateway) et ajoutez un test de disponibilité ainsi qu'une alerte personnalisée | 25 min | Small (test de disponibilité) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Montez le partage NFS partagé à côté du disque persistant et prouvez que Navidrome n'y écrit jamais | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionnez un bucket et montez-le en lecture seule sur `/music` en tant que bibliothèque de Navidrome, et chiffrez-le avec CMEK | 30 min | Small (bucket, clé KMS) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Confirmer que le module désactive Redis pour cette appli et que les modifications des autres paramètres Redis ne changent rien | 10 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Confirmez depuis le pod en cours d'exécution que Navidrome ne possède aucune base de données Cloud SQL, et identifiez les paramètres de base de données sans effet | 15 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Découvrez la sauvegarde de fichiers planifiée qui s'exécute à la place d'une exportation de base de données, et diffusez vous-même une archive du disque persistant de Navidrome dans le bucket de sauvegarde | 25 min | Small (bucket de sauvegarde) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Voir l'effet de l'activation des scripts SQL personnalisés lorsqu'aucune base de données n'est disponible pour les exécuter | 10 min | Non | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter la Gateway, le certificat HTTPS `nip.io` et l'IP statique utilisés par le socle, puis migrer l'application vers votre propre domaine ou désactiver ces éléments | 40 min | Oui (équilibreur de charge global + IP) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployez Navidrome sur GKE Autopilot depuis la plateforme RAD, accédez-y en HTTPS via la Gateway, connectez-vous avec le mot de passe généré par le module et localisez chaque ressource provisionnée par le module — y compris le disque persistant qui héberge sa base de données.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en
  consultant à nouveau l'objet Kubernetes ou Google Cloud en direct.
- Expliquez pourquoi cette application s'exécute sous la forme d'un StatefulSet à un seul réplica, et prouvez que sa base de données survit au remplacement d'un pod.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry
  et les comptes de service partagés dont dépend ce module — Navidrome lui-même n'a besoin d'aucune
  instance Cloud SQL). Vous n'avez pas besoin de le déployer vous-même au préalable — la
  plateforme détecte automatiquement s'il existe déjà dans le projet cible
  et, sinon, le provisionne avant ce module (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="navidrome"     # application_name (Group 3) — change if you chose another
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
export WL="sts/$SERVICE"                   # the baseline workload is a StatefulSet
export POD="$SERVICE-0"                    # its single pod
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Deux autres variables proviennent du déploiement en cours et sont définies dans la tâche 1 : `HOST` (le nom d'hôte HTTPS public) et `URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour (Update-safe ou non).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ signalé comme sûr pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce fanion affiche un avertissement avant toute modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own project).
- **La validation lors du plan fait partie de l'apprentissage.** Si une combinaison n'est pas valide, la mise à jour échoue à l'étape du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs montrent délibérément un tel cas.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifier en consultant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` du point de terminaison, ou un cycle écriture-redémarrage-lecture pour le stockage. Lorsque le socle appelé par ce module a été testé groupe par groupe, plusieurs paramètres se sont appliqués avec succès sans rien modifier (ils sont signalés dans la section *Attention à* de chaque lab). Un apply réussi ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous apportent : un pod Navidrome (limites de 1 vCPU / 1 Go) dans un **StatefulSet** — `stateful_pvc_enabled = true` sans `workload_type` résout vers un StatefulSet — avec un disque persistant de 20 Go `standard-rwo` monté sur `/data` et `fsGroup` 3000 ; `min_instance_count =
max_instance_count = 1` ; une Gateway avec une IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; un secret Secret Manager contenant le mot de passe administrateur généré ; les buckets `gcs-<service>-storage` (créés, mais **non** montés tant que le disque persistant est actif) et `gcs-<service>-backups` (que le socle crée pour chaque déploiement). Il n'y a pas de base de données Cloud SQL, pas de Redis, pas de montage NFS et rien sur `/music`.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Navidrome (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste à sa valeur par défaut. Si un déploiement Navidrome s'exécute déjà sur le même locataire dans ce projet — y compris la variante Cloud Run, qui partage les noms du locataire —, définissez `tenant_id` sur une valeur distincte et mettez à jour `TENANT` dans vos variables de shell. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis build l'image avec Cloud Build (`FROM deluan/navidrome`), crée l'espace de noms, les buckets, le secret, le StatefulSet avec sa réclamation de disque persistant et la Gateway. Il n'y a pas de job d'initialisation. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement affiche un succès, réexécutez le bloc de variables shell de la section **Prérequis** afin
   que `NS`, `SERVICE` et `PREFIX` soient renseignées, puis listez les ressources de l'espace de noms :

   ```bash
   kubectl get sts,pods,pvc,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à un StatefulSet `$SERVICE` avec le pod `$SERVICE-0` Ready, un PVC `data-$SERVICE-0` `Bound`, aucun PodDisruptionBudget (le module l'omet lorsque `max_instance_count` vaut 1), aucun job, le CronJob `$SERVICE-files-export` (Lab 17) et une Gateway `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est activée, le service est créé en tant que `ClusterIP`
   même si `service_type` a pour valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP (Lab 20) ou
   Cloud Armor (Lab 21).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `project_id` | *(requis)* | **No** | Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** `/ping` est le chemin des sondes de démarrage, de vivacité (liveness) et de disponibilité (readiness), ainsi que de la vérification de santé de la Gateway, qui nécessite un littéral `200`. Il est public et non authentifié :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/ping"     # expect: 200
   ```

   L'enregistrement de test n'inclut pas de mesure GKE de `/ping` via la Gateway (la variante Cloud Run a répondu 200 sur ce point), considérez donc ceci comme la première vérification de ce chemin.

   > Un certificat géré par Google et une Gateway flambant neufs peuvent prendre **5 à 15 minutes** après la fin du déploiement avant que le HTTPS ne réponde, et le certificat jusqu'à une heure. En attendant, accédez au pod via un port-forward : `kubectl port-forward -n "$NS" "$POD" 4533:4533`, puis ouvrez `http://localhost:4533/`.

2. **Première connexion.** Lisez le mot de passe généré depuis Secret Manager :

   ```bash
   SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~navidrome-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT"
   ```

   Connectez-vous sur `$URL` en tant que **`admin`** avec ce mot de passe et modifiez-le dans les paramètres utilisateur. Navidrome lit `ND_DEVAUTOCREATEADMINPASSWORD` uniquement lorsque sa base de données n'a **pas encore d'utilisateurs**, de sorte que le secret est un identifiant de premier démarrage. Sur GKE, la valeur atteint le pod via un Secret Kubernetes natif que le socle crée à partir de celui-ci (`kubectl get secrets -n "$NS"`), et non par la synchronisation Secret Manager. Avec `enable_admin_password = false`, Navidrome affiche à la place un assistant de création d'administrateur (*create admin*) à quiconque ouvre l'URL en premier. (Dérivé du code : l'enregistrement de test n'inclut pas de connexion.)

3. **Prouvez que la base de données se trouve sur le disque persistant :**

   ```bash
   kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c \
     'df -h /data; grep -E " /data | /music " /proc/mounts; ls -la /data; env | grep "^ND_"'
   ```

   Attendu : `/data` est un périphérique de bloc (`ext4`) — la forme enregistrée par la référence — contenant `navidrome.db` ; `ND_DATAFOLDER=/data`, `ND_MUSICFOLDER=/music`, `ND_PORT=4533`. Rien n'est monté sur `/music` (si le répertoire existe, il se trouve sur le disque temporaire du conteneur). `ND_DEVAUTOCREATEADMINPASSWORD` apparaît également dans cette sortie `env` — ne le collez nulle part.

4. **Ce qui a été indiqué à l'application :**

   ```bash
   kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c \
     'for v in GKE_SERVICE_URL REDIS_HOST DB_HOST; do echo "$v=$(printenv $v)"; done'
   ```

   Attendu : `GKE_SERVICE_URL` = votre URL `https://<a-b-c-d>.nip.io`, `REDIS_HOST` et `DB_HOST` vides. Navidrome ne lit aucun de ces éléments ; sa configuration repose sur les variables `ND_*`.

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

Attendu : les deux libellés sont présents sur les trois (la charge de travail est le StatefulSet `$WL`) ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification. Vérifié sur App_GKE (le groupe 2 est le code du socle que ce module appelle sans modification).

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

**Vous allez :** définir un nom d'affichage et une description et découvrir où ils apparaissent · comprendre pourquoi `application_name` est fixe · voir ce que fait `application_version` sur un build personnalisé.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** Le `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"navidrome"` | **No** | Nom de l'application utilisé pour nommer les ressources. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des tirets (1 à 20 caractères). (p. ex. "navidrome") |
| `application_version` | `"latest"` | Yes | Tag de version de l'image Docker Navidrome. Utilisez 'latest' pour la version stable la plus récente, ou épinglez une version spécifique pour des déploiements reproductibles. (p. ex. 'latest', 'v1.9.0') |
| `enable_admin_password` | `true` | **No** | Génère un mot de passe administrateur aléatoire, le stocke dans Secret Manager et l'injecte sous la forme ND_DEVAUTOCREATEADMINPASSWORD pour que Navidrome crée automatiquement l'utilisateur `admin` au premier démarrage. Lorsque cette option est fausse, créez le premier administrateur via l'assistant web du premier lancement. Recommandé pour tout déploiement accessible en dehors du pod ou de l'espace de noms. |
| `description` | voir `variables.tf` | Yes | Brève description de l'objectif du déploiement Navidrome. Remplit la description de la charge de travail GKE et la documentation de la plateforme. (p. ex. 'Serveur de streaming musical auto-hébergé') |
| `application_display_name` | `"Navidrome Music Server"` | Yes | Human-readable application name for display purposes. (e.g., "Navidrome Music Server") |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Navidrome (lab)"                  # shows up in the dashboard title
description              = "Lab deployment"                    # this module's own description variable
```

`description` est la variable propre à ce module : la configuration partagée la transmet au socle en tant que description de l'application. Le paramètre `application_description` du socle (annexe) n'est pas lu par ce wrapper. `enable_admin_password` est également une variable propre à ce module et n'est pas modifiée dans ce lab : lisez d'abord la section *Attention*.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Navidrome (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
# the generated password reaches the pod by secret reference, not as a literal in the spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[?(@.name=="ND_DEVAUTOCREATEADMINPASSWORD")]}{.valueFrom}{"\n"}{end}'
```

Le titre du tableau de bord est vérifié sur App_GKE (le groupe 3 correspond au code du socle, à l'exception des deux variables de module décrites ci-dessus).

#### Pour aller plus loin {#explore-further-1}

- **Version bump :** définissez `application_version = "0.54.5"` — un tag amont exact sans préfixe `v` (`latest` est traduit par `0.54.5` pour le build via l'argument de build `NAVIDROME_VERSION`, ce qui permet de compiler la même version sous un tag intègre). Surveillez **Cloud Build → History** pour repérer un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image recompilée sous un tag réutilisé est tout de même récupérée.

#### Points de vigilance {#watch-out-for-1}

- Une montée de version reconstruit l'image — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- La base de référence est un StatefulSet à un seul réplica, si bien qu'un déploiement de version remplace `$POD` : l'ancien pod s'arrête avant que le nouveau ne démarre et l'application est brièvement indisponible. La base de données reste sur le disque, et Navidrome la migre au démarrage — archivez-la au préalable (Lab 17).
- L'exemple `'v1.9.0'` de la description de `application_version` n'est pas un tag Navidrome ; utilisez un tag amont tel que `0.54.5`.
- **`enable_admin_password` ne compte que lors du premier démarrage.** Navidrome crée `admin` à partir de `ND_DEVAUTOCREATEADMINPASSWORD` uniquement tant que sa base de données ne contient aucun utilisateur. Le désactiver par la suite supprime le secret mais laisse l'utilisateur `admin` existant intact ; l'activer après un premier démarrage sans lui crée un secret que Navidrome ignore. Contrairement à la variante Cloud Run, ce module ne comporte **aucun** contrôle au moment du plan qui refuse un point de terminaison public sans lui, de sorte qu'avec cette option désactivée, le premier visiteur de l'URL de la Gateway crée le compte administrateur.
- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans chaque nom de ressource ; une modification crée un nouvel espace de noms (namespace) et un nouveau disque vide.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Navidrome Music Server"
description              = "Navidrome — self-hosted, Subsonic-compatible music streaming server"
application_version      = "latest"     # only if you bumped it; triggers another build
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et apprendre quels paramètres d'exécution ne sont appliqués que lors de la création de la charge de travail.

**Vous allez :** augmenter le seuil minimal et maximal du HPA et observer l'apparition d'un deuxième pod · allonger le délai d'expiration de l'équilibreur de charge · modifier la taille du pod et voir son remplacement · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Temps :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de processeur/mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Définit sur true pour déployer l'infrastructure de l'application. Si défini sur false, seules les ressources partagées (secrets, stockage, IAM) sont créées sans déployer la charge de travail GKE proprement dite. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (VPA). Lorsqu'il est activé, l'HPA basé sur le CPU/la mémoire est désactivé pour éviter les conflits. Le VPA optimise automatiquement les requêtes de ressources. (par ex., false) |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods à maintenir en service à tout moment. Pour Navidrome, définissez-le à au moins 1 pour éviter les démarrages à froid lors du chargement de l'index. Doit être inférieur ou égal à max_instance_count. (par ex., 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas de pods autorisés à s'exécuter simultanément. Pour Navidrome sans mode distribué, 1 est typique. Doit être supérieur ou égal à min_instance_count. (par ex., 1, 3) |
| `timeout_seconds` | `300` | Oui | Délai d'attente (timeout) de la requête en secondes (0-3600). Durée maximale qu'une requête peut prendre. (par ex., 300) |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE. Navidrome n'utilise pas Cloud SQL — cette option doit rester fausse, sauf si vous exécutez un sidecar personnalisé aux côtés de Navidrome. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur Navidrome dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des récupérations dans les environnements de production. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. (par ex., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Oui | Libellés (labels) personnalisés appliqués spécifiquement à la ressource Service Kubernetes. (par ex., &#123; category = "production", tier = "database" }) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Oui | Tag de l'image Cloud SQL Auth Proxy. Non applicable — Navidrome ne possède pas de base de données Cloud SQL. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée au conteneur Navidrome. (par ex., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée au conteneur Navidrome. Navidrome analyse la bibliothèque et maintient son index de recherche en mémoire ; dimensionnez-le en fonction de la bibliothèque. (par ex., '512Mi', '1Gi') |

`cpu_limit` et `memory_limit` sont les variables propres de ce module : la configuration partagée les convertit en ressources du conteneur (le `container_resources` du socle dans l'annexe n'est pas lu par ce wrapper). `min_instance_count` et `max_instance_count` transitent également par la configuration partagée. Son image provient bien de Docker Hub (`deluan/navidrome`), d'où l'application du raisonnement sur les limites de taux de `enable_image_mirroring`.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit       = "2000m"     # the pod is replaced with this size (see Verify)
memory_limit    = "2Gi"
timeout_seconds = 600         # Gateway backend timeout
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get pod "$POD" -n "$NS" -o custom-columns=\
"CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600
kubectl get hpa -n "$NS"
```

Attendu : les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à une valeur qu'il autorise) : le pod est remplacé par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`).*

#### Pour aller plus loin {#explore-further-2}

- **Démontrer la protection du plan (plan guard) :** définissez `enable_vertical_pod_autoscaling = true` avec `min_instance_count = 2`. La mise à jour échoue au moment du plan car le VPA supprime le HorizontalPodAutoscaler et le minimum serait silencieusement ignoré. Avec `min_instance_count = 1`, le déploiement s'applique et `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`.
- **Pourquoi pas deux réplicas ?** Un StatefulSet attribue à chaque réplica son **propre** disque. Un deuxième pod `$SERVICE-1` obtiendrait un `data-$SERVICE-1` vide et initialiserait un deuxième Navidrome indépendant doté de sa propre base de données (et de son propre `admin`, créé à partir du même mot de passe généré), et le Service enverrait chaque visiteur vers l'un ou l'autre. Rien dans le plan ne s'y oppose. Lisez ceci ; ne l'exécutez pas.

#### Points de vigilance {#watch-out-for-2}

- `cpu_limit`, `memory_limit`, `service_annotations` et `service_labels` atteignent une **nouvelle** charge de travail et non une charge en cours d'exécution : apply réussi (green apply), pas de diff, aucune modification.
- `enable_cloudsql_volume = true` n'a rien auquel se connecter : il n'y a pas de base de données Cloud SQL.
- Conserver `max_instance_count = 1` (voir *Explorer plus loin*).

#### Rétablir {#revert-2}

```hcl
cpu_limit                       = "1000m"
memory_limit                    = "1Gi"
timeout_seconds                 = 300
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
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques pour le conteneur Navidrome sous forme de paires clé-valeur. (par ex., &#123; ND_LOGLEVEL = "info" }) |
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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)"      # sentinel replaced with the public URL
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
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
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
gcloud secrets describe lab-gke-api-key --project="$PROJECT" --format="yaml(rotation)"   # the module has no secret of its own
```

Un pod dont l'état est `Running` avec chaque conteneur à l'état Ready constitue en soi un indice : un `secretKeyRef` irrésoluble empêche un pod de démarrer. Vérifié sur App_GKE. Navidrome lui-même ignore les noms `LAB_*` mais est configuré par les variables `ND_*`, de sorte que ce groupe peut modifier l'application : par exemple `ND_LOGLEVEL = "debug"`. Vos entrées sont fusionnées **par-dessus** celles du module, veillez donc à ne pas y définir `ND_DATAFOLDER`, `ND_MUSICFOLDER` ou `ND_PORT` — cela déplace silencieusement le chemin des données, la bibliothèque ou le port.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double soulignement (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `kubectl rollout restart` du StatefulSet remplace `$POD` ; les données présentes sur son disque sont conservées.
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

> **Objectif :** Définir la manière dont la charge de travail est exposée au sein du cluster et dont elle se déploie, et isoler l'espace de noms (namespace) à l'aide d'une NetworkPolicy sans couper ce dont Navidrome a besoin.

**Vous allez :** basculer l'affinité de session et le délai de grâce (grace period) · lire la stratégie de mise à jour du StatefulSet · activer la segmentation réseau et prouver que l'application continue de servir.
**Durée :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** le service mesh requiert Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDR `prereq_*` ne s'appliquent qu'à un cluster intégré.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. Nécessite l'installation de Cloud Service Mesh ou Anthos Service Mesh sur le cluster. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes. Utilisez 'LoadBalancer' pour un accès externe à l'interface Web de Navidrome, 'ClusterIP' pour un accès exclusivement interne, ou 'NodePort'. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain sur false, et laissez enable_cdn et enable_cloud_armor désactivés. (par ex., 'ClusterIP', 'LoadBalancer' ou 'NodePort') |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes. Utilisez 'StatefulSet' (recommandé pour Navidrome) pour une identité de pod stable et des redémarrages ordonnés, ou 'Deployment' pour un fonctionnement sans état (stateless) avec un stockage adossé à GCS. (par ex., 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Oui | Secondes que Kubernetes attend après SIGTERM avant une interruption forcée. Augmentez cette valeur pour permettre à Navidrome de vider les écritures en cours. Plage valide : 0–3600. (par ex., 60) |
| `enable_network_segmentation` | `false` | **Non** | Active les NetworkPolicies Kubernetes pour la micro-segmentation. (ex. : false) |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour une découverte automatique. (ex. : 'gke-cluster-1') |
| `namespace_name` | `""` | **Non** | Espace de noms (namespace) Kubernetes pour le déploiement. Laissez vide pour une génération automatique à partir de application_name et tenant_id. (par ex., 'navidrome-prod'). Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site ainsi que ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez-y une sauvegarde. |
| `session_affinity` | `"None"` | Oui | Mode d'affinité de session pour le Service Kubernetes. (ex. : 'None' ou 'ClientIP') |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. (ex. : 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster GKE cible. (ex. : 'primary') Non affiché dans le formulaire : ce paramètre n'a aucun effet, la plateforme trouve le cluster par elle-même. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement pour le CIDR du sous-réseau principal du VPC intégré. |
| `prereq_gke_pod_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire des pods GKE intégrés. |
| `prereq_gke_service_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire des services GKE intégrés. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

Lecture du code : `deployment_strategy` **est** transmis au socle (sa description
indique le contraire), mais il façonne un **Deployment** ; la référence est un StatefulSet, dont le déploiement est
géré par `stateful_update_strategy` (Lab 7). Le paramètre `extra_service_ports` du socle est déclaré
par ce module mais n'est pas transmis (Annexe), de sorte que le Service conserve son port unique.

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
session_affinity                 = "ClientIP"   # one client sticks to one pod
termination_grace_period_seconds = 45
enable_network_segmentation      = true
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour**. Le Service est mis à jour en place, une NetworkPolicy est créée et la modification
du modèle de pod remplace `$POD`. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->4533, ClientIP
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.updateStrategy.type}{"\n"}'   # 45 and the StatefulSet strategy
kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p'

curl -s -o /dev/null -w "%{http_code}\n" "$URL/ping"                 # still 200 through the Gateway
```

La NetworkPolicy autorise les plages du répartiteur de charge (load-balancer) et des sondes de santé, le trafic client sur le
port du conteneur, le DNS et le trafic sortant **TCP 443 vers n'importe quelle adresse** ; le port 80 est autorisé uniquement vers le serveur de métadonnées. Vérifié sur App_GKE (la segmentation fait partie du code du socle).

Navidrome n'a pas besoin de trafic sortant pour diffuser de la musique depuis son disque et le point de montage de sa bibliothèque, de sorte que rien de ce qu'il fait par défaut n'est affecté. Les recherches Internet optionnelles (pochettes d'album, informations sur l'artiste) utilisent HTTPS sur le port 443 et restent autorisées.

#### Pour aller plus loin {#explore-further-4}

- `service_type = "ClusterIP"` correspond à ce que le Service est déjà lorsque la Gateway est active (Tâche 1,
  étape 4) ; définir ce paramètre explicitement ne change rien tant que vous ne désactivez pas la Gateway (Lab 19).
- `namespace_name = "lab-shared"` (lors d'un déploiement initial) place l'application dans un espace de noms que vous nommez ;
  `NS` et `SERVICE` diffèrent alors.

#### Points de vigilance {#watch-out-for-4}

- N'activez la segmentation qu'après avoir cartographié le trafic réel de l'application (voir ci-dessus).
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors de l'apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`. |
- `workload_type = "Deployment"` avec le disque persistant activé fait échouer le plan ; changer le
  type de charge de travail le remplace.

#### Rétablir {#revert-4}

```hcl
session_affinity                 = "None"
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Comprendre le StatefulSet et le disque par pod déjà utilisés par la base, et
> prouver que les données de Navidrome survivent au remplacement d'un pod.

**Vous allez :** lire le StatefulSet, sa réclamation et le montage · effectuer une opération écriture–redémarrage–lecture avec la propre base de données de l'application · apprendre quels paramètres de disque peuvent ou ne peuvent pas être modifiés par la suite.
**Durée :** 25 min · **Coût :** aucun au-delà du disque de 20 GiB de la base · **Prérequis / configuration
externe :** Tâche 2 effectuée (vous avez modifié le mot de passe `admin`).

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **Non** | Activer un Persistent Volume Claim (PVC) de stockage par blocs pour le StatefulSet. Vaut par défaut true pour Navidrome : gcsfuse corrompt la base de données SQLite intégrée et l'index multimédia, le dossier /data doit donc être un véritable PVC de blocs. Lorsqu'il est défini sur true sans workload_type explicite, se résout automatiquement en 'StatefulSet'. (par ex., true) |
| `stateful_pvc_size` | `"20Gi"` | Oui | Taille de stockage pour chaque PVC de blocs provisionné par le StatefulSet. Taille suffisante pour contenir la base de données SQLite de Navidrome, le cache de métadonnées et l'index de recherche. La bibliothèque musicale elle-même est montée séparément sur /music. (par ex., '20Gi', '50Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur Navidrome où le PVC de blocs par pod est monté. Doit correspondre au dossier de données de Navidrome (ND_DATAFOLDER) afin que la base de données SQLite intégrée et l'index de recherche bénéficient de sémantiques de système de fichiers de stockage par blocs réel. (par ex., '/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes pour les PVC du StatefulSet. 'standard-rwo' (Balanced PD) est la valeur par défaut pour GKE Autopilot. Utilisez 'premium-rwo' pour des IOPS plus élevées. (ex. : 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un service sans tête (headless) pour le StatefulSet afin de permettre des identités réseau stables. (ex. : true) |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés et supprimés. 'OrderedReady' est requis pour des redémarrages sécurisés de Navidrome. (par ex., 'OrderedReady' ou 'Parallel') |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Utilisez 'RollingUpdate' pour des mises à jour sans interruption. (ex. : 'RollingUpdate' ou 'OnDelete') |
| `stateful_fs_group` | `3000` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Navidrome s'exécute en tant qu'UID 1000/GID 2000 ; le fsGroup 3000 (valeur par défaut du chart Helm Navidrome) garantit que le PVC dispose des droits d'écriture pour le groupe. Définissez-le sur 0 pour laisser fsGroup non défini. (par ex., 3000) |


**Ceux-ci constituent la base.** `stateful_pvc_enabled = true` avec `workload_type = null` se résout en
un StatefulSet, et la configuration partagée désactive le montage GCS Fuse du bucket `storage`
dès que le disque est activé, de sorte que les deux ne revendiquent jamais `/data` en même temps. L'affirmation de la description `stateful_fs_group` concernant l'UID/GID de l'image et une valeur par défaut du chart Helm est un texte hérité, et non une
propriété mesurée de cette image ; la valeur 3000 est simplement le groupe attribué au pod pour que le disque
soit accessible en écriture pour le groupe.

#### Étape 1 — Configurer {#step-1--configure-5}

Rien à modifier pour l'exercice principal. Optionnellement, ajoutez :

```hcl
stateful_headless_service = true    # a stable DNS name per pod
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mettez à jour** (**Update**) uniquement si vous avez configuré le Service sans tête (headless Service) (~3 minutes) ; sinon, passez directement à Vérifier (Verify).

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 20Gi standard-rwo
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'grep " /data " /proc/mounts; ls -la /data'
kubectl get pod "$POD" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 3000

# Persistence: fingerprint the database, replace the pod, compare
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'ls -i /data/navidrome.db'
kubectl delete pod "$POD" -n "$NS"
kubectl wait --for=condition=Ready pod/"$POD" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'ls -i /data/navidrome.db'
```

Résultat attendu : `/data` est un périphérique de blocs `ext4` (la configuration enregistrée par la base précédente), le même inœud
avant et après, et le mot de passe que **vous** avez défini dans la Tâche 2 vous permet toujours de vous connecter. Cette dernière vérification est
l'élément décisif : si la base de données avait été perdue, Navidrome aurait recréé `admin` à partir du
secret généré, et seul le mot de passe généré fonctionnerait. Le remplacement du pod en soi ne faisait pas
partie du journal de test ; le comportement du disque persistant est un code Foundation vérifié sur
App_GKE.

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/mnt/nfs"` avec `enable_nfs = true` : le plan (plan) échoue — un conteneur ne peut pas monter deux volumes sur le même chemin.
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan (plan) échoue.
- Remplacez `stateful_pvc_storage_class` par `"rad-hdd-rwo"` (HDD) et appliquez les modifications : rien ne se produit sur le
  disque existant. La classe s'applique uniquement aux **nouvelles** réclamations ; le disque `standard-rwo` de 20 GiB est comptabilisé
  dans le quota `SSD_TOTAL_GB` du projet tant qu'il existe. Le disque ne contient que
  la base de données et le cache — la musique se trouve ailleurs (Lab 14) —, ce qui fait de `standard` un choix raisonnable
  pour un nouveau déploiement.

#### Points de vigilance {#watch-out-for-5}

- **Ne déplacez pas `stateful_pvc_mount_path` loin de `/data`.** Le disque se monterait à un endroit
  où Navidrome n'écrit jamais, et Navidrome conserverait sa base de données sur la couche éphémère du pod pour
  repartir à vide après chaque redémarrage. `ND_DATAFOLDER` est fixé à `/data` par la configuration partagée.
- **Ne définissez pas `stateful_pvc_enabled = false`** sur un déploiement en cours d'exécution. Le StatefulSet est
  remplacé par un Deployment, le disque n'est plus monté, et la configuration partagée monte
  le bucket `storage` sur `/data` avec GCS Fuse à la place — là où les écritures de SQLite échouent (la variante
  Cloud Run a mesuré `OutOfOrderError` sur `navidrome.db-shm` et `navidrome.db-journal` à cet endroit).
- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet.
- Réduire à zéro ou supprimer le StatefulSet **conserve** le claim et son disque.
- Une mise à jour de StatefulSet échoue parfois avec le message *"Missing Resource Identity After Update"* (un bogue
  du provider). Le changement a généralement bien pris effet : relancez **Update** sans modification.

#### Rétablir {#revert-5}

```hcl
stateful_headless_service = null
stateful_pvc_storage_class = "standard-rwo"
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

Seul le commutateur (switch) se trouve sur le formulaire. Les sept tailles `quota_*` sont déclarées dans l'annexe comme
**non référencées**, et `main.tf` ne transmet en effet que `enable_resource_quota`. Le quota est donc
créé avec les tailles par défaut propres au socle (foundation).

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; le pod n'est pas affecté. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota -n "$NS"
```

Attendu, lu à partir des valeurs par défaut du socle : `requests.cpu` 4, `limits.cpu` 4,
`requests.memory` 4Gi, `limits.memory` 8Gi, `pods` 20, `services` 10,
`persistentvolumeclaims` 5, avec `Used` affichant le pod Navidrome unique et sa réclamation bien en deçà
de chacune. La création de ResourceQuota est vérifiée sur App_GKE.

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_cpu_requests = "1"` dans l'annexe et faites un apply : le quota indique toujours 4. Il s'agit du
  modèle de la variable inerte — une valeur acceptée par le formulaire mais qui n'atteint jamais le cluster.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms (namespace), y compris les Jobs et CronJobs que vous ajoutez lors du Lab 11
  et `additional_services`. Les valeurs par défaut fixes laissent amplement de marge pour cette application à un seul pod.

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Comprendre ce qu'un PodDisruptionBudget peut et ne peut pas faire pour une application
> avec état (stateful) à un seul réplica.

**Vous allez :** confirmer qu'aucun PDB n'existe pour un seul réplica · lire les paramètres qui en créeraient un ·
comprendre pourquoi augmenter le nombre de réplicas n'est pas la solution pour rendre cette application hautement disponible.
**Temps :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods disponibles lors des interruptions volontaires (par ex. '1'). |
| `enable_pod_disruption_budget` | `true` | Oui | Crée un objet Kubernetes PodDisruptionBudget pour limiter l'indisponibilité des pods lors des interruptions volontaires. |

Le module ignore le PDB chaque fois que `max_instance_count` vaut 1, car un budget d'un pod
disponible sur un bloquerait toute interruption de nœud (drain). La répartition topologique (topology spread, `enable_topology_spread`) est
déclarée dans l'annexe mais n'est pas transmise, elle n'a donc aucun effet ici.

#### Étape 1 — Configurer {#step-1--configure-7}

Rien à appliquer. Lisez l'état en direct :

#### Étape 2 — Appliquer {#step-2--apply-7}

Aucune mise à jour.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb -n "$NS"                          # No resources found
kubectl get pod "$POD" -n "$NS" -o wide           # one pod, one node
```

La règle d'exclusion du PDB et le PDB lui-même font partie du code du socle (Foundation), vérifié sur App_GKE.

#### Pour aller plus loin {#explore-further-7}

- Lors d'une mise à niveau de nœud GKE, le pod unique est expulsé et recréé sur un autre nœud ; le disque
  le suit (il est détaché puis rattaches dans la même zone). Attendez-vous à une courte interruption, et non à une perte
  de données. C'est le modèle de fiabilité retenu pour cette application.

#### Points de vigilance {#watch-out-for-7}

- Augmenter `max_instance_count` à 2 pour « obtenir un PDB » crée également un second pod doté de son propre
  disque vide (Lab 4) — un second Navidrome indépendant, et non un secours (standby).

#### Rétablir {#revert-7}

Rien à annuler.

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand le pod Navidrome est démarré, vivant et prêt
> (ce qui pilote également la vérification de santé de la Gateway), et ajouter une surveillance synthétique et basée sur les métriques.

**Vous allez :** définir les délais des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) ciblant
l'hôte `nip.io` · ajouter une politique d'alerte personnalisée · prouver quelles variables de sonde sont actives.
**Temps :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :**
l'élément `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes. Utilise l'endpoint GET /ping public et non authentifié (renvoie &#123;"status":"ok"}). Exemple : &#123; enabled = true, type = "HTTP", path = "/ping", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes. Navidrome expose /ping. Exemple : &#123; enabled = true, type = "HTTP", path = "/ping", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). Surveille la disponibilité du service. Exemple : &#123; enabled = true, path = "/ping", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | see `variables.tf` | Yes | Configuration de la sonde de démarrage (startup). Navidrome expose /ping une fois pleinement prêt à traiter les requêtes. Exemple : &#123; enabled = true, type = "HTTP", path = "/ping", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration de la sonde de vivacité (liveness). Utilise l'endpoint GET /ping public et sans authentification (renvoie &#123;"status":"ok"}). Exemple : &#123; enabled = true, type = "HTTP", path = "/ping", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Quelles variables de sonde sont actives, lues depuis le code :** `startup_probe` et `liveness_probe` sont
les variables propres de ce module et sont transmises via la configuration partagée ; le socle
construit à partir de celles-ci les sondes de démarrage, de vivacité **et de disponibilité (readiness)** du pod, et sa HealthCheckPolicy
— la vérification de santé de la Gateway — reprend `liveness_probe`. `startup_probe_config` et
`health_check_config` ne sont **pas lues** sur ce chemin, bien qu'elles soient transmises et que la description de `health_check_config` indique qu'il s'agit de la sonde de vivacité.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/ping"
  initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 8, failure_threshold = 15
}
liveness_probe = {
  enabled = true, type = "HTTP", path = "/ping"    # must return a literal 200 for the Gateway
  initial_delay_seconds = 30, timeout_seconds = 6, period_seconds = 20, failure_threshold = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/ping"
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

**Update**. Le modèle de pod change (`$POD` est remplacé), un test de disponibilité et une règle d'alerte sont
créés. ~5–8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get pod "$POD" -n "$NS" -o jsonpath='{.spec.containers[0].livenessProbe}{"\n"}{.spec.containers[0].readinessProbe}{"\n"}{.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: periodSeconds 20, failureThreshold 5; startup: periodSeconds 8, failureThreshold 15
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /ping

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Le câblage des sondes (probe), des politiques de vérification de santé (health-check-policy), des tests de disponibilité (uptime-check) et des alertes est vérifié sur App_GKE ; le fait que `/ping` renvoie un 200 littéral sur cette image provient de l'exécution de référence précédente (mesurée sur la variante Cloud Run, même image). Conservez les sondes sur `/ping` : `/` redirige vers le lecteur web, et une redirection fait échouer le test de santé de la Gateway.

#### Pour aller plus loin {#explore-further-8}

- Modifiez `health_check_config.path` en `/nope` et faites un apply : les sondes du pod et la
  HealthCheckPolicy ne changent pas — preuve que cette variable est ici inerte. Rétablissez-la.
- Cassez `liveness_probe` exprès (`path = "/nope"`) : l'application renvoie 404, kubelet redémarre le
  conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` montre que les redémarrages
  augmentent. Rétablissez rapidement.

#### Points de vigilance {#watch-out-for-8}

- Un chemin de sonde qui renvoie du 3xx ou du 204 satisfait kubelet mais fait échouer le test de santé de la Gateway, qui nécessite un 200 littéral. `/ping` renvoie 200 sur cette image ; conservez-le.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées
  sans erreur.
- Un `/ping` sain prouve que le serveur répond, et non que la base de données se trouve sur le disque — c'est l'objet de la vérification `df` de la tâche 2 et de la vérification de connexion du lab 7.

#### Rétablir {#revert-8}

```hcl
startup_probe       = { enabled = true, type = "HTTP", path = "/ping", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }
liveness_probe      = { enabled = true, type = "HTTP", path = "/ping", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }
uptime_check_config = { enabled = false, path = "/ping" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuels dans un ordre contrôlé, un CronJob planifié et un service connexe que Navidrome peut joindre via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'initialisation · ajouter un CronJob et l'exécuter à la demande · ajouter
un service associé `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Kubernetes pour les tâches d'initialisation. Navidrome ne requiert aucune initialisation par défaut ; ne fournissez des jobs que pour le chargement de données personnalisées ou des tâches de migration. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après le succès de ce job — les deux pods s'exécutent alors en concurrence. Mesuré : un job de base effectuant une pause de 45 s et son dépendant ont tous deux affiché active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'init s'y achèvent avant la création du Service. |
| `cron_jobs` | `[]` | Yes | Liste des CronJobs à déployer aux côtés de Navidrome (par exemple, pour des instantanés de collection ou des tâches de maintenance). |
| `additional_services` | `[]` | **No** | Liste de services Kubernetes supplémentaires à déployer aux côtés de Navidrome (par exemple, sidecars, services d'assistance). La suppression d'une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |

Ce module ne fournit **aucun** job d'initialisation propre, de sorte que tout ce que vous listez constitue l'ensemble complet
— il n'y a pas de `db-init` à redéfinir. Les Jobs et CronJobs ne peuvent pas monter le disque persistant de l'application : il est
`ReadWriteOnce` et déjà monté par `$POD`.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {
    name             = "lab-base"
    image            = "curlimages/curl:8.11.1"
    command          = ["sh", "-c"]
    args             = ["echo base start; sleep 45; echo base done"]
    execute_on_apply = true           # Terraform WAITS for it -> dependents start after it COMPLETES
    needs_db         = false          # there is no database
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
  args     = ["curl -s -o /dev/null -w 'app answered %{http_code}' http://<service>.<namespace>.svc.cluster.local/ping"]
}]
additional_services = [{
  name  = "nginx"                     # -> Service <SERVICE>-nginx, env NGINX_URL
  image = "nginx:alpine"
  port  = 80
}]
```

Insérez vos valeurs `$SERVICE` et `$NS` dans l'URL du CronJob : celui-ci vérifie alors l'application depuis l'intérieur
du cluster chaque nuit.

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour**. De nouveaux Jobs, un CronJob, un Deployment + Service pour `nginx`, et le remplacement de `$POD`
(qui intègre `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE
kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # app answered 200

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'echo $NGINX_URL'        # http://<SERVICE>-nginx:80
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'wget -qO- "$NGINX_URL" | head -c 60'
# <!DOCTYPE html>...
```

L'ordonnancement des jobs, les CronJobs et `additional_services` font partie du code du socle et ont été vérifiés sur App_GKE.

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son `args` pour que le Job soit
  recréé). Les deux Jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ;
  seul `execute_on_apply = true` indique à Terraform d'attendre leur **achèvement**.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les Jobs ne sont recréés que lorsque leur définition change ; un apply sans modification laisse les
  Jobs terminés tranquilles.
- Le paramètre `job_active_deadline_seconds` du socle est déclaré par ce module mais n'est pas transmis, si bien
  que le budget par défaut propre au socle s'applique.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`).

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

Le mode d'application des règles (enforcement mode) ne figure pas sur le formulaire de ce module : `binauthz_evaluation_mode` est déclaré dans
l'annexe mais n'est pas transmis, de sorte que la valeur par défaut du socle, `ALWAYS_ALLOW` (chaque image s'exécute),
s'applique.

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

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez à l'aide de `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez un commit (push) et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` nécessitent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une règle plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestataire de la règle, retours arrière compris. Vérifié sur App_GKE (relecture de Binary Authorization) ; les chemins GitHub et Cloud Deploy nécessitent une configuration externe et sont *réservés au code* pour ce module.
- Avec Cloud Deploy, chaque étape est une charge de travail distincte disposant de son propre disque ; chaque étape est donc un Navidrome distinct avec son propre mot de passe administrateur de premier démarrage.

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

> **Objectif :** Monter le partage NFS partagé du locataire à côté du disque persistant, et prouver que Navidrome ne l'utilise pas.

**Vous allez :** activer le NFS sur le chemin par défaut · lire les deux points de montage · confirmer que le partage reste vide pendant que l'application fonctionne · le désactiver à nouveau.
**Durée :** 20 min · **Coût :** nul (serveur NFS partagé) · **Prérequis / configuration externe :** le
serveur NFS `Services_GCP` en cours d'exécution.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le réplica GKE (pod) en tant que volume persistant partagé. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (ex. : '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

L'état de Navidrome réside sur le disque de chaque pod à l'emplacement `/data` (lab 7). Rien dans l'application n'écrit dans `nfs_mount_path` (son `/mnt/nfs` par défaut est un chemin que Navidrome n'utilise jamais), et le module désactive Redis. Par conséquent — contrairement aux applications où le serveur NFS fournit également Redis —, activer NFS ici n'apporte rien d'autre qu'un point de montage vide. Un `nfs_instance_name` vide découvre automatiquement le serveur NFS `Services_GCP` ; `nfs_instance_base_name` désigne une machine virtuelle que le socle ne créerait que dans un déploiement autonome.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs     = true
nfs_mount_path = "/mnt/nfs"       # the default; must differ from /data
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour**. Le modèle de pod change et `$POD` est remplacé. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod "$POD" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /data data, /mnt/nfs nfs-data-volume
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'df -h /data /mnt/nfs; ls -la /mnt/nfs'
```

Utilisez l'application pendant quelques minutes, puis listez à nouveau `/mnt/nfs` : il reste vide tandis que `/data` continue de changer. Le montage et la découverte NFS font partie du code du socle, vérifiés sur Odoo_GKE.

#### Points de vigilance {#watch-out-for-11}

- **Ne pointez jamais `nfs_mount_path` vers `/data`.** Le plan refuse deux volumes sur un même chemin ; et même disque désactivé, SQLite sur un système de fichiers réseau partagé présente le risque de verrouillage que le disque a précisément pour rôle d'éviter.
- `network_tags` (Lab 19) sont documentés comme requis pour le NFS ; ils sont calculés et non lus par
  le socle, ne vous y fiez donc pas.
- La médiathèque ne constitue **pas** non plus un cas d'usage adapté à NFS ici : un bucket en lecture seule à l'emplacement `/music` (lab 14) ne requiert ni serveur ni verrouillage.

#### Rétablir {#revert-11}

```hcl
enable_nfs     = false
nfs_mount_path = "/mnt/nfs"
```

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Fournir une médiathèque à Navidrome : provisionner un bucket, le monter en lecture seule sur `/music` à l'aide du pilote CSI GCS Fuse, et chiffrer les buckets du module avec une clé gérée par le client.

**Vous allez :** créer un bucket `music` · le monter sur `/music` · y copier des fichiers musicaux et les visualiser dans le pod · activer CMEK.
**Durée :** 30 min · **Coût :** faible (stockage bucket pour votre musique, une version de clé KMS) ·
**Prérequis / configuration externe :** quelques fichiers audio que vous êtes autorisé à copier.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **No** | Buckets Cloud Storage à créer en plus du bucket de stockage Navidrome. |
| `gcs_volumes` | `[]` | **No** | Montages de volumes GCS FUSE via le pilote CSI. Le bucket de stockage Navidrome est ajouté automatiquement ; utilisez ceci pour des volumes supplémentaires. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés (keyring) et une clé de chiffrement de stockage KMS CMEK. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK des images de conteneurs dans Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneurs sans tag d'Artifact Registry. (ex. : true) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage. Cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : définir 7 jours laisse la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. Définissez sur 0 pour désactiver. (ex. : 30) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage. Cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : définir 7 jours laisse la politique du dépôt à la valeur de 30 jours de Services_GCP. |

Fonctionnement du stockage sur ce module, lu dans le code : le bucket `storage` (`gcs-$SERVICE-storage`) est toujours créé, mais son montage GCS Fuse à l'emplacement `/data` est désactivé lorsque le disque persistant est actif. Par conséquent, sur la configuration de référence, le module ne fournit **aucun** montage GCS et une liste `gcs_volumes` ne mène à rien. L'affirmation de la description de `gcs_volumes` selon laquelle le bucket de stockage est « ajouté automatiquement » n'est pas exacte ici. Les entrées `storage_buckets` sont ajoutées à celles du module, mises en correspondance par `name_suffix`. `ND_MUSICFOLDER` correspond à `/music` et rien n'y est monté par défaut : c'est à vous de fournir la médiathèque. Un bucket en lecture seule y convient, car Navidrome lit uniquement les fichiers musicaux dans leur intégralité — le modèle d'accès que GCS Fuse gère efficacement, contrairement à la base de données.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
storage_buckets = [{
  name_suffix = "music"                # -> gs://gcs-<SERVICE>-music
}]
gcs_volumes = [{
  name       = "music"                 # matches name_suffix, so bucket_name is derived
  mount_path = "/music"                # ND_MUSICFOLDER; never /data
  readonly   = true                    # Navidrome only reads the library
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

Un montage en lecture seule ne nécessite aucune option de montage `uid`/`gid` : le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour un processus non root, mais rien n'écrit ici.

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne résistent pas aux mises à jour). Un bucket et éventuellement une clé KMS sont créés, et `$POD` est remplacé par le sidecar Fuse. Environ 8 minutes.
Copiez ensuite un peu de musique :

```bash
gcloud storage cp ./my-album/*.mp3 "gs://gcs-$SERVICE-music/Artist/Album/"
```

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-music" \
  --format="yaml(default_kms_key,iamConfiguration.publicAccessPrevention)"
kubectl get pod "$POD" -n "$NS" -o jsonpath='{.spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'grep " /music " /proc/mounts; ls -R /music | head'
```

Lancez ensuite un scan de bibliothèque dans l'interface web de Navidrome (ou attendez son scan planifié) et l'album apparaît. Le streaming musical ne faisait **pas** partie de l'exécution de référence — aucune bibliothèque n'a été montrée —, cette étape n'est donc pas testée sur ce module. Les montages GCS Fuse, la dérivation du nom de bucket et le CMEK sont du code du module Foundation, vérifié sur App_GKE.

#### Pour aller plus loin {#explore-further-11}

- Une bibliothèque que vous conservez déjà dans un autre bucket peut être montée à la place : définissez `bucket_name` sur ce bucket et accordez au compte de service de la charge de travail un accès en lecture à celui-ci.
- Vos entrées `gcs_volumes` sont ajoutées aux propres montages GCS du module (aucun sur la référence). Leurs `mount_options` sont respectées, et un `mount_options` omis prend `implicit-dirs` plus 60 s de caches de type/stat issus du type de la variable.

#### Points de vigilance {#watch-out-for-12}

- **Ne montez jamais un bucket au niveau ou en dessous de `/data`** — le plan refuse un chemin GCS égal au chemin du PVC, et SQLite doit rester sur le disque.
- `storage_buckets` **ne** tolère **pas** les mises à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une
  entrée supprime le bucket **avec son contenu**.
- La suppression de l'entrée `music` de `storage_buckets` supprime le bucket et votre musique — conservez votre unique copie ailleurs.
- Les paramètres de conservation du registre et `enable_artifact_registry_cmek` ne modifient en rien un
  socle Services_GCP, dont le registre partagé possède sa propre règle.

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-music and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** Confirmer que le module désactive Redis pour Navidrome, et que le seul paramètre Redis laissé sur le formulaire ne modifie rien.

**Vous allez :** lire l'environnement du pod à la recherche de variables Redis · définir `redis_auth` et constater que
rien ne change.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `redis_auth` | `""` | Oui | Mot de passe d'authentification Redis. Non applicable à Navidrome. Transmis au module socle pour des raisons de compatibilité. Définir une valeur MODIFIE également ce que le socle injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

Lu dans le code : l'élément `main.tf` de ce module définit en dur `enable_redis = false` pour le socle, et le socle injecte `REDIS_HOST`, `REDIS_PORT`, `REDIS_URL` ou `REDIS_AUTH` uniquement lorsque `enable_redis` est vrai. Ainsi, `redis_auth` est transmis mais n'a aucun effet, et `enable_redis`, `redis_host` et `redis_port` dans l'Annexe sont inactifs. Navidrome n'utilise pas Redis.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
redis_auth = "lab-redis-password"
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep REDIS || echo "no REDIS_* variables"
kubectl get secret -n "$NS" -o name | xargs -I{} kubectl get {} -n "$NS" -o jsonpath='{.data}' 2>/dev/null | grep -c REDIS_AUTH
```

Attendu : `no REDIS_* variables`, et aucun `REDIS_AUTH` dans aucun Secret. Il s'agit uniquement du *code* sur ce
module — vérifiez-le dans le code plutôt que de vous fier à cette phrase.

#### Rétablir {#revert-13}

```hcl
redis_auth = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** Confirmer depuis le pod en cours d'exécution que Navidrome ne possède pas de base de données Cloud SQL, et identifier les paramètres de base de données qui n'ont aucun effet.

**Ce que vous allez faire :** lire les conteneurs et l'environnement du pod · définir un alias de base de données et voir ce
qui apparaît.
**Temps :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — Navidrome n'a pas de base de données SQL. Transmis au socle pour des raisons de compatibilité. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc pas de retour arrière possible. Toute connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `enable_mysql_plugins` | `false` | Oui | Activer les plugins MySQL. Non référencé — Navidrome n'a pas de base de données SQL. (par ex., false) |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. Non référencé — Navidrome n'a pas de base de données SQL. |
| `enable_auto_password_rotation` | `false` | Oui | Activer la rotation automatisée du mot de passe de la base de données. Non applicable — Navidrome n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après un événement de rotation du mot de passe de la base de données. Non applicable — Navidrome n'a pas de base de données SQL. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour exposer le mot de passe de la base de données. Non applicable — Navidrome n'a pas de base de données SQL. |
| `db_name` | `"navidromedb"` | Oui | Non référencé — Navidrome n'a pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"navidromeuser"` | Oui | Non référencé — Navidrome n'a pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

Lu dans le code : la configuration partagée fixe le moteur de base de données à `NONE`, ce qui est utilisé par le socle pour rechercher une instance Cloud SQL ; avec `NONE`, il n'en trouve aucune, donc aucune base de données, aucun utilisateur, aucun secret de mot de passe, aucun sidecar proxy ni aucun job de rotation n'est créé. `db_name` et `db_user` sont transmis en tant que `application_database_name`/`_user` du socle, qui ne nomment jamais rien, même sur une application s'appuyant sur une base de données. Les alias `db_*_env_var_name` sont transmis et copieraient les valeurs de connexion à la base de données dans des noms de variables supplémentaires — dont il n'y en a aucun ici. La propre base de données de Navidrome est le fichier SQLite `/data/navidrome.db` sur le disque persistant.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
db_host_env_var_name = "LAB_DB_HOST"
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get pod "$POD" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # only $APP (no cloud-sql-proxy)
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'echo "DB_HOST=[$DB_HOST] LAB_DB_HOST=[$LAB_DB_HOST]"'
gcloud secrets list --project="$PROJECT" --filter="name~navidrome" --format="value(name)"   # only the admin-password secret
```

Attendu : un seul conteneur d'application, des variables de base de données vides et aucun secret de base de données — le seul secret listé est le mot de passe administrateur généré (tâche 2), et non des identifiants de base de données.
Vérifié sur Homepage_GKE (exécution représentative du 18/11/2026) pour le chemin sans base de données.

#### Points de vigilance {#watch-out-for-13}

- `enable_auto_password_rotation` et `database_password_length` n'ont aucun mot de passe sur lequel agir.
  Contrairement à la variante Cloud Run, ce module ne transmet pas `database_type`, de sorte que
  les gardes au moment du plan du socle qui refusent les fonctionnalités de base de données sur une application `NONE` ne se déclenchent pas ici
  (Labs 17–18). Laissez le commutateur de rotation désactivé.

#### Rétablir {#revert-14}

```hcl
db_host_env_var_name = ""
```

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Visualiser la sauvegarde de fichiers planifiée exécutée par le socle pour Navidrome à la place d'une sauvegarde de base de données, et diffuser vous-même une archive du disque persistant de l'application dans le bucket de sauvegarde.

**Vous allez :** trouver le CronJob `files-export` · définir la durée de conservation de ses archives · diffuser une archive de `/data` dans le bucket de sauvegarde et la relire.
**Temps :** 25 min · **Coût :** faible (stockage dans le bucket de sauvegarde) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Planification Cron pour les sauvegardes automatisées (par ex. '0 2 * * *' pour une exécution quotidienne à 2 h). Laissez vide pour désactiver. |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex. 7) |
| `enable_backup_import` | `false` | **No** | Activer l'importation automatique d'une sauvegarde lors du déploiement. (par ex. false) |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"tar"` | Yes | Format du fichier de sauvegarde. (par ex. 'tar') |
| `backup_uri` | `""` | **No** | Inutilisé. L'importation lit `backup_file`, un nom de fichier présent dans le bucket des sauvegardes. |

Ce que cela fait ici, d'après le code :

- Navidrome ne possède pas de base de données Cloud SQL, le socle ne crée donc aucun CronJob `db-export`. À la place, il crée le CronJob `$SERVICE-files-export`, sur `backup_schedule`. Chaque exécution prend un instantané (snapshot) du disque sous-jacent de `/data` (`data-$SERVICE-0`) pendant que Navidrome tourne, en crée un disque temporaire et lance le job `$SERVICE-files-archive` qui lit ce disque en lecture seule ; le job, le disque temporaire et l'instantané sont ensuite supprimés. Le résultat est `backups/backup-<time>.tar.gz` dans `gcs-$SERVICE-backups` : chaque fichier du disque tel qu'il était à ce moment-là (`nfs_files/`) et, pour chaque base de données SQLite, une copie ouverte et vérifiée (`sqlite_copies/`). Les buckets du site sont copiés dans le même bucket (`files/storage/`).
- `backup_retention_days` est appliqué par ce job, et non par une règle de cycle de vie de bucket : une fois qu'une nouvelle archive est complète, il supprime ses archives dans `backups/` qui datent de plus de ce nombre de jours et conserve toujours les trois plus récentes. La copie des buckets dans `files/` n'est jamais purgée.
- `enable_backup_import = true` restaure une telle archive dans un **nouveau** site : déployez le nouveau site avec `deploy_application = false`, copiez l'archive (et le dossier `files/`) dans son bucket de sauvegardes, puis effectuez un nouvel apply avec `deploy_application = true`, `enable_backup_import = true` et `backup_file = "backups/backup-<time>.tar.gz"`. Le pod reçoit alors une première étape `files-import` qui s'exécute avant le démarrage de Navidrome, n'écrase jamais de fichiers par décompression et fait son travail une seule fois. Ne l'activez pas pour un site en cours d'utilisation : l'étape s'arrête avec une erreur sur un disque qui contient déjà des fichiers, et le pod ne démarre pas. Elle lit uniquement depuis le bucket de sauvegardes (`backup_source = "gcs"`) ; `backup_format` n'est pas lu par celle-ci, et `backup_uri` est déclaré dans le formulaire de ce module mais n'est jamais transmis au socle.

*Extrait du code du socle (le [guide App_GKE](../modules/App_GKE.md), groupe 17, le décrit) ; non exécuté sur Navidrome.*

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update**. Le paramètre de rétention du job de sauvegarde est mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjob -n "$NS"                                                        # $SERVICE-files-export (no …-db-export)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Back up the app's data: stream a tar of /data from the pod into the backup bucket
kubectl exec -n "$NS" "$POD" -c "$APP" -- tar czf - -C /data . \
  | gcloud storage cp - "gs://gcs-$SERVICE-backups/navidrome-$(date -u +%Y%m%d-%H%M).tgz"
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

#### Pour aller plus loin {#explore-further-12}

- Restaurez en injectant le flux dans un pod au repos, puis remplacez le pod pour que l'application relise ses fichiers. Testez d'abord sur un déploiement jetable :

  ```bash
  gcloud storage cat "gs://gcs-$SERVICE-backups/<archive>.tgz" \
    | kubectl exec -i -n "$NS" "$POD" -c "$APP" -- tar xzf - -C /data
  kubectl delete pod "$POD" -n "$NS"
  ```

#### Points de vigilance {#watch-out-for-14}

- Un fichier tar de `navidrome.db` pris pendant que Navidrome écrit peut être incohérent ; prenez-le lorsqu'aucune analyse de bibliothèque n'est en cours et que personne n'utilise le lecteur.
- L'archive contient uniquement la base de données, le cache et les illustrations d'albums, et non votre musique, qui se trouve dans son propre bucket (lab 14).
- Le bucket de sauvegarde est supprimé avec le déploiement (`force_destroy`). Copiez les archives que vous souhaitez conserver ailleurs.

#### Rétablir {#revert-15}

```hcl
backup_retention_days = 7
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** Découvrir l'effet de l'activation des scripts SQL personnalisés sur une application dépourvue de base de données à laquelle les appliquer.

**Vous allez :** préparer un bucket · activer les scripts · vérifier ce qui a été créé ou non.
**Temps :** 10 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Active l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. Non applicable à Navidrome (pas de base de données SQL). (ex. : false) |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket GCS contenant les scripts SQL personnalisés. Non applicable à Navidrome. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin dans le bucket GCS pour les scripts SQL. Non applicable à Navidrome. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. Non applicable à Navidrome. (ex. : false) |

#### Étape 1 — Configurer {#step-1--configure-16}

```bash
export SQL_BUCKET="<your-bucket>"            # globally unique, e.g. $PROJECT-lab-sql
gcloud storage buckets create "gs://$SQL_BUCKET" --project="$PROJECT" --location="$REGION" --uniform-bucket-level-access
```

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<your-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Update**. Sur la variante Cloud Run, cela est refusé au plan ; ici ne l'est pas, car ce module ne transmet pas `database_type` à la protection du socle (Lab 17). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
kubectl get jobs -n "$NS" | grep custom-sql || echo "no custom SQL job"
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)"
```

Attendu, lu dans le code : pas de Job custom-SQL, car il nécessite une instance Cloud SQL découverte ; mais l'autorisation de lecture sur votre bucket pour le compte de service de la charge de travail **est** créée, car cette autorisation n'est pas subordonnée à une base de données. *Code uniquement* sur ce module — la relecture constitue la preuve. Le job lui-même est vérifié sur App_GKE, qui possède une base de données.

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Exposer l'application en HTTPS via l'équilibreur de charge global Gateway API — avec un certificat `nip.io` zéro configuration ou votre propre domaine — et contrôler son IP statique.

**Vous allez :** activer la Gateway avec `enable_custom_domain = true` et sans domaine · observer le certificat géré devenir ACTIVE et consulter `https://<a-b-c-d>.nip.io` · voir la sonde de santé de la Gateway refléter votre sonde de vivacité · comprendre l'effet du renommage de l'IP statique.
**Temps :** 40 min (l'émission du certificat représente l'essentiel) · **Coût :** un équilibreur de charge d'application externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds GKE. Le tag 'nfsserver' est requis lorsque enable_nfs est à true. (ex. : ['allow-ingress', 'nfsserver']) Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Activer la configuration d'un domaine personnalisé via Kubernetes Gateway API avec des certificats SSL. (ex. : false) |
| `application_domains` | `[]` | **No** | Liste de domaines personnalisés pour l'application (ex. : ['navidrome.example.com']). |
| `reserve_static_ip` | `true` | Oui | Réserver une IP externe statique. Recommandé pour la production. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour une génération automatique. |
| `gateway_backend_stage` | `"dev"` | Oui | Étape Cloud Deploy dont le Service est ciblé par le HTTPRoute de la Gateway. Uniquement pertinent lorsque enable_cloud_deploy est à true. (ex. : 'dev') |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**Ce sont les valeurs par défaut de Navidrome : la base tourne déjà derrière la Gateway** (tâche 1, étape 4), les appliquer ne change donc rien. Utilisez ce lab pour inspecter la Gateway, puis déplacez-la vers votre propre domaine (`application_domains = ["music.example.com"]`, et après l'apply, un enregistrement `A` pointant vers l'IP de la Gateway) ou, dans la section *Explore further*, désactivez-la.

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update** (attention : `enable_custom_domain` n'est pas sécurisé pour les mises à jour). Attendez-vous à une IP globale `$SERVICE-gateway-ip`, une Gateway `$PREFIX-gateway`, un HTTPRoute `$PREFIX-route`, un `HealthCheckPolicy`, un `GCPBackendPolicy`, et des objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. L'adresse `$SERVICE-lb-ip` régionale est **libérée** (la Gateway possède désormais l'adresse stable). ~10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /ping

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/ping" # 200
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL $DOMAIN'   # https://<a-b-c-d>.nip.io <a-b-c-d>.nip.io
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et l'obtention du certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette fenêtre. La Gateway, le certificat et HealthCheckPolicy proviennent du code du socle, vérifié sur App_GKE.

#### Pour aller plus loin {#explore-further-13}

- **Confirmer l'absence de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé comme `ClusterIP`, de sorte que rien n'atteint les pods contournant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne sont pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Désactivez la Gateway** avec `enable_custom_domain = false` : le Service devient un vrai `LoadBalancer` avec sa propre IP et `GKE_SERVICE_URL` suit la nouvelle adresse au prochain démarrage du pod.
- Avec la Gateway active, ajoutez `uptime_check_config = { enabled = true, path = "/ping" }` (lab 10) : le test de disponibilité sonde `https://<a-b-c-d>.nip.io`.
- **Renommage d'IP statique (non sûr pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` ne montre aucun nouveau tag) : la valeur est calculée et n'est jamais lue.

#### Points de vigilance {#watch-out-for-15}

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

Il s'agit de la référence (baseline). Si vous avez désactivé la Gateway, la réactiver crée une nouvelle IP globale, un hôte `nip.io` et un certificat : réexécutez la tâche 1, étape 4 pour actualiser `HOST` et `URL`. Supprimez tout enregistrement DNS que vous avez créé.

---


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

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion, vous voyez la page de connexion de Navidrome. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé IAP. Vérifié sur App_GKE (l'IAP sur le backend de la Gateway fait partie du code du socle).

L'IAP s'applique à **toutes** les requêtes, y compris l'API Subsonic appelée par les clients musicaux mobiles et de bureau : ces clients ne peuvent pas finaliser une connexion Google, de sorte qu'avec l'IAP activé, seul le lecteur Web fonctionne. Utilisez l'IAP pour une équipe interne utilisant exclusivement le navigateur.

#### Pour aller plus loin {#explore-further-14}

- Essayez `enable_cdn = true` avec l'IAP activée : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés ensemble.)

#### Points de vigilance {#watch-out-for-16}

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

**Update** (avertissement : `enable_cloud_armor` ne supporte pas les mises à jour). Si la Gateway n'était pas déjà active (Lab 19 annulé), elle est créée maintenant avec un certificat `nip.io`, et l'IP du LB régional est libérée. ~10 minutes, plus le temps d'obtention du certificat.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

La référence (baseline) comporte déjà la Gateway, l'activation de Cloud Armor se contente donc d'associer la règle ; l'adresse ne change pas. Vérifié sur App_GKE (les règles WAF et l'association au backend font partie du code du module socle).

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-15}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"; done | sort | uniq -c`) — dès que la règle basée sur le taux se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-17}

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

La règle est dissociée et supprimée. La Gateway reste, car `enable_custom_domain = true` constitue la référence (baseline).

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

gcloud storage cat "gs://gcs-$SERVICE-backups/" >/dev/null 2>&1; gcloud storage ls "gs://gcs-$SERVICE-backups/" >/dev/null   # generate a data read
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

La configuration d'audit fait partie du code du module socle, vérifiée sur App_GKE. Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-16}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-18}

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
   kubectl get sts,pods,hpa,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Mettez à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** (Mettre à jour) sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, la mise à l'échelle est donc une modification de configuration et non une `kubectl scale` manuelle (une modification manuelle est écrasée par le HPA ou le prochain apply). Pour cette application, maintenez les deux à 1 (Lab 4). Le HPA ne descend jamais en deçà d'un réplica, `min_instance_count = 0` ne met donc pas l'application en veilleuse ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** (Mettre à jour) sur la page des détails du déploiement ; une nouvelle image est buildée et `$POD` est remplacé (un seul réplica, attendez-vous donc à une courte interruption). Sauvegardez d'abord le disque (Lab 17).

4. **Redémarrez les pods** pour prendre en compte les secrets renouvelés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~navidrome"     # the admin-password secret
   kubectl get jobs,cronjobs -n "$NS"                       # the jobs you added (Lab 11) and the files-export CronJob
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Inspectez les données de l'application** sur le disque persistant :

   ```bash
   kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'df -h /data; ls -la /data'
   ```

   Il n'y a pas de base de données Cloud SQL à inspecter pour cette application.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$POD" -c "$APP" --tail=50           # Navidrome's own log
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="navidrome"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

   Pour obtenir plus de détails de la part de Navidrome lui-même, configurez `ND_LOGLEVEL = "debug"` dans `environment_variables` (lab 5). L'endroit où réside réellement la base de données est indiqué par `df -h /data` (tâche 3), et non par les journaux.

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
- **Votre propre mot de passe cesse de fonctionner, seul le mot de passe généré permet de se connecter, et les playlists ont disparu :** la base de données a été recréée sur un répertoire vide — `stateful_pvc_mount_path` a changé, ou la revendication (claim) a été supprimée. Vérifiez `grep " /data " /proc/mounts` (lab 7).
- **La bibliothèque est vide :** rien n'est monté sur `/music` par défaut (lab 14). Une fois un bucket monté, lancez une analyse depuis l'interface Web et vérifiez les journaux du pod pour détecter d'éventuelles erreurs d'analyse.
- **Échec du job d'initialisation ou exécution manquée :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Le module n'en ajoute aucun, donc tout job est un job que vous avez ajouté (Lab 11). Un job qui atteint la date limite signale `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de l'ignorer silencieusement.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; les tailles de quota sont fixes sur ce module, désactivez donc le quota), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota CPU du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota `SSD_TOTAL_GB` régional est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **La Gateway renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la Gateway nécessite un `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas instructif ; fiez-vous à la réponse HTTP passant par l'équilibreur de charge.
- **Un paramètre "appliqué" mais rien n'a changé :** vérifiez la section *Watch out for* (Attention à) du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (uniquement à la création), `network_tags`, `db_name`/`db_user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle), `health_check_config`/`startup_probe_config`, `redis_auth`, les tailles `quota_*` et les autres variables de l'annexe déclarées mais non transmises, ainsi que les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur "Missing Resource Identity After Update" :** un bug du fournisseur. Relancez **Update** sans modification ; lors des tests, la deuxième exécution a fonctionné dans les deux cas.
- **La construction ou la mise en miroir de l'image a échoué :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / d'autorisation provenant de l'application :** le pod s'exécute en tant que compte de service Kubernetes (SA) lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module le fait pour les secrets que vous listez dans le Lab 5 — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete** [Supprimer]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD oublie ainsi le déploiement). Cela supprime tout ce que le module a créé : la charge de travail (workload) Kubernetes
et l'espace de noms, les buckets GCS (`storage`, `backups` et tous ceux que vous avez ajoutés), les jobs Kubernetes que
vous avez ajoutés, la Gateway et les IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources appartenant
à **Services_GCP** (le VPC, le cluster GKE, le serveur NFS, le registre) sont gérées séparément et ne
sont pas supprimées ici. **Effectuez d'abord une sauvegarde `/data` (Lab 17) et copiez l'archive hors du bucket de sauvegarde**,
qui est également supprimé.

**Ce que laissent les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Tâche 1 / Lab 7 | Le claim `data-$SERVICE-0` et son disque — les données de l'application | Supprimé avec l'espace de noms ; confirmez avec `gcloud compute disks list --filter="name~pvc"` après la suppression |
| Lab 11 | Job manuel `lab-cron-manual` | Supprimé avec l'espace de noms ; supprimez plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket étagé | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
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

### Notes spécifiques à Navidrome pour les Tâches 3 à 6 {#navidrome-specific-notes-for-tasks-36}

- **Mise à niveau de Navidrome.** Définissez `application_version` sur un tag amont exact tel que `0.54.5`
  (Lab 3) ; le nouveau pod ouvre la même base de données sur le disque et la migre. Diffusez d'abord une sauvegarde en streaming
  (Lab 17) — un changement de schéma ne peut pas être annulé par un retour arrière (rollback) de l'image.
- **Mot de passe administrateur.** Le secret dans Secret Manager est uniquement le mot de passe de **premier démarrage** (**first-boot**). Une fois que
  vous le modifiez dans Navidrome, le secret ne correspond plus et rien ne le réapplique tant que la base de données contient des utilisateurs.
- **Musique.** Votre bibliothèque se trouve dans son propre bucket (Lab 14) ; la suppression du déploiement supprime les buckets
  énumérés dans `storage_buckets`. Conservez la copie maître ailleurs.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | La description du module. (par exemple, « Navidrome GKE : Déployer le serveur de musique Navidrome sur GKE Autopilot. ») |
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
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image_source` | `"custom"` | Yes | Détermine la source de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement une URI d'image existante, ou 'custom' pour builder l'image à partir du code source. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image` | `""` | Yes | URI de l'image. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_port` | `4533` | Oui | Port TCP sur lequel écoute le conteneur Navidrome. Pour Navidrome, il s'agit toujours de 4533 (défini via Navidrome_Common) ; cette variable n'est pas transmise à App_GKE et n'a aucun effet. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire pour le conteneur Navidrome. Lorsqu'il est défini, remplace cpu_limit et memory_limit. Exemple : &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du service Kubernetes. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration du build. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage du socket Cloud SQL Auth Proxy. Non référencé — Navidrome n'a pas de base de données Cloud SQL. |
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
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Non référencé — Navidrome n'a pas de base de données SQL ; database_type est défini sur NONE par Navidrome_Common. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante. Non référencé — Navidrome n'a pas de base de données SQL. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline). Non référencé — Navidrome n'a pas de base de données SQL. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré (inline). Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `application_database_name` | `"navidromedb"` | Oui | Nom de la base de données pour Cloud SQL. Non référencé — Navidrome n'a pas de base de données SQL. REMARQUE : cette valeur ne donne PAS son nom à la base de données. Les deux modules socles (Foundations) dérivent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"navidromeuser"` | Oui | Utilisateur de base de données pour Cloud SQL. Non référencé — Navidrome n'a pas de base de données SQL. REMARQUE : cette valeur ne donne PAS son nom à l'utilisateur de la base de données. Les deux modules socles (Foundations) dérivent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `enable_postgres_extensions` | `false` | Oui | Activer les extensions PostgreSQL. Non référencé — Navidrome n'a pas de base de données SQL. |
| `postgres_extensions` | `[]` | Oui | Extensions PostgreSQL à installer. Non référencé — Navidrome n'a pas de base de données SQL. |
| `enable_topology_spread` | `false` | Oui | Ajoute des Kubernetes TopologySpreadConstraints. Non référencé — la définition de cette variable n'a aucun effet. |
| `topology_spread_strict` | `false` | Oui | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition de topologie. Non référencé — la définition de cette variable n'a aucun effet. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire des scripts d'initialisation. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Modifier cette valeur ne change rien ; elle est conservée pour que les configurations existantes puissent toujours être analysées. |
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
| Lab 3 — Identité de l'application (Application Identity) | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprendre quels champs d'identité — y compris le mot de passe généré — n'ont d'importance qu'au premier démarrage |
| Lab 4 — Runtime & Scaling | Dimensionnez le pod, découvrez quels paramètres d'exécution prennent effet uniquement lors de la création et comprenez pourquoi cette application reste à un seul réplica |
| Lab 5 — Variables d'environnement et secrets | Injectez une configuration en clair et des secrets Secret Manager dans le pod, et observez les valeurs ayant l'apparence d'identifiants être automatiquement déplacées vers un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Configurez le Service, le délai de grâce et le déploiement du StatefulSet, et verrouillez l'espace de noms avec une NetworkPolicy sans casser l'application |
| Lab 7 — StatefulSet / PVC | Inspecter le StatefulSet et son disque persistant, et **prouver** que la base de données de Navidrome survit au remplacement d'un pod |
| Lab 8 — Resource Quota | Plafonnez la consommation de l'espace de noms avec une ResourceQuota et observez quelles valeurs de quota ce module applique réellement |
| Lab 9 — Reliability | Comprenez pourquoi une application stateful à réplica unique n'a pas de PodDisruptionBudget et ce qu'un second réplica ferait réellement |
| Lab 10 — Observabilité (Observability) | Ajuster les sondes de démarrage / de vivacité / de disponibilité (readiness) `/ping` (qui pilotent également le test de santé de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — Stockage NFS (NFS Storage) | Monter le partage NFS partagé à côté du disque persistant, et prouver que Navidrome n'y écrit jamais |
| Lab 14 — Cloud Storage | Provisionner un bucket et le monter en lecture seule sur `/music` comme bibliothèque de Navidrome, et le chiffrer avec CMEK |
| Lab 15 — Redis Cache | Confirmez que le module désactive Redis pour cette application et que la modification des paramètres Redis restants n'a aucun effet |
| Lab 16 — Backend de base de données (Database Backend) | Confirmer à partir du pod en cours d'exécution que Navidrome n'a pas de base de données Cloud SQL, et voir quels paramètres de base de données n'atteignent rien |
| Lab 17 — Sauvegarde et maintenance (Backup & Maintenance) | Consulter la sauvegarde planifiée des fichiers qui s'exécute à la place d'un export de base de données, et diffuser vous-même une archive du disque persistant de Navidrome dans le bucket de sauvegarde |
| Lab 18 — Custom SQL Scripts | Observez l'effet de l'activation de scripts SQL personnalisés lorsqu'il n'y a pas de base de données sur laquelle les exécuter |
| Lab 19 — Access & Networking | Inspectez la Gateway, le certificat HTTPS `nip.io` et l'adresse IP statique déjà utilisés par la baseline, puis déplacez-la vers votre propre domaine ou désactivez-la |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google en amont de l'application avec IAP |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
