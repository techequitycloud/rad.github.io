---
title: "Rocket.Chat sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Rocket.Chat sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/RocketChat_GKE.md @ ce7fdd13 sha256:954a1222a749 -->

# RocketChat sur GKE Autopilot — Guide de lab {#rocketchat-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/RocketChat_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (tâches 1 à 2) environ 45 à 60 minutes, dont une grande partie passée à attendre le build de l'image, le premier démarrage et le certificat `nip.io` ; chaque lab de fonctionnalité prend 5 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 7 à 8 heures.

Rocket.Chat est une plateforme de communication d'équipe open-source : canaux, messages directs, fils de discussion, appels vocaux et vidéo, et conversations client omnichannel, extensible via un framework d'applications. Le module **Rocket.Chat on GKE Autopilot** l'exécute sous forme de **StatefulSet** à réplica unique sur le cluster GKE Autopilot partagé, servant l'application web et l'API REST sur le port **3000**, derrière un équilibreur de charge Gateway API doté par défaut d'un certificat géré par Google `nip.io`. Rocket.Chat nécessite MongoDB ; ce module ne provisionne **ni Cloud SQL, ni Redis, ni NFS**. À la place, l'image personnalisée — construite `FROM rocketchat/rocket.chat:<version>` (`latest` correspond à `6.12.1`) avec MongoDB 6.0 et `mongosh` ajoutés — exécute un **replica set MongoDB à nœud unique intégré** (`rs0`) dans le même conteneur. Son point d'entrée démarre `mongod` sur `127.0.0.1` avec ses données dans **`/data/db`**, initialise le replica set une seule fois, attend que le nœud devienne PRIMARY, pointe `MONGO_URL` et `MONGO_OPLOG_URL` vers celui-ci, définit `ROOT_URL` à partir de l'URL de service de la plateforme, puis démarre Rocket.Chat.

`/data/db` est un disque persistant de 20 GiB (PVC) sur la classe `standard-rwo` (SSD) — un véritable périphérique bloc. C'est la seule raison pour laquelle cette application est réservée à GKE : le moteur de stockage WiredTiger de MongoDB a besoin d'un véritable verrouillage de fichiers, et sur les volumes GCS FUSE de Cloud Run, la base de données intégrée a été corrompue, ce qui a entraîné le retrait de la variante Cloud Run. C'est un wrapper léger : les éléments spécifiques à Rocket.Chat (le Dockerfile et le point d'entrée, `MONGO_DBPATH`, le premier administrateur, les sondes `/api/info`, un seau (bucket) `storage` et une clé facultative) proviennent de la configuration d'application Rocket.Chat partagée, et tout le reste — réseau, secrets, jobs, sécurité et surveillance — provient du socle App_GKE.

Ce lab concerne l'exploitation du **module GKE et de la plateforme Google Cloud**, et non les fonctionnalités de messagerie de Rocket.Chat. C'est plusieurs labs en un : tout le monde déploie et vérifie une ligne de base, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1 à 2).** Déployez une ligne de base avec les valeurs par défaut, accédez à Rocket.Chat en HTTPS, connectez-vous en tant qu'administrateur et prouvez que le MongoDB intégré réside sur le disque persistant. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Plusieurs groupes n'existent que pour les applications adossées à Cloud SQL ou Redis ; sur Rocket.Chat, ces labs démontrent pourquoi leurs paramètres n'ont aucun effet. Après la ligne de base, les labs sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Rocket.Chat avec les valeurs par défaut, se connecter en tant qu'administrateur via HTTPS et trouver chaque ressource créée | 45 à 60 min | Ligne de base | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Fixer la version de Rocket.Chat, renommer ce que voient les opérateurs et comprendre pourquoi `enable_api_key` n'a aucun effet sur Rocket.Chat | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le pod Rocket.Chat unique, comprendre pourquoi il doit rester un réplica unique, choisir entre VPA et HPA, et redimensionner le pod en cours d'exécution | 30 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer la conversion automatique des valeurs ressemblant à des identifiants en Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement et la période de grâce, puis restreindre l'espace de noms avec une NetworkPolicy sans interrompre le trafic | 30 min | Non | Le service mesh nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Inspecter le disque persistant sur lequel le MongoDB intégré s'exécute déjà, **prouver** la persistance avec une opération écriture-redémarrage-lecture, et apprendre pourquoi le PVC ne doit jamais être désactivé | 35 min | Oui (un disque de 10 GiB par pod) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec une ResourceQuota dimensionnée pour que les mises à jour progressives (rolling updates) fonctionnent toujours | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible pendant les mises à niveau des nœuds avec un PodDisruptionBudget et répartir les réplicas entre les zones | 20 min | Oui (un deuxième pod) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Lire les sondes `/api/info` de Rocket.Chat, comprendre pourquoi le budget de démarrage est long, et ajouter un test de disponibilité (uptime check) et une alerte personnalisée | 25 min | Petit (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Activer le montage NFS partagé (Rocket.Chat ne l'utilise pas) et apprendre pourquoi MongoDB ne doit jamais y être déplacé | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un seau (bucket), le monter dans le pod avec GCS Fuse, y écrire depuis le conteneur Rocket.Chat (root) et le chiffrer avec CMEK | 30 min | Petit (seau, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Constater que ce groupe n'a aucun effet : le module n'injecte jamais Redis | 5 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Comprendre le MongoDB intégré de Rocket.Chat et pourquoi chaque paramètre Cloud SQL de ce groupe est inerte | 10 min | Non | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Découvrir comment le disque est sauvegardé sans base de données, et ajouter un instantané de disque ou `mongodump` de votre choix | 20 min | Petit (instantané de disque) | Aucun |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Comprendre pourquoi les scripts SQL personnalisés ne peuvent pas s'exécuter sur Rocket.Chat | 5 min | Non | Aucun |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter l'équilibreur de charge Gateway API derrière lequel Rocket.Chat s'exécute déjà, le déplacer vers votre propre domaine et contrôler son IP statique | 30 min | Oui (équilibreur de charge global + IP, déjà dans la ligne de base) | Propre domaine facultatif (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de Rocket.Chat avec IAP, et voir l'impact sur ses applications mobiles et de bureau | 30 min | Petit | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Rocket.Chat depuis la plateforme RAD, y accéder en HTTPS, vous connecter en tant que premier administrateur et localiser chaque ressource que le module provisionne dans le cluster et le projet.
- Prouver que le MongoDB intégré conserve ses données sur un véritable disque bloc lors des remplacements de pods.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours, et prouver que chaque modification a priseffet en relisant l'objet Kubernetes, le job, le bucket ou la stratégie déployés.
- Reconnaître les paramètres affichés par ce module mais non utilisés, y compris tous les paramètres Cloud SQL et Redis.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- **Project Owner** (ou équivalent) IAM sur le projet, afin de pouvoir lire le cluster, Secret Manager et Monitoring. `kubectl` a besoin au minimum de **Kubernetes Engine Developer**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="rocketchat"         # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # StatefulSet / Service / bucket prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy)
export WL="sts/$SERVICE"                   # the baseline is a StatefulSet; its pod is $SERVICE-0
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

`NS`, `SERVICE` et `PREFIX` sont vides tant que le premier déploiement n'est pas terminé ; relancez le bloc après la Tâche 1. La Tâche 1 ajoute `HOST` et `URL` (l'adresse HTTPS publique). Plusieurs labs ci-dessous ont été écrits pour le formulaire générique du socle et font référence à `LB_IP` ; sur ce module, l'équivalent est l'adresse de la Gateway, la Tâche 1 y affecte donc également `LB_IP`.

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

Ce que les valeurs par défaut vous procurent : un pod Rocket.Chat (1 vCPU / 4 Go, qui héberge également le cache de MongoDB) dans un StatefulSet `$SERVICE` avec `min_instance_count = max_instance_count = 1` ; un PVC de 20 Gio `data-$SERVICE-0` sur `standard-rwo`, monté sur `/data/db` avec `fsGroup` 3000 ; un Service headless ; une Gateway avec une IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; un bucket `gcs-<service>-storage` qu'aucun élément ne monte tant que le PVC est actif ; et le bucket de sauvegardes du socle. Il n'y a pas de base de données Cloud SQL, pas de sidecar proxy, pas de job de base de données, pas de Redis et pas de NFS. Un secret contient le mot de passe du premier administrateur. Le PodDisruptionBudget est ignoré car `max_instance_count` vaut 1.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Rocket.Chat (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'onglet **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste sur ses valeurs par défaut. Si un Rocket.Chat s'exécute déjà sur le même tenant dans ce projet, attribuez à `application_name` (Groupe 3) une autre valeur, telle que `rocketchat-lab`, et mettez à jour `APP` dans vos variables de shell en conséquence. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis construit l'image Rocket.Chat avec Cloud Build (les paquets MongoDB rendent ce build plus long que pour une image standard), crée l'espace de noms, le bucket et le StatefulSet avec son PVC, ainsi que la Gateway. Un premier déploiement prend environ **25 à 40 minutes**. Sur un projet de lab manquant de quota SSD, définissez `stateful_pvc_storage_class = "rad-hdd-rwo"` (HDD) avant de déployer, comme l'a fait l'enregistrement de test.

   > Sur un tout nouveau cluster, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux. L'apply d'un StatefulSet peut également échouer une fois avec l'erreur *"Missing Resource Identity After Update"* (un bogue du fournisseur) ; relancez **Update** sans modifier les paramètres.

3. Lorsque le déploiement indique qu'il a réussi, relancez le bloc de variables de shell depuis **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms et trouvez l'adresse publique :

   ```bash
   kubectl get sts,pods,svc,pvc,hpa,pdb -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est active, le Service est créé en tant que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`. Une nouvelle Gateway peut renvoyer `404`/`502`/`503` ou refuser le protocole TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat `nip.io` prend généralement 10 à 60 minutes pour devenir `ACTIVE` ; attendez avant de diagnostiquer quoi que ce soit.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `project_id` | *(requis)* | **No** | Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Rocket.Chat est opérationnel via la Gateway. `/api/info` est à la fois le chemin des sondes et celui de la vérification de santé de la Gateway ; il est public et répond avec la version du serveur :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/info"     # expect 200
   curl -s "$URL/api/info"; echo                                  # {"version":"6.12.1",...,"success":true}
   ```

   Le code 200 renvoyé à la fois par le Service et la Gateway provient de l'enregistrement de test ; le corps de la réponse n'a pas été enregistré.

   > Tant que la Gateway et le certificat ne sont pas prêts, accédez au pod par le biais d'un transfert de port (port-forward) :
   > `kubectl port-forward -n "$NS" svc/"$SERVICE" 3000:80`, puis `curl -s http://localhost:3000/api/info`.

2. Vérifiez la base de données MongoDB intégrée et l'URL attribuée à Rocket.Chat :

   ```bash
   kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep cloud-entrypoint
   # Starting embedded MongoDB (replica set rs0)... / Initiating replica set rs0... (first boot only)
   # MongoDB replica set rs0 is PRIMARY. / Starting Rocket.Chat (ROOT_URL=https://<a-b-c-d>.nip.io, PORT=3000)...
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /data/db          # a real block device, ~20G
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- mongosh --quiet --eval 'rs.status().members[0].stateStr'   # PRIMARY
   ```

   `ROOT_URL` provient de la variable `GKE_SERVICE_URL` injectée par la plateforme, qui, lorsque la Gateway est active, correspond à l'adresse `https://…nip.io` (`$URL`). Rocket.Chat construit ses liens, ses e-mails et ses callbacks OAuth à partir de celle-ci. Définissez vous-même `ROOT_URL` dans `environment_variables` (Lab 5) uniquement pour un domaine que le module ne connaît pas.

3. Vérifiez le chemin de la sonde au niveau du pod, de la même manière que kubelet l'appelle (l'image contient `curl` ; `-w` sans `-L` ne suit pas les redirections) :

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3000/api/info
   # 200
   ```

4. **Connectez-vous en tant qu'administrateur.** Il n'y a pas d'assistant de configuration : lors de son premier démarrage, Rocket.Chat crée l'administrateur `admin` (e-mail `admin@example.com`) avec un mot de passe généré par le module. Le module le transmet à Rocket.Chat sous forme de `ADMIN_USERNAME`, `ADMIN_EMAIL` et `ADMIN_PASS` ; aucun job n'intervient. Le mot de passe se trouve dans le secret nommé par la sortie `admin_password_secret` :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" --secret="secret-${PREFIX}-${APP}-admin-password"; echo
   ```

   Ouvrez `$URL`, connectez-vous, puis modifiez le mot de passe et l'adresse e-mail dans votre compte. Publiez ensuite un message dans `#general` : il est écrit dans MongoDB sur le disque persistant. Rocket.Chat lit les valeurs de `ADMIN_*` uniquement lorsqu'aucun administrateur n'existe, de sorte qu'un redémarrage ne réinitialise jamais votre mot de passe. *La connexion n'a pas été capturée dans un enregistrement de test.*

5. Découvrez ce que la ligne de base a créé d'autre :

   ```bash
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"   # storage, backups
   gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$PREFIX-$APP"       # …-admin-password (and …-api-key with enable_api_key)
   kubectl get jobs,cronjobs -n "$NS"                                                         # no jobs; the CronJob …-files-export (Lab 17)
   ```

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

Attendu : les deux libellés sont présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/api/info" >/dev/null; done`) pour voir les panneaux de requêtes et de processeur bouger.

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

> **Objectif :** versionner délibérément Rocket.Chat, modifier ce que voient les opérateurs sans toucher à aucun nom de ressource, et comprendre pourquoi `enable_api_key` ne fait rien pour Rocket.Chat.

**Vous allez :** épingler `application_version` et observer un nouveau build et un nouveau rollout · définir un nom d'affichage et le retrouver sur le tableau de bord de Monitoring · activer `enable_api_key` et voir ce qu'il injecte réellement.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** Le `support_users` du Lab 2 permet l'existence du tableau de bord de Monitoring, c'est là que le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"rocketchat"` | **Non** | Nom de l'application utilisé dans le nommage des ressources. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des tirets (1 à 20 caractères). (par ex., "rocketchat") |
| `application_version` | `"latest"` | Oui | Tag de version de l'image Docker de Rocket.Chat. Utilisez 'latest' pour la version stable la plus récente, ou épinglez une version spécifique pour des déploiements reproductibles. (par ex., 'latest', 'v1.9.0') |
| `enable_api_key` | `false` | **Non** | Génère une clé d'API aléatoire et la stocke dans Secret Manager. Lorsque défini sur true, Rocket.Chat est démarré avec QDRANT__SERVICE__API_KEY afin que tous les appels REST et gRPC nécessitent la clé. Recommandé pour tout déploiement accessible en dehors du pod ou de l'espace de noms. |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif du déploiement de Rocket.Chat. Remplit la description de la charge de travail GKE et la documentation de la plateforme. (par ex., 'RocketChat Vector Database pour les applications IA') |
| `application_display_name` | `"RocketChat Vector Database"` | Oui | Nom d'application lisible par l'homme à des fins d'affichage. (par ex., "RocketChat Vector Database") |

**Ce que chaque paramètre fait réellement dans ce module.**

- `application_version` est le tag `rocketchat/rocket.chat` à partir duquel l'image est construite (le build argument `ROCKETCHAT_VERSION`). `latest` est traduit par `6.12.1`, la valeur par défaut est donc une version épinglée et non le tag mouvant de l'amont. Les paquets MongoDB ajoutés à l'image font toujours partie de la série 6.0, quelle que soit la version que vous choisissez — vérifiez les versions de MongoDB prises en charge par une nouvelle version de Rocket.Chat avant de migrer.
- `application_display_name` et `description` sont actifs : la configuration de Rocket.Chat les transmet au socle, et le nom d'affichage est le titre du tableau de bord de Monitoring. Leurs valeurs par défaut ("RocketChat Vector Database", "…recherche de similarité haute performance pour les applications IA") ont été copiées à partir d'un autre module et décrivent un autre produit.
- `enable_api_key` crée un secret `secret-<PREFIX>-<APP>-api-key` et l'injecte dans le pod sous le nom de `QDRANT__SERVICE__API_KEY` — une variable que **Rocket.Chat ne lit pas**. Elle ne protège rien. Utilisez les propres jetons d'accès personnels de Rocket.Chat (**Profile → Personal Access Tokens**) pour l'accès par API.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_version      = "<a Rocket.Chat release tag>"   # was "latest" (= 6.12.1)
application_display_name = "Lab Rocket.Chat"
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Cloud Build reconstruit l'image, puis le StatefulSet remplace son pod (il s'arrête avant que le nouveau ne démarre, il y a donc un court intervalle) ; Rocket.Chat migre ses données MongoDB au premier démarrage d'une nouvelle version. ~15 à 20 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
curl -s "$URL/api/info"; echo                                            # the new version
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Rocket.Chat"
```

Vos messages survivent : ils se trouvent dans MongoDB sur le PVC, que le nouveau pod monte à nouveau. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est tout de même récupérée.

#### Pour aller plus loin {#explore-further-1}

- Définissez `enable_api_key = true` et faites un apply, puis `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- printenv QDRANT__SERVICE__API_KEY` affiche une valeur, et `curl -s "$URL/api/v1/me"` sans jeton est toujours refusé par Rocket.Chat lui-même — la clé ne joue aucun rôle.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans chaque nom de ressource ; une modification crée un nouvel espace de noms et un **nouveau PVC vide** — les anciennes données MongoDB sont laissées sur l'ancien disque.
- Les migrations de données de Rocket.Chat ne fonctionnent pas en sens inverse. Effectuez un `mongodump` (Lab 17) avant de modifier la version.
- Une modification de version reconstruit l'image ; si le build échoue, la charge de travail conserve l'image précédente.

#### Rétablir {#revert-1}

```hcl
application_version      = "latest"
application_display_name = "RocketChat Vector Database"
enable_api_key           = false
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et apprendre quels paramètres d'exécution ne sont appliqués que lors de la création de la charge de travail.

**Vous allez :** comprendre pourquoi le nombre de pods reste à un · allonger le délai d'attente de l'équilibreur de charge · redimensionner le pod en cours d'exécution · voir le plan refuser le VPA avec un minimum supérieur à 1.
**Durée :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de processeur/mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Définit sur true pour déployer l'infrastructure de l'application. Si défini sur false, seules les ressources partagées (secrets, stockage, IAM) sont créées sans déployer la charge de travail GKE proprement dite. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (VPA). Lorsqu'il est activé, l'HPA basé sur le CPU/la mémoire est désactivé pour éviter les conflits. Le VPA optimise automatiquement les requêtes de ressources. (par ex., false) |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods à maintenir en exécutant à tout moment. Pour RocketChat, définissez-le à au moins 1 pour éviter les démarrages à froid lors du chargement des index. Doit être inférieur ou égal à max_instance_count. (par ex., 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas de pods autorisés à s'exécuter simultanément. Pour RocketChat sans mode distribué, 1 est typique. Doit être supérieur ou égal à min_instance_count. (par ex., 1, 3) |
| `timeout_seconds` | `300` | Oui | Délai d'attente (timeout) de la requête en secondes (0-3600). Durée maximale qu'une requête peut prendre. (par ex., 300) |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE. Rocket.Chat n'utilise pas Cloud SQL — cela doit rester faux, sauf si vous exécutez un sidecar personnalisé aux côtés de Rocket.Chat. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur RocketChat dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des récupérations dans les environnements de production. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. (par ex., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Oui | Libellés (labels) personnalisés appliqués spécifiquement à la ressource Service Kubernetes. (par ex., &#123; category = "production", tier = "database" }) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Oui | Tag de l'image Cloud SQL Auth Proxy. Non applicable — RocketChat n'a pas de base de données Cloud SQL. |
| `cpu_limit` | `"1000m"` | Oui | Limite de processeur allouée au conteneur RocketChat. (par ex., '1000m', '2000m') |
| `memory_limit` | `"4Gi"` | Yes | Limite de mémoire allouée au conteneur RocketChat. RocketChat charge des index vectoriels en mémoire ; dimensionnez cette valeur en fonction de vos collections (par ex., '1Gi', '4Gi'). |

**Remarques spécifiques au module.**

- `cpu_limit` et `memory_limit` sont les paramètres de taille active ; ils parviennent au pod via la configuration de Rocket.Chat, et le paramètre `container_resources` du socle (ici une variable de câblage de la plateforme) est ignoré. La valeur par défaut de 4 GiB est partagée par Rocket.Chat **et** MongoDB dans un même conteneur ; ne la réduisez pas sans effectuer de mesures.
- **Conservez un seul réplica.** Chaque réplica du StatefulSet lance **son propre** MongoDB intégré sur **son propre** PVC, de sorte qu'un deuxième pod correspond à un deuxième Rocket.Chat vide disposant de ses propres données sous la même adresse — les utilisateurs verraient des messages différents selon le pod qui leur répond. C'est pourquoi `min_instance_count` et `max_instance_count` ont tous deux pour valeur par défaut 1. L'étape ci-dessous modifie donc uniquement la taille et le délai d'expiration.
- `timeout_seconds` est le délai d'expiration du backend de la Gateway. Le client de bureau Rocket.Chat maintient une connexion WebSocket ouverte ; le fait qu'une connexion WebSocket de longue durée soit interrompue à ce délai d'expiration n'a pas été mesuré sur ce module.
- `container_port` est ici une variable de câblage de la plateforme ; Rocket.Chat écoute toujours sur le port 3000.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
timeout_seconds = 600            # Gateway backend timeout
cpu_limit       = "2000m"        # resizes the pod: it is replaced
memory_limit    = "6Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le délai d'expiration `GCPBackendPolicy` est mis à jour sur place et le pod est remplacé par la nouvelle taille (il s'arrête d'abord, prévoyez donc une courte interruption). ~5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 1  MAXPODS 1

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Résultat attendu : le délai d'expiration du backend est de 600 et le HPA épingle toujours un seul pod. Les colonnes de ressources affichent la **nouvelle** taille (`2` CPU / `6Gi` ; Autopilot peut ajuster légèrement les chiffres).

#### Pour aller plus loin {#explore-further-2}

- **Démontrer la protection du plan (plan guard) :** définissez `enable_vertical_pod_autoscaling = true` tout en activant `min_instance_count = 2`. La mise à jour échoue au plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'apply réussit, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Le disque est conservé.** Un redimensionnement remplace le pod mais conserve son PVC, de sorte que les données de MongoDB survivent. Ne modifiez pas `workload_type` : un Deployment ne peut pas porter le PVC et la formule le refuse.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` s'appliquent **uniquement lors de la création** sur le Service en cours d'exécution : apply vert, aucun diff, aucune modification.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- Il n'y a pas de budget de connexion Cloud SQL à respecter ici ; la base de données se trouve dans le pod.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 1
timeout_seconds    = 300
timeout_seconds    = 300
cpu_limit          = "1000m"
memory_limit       = "4Gi"
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

L'HPA redimensionne le déploiement à un seul pod.

---


---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement simples · observer une valeur nommée comme un token devenir un `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement statiques pour le conteneur RocketChat sous forme de paires clé-valeur (par ex., &#123; QDRANT__LOG_LEVEL = "INFO" }). |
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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/api/info"   # sentinel replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/api/info / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/api/info
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Rocket.Chat ignore les variables `LAB_*` ; elles illustrent seulement le mécanisme. Les paramètres réels de Rocket.Chat se trouvent dans les mêmes correspondances : `ROOT_URL`, les paramètres de messagerie et tout paramètre d'administration sous la forme `OVERWRITE_SETTING_<setting id>`. Certaines valeurs ne peuvent pas être surchargées ici, car la configuration de Rocket.Chat fusionne la sienne après la vôtre : `MONGO_DBPATH` (`/data/db`), `ADMIN_USERNAME`, `ADMIN_EMAIL` et `OVERWRITE_SETTING_Show_Setup_Wizard` (`completed`, de sorte que l'assistant ne s'ouvre jamais). `MONGO_URL` est défini par le point d'entrée et pointe vers la base de données intégrée, peu importe ce que vous transmettez.

Un pod qui est `1/1 Running` constitue en soi une preuve ici : un élément `secretKeyRef` impossible à résoudre empêche un pod de démarrer.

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

**Vous allez :** commuter l'affinité de session · définir le délai de grâce et le délai d'expiration du déploiement · activer la segmentation réseau et prouver que Rocket.Chat dessert toujours le trafic.
**Durée :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** le maillage de services nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDR `prereq_*` s'appliquent uniquement à un cluster intégré (et non au chemin du socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. Nécessite l'installation de Cloud Service Mesh ou Anthos Service Mesh sur le cluster. |
| `service_type` | `"LoadBalancer"` | **No** | Type de Service Kubernetes. RocketChat est une application Web de chat d'équipe accessible au public (et non une charge de travail de base de données) — utilisez 'LoadBalancer' pour un accès externe, 'ClusterIP' pour un accès strictement interne, ou 'NodePort'. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain sur false, et laissez enable_cdn et enable_cloud_armor désactivés (par ex., 'ClusterIP', 'LoadBalancer' ou 'NodePort'). |
| `workload_type` | `null` | **No** | Type de charge de travail Kubernetes. Utilisez 'StatefulSet' (recommandé pour Rocket.Chat) pour une identité de pod stable et des redémarrages ordonnés, ou 'Deployment' pour un fonctionnement sans état (stateless) avec un stockage géré par GCS (par ex., 'Deployment' ou 'StatefulSet'). |
| `termination_grace_period_seconds` | `60` | Yes | Secondes pendant lesquelles Kubernetes patiente après un signal SIGTERM avant une interruption forcée. Augmentez cette valeur pour permettre à Rocket.Chat de vider ses écritures en cours. Plage valide : 0–3600 (par ex., 60). |
| `enable_network_segmentation` | `false` | **Non** | Active les NetworkPolicies Kubernetes pour la micro-segmentation. (ex. : false) |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour une découverte automatique. (ex. : 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Espace de noms (namespace) Kubernetes pour le déploiement. Laissez vide pour une génération automatique à partir de application_name et tenant_id (par ex., 'rocketchat-prod'). Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car cela supprimerait le site ainsi que ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"None"` | Oui | Mode d'affinité de session pour le Service Kubernetes. (ex. : 'None' ou 'ClientIP') |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. (ex. : 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster GKE cible. (ex. : 'primary') Non affiché dans le formulaire : ce paramètre n'a aucun effet, la plateforme trouve le cluster par elle-même. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement pour le CIDR du sous-réseau principal du VPC intégré. |
| `prereq_gke_pod_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire des pods GKE intégrés. |
| `prereq_gke_service_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire des services GKE intégrés. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
session_affinity                 = "ClientIP"   # pin each client to one pod (one pod here anyway)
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
# http 80->3000/TCP, ClientIP

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.updateStrategy.type}{"\n"}'   # 45 RollingUpdate (a StatefulSet's field)

# The policy did not cut anything off: external traffic through the Gateway still works
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/info"     # 200
```

MongoDB se trouve à l'intérieur du pod sur `127.0.0.1`, de sorte que la politique ne peut pas couper l'accès de Rocket.Chat à sa base de données. Les appels sortants effectués par Rocket.Chat — passerelle de notifications push, marketplace, enregistrement cloud, messagerie — sont une autre affaire ; le fait que la politique les autorise ou non n'a pas été mesuré sur ce module.

La NetworkPolicy autorise explicitement les plages de l'équilibreur de charge et des sondes de santé, le trafic client sur le port du conteneur (un équilibreur de charge L4 préserve l'adresse IP du client), le DNS, HTTPS vers les Google APIs, l'accès sortant vers l'adresse IP privée réelle de Cloud SQL et vers l'hôte Redis.

#### Pour aller plus loin {#explore-further-4}

- `deployment_strategy` s'applique uniquement à un Deployment. La référence est un StatefulSet, qui remplace son pod unique en l'arrêtant d'abord (`stateful_update_strategy`, Lab 7) — le comportement approprié pour une base de données intégrée qui ne doit jamais compter deux processus `mongod` sur un même disque.
- `service_type` n'a aucun effet visible tant que la Gateway est active : le Service est de toute façon créé en tant que `ClusterIP` (Lab 19). Accédez-y directement avec `kubectl port-forward -n "$NS" svc/"$SERVICE" 3000:80`.
- `namespace_name = "lab-shared"` (sur un déploiement frais) place l'application dans un espace de noms que vous nommez ; `NS` et `SERVICE` diffèrent alors.

#### Points de vigilance {#watch-out-for-4}

- N'activez la segmentation qu'après avoir cartographié le trafic réel de l'application. Le module couvre la base de données, Redis, le DNS, les Google APIs et l'équilibreur de charge ; tout le reste (une API tierce sur un port autre que 443, un autre espace de noms) est bloqué.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors de l'apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
session_affinity                 = "None"
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** observer le disque de blocs par pod sur lequel tourne le MongoDB intégré, prouver qu'il survit au remplacement d'un pod et comprendre pourquoi il ne doit jamais être désactivé.

**Vous allez :** lire le StatefulSet, le PVC et le Service sans tête (headless) déjà présents dans la référence · écrire un marqueur et un message de chat, supprimer le pod et relire les deux · comprendre ce qu'entraînerait la désactivation du PVC.
**Durée :** 20 min · **Coût :** aucun en dehors du disque de 20 GiB de la référence · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **Non** | Active la Persistent Volume Claim pour le StatefulSet. Vaut TRUE par défaut : RocketChat exécute un MongoDB INTÉGRÉ à l'emplacement /data/db, et c'est Mongo sur un montage gcsfuse qui a entraîné le retrait de la variante Cloud Run de cette application. Cette valeur valait auparavant null, de sorte qu'hors boîte /data/db était un montage gcsfuse et la description recommandait une PVC que le module ne provisionnait pas en réalité. Mesuré avec l'ancienne valeur par défaut : Mongo a bien atteint PRIMARY, mais Rocket.Chat n'a jamais fini de démarrer — la sonde de démarrage a échoué 205 fois en 47 min et kubelet a fait un SIGKILL au conteneur (exitCode 137, motif "Error", NOT OOMKilled), car gcsfuse est lent pour les nombreuses petites écritures de Mongo. Avec une vraie PVC en mode bloc, la même configuration atteint 1/1 Running sans aucun redémarrage et sert 200. Lorsqu'elle est activée sans workload_type explicite, elle se résout automatiquement en StatefulSet. Envisagez stateful_pvc_storage_class = "rad-hdd-rwo" (HDD) : il s'agit toujours d'un véritable périphérique bloc, et cela évite le quota régional serré SSD_TOTAL_GB. |
| `stateful_pvc_size` | `"20Gi"` | Oui | Taille de stockage pour chaque PVC provisionnée par le StatefulSet. Dimensionnez la PVC pour contenir toutes les collections RocketChat ainsi que la marge (par ex., '20Gi', '50Gi'). |
| `stateful_pvc_mount_path` | `"/data/db"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur RocketChat où la PVC propre à chaque pod est montée (par ex., '/data/db'). |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes pour les PVC du StatefulSet. 'standard-rwo' (Balanced PD) est la valeur par défaut pour GKE Autopilot. Utilisez 'premium-rwo' pour des IOPS plus élevées. (ex. : 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un service sans tête (headless) pour le StatefulSet afin de permettre des identités réseau stables. (ex. : true) |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés et supprimés. 'OrderedReady' est requis pour des redémarrages sécurisés de RocketChat (par ex., 'OrderedReady' ou 'Parallel'). |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Utilisez 'RollingUpdate' pour des mises à jour sans interruption. (ex. : 'RollingUpdate' ou 'OnDelete') |
| `stateful_fs_group` | `3000` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. RocketChat s'exécute en tant qu'UID 1000/GID 2000 ; le fsGroup 3000 (valeur par défaut du graphique Helm RocketChat) garantit que la PVC dispose des droits d'écriture pour le groupe. Définissez-le à 0 pour laisser fsGroup non défini (par ex., 3000). |

**Ce sont les valeurs par défaut de Rocket.Chat : le socle de base s'exécute déjà sous forme de StatefulSet avec une PVC.**
`stateful_pvc_enabled = true` avec `workload_type` non défini se résout en un StatefulSet ; la PVC
`data-$SERVICE-0` (20 Gio, `standard-rwo`) est montée sur `/data/db`, le répertoire de données de MongoDB, avec
`fsGroup` 3000. Il n'y a rien à configurer — le lab examine et le prouve.

**Ne définissez jamais `stateful_pvc_enabled = false`.** La configuration de Rocket.Chat monte alors le
bureau `gcs-<SERVICE>-storage` sur `/data/db` via GCS FUSE à la place, ce qui correspond à la configuration
qui a échoué dans l'enregistrement de test : les petites écritures verrouillées de MongoDB piétinent sur FUSE et Rocket.Chat
n'a jamais fini de démarrer (205 échecs de la sonde de démarrage en 47 minutes). C'est également le stockage qui
a corrompu la base de données intégrée sur Cloud Run. Et ce changement déplace `/data/db` vers un
bureau vide, de sorte que chaque message semblerait avoir disparu.

#### Étape 1 — Configurer {#step-1--configure-5}

Rien à changer. En option, sur un projet de lab disposant d'un quota SSD insuffisant, choisissez la classe HDD **avant
le premier apply** — la modifier ultérieurement n'affecte que les nouvelles PVC :

```hcl
stateful_pvc_storage_class = "rad-hdd-rwo"   # HDD: keeps SSD_TOTAL_GB quota free
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `Odoo_GKE`*, qui fait appel au même code de Foundation ; la PVC elle-même est celle de l'enregistrement de test.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 20Gi
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 3000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /data/db          # a real block device

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /data/db/lab7-marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=900s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /data/db/lab7-marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/info"                     # 200: still serving
```

Ouvrez ensuite `$URL` : l'administrateur et le message que vous avez publié à la tâche 2 sont toujours
présents, car MongoDB a rouvert ses données sur le même disque. Sur le pod de remplacement, les journaux du point d'entrée
n'affichent aucune ligne *Initiating replica set* — la configuration du jeu de réplicas a été trouvée sur le disque.

#### Pour aller plus loin {#explore-further-5}

- Examinez les fichiers propres à MongoDB : `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /data/db`
  (`WiredTiger*`, `collection-*.wt`, `journal/`). Ne les modifiez jamais à la main.
- Lisez pourquoi un second réplica n'aide pas (Lab 4) : `min_instance_count = 2` créerait
  `$SERVICE-1` avec sa **propre** PVC vide et son propre MongoDB.

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet : le modifier ultérieurement passe au vert et
  ne change rien. `cpu_limit` et `memory_limit` atteignent bien le pod en cours d'exécution (Lab 4).
- Modifier `stateful_pvc_storage_class` ou `stateful_pvc_size` ultérieurement n'affecte que les nouvelles PVC ; le
  disque existant conserve sa classe et sa taille sans différence dans le plan (plan diff).
- **Les PVC ne sont pas supprimées avec le StatefulSet ou le déploiement.** Cela protège vos données et
  signifie qu'un disque résiduel continue de générer des frais (tâche 6).
- Une mise à jour de StatefulSet échoue occasionnellement avec la mention *"Missing Resource Identity After Update"* (un
  bogue du fournisseur). Exécutez à nouveau **Update** sans modification ; l'opération se termine. L'enregistrement de test a rencontré ce cas une fois.

#### Rétablir {#revert-5}

Supprimez le fichier marqueur si vous le souhaitez :
`kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- rm /data/db/lab7-marker.txt`.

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

**Seul l'interrupteur marche/arrêt est actif sur ce module.** Les tailles de quota (`quota_cpu_requests` et le
reste) sont ici des variables de câblage de la plateforme et ne sont pas transmises, de sorte que le quota utilise toujours les
valeurs par défaut de la fondation : 4 CPU demandés, 4 CPU en limite, `4Gi` de mémoire demandée, `8Gi` de mémoire en limite, 20
pods, 10 Services, 5 PVC. Le pod unique de Rocket.Chat définit une limite de mémoire de 4 Gio et aucune requête
séparée, de sorte que sa requête est également de 4 Gio — l'intégralité de l'allocation `requests.memory`. *Lu dans le code,
non mesuré.*

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; le pod en cours d'exécution n'est pas affecté. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` indique le ou les pods en cours d'exécution — l'application et le sidecar proxy — bien en deçà de `Hard`.

#### Pour aller plus loin {#explore-further-6}

- Tout pod **supplémentaire** doté d'une requête de mémoire — un Job ou un CronJob du Lab 11 — se voit refuser l'accès avec
  `exceeded quota` tant que Rocket.Chat détient l'intégralité de l'allocation `requests.memory`. Vérifiez avec
  `kubectl get events -n "$NS" | grep -i quota`.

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

**Vous allez :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · apprendre quelles valeurs de PDB bloquent les drains indéfiniment · comprendre pourquoi Rocket.Chat doit revenir à un seul réplica.
**Durée :** 20 min · **Coût :** un second pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods disponibles lors des interruptions volontaires (par ex. '1'). |
| `enable_pod_disruption_budget` | `true` | Oui | Crée un objet Kubernetes PodDisruptionBudget pour limiter l'indisponibilité des pods lors des interruptions volontaires. |

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
```

**Sur Rocket.Chat, ce lab est uniquement un exercice de mécanisme — annulez-le immédiatement.** Deux réplicas signifient deux instances Rocket.Chat indépendantes, chacune dotée de sa propre instance MongoDB intégrée et de son propre PVC (Lab 4). Les paramètres de répartition de topologie (*topology-spread*) sont des variables de câblage de la plateforme sur ce module et restent désactivés. La vérification rotative de ce groupe dans le journal de test a réussi.

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Un PDB est créé (le module l'ignore tant que `max_instance_count` vaut 1) et le HPA monte à 2 ; `$SERVICE-1` obtient son propre nouveau PVC. ~5 à 10 minutes. Sur un StatefulSet (si vous avez conservé le Lab 7), vous risquez de voir l'erreur « Missing Resource Identity » du fournisseur — relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
```

#### Pour aller plus loin {#explore-further-7}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica arrondi à l'unité donne un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement le drainage des nœuds.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque tout drainage et toute mise à niveau de GKE. Prévoyez une marge.
- `pdb_min_available = "1"` sur un seul réplica autorise zéro perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-7}

```hcl
min_instance_count = 1
max_instance_count = 1
pdb_min_available  = "1"
```

Supprimez ensuite le disque du deuxième pod, que la réduction d'échelle laisse derrière lui :
`kubectl delete pvc "data-$SERVICE-1" -n "$NS"`.

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** comprendre les sondes de Rocket.Chat et la raison d'un budget de démarrage long, puis ajouter une surveillance synthétique et basée sur les métriques.

**Vous allez :** lire les sondes en direct et le test de santé de la Gateway · voir quelles variables de sonde sont actives sur ce module · créer un test de disponibilité (*uptime check*) ciblant l'hôte `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :** le `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes. Utilise /api/info (l'endpoint de vivacité dédié de RocketChat). Exemple : &#123; enabled = true, type = "HTTP", path = "/api/info", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (*startup probe*) Kubernetes. RocketChat expose /api/info. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/info", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité. Surveille la disponibilité du service. Exemple : &#123; enabled = true, path = "/api/info", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage. RocketChat expose /api/info une fois qu'il est entièrement prêt à traiter les requêtes. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/info", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 15, failure_threshold = 40 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité. Utilise /api/info (l'endpoint de vivacité dédié de RocketChat). Ne modifiez pas en le remplaçant par /api/info — RocketChat se déclare non prêt lors du chargement de collections volumineuses, ce qui provoquerait des redémarrages de pods intempestifs. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/info", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le pod via la configuration Rocket.Chat. `startup_probe_config` et `health_check_config` ne sont **pas utilisés** sur ce module. `liveness_probe` pilote les sondes de vivacité *et* de disponibilité (*readiness*) de kubelet et, comme le socle la met en miroir dans la propriété `HealthCheckPolicy` de la Gateway, le test de santé du répartiteur de charge également ; ce test requiert un **200 littéral**. Les deux valeurs par défaut sondent `/api/info`, que le journal de test a trouvé HEALTHY derrière la Gateway :

- `startup_probe` : HTTP `/api/info`, délai initial 60 s, timeout 5 s, toutes les 10 s, 40 échecs —
  environ 7,5 minutes pour que MongoDB démarre et que Rocket.Chat s'initialise avant que le conteneur ne soit tué.
- `liveness_probe` : HTTP `/api/info`, délai initial 30 s, timeout 5 s, toutes les 30 s, 3 échecs.

`exitCode 137` avec le motif `Error` et un compteur d'échecs de la sonde de démarrage qui grimpe correspond à une **interruption par la sonde** (probe kill) — la signature de l'incident FUSE dans le journal de test — et non à une saturation de la mémoire (out-of-memory). La description de `liveness_probe` indique « Ne pas modifier par /api/info » bien que son chemin *soit* `/api/info` ; fiez-vous aux valeurs ci-dessus.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/api/info"     # answers 200
  check_interval = "60s"           # note the field name: check_interval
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

**Mise à jour**. Un test de disponibilité et une règle d'alerte sont créés ; le réplica (replica) n'est pas modifié. ~3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].startupProbe.failureThreshold}{"\n"}'
# /api/info  40
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /api/info

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/info   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** montre que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-8}

- Modifiez `health_check_config` et appliquez : les sondes du pod et le `HealthCheckPolicy` ne changent pas
  — ce qui confirme quelle variable est active.
- N'essayez **pas** de perturber le bon fonctionnement de la sonde de vivacité sur ce module : chaque redémarrage arrête MongoDB sans arrêt propre (Tâche 5) et réexécute son journal (*journal*) au démarrage suivant.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque le point de terminaison possède un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- **Ne raccourcissez pas la sonde de démarrage.** Un premier démarrage lent (téléchargement d'image, démarrage de MongoDB, migrations propres à Rocket.Chat après une mise à niveau) est normal ; un budget trop court le transforme en boucle de redémarrage.
- `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte aucune information utile ; la réponse HTTP
  via la passerelle constitue le signal.

#### Rétablir {#revert-8}

```hcl
uptime_check_config = { enabled = false, path = "/api/info" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'initialisation (Rocket.Chat n'en possède aucun par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un composant frère `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes pour les tâches d'initialisation. Rocket.Chat ne nécessite aucune initialisation par défaut ; ne prévoyez des jobs que pour des tâches de chargement de données personnalisées ou de migration. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT (*completion*). execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et cette option vaut false par défaut ici, si bien qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe plutôt qu'après la réussite de ce dernier — les deux pods s'exécutent alors simultanément. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'initialisation s'y exécutent entièrement avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Liste de CronJobs à déployer aux côtés de Rocket.Chat (par exemple, pour des instantanés de collections ou des tâches de maintenance). |
| `additional_services` | `[]` | **Non** | Liste des services Kubernetes supplémentaires à déployer aux côtés de RocketChat (par exemple, sidecars, services d'assistance). La suppression d'une entrée qui possède un persistent_volume entraîne la suppression de ce disque ainsi que de ses données. |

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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'curl -s -o /dev/null -w "%{http_code}\n" "$NGINX_URL"'
# 200
```

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Rocket.Chat n'embarque aucun job d'initialisation, votre liste constitue donc la liste complète.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods frères (sibling pods) comptent pour une ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod. Rocket.Chat lui-même n'utilise pas `NGINX_URL` ; il illustre uniquement le mécanisme.
- Les jobs et les pods frères ne peuvent pas atteindre la base MongoDB intégrée : elle écoute uniquement sur `127.0.0.1` à l'intérieur du pod Rocket.Chat. Interagissez plutôt avec Rocket.Chat via son API REST.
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
enable_binary_authorization = true            # evaluation mode stays ALWAYS_ALLOW: not exposed on this module
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update** (le formulaire avertit que l'opération n'est pas update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$REGION" --project="$PROJECT" \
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

> **Objectif :** monter le partage NFS partagé dans le pod, prouver que les fichiers qu'il contient surviennent à un remplacement de pod, et comprendre pourquoi MongoDB ne doit pas y résider.

**Vous allez :** activer le NFS sur un chemin de votre choix · écrire, remplacer le pod, relire · comprendre pourquoi le partage ne convient pas pour `/data/db`.
**Durée :** 20 min · **Coût :** nul (le partage appartient à Services_GCP) · **Prérequis / configuration externe :** le serveur NFS Services_GCP.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le réplica GKE (pod) en tant que volume persistant partagé. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (ex. : '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Rocket.Chat n'utilise pas le partage.** Ses données résident dans la base MongoDB intégrée sur le PVC (Lab 7), et la configuration de Rocket.Chat n'écrit rien sous `nfs_mount_path` ; `enable_nfs` prend par défaut la valeur `false`. L'activer attribue simplement un répertoire partagé au pod — le fichier marqueur ci-dessous vous appartient.
Redis n'est jamais injecté sur ce module (Lab 15), le partage n'emporte donc pas non plus de broker Redis.

**Ne pointez jamais `stateful_pvc_mount_path` ou `MONGO_DBPATH` vers le partage NFS.** Le moteur WiredTiger de MongoDB dépend d'un verrouillage de fichiers que le stockage réseau ne fournit pas de manière fiable — le même type de défaillance qui a conduit à l'abandon de la variante Cloud Run sur GCS FUSE.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs     = true
nfs_mount_path = "/srv/shared"        # any path except /data/db; Rocket.Chat does not read it
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `enable_nfs` ne gère pas les mises à jour sans risque). Le modèle de pod du StatefulSet reçoit le volume NFS et le pod est remplacé. ~5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/shared /data/db     # NFS share + the block PVC
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=900s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/shared/marker.txt     # lab13-marker
```

#### Pour aller plus loin {#explore-further-11}

- Essayez `nfs_mount_path = "/data/db"` : le plan échoue — *"A container cannot mount two volumes at one path."*

#### Points de vigilance {#watch-out-for-11}

- Le partage est mutualisé entre toutes les applications du tenant qui le montent ; conservez les données applicatives sur le PVC.

#### Rétablir {#revert-11}

```hcl
enable_nfs     = false
nfs_mount_path = "/mnt/nfs"
```

Le fichier marqueur reste sur le partage après la suppression du montage.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket applicatif, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire depuis le conteneur Rocket.Chat et le chiffrer à l'aide d'une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec le versioning activé · le monter sur `/srv/gcs` · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Buckets Cloud Storage à créer en plus du bucket de stockage RocketChat. |
| `gcs_volumes` | `[]` | **Non** | Montages de volumes GCS FUSE via le pilote CSI. Le bucket de stockage RocketChat est ajouté automatiquement ; utilisez ceci pour des volumes supplémentaires. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés (keyring) et une clé de chiffrement de stockage KMS CMEK. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK des images de conteneurs dans Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneurs sans tag d'Artifact Registry. (ex. : true) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage. Cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : définir 7 jours laisse la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. Définissez sur 0 pour désactiver. (ex. : 30) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage. Cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : définir 7 jours laisse la politique du dépôt à la valeur de 30 jours de Services_GCP. |

**Rocket.Chat ne lit ni n'écrit dans ces buckets.** La configuration de Rocket.Chat crée toujours un bucket `gcs-<SERVICE>-storage`, mais ne le monte (sur `/data/db`) que lorsque le PVC est désactivé — ce que vous ne devez pas faire (Lab 7) — si bien qu'avec les valeurs par défaut, il reste vide. Les transferts de fichiers dans Rocket.Chat vont vers son stockage par défaut (GridFS, dans MongoDB sur le PVC) à moins de configurer le paramètre de transfert de fichiers Google Cloud Storage propre à Rocket.Chat dans son interface d'administration ; ce chemin n'a pas été exercé sur ce module. Les buckets et montages que vous ajoutez ici sont destinés à votre propre usage. L'image personnalisée bascule sur `root` pour installer MongoDB et ne revient jamais en arrière, de sorte que le conteneur Rocket.Chat s'exécute en tant que root.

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
  # mount_options REPLACES the defaults, so restate them. This image runs as root
  # (see below), so no uid/gid options are needed to write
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

#### Pour aller plus loin {#explore-further-12}

- Exécutez `id` dans le conteneur (`kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- id`) : `uid=0(root)`, ce qui explique pourquoi l'écriture réussit sans options uid/gid. Sur une image s'exécutant en tant qu'utilisateur non root, le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible.
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` **ne** tolère **pas** la mise à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **ainsi que son contenu**.
- Vos entrées `gcs_volumes` sont ajoutées aux propres volumes du module, mis en correspondance par `name` ; seule une entrée portant le même nom en remplace un.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # the default; DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** constater que le module n'injecte jamais Redis pour Rocket.Chat, de sorte que ce groupe n'a aucun effet.

**Vous allez :** confirmer qu'il n'y a pas de variables `REDIS_*` dans le pod · comprendre pourquoi `redis_auth` est inerte ici.
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `redis_auth` | `""` | Oui | Mot de passe d'authentification Redis. Non applicable à RocketChat. Transmis au module socle pour des raisons de compatibilité. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en variable d'environnement en clair et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**Ce qui s'applique ici.** Rocket.Chat conserve l'intégralité de ses données dans MongoDB et n'utilise pas Redis. Le wrapper transmet `enable_redis = false` au socle de manière inconditionnelle, et `enable_redis`, `redis_host` ainsi que `redis_port` sont des variables de câblage de la plateforme sur ce module, de sorte que le seul champ restant sur le formulaire, `redis_auth`, n'a rien à authentifier : le configurer ne change rien.

#### Étape 1 — Configurer {#step-1--configure-13}

Rien à modifier.

#### Étape 2 — Appliquer {#step-2--apply-13}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Code uniquement : l'épingle (pin) est lue à partir de `RocketChat_GKE/main.tf`. L'injection de Redis elle-même est vérifiée sur `App_GKE`.*

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep -c '^REDIS_'   # 0
```

#### Points de vigilance {#watch-out-for-13}

- Une valeur dans `redis_auth` est stockée dans les paramètres du déploiement mais n'atteint jamais aucune ressource.

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** comprendre la base MongoDB intégrée de Rocket.Chat et pourquoi chaque paramètre Cloud SQL de ce groupe n'a aucun effet.

**Vous allez :** confirmer l'absence de base de données, d'utilisateur ou de proxy Cloud SQL · comprendre pourquoi chaque champ de ce groupe est inerte avec Rocket.Chat · voir que les sécurisations du socle ne vous protègent pas ici.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — RocketChat n'a pas de base de données SQL. Transmis au socle pour des raisons de compatibilité. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, il n'y a donc aucun retour arrière. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_mysql_plugins` | `false` | Oui | Activer les plugins MySQL. Non référencé — RocketChat n'a pas de base de données SQL. (ex. : false) |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. Non référencé — RocketChat n'a pas de base de données SQL. |
| `enable_auto_password_rotation` | `false` | Oui | Activer la rotation automatisée du mot de passe de base de données. Sans objet — RocketChat n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après un événement de rotation du mot de passe de base de données. Sans objet — RocketChat n'a pas de base de données SQL. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour exposer le mot de passe de base de données. Sans objet — RocketChat n'a pas de base de données SQL. |
| `db_name` | `"rocketchatdb"` | Oui | Non référencé — RocketChat n'a pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"rocketchatuser"` | Oui | Non référencé — RocketChat n'a pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** La base de données de Rocket.Chat est la base MongoDB intégrée dans son propre conteneur, et la configuration de Rocket.Chat définit le type de base de données du socle à `NONE`. Le socle ne crée par conséquent aucune base de données Cloud SQL, aucun utilisateur, aucun secret de mot de passe, aucun sidecar proxy et aucun job de base de données.
Tous les champs de ce groupe — `db_name` (`rocketchatdb`), `db_user` (`rocketchatuser`),
`database_password_length`, la paire de plugins MySQL, la rotation et les alias `db_*_env_var_name` —
n'ont aucune action à effectuer. Le wrapper transmet `db_name` et `db_user` au socle, mais uniquement en tant que noms pour une base de données qui n'est jamais créée.

#### Étape 1 — Configurer {#step-1--configure-14}

Rien à changer. N'activez **pas** `enable_auto_password_rotation` (ou, dans le groupe 4,
`enable_cloudsql_volume`) pour observer une erreur de plan : sur les autres modules « sans base de données », le socle les refuse au moment du plan, mais ce wrapper ne transmet pas `database_type` au socle, de sorte que ces vérifications comparent par rapport à la valeur par défaut du socle (`POSTGRES`) et ne se déclenchent pas. `enable_cloudsql_volume
= true` ajouterait un sidecar proxy Cloud SQL sans base de données à laquelle se connecter.

#### Étape 2 — Appliquer {#step-2--apply-14}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Le chemin « sans base de données » est vérifié sur Homepage_GKE (exécuté de manière représentative le 18/11/2026).*

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # rocketchat only — no cloud-sql-proxy
kubectl get jobs -n "$NS"                                                                          # no db-* jobs
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep -i "$PREFIX" | grep -c db-password   # 0
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- mongosh --quiet --eval 'db.getMongo().getDBNames()'   # includes rocketchat
```

#### Points de vigilance {#watch-out-for-14}

- Les paramètres sont acceptés et stockés mais n'ont aucun effet. Ignorez ce groupe sur Rocket.Chat.
- La base MongoDB intégrée n'a pas de mot de passe et écoute uniquement sur `127.0.0.1` ; elle est accessible depuis l'intérieur du conteneur Rocket.Chat et nulle part ailleurs.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** voir comment le socle sauvegarde Rocket.Chat sans base de données Cloud SQL (une archive planifiée de son disque), et ajouter un `mongodump` ou un instantané de disque personnel.

**Vous allez :** confirmer le CronJob `files-export` · définir la durée de conservation de ses archives · effectuer un instantané
du disque · voir comment réaliser un `mongodump`.
**Durée :** 20 min · **Coût :** un instantané de disque (quelques centimes par Go et par mois) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Planification Cron pour les sauvegardes automatisées (par ex. '0 2 * * *' pour une exécution quotidienne à 2 h). Laissez vide pour désactiver. |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex. 7) |
| `enable_backup_import` | `false` | **No** | Activer l'importation automatique d'une sauvegarde lors du déploiement. (par ex. false) |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"tar"` | Yes | Format du fichier de sauvegarde. (par ex. 'tar') |
| `backup_file` | `"backup.tar"` | Yes | Nom du fichier de sauvegarde à restaurer, situé dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, et non une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est défini sur true. (ex. : 'backup.sql', '2024-01-15-dump.sql.gz') |

**Ce qui s'applique ici.** Rocket.Chat n'a pas de base de données Cloud SQL, le socle ne crée donc pas de
CronJob `db-export`. Un site qui en est dépourvu obtient à la place le CronJob `$SERVICE-files-export`, sur
`backup_schedule`. Son pod prend un instantané du disque `data-$SERVICE-0`, crée un disque temporaire
à partir de celui-ci et lance le job `$SERVICE-files-archive`, qui lit ce disque en lecture seule et écrit
`backups/backup-<time>.tar.gz` dans `gcs-$SERVICE-backups` ; l'instantané, le disque temporaire et le job sont
supprimés ensuite, et l'application en cours d'exécution n'est pas modifiée. L'archive contient les fichiers de
`/data/db` tels qu'ils étaient au moment de l'instantané, comme après une coupure de courant : les fichiers de données de MongoDB, et non un dump réalisé par MongoDB. Le bucket `storage` est copié vers `files/storage/`.
`backup_retention_days` est appliqué par ce job : une fois qu'une nouvelle archive est terminée, il supprime ses propres
archives plus anciennes que la valeur spécifiée et conserve les trois plus récentes. Il ne s'agit pas d'une règle de cycle de vie de bucket.

`enable_backup_import = true` restaure une telle archive, et ce uniquement dans un site **neuf** : déployez-le
avec `deploy_application = false`, copiez l'archive (et `files/`) dans son bucket de sauvegardes, puis
définissez `deploy_application = true`, `enable_backup_import = true` et
`backup_file = "backups/backup-<time>.tar.gz"`. Le pod bénéficie d'une première étape `files-import` qui s'exécute
avant l'application, ne désempaquète jamais par-dessus des fichiers existants et effectue son travail une seule fois. Ne l'activez pas sur un
site en cours d'exécution : l'étape s'arrête avec une erreur si le disque contient déjà des fichiers, et le pod ne
démarre pas. *(Code uniquement : lu depuis `App_GKE/files_backup.tf` ; ni la sauvegarde ni la restauration des
fichiers de MongoDB n'ont été exécutées sur ce module.)*

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. Seul le paramètre de rétention du job de sauvegarde change ; la charge de travail n'est pas modifiée. ~2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Lu à partir du code du socle ; cette étape n'a pas été exécutée sur ce module.*

```bash
kubectl get cronjobs -n "$NS"                                                        # …-files-export, no …-db-export
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

**Une copie personnelle.** Outre la sauvegarde planifiée, vous pouvez effectuer vous-même un instantané du disque de la PVC, ce qui ne nécessite rien de supplémentaire :

```bash
PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
gcloud compute snapshots create "rocketchat-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
  --source-disk-zone="$ZONE" --project="$PROJECT"
gcloud compute snapshots list --project="$PROJECT" --filter="name~rocketchat-lab"
```

Un instantané (snapshot) de disque d'un MongoDB en cours d'exécution est cohérent en cas de crash ; MongoDB récupère à partir de son journal. Pour une copie propre, arrêtez-le d'abord (`kubectl scale sts "$SERVICE" -n "$NS" --replicas=0`), faites l'instantané, puis repassez l'échelle à 1. *Code uniquement : rien de tout cela n'a été exécuté sur ce module.*

#### Pour aller plus loin {#explore-further-13}

- **Un dump logique.** Le Dockerfile installe uniquement `mongodb-org-server` et `mongodb-mongosh`, de sorte que `mongodump` n'est pas présent dans l'image. `kubectl port-forward` se connecte à la boucle locale (loopback) du pod, ce qui vous permet, depuis un poste de travail disposant des outils de base de données MongoDB, d'exécuter `kubectl port-forward -n "$NS" pod/"$SERVICE-0" 27017:27017` et, dans un autre shell, `mongodump --uri="mongodb://127.0.0.1:27017/rocketchat?directConnection=true" --archive=rocketchat.archive --gzip`, puis de copier l'archive vers `gs://gcs-$SERVICE-backups/`. *Non exécuté sur ce module.*

#### Points de vigilance {#watch-out-for-15}

- Le bucket de sauvegardes est supprimé avec le déploiement, tout comme les archives qu'il contient. Copiez-en une ailleurs si vous souhaitez la conserver.
- Les instantanés de disque ne sont **pas** supprimés avec le déploiement — supprimez-les vous-même (tâche 6).
- Un `kubectl scale` manuel est annulé par la prochaine **Mise à jour**, qui rétablit un réplica.

#### Rétablir {#revert-13}

```hcl
backup_retention_days = 7
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** comprendre pourquoi les scripts SQL personnalisés ne peuvent pas s'exécuter sur Rocket.Chat.

**Vous allez :** apprendre pourquoi chaque champ de ce groupe est inactif sur Rocket.Chat.
**Durée :** 5 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. Non applicable à RocketChat (pas de base de données SQL). (par ex., false) |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL personnalisés. Non applicable à RocketChat. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe du chemin dans le bucket GCS pour les scripts SQL. Non applicable à RocketChat. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. Non applicable à RocketChat. (par ex., false) |

**Ce qui s'applique ici.** Le job custom-SQL exécute les fichiers `.sql` sur la base de données Cloud SQL de l'application. Rocket.Chat n'en a pas — son MongoDB n'est pas une base de données SQL —, le socle ne crée donc aucun job, quels que soient ces réglages. Ne l'activez pas pour observer une erreur : la protection « non NONE » du socle ne se déclenche pas sur ce module (lab 16). *(Code uniquement.)*

#### Étape 1 — Configurer {#step-1--configure-16}

Rien à modifier. Pour modifier les données de Rocket.Chat, utilisez son interface d'administration ou son API REST.

#### Étape 2 — Appliquer {#step-2--apply-16}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Le chemin « sans base de données » est vérifié sur Homepage_GKE (exécuté de manière représentative le 18/11/2026).*

```bash
kubectl get jobs -n "$NS" | grep -c custom-sql      # 0
```

#### Points de vigilance {#watch-out-for-16}

- Ne modifiez jamais manuellement les fichiers sous `/data/db` ; passez par Rocket.Chat.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre le load balancer de l'API Gateway derrière lequel Rocket.Chat s'exécute déjà, le basculer vers votre propre domaine si vous en avez un et contrôler son IP statique.

**Vous allez :** inspecter la Gateway, le certificat et la sonde de santé créés par le socle · basculer éventuellement vers votre propre domaine et y pointer le paramètre `ROOT_URL` de Rocket.Chat · comprendre l'effet d'un renommage de l'IP statique.
**Durée :** 30 min · **Coût :** un Application Load Balancer externe global et une IP statique globale — qui font déjà partie du socle · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la capacité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds GKE. Le tag 'nfsserver' est requis lorsque enable_nfs est à true. (ex. : ['allow-ingress', 'nfsserver']) Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Activer la configuration d'un domaine personnalisé via Kubernetes Gateway API avec des certificats SSL. (ex. : false) |
| `application_domains` | `[]` | **Non** | Liste des domaines personnalisés pour l'application (par ex., ['rocketchat.example.com']). |
| `reserve_static_ip` | `true` | Oui | Réserver une IP externe statique. Recommandé pour la production. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour une génération automatique. |
| `gateway_backend_stage` | `"dev"` | Oui | Étape Cloud Deploy dont le Service est ciblé par le HTTPRoute de la Gateway. Uniquement pertinent lorsque enable_cloud_deploy est à true. (ex. : 'dev') |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**Ce sont les valeurs par défaut de Rocket.Chat : la ligne de base s'exécute déjà derrière la Gateway** (Tâche 1, étape 3),
donc les appliquer ne change rien. Utilisez ce lab pour inspecter la Gateway, puis déplacez-la vers votre
propre domaine (`application_domains = ["chat.example.com"]`, puis un enregistrement `A` pointant vers l'IP
de la Gateway) ou, dans la section *Explore further*, désactivez-la. Une fois le domaine défini, l'URL de service de la plateforme — et
par conséquent le `ROOT_URL` de Rocket.Chat — devient `https://chat.example.com` au prochain démarrage du pod.

#### Étape 2 — Appliquer {#step-2--apply-17}

Uniquement si vous définissez un domaine : **Update** (attention : `enable_custom_domain` ne prend pas en charge la mise à jour à chaud). La Gateway `$PREFIX-gateway`, l'HTTPRoute, `HealthCheckPolicy`, `GCPBackendPolicy` et l'IP globale `$SERVICE-gateway-ip` existent déjà ; un certificat pour votre domaine est ajouté et le pod redémarre. Comptez ~10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/info

curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/info"   # 200
kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep "Starting Rocket.Chat"   # ROOT_URL=https://<a-b-c-d>.nip.io
```

Une nouvelle Gateway peut renvoyer une erreur `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé l'état `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette fenêtre. Le test d'enregistrement a observé exactement cela : une erreur 503 après la recréation du StatefulSet, qui s'est résolue dès que le backend est passé à l'état HEALTHY.

#### Pour aller plus loin {#explore-further-14}

- **Confirmer qu'il n'y a pas de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé sous la forme `ClusterIP`, de sorte que rien n'atteint le pod en contournant IAP ou Cloud Armor. `NodePort` n'est pas converti et ses ports de nœud ne se trouvent pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Désactiver la Gateway** avec `enable_custom_domain = false` : le Service devient un vrai `LoadBalancer` doté de sa propre adresse IP HTTP en clair, et `ROOT_URL` adopte la nouvelle adresse `http://<ip>` au prochain démarrage du pod. Rocket.Chat sert alors les mots de passe en HTTP ; conservez la Gateway.
- **Renommage de l'IP statique (non compatible avec la mise à jour à chaud) :** `static_ip_name = "lab-gke-ip"` réattribue l'adresse de la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat et nouveau `ROOT_URL`.

#### Points de vigilance {#watch-out-for-17}

- Le changement d'adresse publique déplace `ROOT_URL` en même temps. Les applications mobiles et de bureau de Rocket.Chat, les liens d'invitation ainsi que toute intégration OAuth ou webhook configurée avec l'ancienne adresse doivent être mis à jour manuellement. Rocket.Chat stocke également son propre paramètre **Site URL** ; vérifiez **Administration → Settings → General** après un déplacement.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également l'adresse mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-14}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
```

C'est la configuration de base. Si vous avez désactivé la Gateway, le fait de la réactiver crée une nouvelle IP globale,
un nouvel hôte `nip.io` et un nouveau certificat : réexécutez la tâche 1, étape 3 pour actualiser `HOST`, `URL` et `LB_IP`.
Supprimez tout enregistrement DNS que vous avez créé.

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

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous accédez à la propre page de connexion de Rocket.Chat. Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé d'IAP.

#### Pour aller plus loin {#explore-further-15}

- **IAP bloque les applications mobiles et de bureau de Rocket.Chat, les webhooks entrants et les rappels de notifications push**, qui ne peuvent pas finaliser une connexion Google via le navigateur. IAP convient à un usage interne de Rocket.Chat exclusivement via navigateur. *Non mesuré sur ce module.*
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

`curl` vers `https://$HOST/api/info` renvoie à nouveau 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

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

#### Pour aller plus loin {#explore-further-16}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/info"; done | sort | uniq -c`) — une fois que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor ne protège que la Gateway. Une IP L4 externe restante sur le Service (section *Pour aller plus loin* du Lab 19) n'est pas protégée.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-16}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La stratégie est détachée et supprimée. La passerelle reste, car `enable_custom_domain` est activé dans le socle.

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

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/api/info" >/dev/null     # generate some traffic, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-17}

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

2. **Mettez à l'échelle (scale)** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration, pas un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le nouvel apply suivant). Le HPA ne réduit jamais la mise à l'échelle en dessous de 1 réplica, donc `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** (mettre à jour) sur la page des détails du déploiement ; une nouvelle image est build et le StatefulSet remplace son pod (il s'arrête d'abord, prévoyez donc une courte interruption).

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

6. **Regardez à l'intérieur du MongoDB intégré** — il n'est accessible que depuis l'intérieur du conteneur :

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- mongosh --quiet --eval 'rs.status().members[0].stateStr'   # PRIMARY
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- mongosh --quiet rocketchat --eval 'db.stats().dataSize'
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /data/db                                              # disk headroom
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" --tail=50      # entrypoint and Rocket.Chat output
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- tail -20 /tmp/mongod.log   # MongoDB's own log (not in Cloud Logging)
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="rocketchat"` pour l'application seule, ou `severity>=ERROR` en cas d'échecs.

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
- **Rocket.Chat ne passe jamais à l'état Ready :** lisez les lignes du point d'entrée dans les logs du pod (Tâche 2, étape 2). Un blocage avant *rs0 is PRIMARY* signifie que MongoDB n'a pas démarré — lisez `/tmp/mongod.log` (Tâche 4) et vérifiez que `/data/db` est le PVC en bloc (`df -h /data/db`), et non un montage FUSE. Au-delà, Rocket.Chat démarre ; la sonde de démarrage (startup probe) autorise environ 7,5 minutes.
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` renvoie `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement en arrière-plan.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; le pod de Rocket.Chat utilise la totalité de l'allocation de requête de mémoire par défaut), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de CPU du projet — réduisez les autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La Gateway renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la Gateway nécessite un `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas instructif ; fiez-vous à la réponse HTTP passant par l'équilibreur de charge.
- **Un paramètre "appliqué" mais rien n'a changé :** vérifiez la section *Watch out for* (Attention à) du lab — `enable_api_key`, chaque paramètre Redis et Cloud SQL (Labs 15 à 18), `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle), ainsi que les clés d'objet mal orthographiées (ignorées silencieusement).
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

### Notes spécifiques à Rocket.Chat pour les tâches 3 à 6 {#rocketchat-specific-notes-for-tasks-36}

- **Jour 2 — conservez exactement un réplica.** Chaque réplica est un Rocket.Chat indépendant avec son propre
  MongoDB et son propre disque (Lab 4). Il n'existe pas de moyen pris en charge pour étendre ce module horizontalement.
- **Jour 2 — surveillez le disque.** Tous les messages et, par défaut, tous les fichiers importés (GridFS) résident sur le
  PVC de 20 GiB. Vérifiez `df -h /data/db` (Tâche 3, étape 6) ; un disque plein arrête MongoDB. Agrandir le PVC
  est une opération Kubernetes sur la réclamation existante — `stateful_pvc_size` n'affecte que les nouveaux PVC.
- **Jour 2 — effectuez une sauvegarde avant chaque mise à niveau.** Prenez un instantané de disque (Lab 17) avant de modifier
  `application_version` ; les migrations de données de Rocket.Chat ne sont pas réversibles.
- **Résolution des problèmes — `exitCode 137` et nombre croissant d'échecs de la sonde de démarrage.** Un arrêt par la sonde, et non
  un manque de mémoire (out-of-memory) : MongoDB ou Rocket.Chat met trop de temps à démarrer. Le parcours de test a rencontré exactement ce cas
  lorsque `/data/db` utilisait GCS FUSE ; confirmez `stateful_pvc_enabled = true`.
- **Résolution des problèmes — chaque redémarrage est un arrêt non propre de MongoDB.** Le point d'entrée lance `mongod`
  en arrière-plan puis se remplace par Rocket.Chat, de sorte qu'à la terminaison du pod, rien n'arrête
  proprement MongoDB ; il est tué avec le conteneur et relit son journal au prochain démarrage. Attendez-vous à ce que
  `mongod.log` indique une récupération après chaque redémarrage. *Lu à partir du point d'entrée, non mesuré.*
- **Résolution des problèmes — le mot de passe de l'administrateur ne fonctionne pas.** Le secret contient le *premier* mot de passe.
  Un site créé avant que le module ne crée l'administrateur conserve celui défini par son premier visiteur dans l'assistant
  de configuration ; `admin` n'est créé que lorsqu'aucun administrateur n'existe.
- **Résolution des problèmes — les liens ou les connexions pointent vers le mauvais hôte.** `ROOT_URL` provient de l'URL du service
  au démarrage du pod (Lab 19) ; redémarrez le pod après un changement d'adresse et vérifiez le paramètre Site URL de Rocket.Chat.
- **Suppression (Tear-down).** La suppression du déploiement supprime l'espace de noms, mais **les PVC et les instantanés de disque
  lui survivent** : `kubectl get pvc -A | grep "$SERVICE"` avant la suppression, et
  `gcloud compute disks list --filter="name~pvc"` / `gcloud compute snapshots list --filter="name~rocketchat-lab"`
  après. La suppression du disque supprime définitivement tous les messages.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | La description du module. (par exemple, « RocketChat GKE : déployer la base de données vectorielle haute performance RocketChat sur GKE Autopilot. ») |
| `module_documentation` | voir `variables.tf` | **Non** | L'URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Spécifie les noms des modules dont dépend ce module, dans l'ordre où ils doivent être déployés. (par ex., ["Services_GCP"]) |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | `110` | **No** | Specify the module cost. (e.g., 50) |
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
| `container_port` | `3000` | Oui | Port TCP sur lequel le conteneur RocketChat écoute. Pour RocketChat, il s'agit toujours de 6333 (défini via Rocket_Common) ; cette variable n'est pas transmise à App_GKE et n'a aucun effet. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire pour le conteneur RocketChat. Lorsqu'elle est définie, remplace cpu_limit et memory_limit. Exemple : &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Non référencée — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du service Kubernetes. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration du build. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Cloud SQL Auth Proxy socket mount path. Not referenced — RocketChat has no Cloud SQL database. |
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
| `database_type` | `"NONE"` | **No** | Moteur de base de données Cloud SQL. Non référencé — RocketChat n'a pas de base de données SQL ; le database_type est fixé à NONE par RocketChat_Common. |
| `sql_instance_name` | `""` | **No** | Nom d'une instance Cloud SQL existante. Non référencé — RocketChat n'a pas de base de données SQL. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Nom de base pour l'instance Cloud SQL intégrée (inline). Non référencé — RocketChat n'a pas de base de données SQL. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré (inline). Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `application_database_name` | `"rocketchatdb"` | Yes | Nom de la base de données pour Cloud SQL. Non référencé — RocketChat n'a pas de base de données SQL. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles (Foundations) dérivent le nom réel de la base de données à partir du seul NOM DE SERVICE (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"rocketchatuser"` | Yes | Utilisateur de base de données pour Cloud SQL. Non référencé — RocketChat n'a pas de base de données SQL. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles (Foundations) dérivent l'utilisateur réel à partir du seul NOM DE SERVICE (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `enable_postgres_extensions` | `false` | Yes | Activer les extensions PostgreSQL. Non référencé — RocketChat n'a pas de base de données SQL. |
| `postgres_extensions` | `[]` | Yes | Extensions PostgreSQL à installer. Non référencé — RocketChat n'a pas de base de données SQL. |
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
| Lab 3 — Application Identity | Figer la version de Rocket.Chat, renommer ce que voient les opérateurs, et voir pourquoi `enable_api_key` n'a aucun effet sur Rocket.Chat |
| Lab 4 — Runtime & Scaling | Dimensionner le pod Rocket.Chat unique, comprendre pourquoi il doit rester un seul réplica, choisir entre VPA et HPA, et redimensionner le pod en cours d'exécution |
| Lab 5 — Variables d'environnement et secrets | Injectez une configuration en clair et des secrets Secret Manager dans le pod, et observez les valeurs ayant l'apparence d'identifiants être automatiquement déplacées vers un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Façonner le service Kubernetes (ports, affinité), la stratégie de déploiement progressif et le délai de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans perturber le trafic |
| Lab 7 — StatefulSet / PVC | Inspecter le disque persistant utilisé par le MongoDB intégré, **prouver** la persistance avec une séquence écriture–redémarrage–lecture, et apprendre pourquoi le PVC ne doit jamais être désactivé |
| Lab 8 — Quota de ressources | Plafonnez la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les rolling updates continuent de fonctionner |
| Lab 9 — Fiabilité | Maintenez l'application disponible pendant les mises à niveau des nœuds avec un PodDisruptionBudget et répartissez les réplicas entre les zones |
| Lab 10 — Observability | Lire les sondes `/api/info` de Rocket.Chat, comprendre pourquoi le budget de démarrage est long, et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Activer le montage NFS partagé (Rocket.Chat ne l'utilise pas) et apprendre pourquoi MongoDB ne doit jamais y être déplacé |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire depuis le conteneur (racine) Rocket.Chat, et le chiffrer avec CMEK |
| Lab 15 — Redis Cache | Constatez que ce groupe n'a aucun effet : le module n'injecte jamais Redis |
| Lab 16 — Database Backend | Comprendre le MongoDB intégré de Rocket.Chat et pourquoi chaque paramètre Cloud SQL de ce groupe est inerte |
| Lab 17 — Backup & Maintenance | Voir comment le disque est sauvegardé sans base de données, et ajouter un instantané de disque ou un `mongodump` personnel |
| Lab 18 — Custom SQL Scripts | Comprendre pourquoi les scripts SQL personnalisés ne peuvent pas s'exécuter sur Rocket.Chat |
| Lab 19 — Access & Networking | Inspecter l'équilibreur de charge Gateway API derrière lequel Rocket.Chat s'exécute déjà, le déplacer vers votre propre domaine et contrôler son IP statique |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google devant Rocket.Chat avec IAP, et voir l'impact sur ses applications mobiles et de bureau |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
