---
title: "Element sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Element sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Element_GKE.md @ ce7fdd13 sha256:848bdac24e59 -->

# Element sur GKE Autopilot — Guide de lab {#element-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Element_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (Tâches 1 à 2) environ 30 à 50 minutes, dont la majeure partie est consacrée à l'attente du build
de l'image, du premier déploiement et du certificat de la Gateway ; chaque lab de fonctionnalité prend 5 à 40 minutes ; l'ensemble
des labs de bout en bout prend environ 6 à 7 heures.

Element est le client web open-source pour **Matrix**, le protocole de chat fédéré et chiffré de bout en bout. C'est une application monopage statique : le navigateur la télécharge et communique ensuite **directement** avec un homeserver (serveur d'accueil) Matrix (tel que Synapse), où résident les comptes, les salons et les messages. Le module **Element on GKE Autopilot** exécute uniquement le client — pas de homeserver. Il construit une image de wrapper légère avec Cloud Build (`FROM vectorim/element-web:<tag>` ; `application_version =
"latest"` est mappé sur la version épinglée `v1.12.38` via l'argument de build `ELEMENT_VERSION`) dont le point d'entrée (entrypoint) écrit `/app/config.json` à partir des variables d'environnement `HOMESERVER_URL` et `HOMESERVER_NAME`, puis lance nginx sur le port **80**. Laissées vides, celles-ci pointent vers le homeserver public `matrix.org` (`https://matrix-client.matrix.org`). Le module l'exécute sous forme de **Deployment** sans état sur le cluster GKE Autopilot partagé, publié via une passerelle (Gateway) avec un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`. Il n'y a **pas de base de données Cloud SQL** (`database_type = "NONE"`), pas de proxy sidecar, pas de job d'initialisation, pas de secret généré, pas de Redis, pas de NFS et pas de disque persistant. Les éléments spécifiques à Element (le Dockerfile et le point d'entrée du wrapper, le port, les sondes `/` et les variables du homeserver) proviennent de la configuration de l'application Element partagée ; tout le reste — réseau, jobs, sécurité et surveillance — provient du socle App_GKE.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur le chat Matrix. C'est un ensemble de labs en un : chacun déploie et vérifie une ligne de base (baseline), puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployez une ligne de base avec les valeurs par défaut et vérifiez-la, ce qui inclut la lecture de l'élément `config.json` généré et la connexion via Element au homeserver. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la ligne de base, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière (rollback). Element n'ayant pas de base de données, les labs sur la base de données, les sauvegardes et le SQL personnalisé (16 à 18) montrent plutôt les barrières de sécurité (guardrails) qui refusent ces fonctionnalités.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Task 1 | 1 | Déployer Element avec les valeurs par défaut, lire le fichier `config.json` généré, se connecter via ce dernier à un homeserver Matrix et trouver chaque ressource créée | 30–50 min | Baseline | Un compte Matrix (matrix.org ou votre propre homeserver) pour se connecter |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rediriger Element vers un autre homeserver Matrix sans reconstruire l'image, et constater que le nom d'affichage et la description n'ont aucun effet sur ce module | 15 min | No | URL de votre propre homeserver (facultatif) |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Augmenter la limite du HPA, comprendre pourquoi `min_instance_count` reste à 1 sur ce module, choisir entre VPA et HPA, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création | 25 min | Yes (more pods) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer la conversion automatique des valeurs ressemblant à des identifiants en Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isoler l'espace de noms Element avec une NetworkPolicy, ajuster les délais d'arrêt et de déploiement, et confirmer que le chemin de la passerelle (Gateway) dessert toujours le trafic | 20 min | No | Service mesh / MCS need platform features (optional) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque par réplica et prouver une séquence écriture–redémarrage–lecture — et comprendre pourquoi Element lui-même n'en a pas besoin | 35 min | Yes (a 10 GiB disk per pod) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec une ResourceQuota dimensionnée pour que les mises à jour progressives (rolling updates) fonctionnent toujours | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi le PodDisruptionBudget de la ligne de base ne permet aucune éviction du pod unique d'Element, choisir un paramètre qui autorise le vidage des nœuds (node drains), et ajouter une répartition par zone | 15 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS partagé dans le pod Element, prouver qu'un fichier qui s'y trouve survit à un redémarrage, et voir pourquoi Element n'a rien à y placer | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, prouver qu'une écriture atteint le bucket, et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Activer Redis pour voir exactement quelles variables le module injecte (Element n'en lit aucune), et voir comment un mot de passe les modifie | 15 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Confirmer qu'Element s'exécute sans base de données, et observer le plan refuser un moteur de base de données ainsi que les fonctionnalités spécifiques aux bases de données | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Comprendre pourquoi la sauvegarde de la base de données n'a rien à exporter sur Element, constater que le paramètre de rétention n'a aucun effet, et observer le plan refuser une importation | 10 min | No | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Observer le plan refuser des scripts SQL personnalisés sur un module sans base de données | 5 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Relire la configuration de l'équilibreur de charge Gateway API par lequel Element est publié par défaut, son certificat `nip.io` et sa sonde de santé, et ajouter votre propre domaine | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le client web Element depuis la plateforme RAD, lire la configuration du homeserver générée, se connecter via ce dernier et localiser toutes les ressources qu'il provisionne dans le cluster et le projet.
- Rediriger Element vers un autre homeserver Matrix en modifiant la configuration au lieu de reconstruire l'image.
- Modifiez n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouvez que chaque modification a bien pris effet en relisant la charge de travail, le job, le bucket ou la politique déployés.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas, ainsi que les garde-fous qui refusent les fonctionnalités de base de données sur une application qui n'en a pas.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry
  et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer
  vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà
  dans le projet cible et, sinon, le provisionne avant ce module (voir la
  tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Secret Manager et Monitoring. `kubectl` nécessite au moins **Développeur Kubernetes Engine** (Kubernetes Engine Developer).
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- Un **compte Matrix** pour vous connecter — sur le homeserver public `matrix.org` (par défaut) ou sur votre propre Synapse ou Dendrite. Le module ne déploie aucun homeserver.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="element"            # application_name (Group 3) — also the container name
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
export WL="deploy/$SERVICE"                # Element runs as a Deployment
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"

# incluster - run curl from a throwaway pod inside the namespace
incluster() { kubectl run "lab-curl-$RANDOM" -n "$NS" --rm -i --restart=Never --quiet \
  --image=curlimages/curl -- "$@"; }
```

Exécutez à nouveau le bloc de nom dérivé après la tâche 1, une fois que l'espace de noms existe. Deux variables supplémentaires proviennent du déploiement en cours et sont définies dans la tâche 1 : `HOST` (le nom d'hôte HTTPS public) et `URL`. Certaines commandes de base ci-dessous indiquent `LB_IP` ; la tâche 1 la définit à l'adresse du Gateway.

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

Ce que les valeurs par défaut vous apportent : un pod Element (limites de 500m CPU / 512 Mio) en tant que **Deployment** avec un réplica et un HPA pouvant le porter à trois (`max_instance_count = 3` ; le minimum est fixé à 1 par la configuration d'Element — voir le lab 4) ; un PodDisruptionBudget (car le maximum est supérieur à 1) ; aucune base de données, aucun proxy Cloud SQL, aucun NFS, aucun Redis et aucun disque persistant ; le homeserver laissé vide, de sorte que le fichier `config.json` généré pointe vers `matrix.org` ; une Gateway dotée d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`, `reserve_static_ip = true`) ; et un bucket, `gcs-<service>-backups`, que le socle crée toujours (`create_cloud_storage = false`, donc aucun autre bucket).

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Element (GKE)** dans la liste des **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'onglet **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis build l'image du conteneur wrapper avec Cloud Build (`FROM vectorim/element-web:v1.12.38`), crée l'espace de noms et le bucket de sauvegardes, puis le Deployment, le HPA, le PodDisruptionBudget et la Gateway. Il n'y a pas de job d'installation : l'entrypoint écrit `config.json` à chaque démarrage du conteneur. Un premier déploiement prend approximativement **15 à 30 minutes** (le build de l'image et, sur un projet vierge, Services_GCP dominent).

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply tenant compte de Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique un succès, relancez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à un Deployment `$SERVICE` avec un pod (`1/1` — aucun sidecar), un HPA `$SERVICE` avec `MINPODS 1  MAXPODS 3`, un PodDisruptionBudget `$PREFIX-pdb`, aucun Job ou CronJob, et une Gateway `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est activée, le service Element est créé en tant que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP (lab 20) ou Cloud Armor (lab 21).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP où les ressources sont déployées. (ex. 'mon-projet-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** `/` est le chemin des sondes de démarrage, de vivacité (liveness) et de disponibilité (readiness), ainsi que du test de disponibilité (uptime check) de la Gateway, qui requiert un `200` littéral. nginx y répond avec la page `index.html` d'Element dès qu'il est à l'écoute :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"             # 200
   curl -s "${URL}/config.json"; echo                              # the generated configuration
   ```

   Valeur `config.json` attendue avec les valeurs par défaut : `"base_url": "https://matrix-client.matrix.org"` et `"server_name": "matrix.org"`, plus `"brand": "Element"`, `"disable_guests": false` et `"default_theme": "light"`. Ces trois derniers sont fixés dans l'entrypoint (`Element_Common/scripts/element-entrypoint.sh`) ; seules les deux valeurs du homeserver proviennent du formulaire.

   > Un certificat géré par Google et une Gateway flambant neufs peuvent prendre **5 à 15 minutes** après la fin du déploiement avant que HTTPS ne réponde, et le certificat jusqu'à une heure. En attendant, accédez au pod via un port-forward : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, puis `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/`. (Lisez d'abord le port du Service avec `kubectl get svc "$SERVICE" -n "$NS"`.)

2. **Vérifiez les éléments attribués à Element :**

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "HOMESERVER_URL=[$HOMESERVER_URL] HOMESERVER_NAME=[$HOMESERVER_NAME]"'
   # both empty in the baseline — the entrypoint then falls back to matrix.org
   kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /app/config.json
   kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}{.spec.template.spec.containers[0].imagePullPolicy}{"\n"}'
   # .../element:latest   Always
   ```

   Le socle injecte également ses variables génériques `APP_NAME`, `APP_VERSION`, `DB_*` et `GKE_SERVICE_URL` ; Element, qui est une page statique, n'en lit aucune.

3. **Connexion.** Ouvrez `$URL` dans un navigateur. Element affiche sa page d'accueil pour le homeserver configuré ; choisissez **Sign in** et utilisez votre compte Matrix. La connexion, et chaque message ultérieur, va **de votre navigateur au homeserver** — le pod Element sert uniquement des fichiers statiques et ne voit jamais votre mot de passe ni vos messages. Il n'y a pas de compte administrateur ni rien dans Secret Manager. *Non exercé dans la base de référence réutilisée ; il s'agit du parcours propre d'Element.*

4. **Voir ce que le socle a provisionné :**

   ```bash
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"   # gcs-$SERVICE-backups only
   gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"           # none from Element
   ```

   *Le déploiement de référence et la réussite de sa vérification du Groupe 4 ont été enregistrés le 12-08-2026. Les commandes exactes ci-dessus ne faisaient pas partie de cet enregistrement.*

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
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "GKE Dashboard"   # GKE Application - GKE Dashboard (…)
```

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `GKE Application - GKE Dashboard (…)` — sur ce module, le titre ne suit pas `application_display_name` (voir le lab 3). Google envoie un e-mail de vérification aux nouvelles adresses de notification.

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

> **Objectif :** Pointer Element vers le homeserver Matrix de votre choix sans reconstruire l'image, et découvrir quels champs d'identité n'ont aucun effet sur ce module et lesquels ne doivent jamais changer.

**Vous allez :** repointer Element vers un autre homeserver et lire le fichier `config.json` régénéré · constater que le nom d'affichage et la description n'affectent aucun élément sur ce module · voir à quoi correspond `application_version`.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** une URL de homeserver Matrix (optionnel — n'importe quel homeserver public convient). Le composant `support_users` du lab 2 permet l'existence du tableau de bord.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"element"` | **Non** | Identifiant interne de l'application. Utilisé dans les noms de déploiement Kubernetes, Artifact Registry et Secret Manager. (par ex., 'element') |
| `application_display_name` | `"Element"` | Oui | Nom explicite de l'application. Affiché dans l'interface utilisateur de la plateforme et les tableaux de bord de surveillance. (par ex., 'Element') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (par ex., 'Client web Element Matrix sur GKE') |
| `application_version` | `"latest"` | Oui | Tag de l'image Element pour le suivi des déploiements. 'latest' résout vers un tag element-web connu et validé (pinned) au moment du build. (par ex., 'latest', 'v1.12.38') |
| `homeserver_url` | `""` | Oui | URL de base du homeserver Matrix auquel Element se connecte. Écrit dans /app/config.json au démarrage du conteneur. Laissez vide pour utiliser par défaut le homeserver public matrix.org (par ex. 'https://matrix.example.org'). |
| `homeserver_name` | `""` | Oui | Nom du serveur Matrix (identité de délégation) annoncé par Element, généralement le domaine nu de votre homeserver. Laissez vide pour utiliser 'matrix.org' par défaut (par ex. 'example.org'). |

#### Ce qui est actif sur ce module {#what-is-live-on-this-module}

**Le nom d'affichage et la description n'ont aucun effet ici.** Le socle (foundation) récupère ces deux éléments depuis la configuration de l'application Element, et non depuis ces champs de formulaire (`App_GKE/modules.tf:40-41`, `:179-180`). Or, cette configuration n'en définit aucun — le titre du tableau de bord est donc la valeur de repli `GKE Application` du socle quel que soit votre texte, et la description est vide. *Code uniquement.*

**Les champs du homeserver constituent la partie active de ce groupe.** Le wrapper Element transmet `homeserver_url` et `homeserver_name` au pod sous les formes `HOMESERVER_URL` et `HOMESERVER_NAME` (`Element_GKE/element.tf:47-50`). Le point d'entrée (entrypoint) de l'image les écrit dans `/app/config.json` à chaque démarrage du conteneur, en se repliant sur `https://matrix-client.matrix.org` et `matrix.org` lorsqu'ils sont vides (`Element_Common/scripts/element-entrypoint.sh:10-11`). Une modification entraîne par conséquent un redémarrage de pod, et non un rebuild d'image.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab Element"                        # accepted; see above
homeserver_url           = "https://matrix.example.org"         # your homeserver's client API base URL
homeserver_name          = "example.org"                        # its server name (the part after ':' in user IDs)
```

Si vous n'avez pas de homeserver personnel, utilisez n'importe quel serveur public sur lequel vous possédez un compte ; Element a seulement besoin que l'API client-serveur soit accessible depuis votre **navigateur**.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Les variables d'environnement du Deployment changent, le pod fait donc l'objet d'un retour arrière ou d'un remplacement (RollingUpdate : le nouveau pod devient Ready avant l'arrêt de l'ancien). Aucun build Cloud Build ne s'exécute. ~3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Code uniquement pour la modification du homeserver : le déploiement des variables d'environnement correspond au comportement du socle vérifié sur `App_GKE` (Groupe 5) ; la réécriture de `config.json` est lue depuis le point d'entrée et ne faisait pas partie de la base de référence réutilisée.*

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$HOMESERVER_URL $HOMESERVER_NAME"'   # your values
curl -s "${URL}/config.json"; echo                          # base_url / server_name now yours
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "GKE Dashboard"
# still "GKE Application - GKE Dashboard (…)" — the display name did not reach it
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

Rechargez Element dans le navigateur (un rechargement forcé, l'ancien `config.json` pouvant être mis en cache) : la page de connexion affiche désormais le nom de votre homeserver.

#### Pour aller plus loin {#explore-further-1}

- Vérifiez le homeserver avant de rejeter la faute sur Element : `curl -s https://matrix.example.org/_matrix/client/versions` doit renvoyer du JSON listant `versions`. Si ce n'est pas le cas, Element affiche un message indiquant qu'il est impossible de se connecter au homeserver, même si le pod est sain.
- **Montée de version :** définissez `application_version` sur un tag de version element-web dans le formulaire `vX.Y.Z` (consultez la page des releases d'element-web ; `v1.12.38` est la valeur par défaut épinglée). Le wrapper le transmet au Dockerfile sous la forme `ELEMENT_VERSION`, de sorte qu'un tag inexistant sur Docker Hub fait échouer l'étape Cloud Build et le pod conserve son image précédente. Surveillez **Cloud Build → History**, puis lisez l'image avec `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Le comportement de build personnalisé et de `imagePullPolicy: Always` est vérifié sur `Odoo_GKE` ; *aucune montée de version n'a été exécutée sur Element.*

#### Points de vigilance {#watch-out-for-1}

- `application_version = "latest"` ne suit **pas** la dernière version d'Element : la configuration l'associe à la version épinglée `v1.12.38`. Définissez un tag explicite pour effectuer une mise à niveau.
- `homeserver_name` doit correspondre au nom de serveur déclaré par le homeserver lui-même ; une non-correspondance se traduit par des ID utilisateur qu'Element ne peut pas résoudre, et non par une erreur de déploiement.
- Chaque navigateur ayant déjà chargé Element conserve l'ancien homeserver jusqu'au rechargement de la page.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Element"
application_description  = "Element — Matrix web client on GKE Autopilot"
application_version      = "latest"     # only if you bumped it; triggers another build
homeserver_url           = ""
homeserver_name          = ""
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et apprendre quels paramètres d'exécution ne sont appliqués que lors de la création de la charge de travail.

**Vous allez :** augmenter la limite supérieure du HPA · constater qu'une valeur de `min_instance_count` augmentée n'atteint pas le HPA · allonger le délai d'attente du répartiteur de charge (load-balancer) · modifier la taille du pod et voir son remplacement · activer le VPA.
**Durée :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de CPU et de mémoire (Autopilot facture les demandes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour un provisionnement d'infrastructure seul. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active le dimensionnement automatique vertical des pods (VPA) pour ajuster automatiquement les requêtes de CPU et de mémoire. Recommandé pour GKE Autopilot afin de réduire les coûts. |
| `container_image_source` | `"custom"` | **Non** | Détermine la source de l'image de conteneur. Element est fourni sous forme de build CUSTOM léger (FROM vectorim/element-web) afin que le point d'entrée puisse injecter le config.json du homeserver au démarrage ; conservez 'custom'. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods. Doit être d'au moins 1 pour GKE. |
| `max_instance_count` | `3` | Oui | Nombre maximal de réplicas de pods. Sert de plafond de coûts. |
| `container_image` | `""` | Oui | URI de l'image de conteneur. Laissez vide pour utiliser l'image Element par défaut (par ex. 'us-docker.pkg.dev/my-project/my-repo/element:latest'). |
| `container_port` | `80` | Oui | Port TCP sur lequel Element (nginx) écoute à l'intérieur du conteneur. Par défaut à 80. |
| `container_resources` | voir `variables.tf` | Oui | Limites de ressources CPU et mémoire pour le conteneur Element. Element est léger ; 500m de CPU et 512Mi de mémoire suffisent pour un trafic modéré. |
| `timeout_seconds` | `60` | Oui | Nombre maximal de secondes pendant lesquelles l'équilibreur de charge attend la réponse d'un pod backend. Plage valide : 0–3600. (par exemple, 60) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' ou 'h2c'. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur depuis son registre source vers Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux (rate limits) de Docker Hub. |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un sidecar Cloud SQL Auth Proxy. Element n'utilise pas de base de données — laissez à false. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers pour le socket Unix Cloud SQL Auth Proxy. Non utilisé par Element. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |

**Ce qui est actif sur ce module.** La configuration d'Element fixe le nombre minimal de réplicas à **1** (`min_instance_count = 1` dans `Element_GKE/element.tf:36`), et le socle récupère ce minimum depuis cette configuration plutôt que depuis le formulaire (`App_GKE/modules.tf:74`, `:213`). Par conséquent, `min_instance_count` est accepté mais ignoré ; seul `max_instance_count` déplace le HPA. Pour une page statique servie par nginx, un seul réplica suffit généralement — la limite supérieure est là pour les pics de trafic. `container_port` est également issu de la configuration (80) et non du formulaire. En revanche, les tailles de ressources *sont* transmises via la configuration d'Element, de sorte que `container_resources` définit la taille du pod : ses valeurs `cpu_limit` et `memory_limit` atteignent le pod, contrairement à ses requêtes.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # accepted, but the Element configuration keeps the floor at 1
max_instance_count = 5          # HPA ceiling / cost cap — this one is live
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
container_resources = {
  cpu_limit    = "2000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "1Gi"
  cpu_request  = "500m"
  mem_request  = "512Mi"        # mem_request — a misspelt key is silently dropped
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le HPA est mis à jour sur place (nouvelle limite supérieure) ; le nombre de pods reste à un, sauf si la charge l'augmente. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module. Le nombre minimal fixe est lu à partir du code (*code uniquement*) ; la base de référence du 2026-08-12 indique que le Groupe 5 a réussi sur ce module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 1  MAXPODS 5  REPLICAS 1
kubectl get pods -n "$NS" -l app="$APP"                               # one pod, 1/1 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA indique `MINPODS 1` (et non 2) ainsi que `MAXPODS 5`, et un seul pod s'exécute. Les colonnes de limites affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à une valeur qu'il autorise) : le pod est remplacé par la nouvelle taille. Les requests sont égales aux limites, car la configuration d'Element ne transmet que les limites. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **VPA à la place de HPA :** définissez `enable_vertical_pod_autoscaling = true` avec `min_instance_count = 1` : cela s'applique, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**. La règle du plan du socle contre le VPA avec un plancher supérieur à 1 vérifie le plancher que la configuration d'Element fixe à 1, donc sur ce module, elle ne se déclenche pas même si le formulaire indique 2. *Code uniquement sur Element.*
- **Image pré-construite :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez pour voir le message. Notez que la configuration d'Element déclare toujours un build personnalisé, et que l'image `vectorim/element-web` de stock n'a pas de point d'entrée qui lit `HOMESERVER_URL`, de sorte qu'une image pré-construite ignorerait `homeserver_url` ; conservez `custom`.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont applicables **uniquement à la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- `min_instance_count` sur ce formulaire ne fait rien (voir ci-dessus). Le PodDisruptionBudget suit `max_instance_count`, et non le nombre de pods en cours d'exécution — voir le lab 9.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 3
timeout_seconds    = 60
container_resources = { cpu_limit = "500m", memory_limit = "512Mi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le plafond du HPA redevient 3.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement simples · observer une valeur nommée comme un token devenir un `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques supplémentaires injectées dans le conteneur Element. Le homeserver Matrix est configuré via homeserver_url / homeserver_name ; utilisez ceci pour tout autre remplacement (override) d'Element. (p. ex., &#123; ELEMENT_DEFAULT_THEME = "dark" }) |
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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/config.json"   # sentinel replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/config.json / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/config.json
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
```

Un pod qui est `1/1 Running` constitue lui-même une preuve ici : un `secretKeyRef` indissociable empêche un pod de démarrer. Element lui-même ne lit aucune de ces variables — ses seuls intrants d'exécution sont `HOMESERVER_URL` et `HOMESERVER_NAME` (lab 3) — ce lab démontre donc le mécanisme de livraison, et non une fonctionnalité d'Element.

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

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** isoler l'espace de noms d'Element avec une NetworkPolicy et ajuster le timing d'arrêt et de déploiement (rollout), tout en maintenant le fonctionnement du chemin de la Gateway.

**Ce que vous allez faire :** activer la segmentation réseau ; prouver qu'Element est toujours servi via la Gateway mais n'est plus joignable depuis d'autres espaces de noms ; ajuster la période de grâce (grace period) et le délai d'expiration du déploiement (rollout timeout) ; lire la stratégie de déploiement.
**Durée :** 20 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite un fleet enregistré ; le service mesh nécessite Cloud Service Mesh — tous deux sont optionnels et ne sont pas requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Oui | Active Multi-Cluster Services en créant un ServiceExport. Nécessite la fonctionnalité GKE Hub MCS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Active l'injection de service mesh Istio pour l'espace de noms de l'application. Nécessite Cloud Service Mesh ou Anthos Service Mesh. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de service Kubernetes (par exemple, 'ClusterIP', 'LoadBalancer' ou 'NodePort'). |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes. Element est sans état ; utilisez « Deployment ». |
| `termination_grace_period_seconds` | `30` | Oui | Nombre de secondes pendant lesquelles Kubernetes attend après SIGTERM avant de terminer de force le conteneur. Plage valide : 0–3600. |
| `enable_network_segmentation` | `false` | **Non** | Crée des ressources NetworkPolicy Kubernetes pour restreindre le trafic entre réplicas. Recommandé pour les déploiements durcis. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour une découverte automatique. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour les ressources de l'application. Laissez vide pour une génération automatique. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"None"` | Oui | Mode d'affinité de session pour le Service Kubernetes. Element est sans état ; utilisez « None » pour une répartition homogène de la charge. |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

**Remarque sur `deployment_strategy`.** Sa description indique qu'il n'est pas référencé, mais le wrapper le transmet bien (`Element_GKE/main.tf:112`) et le socle l'utilise (`App_GKE/modules.tf:194`).
En laissant `null`, la stratégie est déduite : `RollingUpdate` pour Element, car il ne monte aucun NFS.

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # how long Terraform waits for a rollout
session_affinity                 = "ClientIP"
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; le modèle de pod change (période de grâce), de sorte que le pod Element est redéployé (RollingUpdate — le nouveau pod est Ready avant que l'ancien ne s'arrête). 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing ingress/,$p' | head -40

# Element is still served through the Gateway (the policy admits Google's LB and health-check ranges)
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"                                   # 200
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'                  # RollingUpdate
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.spec.sessionAffinity}{"\n"}'       # ClientIP
```

La politique autorise le trafic à l'intérieur de l'espace de noms, depuis les plages de l'équilibreur de charge et des sondes de santé de Google, ainsi que le DNS. Le pod d'Element n'établit aucune connexion sortante de son propre chef — c'est le navigateur, et non le pod, qui communique avec le homeserver — de sorte que les règles de trafic sortant (egress) ne peuvent pas rompre la connexion.

#### Pour aller plus loin {#explore-further-4}

- Lancez un pod jetable dans un autre espace de noms et essayez de joindre Element directement — cela doit expirer par un délai d'attente (timeout) : `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/`.
- `session_affinity = "ClientIP"` ne change rien de visible pour Element : chaque réplica sert les mêmes fichiers statiques, il n'y a donc aucune session à épingler (pin).

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne tolèrent pas les modifications sans redéploiement : les changer délocalise
  l'application (et recrée la Gateway ainsi que son IP réservée). Si vous deviez les fixer, fixez-les aux
  valeurs dérivées visibles aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy = "Recreate"` arrête l'ancien pod avant que le nouveau ne démarre, ce qui, sur Element, se traduit uniquement par une courte panne sans aucun avantage — il n'y a pas de volume partagé ou de base de données pour lesquels deux pods se disputeraient l'accès.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité
  de plateforme sous-jacente fait échouer l'apply ou ne produit aucun effet utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`, `session_affinity = "None"`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Attribuer à chaque réplica son propre disque de blocs persistant en faisant passer la charge de travail à un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Ce que vous allez faire :** convertir le Deployment en StatefulSet avec un PVC HDD de 10 Gio · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod, et relire le marqueur depuis le pod de remplacement · comprendre pourquoi les fichiers d'Element n'ont jamais besoin du disque.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio par réplica (conservé jusqu'à ce que vous le supprimiez) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | Active les modèles de PVC (PVC templates) dans le StatefulSet. Element est sans état — laissez à null. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC du StatefulSet. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true. (ex. : '10Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin du système de fichiers pour le PVC par pod. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes pour les PVC du StatefulSet. (ex. : 'standard-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) pour le StatefulSet. Laissez à null pour utiliser les valeurs par défaut du module. |
| `stateful_pod_management_policy` | `null` | Oui | Politique de gestion des pods pour le StatefulSet ('OrderedReady' ou 'Parallel'). |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet ('RollingUpdate' ou 'OnDelete'). |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez sur 0 pour ne pas le définir. |

**Element n'a pas besoin de disque.** Tout ce qu'il sert se trouve dans l'image, et `config.json` est réécrit à partir de l'environnement à chaque démarrage ; il n'y a aucune donnée utilisateur dans le pod (les comptes et les messages résident sur le homeserver). Ce lab met en pratique le chemin StatefulSet du socle sur un pod avec lequel vous pouvez vous permettre de faire des expériences, et vous devez le rétablir ensuite.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/srv/appdata"  # any path Element does not serve from (not /app)
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 1000            # optional here: the Element image runs as root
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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata          # a real block device

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"    # 200 — still serving
```

#### Pour aller plus loin {#explore-further-5}

- Avec NFS activé (Lab 13), essayez de définir `stateful_pvc_mount_path` à une valeur égale à `nfs_mount_path` : le plan échoue — *"A container cannot mount two volumes at one path."* (Un conteneur ne peut pas monter deux volumes sur un même chemin.) |
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue en même temps que les paramètres de taille et de chemin associés s'ils sont manquants.
- Augmentez `max_instance_count` et chargez le service : tout pod supplémentaire `$SERVICE-1` ne démarre qu'après que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas un stockage partagé (utilisez NFS, lab 13, pour cela). (`min_instance_count` ne peut pas faire cela ici — lab 4.)

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet : le modifier ultérieurement applique un changement vert sans effet réel.
- Ne montez jamais le disque sur `/app` : cela masquerait les fichiers d'Element (ainsi que le `config.json` du point d'entrée) derrière un volume vide.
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

Les limites de nombre d'objets (`quota_max_pods`, `quota_max_services`, `quota_max_pvcs`) sont déclarées sur ce module mais masquées et ne sont pas transmises au socle, de sorte que seuls les quatre champs de processeur (CPU) et de mémoire s'appliquent.

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the pods + any jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.cpu, limits.memory
```

Attendu : `Used` affiche le pod Element unique (sans conteneur secondaire / sidecar) bien en deçà de `Hard`.

#### Pour aller plus loin {#explore-further-6}

- Définir `quota_memory_requests = "8"` : le plan échoue sur la validation des variables avant qu'aucun changement ne soit opéré.
- Réduisez le quota juste au-dessus de l'utilisation actuelle (par exemple `quota_cpu_requests` égal à la valeur utilisée) et effectuez une modification de version ou un `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surcapacité (surge) est refusé (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota comptabilise **chaque** pod de l'espace de noms, y compris les Jobs et services supplémentaires que vous ajoutez (Lab 11) ainsi que le pod de basculement (surge pod) d'une RollingUpdate. Dimensionnez pour le pic, et non pour le régime permanent.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les déploiements progressifs (deadlock).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Maintenir l'application accessible pendant les perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas sur plusieurs domaines de défaillance.

**Ce que vous allez faire :** lire le PDB de référence et constater qu'il ne tolère aucune éviction du pod unique d'Element · choisir un paramètre de PDB qui autorise les drains · ajouter des contraintes de répartition topologique (topology spread constraints) · apprendre quelles valeurs de PDB bloquent les drains indéfiniment.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget pour limiter l'indisponibilité simultanée des pods lors de perturbations volontaires. |
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods qui doivent rester disponibles lors de perturbations volontaires. (ex. : '1', '50%') |
| `enable_topology_spread` | `false` | Oui | Ajoute des TopologySpreadConstraints pour répartir les pods de manière équitable entre les zones. Recommandé pour la production avec min_instance_count > 1. |
| `topology_spread_strict` | `false` | Oui | Lorsque défini sur true, utilise 'DoNotSchedule' si la contrainte de répartition ne peut pas être satisfaite. Utilisé uniquement lorsque enable_topology_spread est true. |

**Ce que contient déjà la référence.** Étant donné que `max_instance_count = 3` est supérieur à 1, le socle (foundation)
crée le PodDisruptionBudget `$PREFIX-pdb` avec `minAvailable: 1` (`App_GKE/pdb.tf:41-56`). Mais
la configuration d'Element maintient le plancher de réplicas à **1** (Lab 4), de sorte qu'un seul
pod s'exécute la plupart du temps — et un PDB de 1 pour un seul pod autorise **zéro** interruption volontaire. Un drain de nœud ou
une mise à niveau d'Autopilot doit alors attendre. La règle de saut à un réplica dans le socle examine
le plafond, et non les pods réellement en cours d'exécution ; elle ne détecte donc pas ce cas. *Lu dans le code ;
non mesuré sur Element.*

#### Étape 1 — Configurer {#step-1--configure-7}

Choisissez l'un des deux paramètres honnêtes pour un Element à un seul pod :

```hcl
# Option A: let drains through (a short outage while the pod moves)
pdb_min_available      = "0"
enable_topology_spread = true      # adds spread constraints for when the HPA does add pods
topology_spread_strict = false     # safe with few replicas/zones

# Option B: no PDB at all
# enable_pod_disruption_budget = false
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Le PDB est mis à jour sur place (ou supprimé, avec l'option B), et le modèle de pod reçoit
les contraintes de répartition (un déploiement progressif / rollout). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module. Le PDB à zéro interruption de la référence est lu dans le code (*code uniquement*).

```bash
kubectl get pdb -n "$NS"                                     # before: MIN AVAILABLE 1  ALLOWED DISRUPTIONS 0
                                                             # option A: MIN AVAILABLE 0  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide              # one pod; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Pour aller plus loin {#explore-further-7}

- Définir `pdb_min_available = "50%"` : avec un seul pod, 50 % arrondit à l'unité supérieure, de sorte que `ALLOWED DISRUPTIONS`
  vaut à nouveau `0`.
- Définir `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant
  chaque réplica bloquerait définitivement les drains de nœuds.
- `max_instance_count = 1` supprime complètement le PDB (le socle l'ignore pour un plafond de 1).

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas en cours d'exécution bloque chaque drain et chaque mise à niveau GKE. Sur ce
  module, c'est le comportement par défaut, car le plancher est fixé à un pod.
- Element est sans état (stateless), de sorte qu'un drain déplaçant son pod unique coûte quelques secondes de `503` via
  la Gateway, rien de plus. Pour une véritable haute disponibilité, vous avez besoin d'un plancher de 2, ce que la configuration de ce
  module ne permet pas sans modification du code.

#### Rétablir {#revert-7}

```hcl
enable_pod_disruption_budget = true
pdb_min_available            = "1"
enable_topology_spread       = false
topology_spread_strict       = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur des métriques.

**Ce que vous allez faire :** modifier les sondes via les champs réellement lus par ce module et les observer sur le pod en direct et sur le test de santé (health check) de la Gateway · créer un test de disponibilité (uptime check) ciblant l'hôte `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :** le composant `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Configuration de la sonde de vivacité. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration de la sonde de démarrage. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration du test de disponibilité. Exemple : &#123; enabled = false, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Sonde de démarrage (startup probe) transmise à Element_Common. |
| `liveness_probe` | voir `variables.tf` | Oui | Sonde de vivacité (liveness probe) transmise à Element_Common. |

**Quels champs sont actifs.** Sur ce module, les sondes proviennent de `startup_probe` et
`liveness_probe` : le wrapper les transmet à la configuration d'Element
(`Element_GKE/element.tf:28-29`), et le socle lit les sondes à partir de cette configuration
(`App_GKE/modules.tf:78-79`). `liveness_probe` pilote les sondes de vivacité **et** de disponibilité (readiness), ainsi que
le paramètre `HealthCheckPolicy` de la Gateway. `health_check_config` et `startup_probe_config` sont transmis mais
jamais lus, et le bloc `readiness_probe` distinct situé dans la configuration d'Element
(`Element_Common/main.tf:85`) n'est pas lu non plus. Les deux sondes actives ont pour valeur par défaut `GET /`, vers laquelle nginx
répond `200` avec l'identifiant `index.html` d'Element.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/config.json"   # exists only once the entrypoint has written it
  initial_delay_seconds = 5
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 12               # up to ~100 s for a slow start
}
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"              # must return a literal 200 (Gateway health check)
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/"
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

Les sept champs de chaque objet de sonde sont obligatoires — le type est un objet simple, et non des champs
facultatifs — vous devez donc tous les renseigner.

#### Étape 2 — Appliquer {#step-2--apply-8}

**Mise à jour**. Le modèle de pod change (déploiement progressif / rollout), le HealthCheckPolicy est mis à jour, et un test de
disponibilité ainsi qu'une règle d'alerte sont créés. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module. Le fait que ce soit `liveness_probe`, et non `health_check_config`, qui pilote les sondes sur ce module
se lit dans le code (*code uniquement*).

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: path /, initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            path /config.json, initialDelaySeconds 5, timeoutSeconds 4, periodSeconds 8, failureThreshold 12
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** montre que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-8}

- Modifier `health_check_config.path` pour autre chose et appliquer : la spécification du pod et
  le HealthCheckPolicy ne changent pas. C'est le champ inerte.
- Pointer la sonde de démarrage vers un chemin qui n'existe pas et observer le blocage du déploiement : le nouveau pod
  ne devient jamais Ready, l'ancien continue de desservir le trafic (RollingUpdate), et `kubectl describe pod` affiche
  les échecs de sonde. Rétablissez rapidement la situation.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque le point de terminaison dispose d'un hôte public stable ; la Gateway de la référence avec son hôte `nip.io` remplit cette condition.
- Les clés non déclarées sur les objets de test de disponibilité ou d'alerte (par exemple `period` au lieu de
  `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie 3xx ou 204 maintient kubelet satisfait mais fait échouer le test de santé de la Gateway,
  qui nécessite un code 200 littéral — `/` et `/config.json` renvoient tous deux 200 sur Element.

#### Rétablir {#revert-8}

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10,
  timeout_seconds = 5, period_seconds = 10, failure_threshold = 6
}
liveness_probe = {
  enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15,
  timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Ce que vous allez faire :** ajouter une chaîne ordonnée de jobs d'initialisation (Element n'en a aucun par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un composant `nginx` associé et confirmer que le pod de l'application a reçu son URL.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes à exécuter avant l'application. L'élément ne nécessite aucun job d'initialisation. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et cette valeur est ici définie à false par défaut. Par conséquent, un job dépendant est créé dès que l'objet Job de son prédécesseur existe, et non après que ce job a réussi — les deux pods s'exécutent alors en parallèle. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les init jobs s'y exécutent entièrement avant la création du Service. |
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
incluster curl -s -o /dev/null -w "%{http_code}\n" "http://$SERVICE-nginx:80/"     # 200
```

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- La configuration de l'élément ne comporte aucun init job, de sorte que seuls vos propres jobs s'exécutent ici. Sur les modules qui en possèdent, vos jobs s'exécutent à côté de ceux intégrés.
- L'élément lui-même n'appelle jamais `NGINX_URL` — une page statique ne dispose d'aucun code côté serveur pour l'utiliser. Le module jumeau illustre uniquement le câblage.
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

`binauthz_evaluation_mode` est déclaré sur ce module mais masqué et non transmis au socle, de sorte que la règle est toujours créée en mode `ALWAYS_ALLOW` par défaut du socle (chaque image s'exécute). Pour la renforcer, modifiez vous-même la règle du projet (voir *Pour aller plus loin*).

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true    # the evaluation mode stays at the foundation's ALWAYS_ALLOW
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

#### Pour aller plus loin {#explore-further-10}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur spécifié dans la politique, y compris lors des retours arrière.
- Avec la CI/CD, le dépôt doit contenir un Dockerfile qui builde l'élément de la même manière que ce module (le wrapper et son point d'entrée), faute de quoi l'image du pipeline n'écrira pas `config.json` depuis `HOMESERVER_URL`.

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

> **Objectif :** Monter le partage NFS partagé dans le pod de l'élément, prouver qu'un fichier qui s'y trouve survit au remplacement d'un pod, et observer ce que l'activation de NFS modifie dans les déploiements progressifs (rollouts).

**Vous allez :** activer NFS sur un chemin secondaire · écrire, redémarrer, lire · voir la stratégie de déploiement progressif basculer vers `Recreate`.
**Durée :** 20 min · **Coût :** nul (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS). L'élément est sans état (stateless) et ne nécessite pas de NFS. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers pour le montage NFS à l'intérieur du conteneur. Utilisé uniquement lorsque enable_nfs est à true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la machine virtuelle GCE NFS intégrée (inline) lorsqu'aucun serveur existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**L'élément n'a rien à stocker.** Il écrit uniquement `/app/config.json`, qui est régénéré à chaque démarrage. Le NFS est désactivé dans la configuration de base et doit le rester en production ; ce lab le monte sur un chemin secondaire uniquement pour exercer le câblage NFS du socle. `job_active_deadline_seconds`, également défini par le lab de référence, est masqué sur ce module et non transmis.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # a side path — never /app
nfs_volume_name             = "lab-nfs-vol"
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `enable_nfs` ne gère pas les mises à jour sans risque). Le modèle de pod reçoit le volume NFS et, la stratégie étant déduite de NFS, le Deployment bascule vers `Recreate` — l'ancien pod s'arrête avant que le nouveau ne démarre. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'       # Recreate
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-11}

- La même VM NFS dessert également Redis ; le Lab 15 montre ce que l'activation de Redis injecte.
- Après le retour arrière, la stratégie déduite redevient `RollingUpdate` — vérifiez `.spec.strategy.type`.

#### Points de vigilance {#watch-out-for-11}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-11}

```hcl
enable_nfs                  = false
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket applicatif, le monter dans le pod avec le pilote CSI GCS Fuse, prouver qu'une écriture atteint le bucket et le chiffrer à l'aide d'une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec le versioning activé · le monter sur `/srv/gcs` · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `false` | **Non** | Contrôle si le module provisionne des buckets GCS. L'élément est sans état et ne nécessite généralement aucun stockage persistant. |
| `storage_buckets` | `[]` | **No** | Configurations des buckets Cloud Storage. Utilisé uniquement lorsque create_cloud_storage est à true. |
| `gcs_volumes` | `[]` | **No** | Volumes GCS Fuse à monter à l'intérieur du conteneur. |
| `manage_storage_kms_iam` | `false` | **No** | Crée le trousseau de clés KMS CMEK et accorde le rôle d'chiffreur/déchiffreur au compte de service GCS. |
| `enable_artifact_registry_cmek` | `false` | **No** | Crée une clé KMS pour Artifact Registry et active le chiffrement CMEK des images de conteneurs. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. |
| `delete_untagged_images` | `true` | Yes | Supprime automatiquement les images sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement basé sur un socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas (vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours, la valeur par défaut de Services_GCP). |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images peuvent être supprimées d'Artifact Registry. Définissez à 0 pour désactiver.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement basé sur un socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas (vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours, la valeur par défaut de Services_GCP). |

L'élément ne stocke rien, de sorte que `create_cloud_storage` est `false` dans la configuration de base et que le seul bucket est le `gcs-$SERVICE-backups` du socle. Ce lab ajoute un bucket uniquement pour exercer le câblage GCS Fuse. Un bucket pourrait en principe contenir des ressources d'élément personnalisées, mais ce module ne dessert que ce qui est intégré (baked) dans l'image, de sorte qu'un bucket monté n'est jamais servi aux navigateurs.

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
  # mount_options REPLACES the defaults, so restate them. The Element image runs as
  # root, so no uid/gid options are needed for this test.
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

- Sur une application qui s'exécute en tant qu'utilisateur non root (non-root), le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible ; ces applications ont donc besoin des options `uid=`, `gid=`, `file-mode=` et `dir-mode=` correspondant au processus d'écriture. L'élément s'exécute en tant que root, il ne présente donc pas ce comportement.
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

> **Objectif :** Activer Redis et voir exactement quelles variables le module injecte, avec et sans mot de passe — sur une application qui n'en lit aucune.

**Vous allez :** activer Redis et lire les variables injectées · définir `redis_auth` et voir `REDIS_URL` disparaître et `REDIS_AUTH` apparaître sous forme de secret.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun. L'élément n'utilise pas Redis, ce lab inspecte donc uniquement la configuration injectée.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Active Redis pour la limitation du taux (rate limiting) de l'élément et la détection des bots. Recommandé pour les déploiements publics. Lorsque la valeur est true et qu'aucun redis_host n'est fourni, la valeur par défaut est 127.0.0.1 (sidecar). |
| `redis_host` | `""` | Yes | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser 127.0.0.1 par défaut lorsque enable_redis est à true (par ex. '10.0.0.5'). |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute (par ex. '6379'). |
| `redis_auth` | `""` | Yes | Mot de passe d'authentification pour le serveur Redis. Laisse vide si Redis ne requiert pas d'authentification. Traité comme sensible. Définir une valeur MODIFIE également ce que le module socle injecte : tant qu'il est vide, le module socle injecte REDIS_URL (redis://host:port) ; une fois défini, le module socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne soit jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

**À propos des descriptions de ce formulaire.** `enable_redis` indique qu'il active « la limitation du taux et la détection des bots » et que l'hôte prend par défaut la valeur `127.0.0.1 (sidecar)` ; rien de tout cela n'est vrai ici. L'élément est une page web statique sans code côté serveur, donc rien ne lit Redis, et sans `redis_host`, le socle injecte l'adresse du **serveur NFS partagé** en tant que `REDIS_HOST`. Si aucun serveur NFS n'est détectable et que `enable_nfs` est à false, le plan échoue à la place (`App_GKE/validation.tf:42`).

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true                       # host left empty -> the NFS server's IP
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Le Secret des secrets explicites est mis à jour et le pod effectue son déploiement progressif. ~5 minutes. (Appliquez d'abord une fois sans `redis_auth` si vous souhaitez voir `REDIS_URL`.)

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x          (the NFS server)
# REDIS_PORT  6379
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Dans la configuration de base, il n'y avait aucune variable `REDIS_*`. Sans `redis_auth`, la même mise à jour affiche `REDIS_URL=redis://<nfs-ip>:6379` au lieu de `REDIS_AUTH`. Le comportement de l'élément est identique dans les deux cas.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le paramètre adapté pour l'élément.
- Pointez `redis_host` vers l'adresse IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour utiliser un Redis géré.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL plutôt que d'y intégrer le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie correctement et l'échec ne se produit qu'au sein de l'application. Lorsque la segmentation réseau (Lab 6) est activée, la NetworkPolicy autorise le trafic sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_auth   = ""
```

---


### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** Confirmer que l'élément s'exécute sans base de données, et observer le plan refuser un moteur de base de données ainsi que les fonctionnalités qui en ont besoin.

**Vous allez :** confirmer l'absence de base de données Cloud SQL, d'utilisateur, de secret ou de proxy · essayer de définir un moteur de base de données et lire le refus du module · voir le socle refuser la rotation des mots de passe en l'absence de base de données.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Type de base de données Cloud SQL. L'élément n'utilise pas de base de données — ce paramètre doit rester « NONE ». |
| `application_database_name` | `"elementdb"` | Yes | Nom de la base de données. Non applicable à l'élément. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles (Foundations) déduisent le nom réel de la base de données du seul NOM DE SERVICE (SERVICE NAME) (database_name_full, les tirets étant remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"elementuser"` | Yes | Utilisateur de la base de données. Non applicable à l'élément. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles (Foundations) déduisent l'utilisateur réel du seul NOM DE SERVICE (SERVICE NAME) (database_user_full, les tirets étant remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **No** | Longueur du mot de passe de base de données généré aléatoirement. Non utilisé par l'élément. Plage valide : 16–64. AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier apply. |
| `enable_postgres_extensions` | `false` | Yes | Active les extensions PostgreSQL. Non applicable à l'élément. |
| `postgres_extensions` | `[]` | Yes | Extensions PostgreSQL à installer. Non applicable à l'élément. |
| `enable_mysql_plugins` | `false` | Yes | Active les plugins MySQL. Non applicable à l'élément. |
| `mysql_plugins` | `[]` | Yes | Plugins MySQL à installer. Non applicable à l'élément. |
| `enable_auto_password_rotation` | `false` | Yes | Active la rotation automatique des secrets. Non applicable à la clé de session de l'élément. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après une rotation de secret avant de redémarrer les pods (par ex., 90). |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** L'élément ne conserve aucune donnée propre ; la configuration de l'élément définit
`database_type = "NONE"` et le wrapper transmet `NONE` au socle. Le socle
ne crée par conséquent aucune base de données, aucun utilisateur, aucun secret de mot de passe, aucun sidecar proxy ni aucun job de base de données. Deux niveaux de
vérifications au moment du plan permettent de maintenir cet état :

- la propre vérification du module refuse tout autre moteur que `NONE`
  (`Element_GKE/validation.tf`, vérification 3 : *« Element does not use a database. database_type must be
  'NONE'… »*), même si la validation du formulaire accepte la liste complète des moteurs ;
- étant donné que `NONE` atteint le socle, ses protections refusent les fonctionnalités réservées aux bases de données :
  `enable_auto_password_rotation` (`App_GKE/validation.tf:159`), `enable_backup_import` (règle 6 : un
  site sans base de données, sans disque et sans bucket n'a rien vers quoi restaurer, Lab 17),
  `enable_custom_sql_scripts` (`:128`, Lab 18) et `enable_cloudsql_volume` (`:66`).

`application_database_name`, `application_database_user`, les listes d'extensions et de plugins, la
longueur du mot de passe et les cinq alias `db_*_env_var_name` sont transmis mais ne sont lus que lorsqu'une
base de données existe, ils n'ont donc aucun effet sur l'élément.

#### Étape 1 — Configurer {#step-1--configure-14}

Essayez chacune de ces actions en tant qu'**Update** (mise à jour) distincte et lisez l'erreur ; aucune modification n'est effectuée dans les deux cas :

```hcl
database_type = "POSTGRES_15"            # refused by Element's own check
```

```hcl
enable_auto_password_rotation = true     # refused by the foundation: no database engine
```

#### Étape 2 — Appliquer {#step-2--apply-14}

Les deux mises à jour échouent au stade du **plan** avec les messages ci-dessus. C'est le résultat attendu.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Homepage_GKE` (exécuté à titre d'exemple le 2026-11-18)*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module. Les deux refus du plan sont lus directement dans le code (*code only*).

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # element only, no cloud-sql-proxy
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "DB_HOST=[$DB_HOST] DB_PORT=[$DB_PORT]"'                      # empty host, port 0
gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"                        # no database password
```

#### Points de vigilance {#watch-out-for-14}

- `database_type` est marqué comme sûr à modifier (update-safe) sur le formulaire, mais il n'y a pas d'autre valeur sûre que
  `NONE` ; c'est la vérification du module qui évite de gaspiller une base de données Cloud SQL.
- Les données Matrix — comptes, salons, messages, clés de chiffrement — résident sur le **serveur d'accueil (homeserver)** et sa
  propre base de données, et non dans un emplacement géré par ce module.

#### Rétablir {#revert-14}

Rien à rétablir : les deux mises à jour ont été refusées. Laissez `database_type = "NONE"` et
`enable_auto_password_rotation = false`.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** comprendre pourquoi la sauvegarde de la base de données du socle n'a rien à exporter sur l'élément, constater que le paramètre de rétention n'a aucun effet, et observer le plan refuser un import.

**Vous allez :** confirmer l'absence de CronJob d'export · constater que `backup_retention_days` n'a
aucun effet · tenter un import et lire le refus. **Temps :** 10 min · **Coût :** nul ·
**Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression Cron pour les jobs de sauvegarde. L'élément est sans état ; ceci ne s'applique que si des sauvegardes sont configurées. |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket GCS de sauvegarde. |
| `enable_backup_import` | `false` | **No** | Déclenche un job d'importation unique lors du déploiement. Non applicable à l'élément. |
| `backup_source` | `"gcs"` | Yes | Type de source de sauvegarde. Non applicable à l'élément. |
| `backup_format` | `"sql"` | Yes | Format de fichier de sauvegarde. Non applicable à l'élément. |
| `backup_uri` | `""` | **No** | Inutilisé. L'importation lit `backup_file`, un nom de fichier présent dans le bucket des sauvegardes. |

**Ce qui s'applique ici.** Le CronJob d'export et le Job d'import fonctionnent sur une base de données Cloud SQL ou, pour un site qui n'en a pas, sur son propre disque, le disque partagé ou ses buckets. Element n'en a pas, donc le socle ne crée aucun CronJob `db-export` ou `files-export`, et `backup_schedule`, `backup_source`
et `backup_format` ne changent rien. Le bucket de sauvegardes `gcs-$SERVICE-backups` est tout de même créé, et
`backup_retention_days` n'a aucun effet : il ne s'agit pas d'une règle de cycle de vie de bucket, mais de l'âge à partir duquel un job de sauvegarde supprime ses propres archives, et ce site n'a pas de job de sauvegarde.
`enable_backup_import = true` est refusé au moment du plan car le site n'a nulle part où restaurer (`App_GKE/validation.tf`, règle 6).
`backup_uri` n'est pas transmis au socle ; celui-ci prend un nom `backup_file` nu. Il n'y a rien dans le pod Element qui vaille la peine d'être sauvegardé — l'image et les deux paramètres du homeserver permettent de le reconstruire à l'identique.

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_retention_days = 21          # no effect here: this site has no backup job
```

Ensuite, lors d'une mise à jour séparée, essayez `enable_backup_import = true` et lisez l'erreur du plan.

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. Ce site n'a pas de job de sauvegarde, la valeur n'a donc aucun effet ; la charge de travail n'est pas modifiée. ~2 minutes. La mise à jour de l'import échoue au plan et ne change rien.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Extrait du code du socle (`App_GKE/files_backup.tf`, `validation.tf`) ; non exécuté sur ce module.* L'import est refusé avec le message suivant : *"enable_backup_import = true, but this site has no database, no disk of its own, no shared disk and no bucket of its own: there is nothing to restore into."*

```bash
kubectl get cronjobs -n "$NS"                                                        # no …-db-export, no …-files-export
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
gcloud storage ls "gs://gcs-$SERVICE-backups/"                                       # nothing Element put there
```

#### Points de vigilance {#watch-out-for-15}

- Le bucket de sauvegardes est supprimé avec le déploiement ; sur ce module, il ne contient rien à moins que vous n'y ajoutiez quelque chose.
- Pour protéger un déploiement Matrix, sauvegardez le **homeserver** (sa base de données et son espace de stockage de médias), pas le client Element.

#### Rétablir {#revert-15}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** voir le plan refuser des scripts SQL personnalisés sur un module sans base de données.

**Vous allez :** activer la fonctionnalité et lire la raison de son refus.
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS. Non applicable à Element (pas de base de données). |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS pour les scripts SQL. Non applicable à Element. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin pour les scripts SQL dans le bucket GCS. Non applicable à Element. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL en tant qu'utilisateur de base de données racine. Non applicable à Element. |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. Element n'en a pas, et comme le wrapper transmet `database_type = "NONE"` au socle, `enable_custom_sql_scripts = true` est
refusé au plan : *"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not \"NONE\")."* (`App_GKE/validation.tf:128`).

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "any-bucket-name"
```

#### Étape 2 — Appliquer {#step-2--apply-16}

La **mise à jour** échoue au plan avec le message ci-dessus ; rien ne change.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
kubectl get jobs -n "$NS"            # no …-custom-sql-scripts
```

*Code uniquement : lu depuis `App_GKE/validation.tf`.*

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
```

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre le répartiteur de charge global de la Gateway API par lequel Element est servi par défaut — son certificat `nip.io`, sa sonde de santé et son IP statique — et ajouter votre propre domaine.

**Vous allez :** consulter la Gateway, la route, la sonde de santé et le certificat `nip.io` déjà présents dans le baseline · voir la sonde de santé refléter `liveness_probe` · ajouter votre propre domaine · comprendre l'impact du renommage de l'IP statique.
**Durée :** 40 min avec votre propre domaine (l'émission du certificat représente l'essentiel du temps), 10 min pour consulter le baseline · **Coût :** le répartiteur de charge global et l'IP statique font déjà partie du baseline · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Balises réseau appliquées aux nœuds et pods GKE pour le ciblage des règles de pare-feu VPC. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les balises de ses machines. |
| `enable_custom_domain` | `true` | **No** | Provisionne un Ingress Kubernetes pour le routage de domaine personnalisé. Requis pour la terminaison SSL personnalisée. |
| `application_domains` | `[]` | **No** | Noms de domaine personnalisés pour l'Ingress de l'application. Utilisé uniquement lorsque enable_custom_domain est défini sur true. (par ex., ['search.example.com']) |
| `reserve_static_ip` | `true` | Yes | Provisionne une IP externe statique mondiale pour l'équilibreur de charge. Recommandé pour un mappage DNS stable. |
| `static_ip_name` | `""` | **No** | Nom de la ressource d'adresse IP statique. Laissez vide pour une génération automatique. |

**Le baseline utilise déjà ce chemin.** `enable_custom_domain = true` et
`reserve_static_ip = true` sont les valeurs par défaut, de sorte que la tâche 1 a déjà créé la Gateway et son
certificat `nip.io`. L'étape 1 montre les valeurs permettant de les conserver ; la ligne du domaine constitue la modification facultative.

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

Pour utiliser votre propre domaine, définissez `application_domains = ["chat.example.com"]` et, après l'apply, créez un enregistrement `A` pointant vers l'IP de la Gateway. Element ne nécessite aucune modification pour un nouveau domaine : il ne génère aucun lien à partir de sa propre adresse, et le homeserver avec lequel il communique est configuré séparément (Lab 3).

#### Étape 2 — Appliquer {#step-2--apply-17}

Sans modification des valeurs par défaut, il n'y a rien à appliquer — passez directement à la section Vérification (Verify). Si vous avez ajouté un domaine, effectuez un **Update** (avertissement : `application_domains` ne gère pas les mises à jour sans risque) : un certificat pour votre domaine est ajouté à la table des certificats de la Gateway. Prévoyez ~10 minutes, puis jusqu'une heure pour le certificat une fois que le DNS pointe vers la Gateway. Les objets du baseline sont une IP globale `$SERVICE-gateway-ip`, une Gateway `$PREFIX-gateway`, un objet HTTPRoute `$PREFIX-route`, un `HealthCheckPolicy`, un `GCPBackendPolicy` et des objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe (not health_check_config, on this module)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"     # 200
curl -s "https://$HOST/config.json"; echo                       # the homeserver configuration
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'   # https://<a-b-c-d>.nip.io
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et l'émission du certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module durant cette période.

#### Pour aller plus loin {#explore-further-14}

- **Confirmer l'absence de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé comme `ClusterIP`, de sorte que rien n'atteint les pods contournant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne sont pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- Avec la Gateway active, ajoutez `uptime_check_config = { enabled = true, path = "/" }` (Lab 10) : la vérification sonde `https://<a-b-c-d>.nip.io`.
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

Supprimez tout enregistrement DNS que vous avez créé. (Si vous aviez désactivé la Gateway, le fait de la réactiver crée une nouvelle IP globale et un nouvel hôte `nip.io` — réexécutez la tâche 1, étape 4.)

---


### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est obsolète) ; la Gateway active (elle l'est dans la référence) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes au moment du plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active Identity-Aware Proxy pour exiger une authentification d'identité Google avant d'accéder à Element. Recommandé pour les déploiements internes. |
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
enable_custom_domain    = true                       # Gateway with HTTPS (the baseline)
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

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous voyez la page d'accueil d'Element, puis connectez-vous à Matrix comme auparavant. Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé d'IAP.

#### Pour aller plus loin {#explore-further-15}

- IAP protège uniquement les **fichiers** d'Element. Une fois chargés, le navigateur communique directement avec le homeserver, ce que l'IAP ne couvre pas — l'IAP limite donc les personnes autorisées à charger votre build Element, mais pas celles pouvant utiliser le homeserver.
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

**Vous allez :** activer Cloud Armor sur la Gateway du socle · trouver la politique associée au service backend de la Gateway · observer le passage des sondes SQLi/XSS de 200 à 403 · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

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

**Mise à jour** (avertissement : `enable_cloud_armor` ne gère pas les mises à jour sans risque). La stratégie est créée et rattachée au backend de la Gateway existante. ~10 minutes.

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

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"; done | sort | uniq -c`) — dès que la règle basée sur le taux se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-18}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor ne protège que la Gateway. Une IP L4 externe restante sur le Service (section *Pour aller plus loin* du Lab 19) n'est pas protégée.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.
- L'élément est statique, le CDN lui convient donc bien — mais un `config.json` mis en cache continue de desservir l'ancien homeserver après sa modification dans le Lab 3 jusqu'à l'expiration ou l'invalidation du cache.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La règle est dissociée et supprimée ; la Gateway reste (l'`enable_custom_domain = true` du socle la maintient).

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

kubectl rollout restart "$WL" -n "$NS"   # a pod start generates image-pull and API reads; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-17}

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

2. **Mettez à l'échelle** (Scale) en modifiant `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration et non un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le apply suivant). Le seuil minimal est fixé à un réplica par la configuration d'Element, donc `min_instance_count` ne change rien (Lab 4) ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement (`latest` reste sur `v1.12.38` ; définissez un tag element-web) ; une nouvelle image est compilée et le pod est remplacé par un RollingUpdate, il n'y a donc aucune interruption.

   **Re pointez le homeserver** en modifiant `homeserver_url` / `homeserver_name` (Lab 3). Aucun build ne s'exécute ; le nouveau pod écrit un nouveau `config.json`.

4. **Redémarrez les pods** pour prendre en compte les secrets renouvelés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # only the jobs you added (Lab 11); Element has none
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Il n'y a pas de base de données à inspecter.** Element ne conserve aucun état dans le cluster ; le homeserver
   contient les comptes, les salons et les messages. Vérifiez plutôt le homeserver vers lequel pointe le déploiement :

   ```bash
   HS=$(curl -s "${URL}/config.json" | python3 -c "import json,sys; print(json.load(sys.stdin)['default_server_config']['m.homeserver']['base_url'])")
   curl -s "$HS/_matrix/client/versions" | head -c 200; echo     # JSON with "versions" = reachable
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # nginx access/error log
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="element"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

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
- **Element se charge mais indique qu'il ne peut pas se connecter au homeserver, ou la connexion échoue :** le pod se porte bien — le problème se situe entre le navigateur et le homeserver. Lisez `${URL}/config.json`, puis `curl -s <base_url>/_matrix/client/versions` ; cela doit renvoyer du JSON. Corrigez `homeserver_url` (Lab 3) s'il
  est incorrect. Rien dans ce module ne peut rendre un homeserver joignable.
- **La page de connexion affiche le mauvais homeserver :** vérifiez l'`HOMESERVER_URL` du pod (Tâche 2,
  étape 2) et l'`config.json` desservi. Si le pod est correct mais pas le navigateur, le navigateur (ou
  un CDN, Lab 21) sert un `config.json` mis en cache — effectuez un rechargement forcé.
- **Un job que vous avez ajouté a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint la date limite du socle signale `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de ne pas s'exécuter silencieusement.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (lab 8 ; augmentez le quota ou utilisez des suffixes binaires pour la mémoire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Aucune adresse de Gateway :** `kubectl describe gateway -n "$NS"` ; un quota d'adresses globales (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est peut-être épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`). Une Gateway que vous avez supprimée garde son `*-gateway-ip` réservé tant que vous ne supprimez pas l'adresse.
- **La Gateway renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la Gateway nécessite un `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas instructif ; fiez-vous à la réponse HTTP passant par l'équilibreur de charge.
- **Un paramètre a été "appliqué" mais rien n'a changé :** consultez la section *Watch out for* (Attention à) du lab — sur ce module, `min_instance_count`, `application_display_name`/`application_description`, `health_check_config`/`startup_probe_config` et `container_port` ne sont pas lus ; `stateful_fs_group`, `service_annotations`/`service_labels` s'appliquent uniquement à la création ; `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name` et les paramètres de rétention du registre n'ont aucun effet ; les clés d'objet mal orthographiées sont ignorées silencieusement.
- **La mise à jour du StatefulSet échoue avec l'erreur "Missing Resource Identity After Update" :** un bug du fournisseur. Relancez **Update** sans modification ; lors des tests, la deuxième exécution a fonctionné dans les deux cas.
- **La construction ou la mise en miroir de l'image a échoué :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / d'autorisation provenant de l'application :** le pod s'exécute en tant que compte de service (SA) Kubernetes lié via Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la **corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail Kubernetes
et l'espace de noms, le bucket de sauvegarde et tout bucket que vous avez ajouté, les jobs Kubernetes que vous avez ajoutés, la Gateway
et les IP statiques, la règle Cloud Armor et les objets de surveillance. Element n'a créé aucune base de données ni aucun secret. Les ressources appartenant à **Services_GCP**
(le VPC, le cluster GKE, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne
sont pas supprimées ici.

**Ce que laissent les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Job manuel `lab-cron-manual` | Supprimé avec l'espace de noms ; supprimez plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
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

### Notes spécifiques à Element pour les tâches 3 à 6 {#element-specific-notes-for-tasks-36}

- **Le pod est la partie facile.** Le pod d'Element sert uniquement des fichiers statiques ; un `200` sain sur `/` et
  un `config.json` correct sont tout ce qu'il peut promettre. La connexion, les salons, la fédération et le chiffrement relèvent du
  rôle du homeserver — surveillez et sauvegardez le homeserver, pas ce module.
- **Le changement de homeserver** affecte chaque utilisateur de ce build d'Element lors de son prochain chargement de page ; les utilisateurs
  restent connectés à l'ancien homeserver jusqu'à ce qu'ils se déconnectent.
- **Mise à niveau d'Element.** `application_version = "latest"` est épinglé à `v1.12.38` ; définissez un tag pour
  effectuer la mise à niveau. Un mauvais tag fait échouer le build et le pod en cours d'exécution conserve son image précédente.
- **Le nettoyage (Tear-down)** ne laisse rien d'Element derrière lui : aucune base de données, aucun secret ni aucun disque. Le homeserver
  et ses données ne sont pas touchés.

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
| `display_name` | `"Element"` | Oui | Nom explicite pour le déploiement d'Element. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `description` | voir `variables.tf` | Oui | Brève description du déploiement d'Element. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour une découverte automatique. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** (Non) | CIDR pour le sous-réseau GKE intégré lorsqu'un VPC existe mais qu'aucun cluster GKE n'est présent. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pods` | `""` | Yes (Oui) | Nombre maximal de pods autorisés dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_services` | `""` | Yes (Oui) | Nombre maximal de services Kubernetes autorisés dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pvcs` | `""` | Yes (Oui) | Nombre maximal de PVC autorisés dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_file` | `"backup.sql"` | Yes (Oui) | Un simple **nom de fichier** dans le bucket de sauvegarde — le module construit lui-même l'URI `gs://`. |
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
| Lab 3 — Application Identity | Re pointer Element vers un autre homeserver Matrix sans reconstruire l'image, et constater que le nom d'affichage et la description n'atteignent rien sur ce module |
| Lab 4 — Runtime & Scaling | Augmenter le plafond du HPA, comprendre pourquoi `min_instance_count` reste à 1 sur ce module, choisir entre VPA et HPA, et apprendre quels paramètres d'exécution prennent effet uniquement à la création |
| Lab 5 — Variables d'environnement et secrets | Injectez une configuration en clair et des secrets Secret Manager dans le pod, et observez les valeurs ayant l'apparence d'identifiants être automatiquement déplacées vers un Secret Kubernetes |
| Lab 6 — GKE Backend & Cluster | Isoler l'espace de noms d'Element avec une NetworkPolicy, ajuster les délais d'arrêt et de déploiement, et confirmer que le chemin de la Gateway dessert toujours les requêtes |
| Lab 7 — StatefulSet / PVC | Convertir la charge de travail en StatefulSet avec un disque par réplica et prouver une écriture–redémarrage–lecture — et voir pourquoi Element n'en a pas besoin |
| Lab 8 — Quota de ressources | Plafonnez la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les rolling updates continuent de fonctionner |
| Lab 9 — Reliability | Voir pourquoi le PodDisruptionBudget de base ne permet aucune éviction du pod unique d'Element, choisir un paramètre qui autorise les drainages de nœuds et ajouter la répartition par zone |
| Lab 10 — Observabilité | Ajustez les sondes de démarrage, de vivacité et de disponibilité (readiness) (qui pilotent également la sonde de santé de la Gateway), et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Monter le partage NFS partagé dans le pod Element, prouver qu'un fichier qui s'y trouve survit à un redémarrage et voir pourquoi Element n'a rien à y placer |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le pod avec GCS Fuse, prouvez qu'une écriture atteint le bucket et chiffrez-le avec CMEK |
| Lab 15 — Redis Cache | Activer Redis pour voir exactement quelles variables le module injecte (Element n'en lit aucune) et comment un mot de passe les modifie |
| Lab 16 — Database Backend | Confirmer qu'Element s'exécute sans base de données et observer le plan refuser un moteur de base de données ainsi que les fonctionnalités spécifiques aux bases de données |
| Lab 17 — Backup & Maintenance | Voir pourquoi la sauvegarde de la base de données n'a rien à exporter sur Element, constater que le paramètre de rétention n'a aucun effet et observer le plan refuser un import |
| Lab 18 — Custom SQL Scripts | Observer le plan refuser les scripts SQL personnalisés sur un module sans base de données |
| Lab 19 — Access & Networking | Relire l'équilibreur de charge Gateway API par lequel Element est publié par défaut, son certificat `nip.io` et sa sonde de santé, et ajouter votre propre domaine |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google en amont de l'application avec IAP |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
