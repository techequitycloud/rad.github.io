---
title: "Stirling-PDF sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Stirling-PDF sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/StirlingPDF_GKE.md @ ce7fdd13 sha256:eb9cdd1ed5ce -->

# StirlingPDF sur GKE Autopilot — Guide du lab {#stirlingpdf-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/StirlingPDF_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (tâches 1 et 2) environ 30 à 45 minutes, la majeure partie étant consacrée à l'attente du premier
déploiement, de la passerelle et de son certificat ; chaque lab de fonctionnalité 5 à 40 minutes ; l'ensemble des labs de bout en bout environ
6 à 7 heures.

Stirling-PDF est une boîte à outils PDF Web auto-hébergée — fusion, division, conversion, OCR, compression, filigrane,
signature, charriage (redaction) et bien d'autres opérations — traitée sur votre propre infrastructure. Le
module **Stirling-PDF sur GKE Autopilot** exécute l'image officielle `stirlingtools/stirling-pdf`
**préconstituée** (mise en miroir dans Artifact Registry ; il n'y a pas de Cloud Build ni de Dockerfile) en tant que
**Deployment** sur le cluster GKE Autopilot partagé, à l'écoute sur le port **8080**. L'application est
totalement sans état : il n'y a **pas de base de données Cloud SQL** (`database_type = "NONE"`, et la propre
validation du module refuse toute autre valeur), pas de sidecar proxy Cloud SQL, pas de Redis, pas de NFS, pas de bucket d'application, pas de secret Secret Manager et pas de job d'initialisation. Elle est publiée via une passerelle avec
un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`. Il s'agit d'un wrapper léger : les
éléments spécifiques à Stirling-PDF (le nom de l'image, le port, les sondes `/api/v1/info/status` et deux
variables d'environnement — `SECURITY_ENABLELOGIN` provenant de `enable_login` et `SYSTEM_DEFAULTLOCALE` provenant de
`default_locale`) proviennent de la configuration partagée de l'application Stirling-PDF, et tout le reste
— la mise en réseau, la passerelle, les jobs, la sécurité et la surveillance — provient du socle App_GKE.

Ce lab concerne l'exploitation du **module GKE et de la plateforme Google Cloud**, et non les outils PDF de
Stirling-PDF. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 et 2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, notamment en
  exécutant une opération PDF dans l'interface Web. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après le socle, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers configurer → apply → vérifier → explorer → revenir en arrière. Trois groupes (base de données, sauvegarde, SQL personnalisé) n'ont aucune action à réaliser car il n'y a pas de base de données ; leurs labs expliquent pourquoi et montrent les mécanismes de protection.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Stirling-PDF avec les valeurs par défaut, exécuter une opération PDF et identifier chaque ressource créée | 30–45 min | Socle | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs, modifier la locale de l'interface, activer la propre authentification de Stirling-PDF et épingler la version de l'image | 15–20 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le pod et son plafond HPA, voir quels paramètres d'exécution ce module ignore, et apprendre lesquels ne prennent effet qu'à la création | 25 min | Oui (davantage de pods sous charge) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Transmettre les paramètres de Stirling-PDF sous forme de variables d'environnement, injecter un secret Secret Manager et observer les valeurs ressemblant à des identifiants être déplacées automatiquement dans un Secret Kubernetes | 20 min | Négligeable | Aucun (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isoler l'espace de noms avec une NetworkPolicy, prouver que Stirling-PDF dessert toujours les requêtes via la Gateway et ajuster les délais d'arrêt et de déploiement progressif | 20 min | Non | Le service mesh et le multi-cluster nécessitent des fonctionnalités de plateforme (optionnel) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque par pod, prouver la persistance avec une séquence écriture–redémarrage–lecture, et comprendre pourquoi un outil PDF sans état n'en a pas besoin | 30 min | Oui (un disque de 10 GiB par pod) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les mises à jour progressives et la mise à l'échelle HPA fonctionnent toujours | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Lire la PodDisruptionBudget que le socle possède déjà, comprendre pourquoi elle autorise zéro éviction lorsqu'un seul pod tourne, et ajouter des contraintes de répartition par zone | 15 min | Non | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes `/api/v1/info/status` (qui pilotent également le test de santé de la Gateway), et ajouter un test de disponibilité et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS partagé, prouver que les fichiers survivaient à un redémarrage, et voir pourquoi Stirling-PDF n'écrit jamais là-bas | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire depuis le pod et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Découvrir exactement quelles variables Redis le module injecterait et pourquoi Stirling-PDF les ignore | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Comprendre la configuration « sans base de données » de Stirling-PDF et les vérifications au moment du plan qui garantissent sa cohérence | 10 min | Non | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Comprendre pourquoi la sauvegarde de la base de données n'a rien à sauvegarder ici, et ce qu'il est utile de protéger à la place | 10 min | Non | Aucun |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur Stirling-PDF, qui ne possède pas de base de données SQL | 5 min | Non | Aucun |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Consulter l'équilibreur de charge Gateway API par l'intermédiaire duquel Stirling-PDF est publié par défaut, son certificat `nip.io` et son test de santé, et ajouter votre propre domaine | 30 min | Oui (LB global + IP) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une authentification Google devant la boîte à outils PDF ouverte avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Stirling-PDF depuis la plateforme RAD, exécuter une opération PDF via son adresse HTTPS publique et localiser chaque ressource qu'il provisionne dans le cluster et le projet.
- Expliquer pourquoi le module ne provisionne aucune base de données, de stockage ou de secret, et quels paramètres du formulaire n'ont par conséquent aucun effet.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en relisant la charge de travail, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le projet cible existe déjà et le provisionne avant ce module si ce n'est pas le cas (voir la section Task 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Secret Manager et Monitoring. `kubectl` nécessite au moins **Développeur Kubernetes Engine** (Kubernetes Engine Developer).
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` sur votre poste de travail, ainsi qu'un petit fichier PDF pour effectuer les tests.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="stirlingpdf"        # application_name (Group 3) — change if you chose another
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
export WL="deploy/$SERVICE"                # Stirling-PDF runs as a Deployment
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

Ce que les valeurs par défaut vous apportent : un pod Stirling-PDF (limites de 1 vCPU / 2 GiB — la JVM et LibreOffice nécessitent un minimum de 2 GiB) derrière un HorizontalPodAutoscaler capable de monter jusqu'à trois pods (`max_instance_count = 3` ; le minimum est fixé à un par le module, voir le Lab 4) ; un **Deployment** (sans disque persistant) ; l'image officielle mise en miroir dans Artifact Registry (`container_image_source = "prebuilt"`, `application_version = "latest"`) ; la connexion **désactivée** (`enable_login = false`, de sorte que la boîte à outils soit ouverte à quiconque y accède) et la locale d'interface `en-US` ; aucune base de données, aucun proxy Cloud SQL, aucun NFS et aucun Redis (`database_type = "NONE"`, `enable_nfs = false`, `enable_redis = false`) ; une Gateway dotée d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; un PodDisruptionBudget ; ainsi que le bucket de sauvegardes du socle `gcs-<service>-backups`, qui reste vide puisqu'il n'y a rien à sauvegarder.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Stirling-PDF (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis copie
   `stirlingtools/stirling-pdf` dans le référentiel Artifact Registry partagé, crée
   l'espace de noms, le Deployment, le HPA, le PDB et la Gateway. Il n'y a pas de build, pas de configuration
   de base de données et pas de job d'initialisation. Un premier déploiement dans un projet qui possède déjà Services_GCP prend
   généralement **15 à 25 minutes**, la majeure partie étant consacrée à la Gateway ; le certificat peut prendre plus de temps (étape 4).

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply tenant compte de Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique un succès, relancez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à un Deployment `$SERVICE` avec un réplica `1/1` (sans proxy sidecar), un HPA avec `MINPODS 1`
   et `MAXPODS 3`, un PDB `${PREFIX}-pdb`, aucun Job ni CronJob, et une Gateway `${PREFIX}-gateway`.
   *Un réplica `1/1 Running` avec zéro redémarrage et le HPA présent ont été enregistrés lors de la
   référence du 2026-08-12.*

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est activée, le service Stirling-PDF est créé en tant
   qu'`ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP
   (Lab 20) ou Cloud Armor (Lab 21).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP où les ressources sont déployées. (ex. 'mon-projet-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Health.** `/api/v1/info/status` est le chemin des sondes de démarrage, de vivacité et de disponibilité (readiness) et
   de la vérification de santé de la Gateway, qui nécessite un littéral `200` :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/v1/info/status"     # 200
   curl -s "${URL}/api/v1/info/status"; echo                                # Stirling-PDF's status JSON
   ```

   *Un code 200 provenant à la fois du service et de la Gateway a été enregistré lors de la référence du 2026-08-12 ; le corps de la réponse n'a pas été enregistré, comparez donc le vôtre plutôt
   que d'attendre une chaîne de version particulière.*

   > Un certificat géré par Google flambant neuf et une Gateway peuvent prendre **5 à 15 minutes** après la fin du déploiement
   > avant que HTTPS ne réponde, et le certificat jusqu'une heure. En attendant, accédez au pod
   > via un port-forward : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:8080`, puis
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/api/v1/info/status`.
   > (Si le port du service diffère, lisez-le avec `kubectl get svc "$SERVICE" -n "$NS"`.)

2. **Vérifiez les paramètres transmis à Stirling-PDF :**

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'for v in SECURITY_ENABLELOGIN SYSTEM_DEFAULTLOCALE GKE_SERVICE_URL REDIS_HOST NFS_SERVER_IP; do echo "$v=$(printenv $v)"; done'
   ```

   Attendu : `SECURITY_ENABLELOGIN=false`, `SYSTEM_DEFAULTLOCALE=en-US`, `GKE_SERVICE_URL` définis sur
   l'URL publique, et `REDIS_HOST` et `NFS_SERVER_IP` vides. Le socle injecte également ses
   variables `DB_*` standard avec des valeurs vides ou des espaces réservés bien qu'il n'y ait pas de base de données ;
   Stirling-PDF ne les lit pas. *Ce comportement de la configuration « pas de base de données » sur GKE a
   été vérifié sur Homepage_GKE (exécution représentative du 2026-11-18).*

3. **Utilisez-le.** Ouvrez `$URL` dans un navigateur. Sans connexion, il n'y a pas de compte à créer : la grille d'outils
   s'ouvre immédiatement. Choisissez **Merge**, ajoutez deux petits PDF et téléchargez le résultat. Étant donné que
   toute personne atteignant l'URL peut faire de même, placez IAP (Lab 20) ou la propre connexion de Stirling-PDF
   (Lab 3) en amont avant de traiter de vrais documents. *Le fait qu'une opération PDF fonctionne sur cette image
   a été vérifié sur la variante Cloud Run ; cela
   n'a pas été enregistré sur GKE.*

   Vous pouvez piloter le même moteur depuis la ligne de commande. L'endpoint ci-dessous est celui testé
   dans ce test Cloud Run (rotation, opération PDFBox) ; les noms de champs du formulaire sont l'API de Stirling-PDF,
   et non quelque chose défini par ce module, vérifiez donc `$URL/swagger-ui/index.html` si votre version
   diffère :

   ```bash
   curl -s -o rotated.pdf -w "%{http_code}\n" -F "fileInput=@sample.pdf" -F "angle=90" \
     "${URL}/api/v1/general/rotate-pdf"                                     # 200, a PDF
   ```

4. **Voir ce que le socle a provisionné :**

   ```bash
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"  "}{.image}{"\n"}{end}'
   # one container; its image is the Artifact Registry copy of stirlingtools/stirling-pdf, tag latest
   kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'     # RollingUpdate (no NFS)
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Attendez-vous à un conteneur, la stratégie `RollingUpdate` (le socle choisit `Recreate` uniquement lorsque
   NFS est monté), uniquement le bucket de sauvegardes et aucun secret d'application. *Le chemin de l'image préconstruite (image copiée dans le dépôt partagé, condensé d'exécution égal au manifeste amd64 amont) a été vérifié sur Homepage_GKE (exécution représentative du 2026-11-18).*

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification. Le bucket vérifié est le bucket de sauvegardes (vide) du socle, le seul bucket que possède ce module. *Vérifié sur `App_GKE`, Groupe 2 ; non réexécuté sur Stirling-PDF.*

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/api/v1/info/status" >/dev/null; done`) pour voir les panneaux de requêtes et de processeur bouger.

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

> **Objective :** Modifier ce que les opérateurs voient concernant l'application, définir les paramètres régionaux de l'interface utilisateur de Stirling-PDF et sa propre connexion, et épingler la version de l'image — sans perturber aucun nom de ressource.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils apparaissent · modifier `default_locale` et le relire dans le pod · activer `enable_login` et voir ce qui change · épingler `application_version` et tracer la nouvelle image · comprendre pourquoi `application_name` est fixe.
**Durée :** 15 à 20 min · **Coût :** aucun · **Prérequis / configuration externe :** le composant `support_users` du Lab 2 fait exister le tableau de bord, c'est là que le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"stirlingpdf"` | **No** | Identifiant interne de l'application. Utilisé dans les noms de déploiement Kubernetes, Artifact Registry et Secret Manager. (par exemple, 'stirlingpdf') |
| `application_display_name` | `"Stirling-PDF"` | Yes | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme et les tableaux de bord de surveillance. (par exemple, 'Stirling-PDF') |
| `application_description` | voir `variables.tf` | Yes | Brève description de l'objectif de l'application. (par exemple, 'Stirling-PDF toolkit on GKE') |
| `application_version` | `"latest"` | Yes | Tag d'image Stirling-PDF pour le suivi des déploiements. (par exemple, 'latest', '0.30.0') |
| `enable_login` | `false` | Yes | Active l'authentification intégrée de Stirling-PDF (SECURITY_ENABLELOGIN). Par défaut à false pour une instance ouverte ; à activer pour un déploiement privé. |
| `default_locale` | `"en-US"` | Oui | Param régional de l'interface par défaut pour Stirling-PDF (SYSTEM_DEFAULTLOCALE). (par ex., 'en-US', 'de-DE') |

**Ce que font les deux champs Stirling-PDF.** Ce sont les seuls paramètres d'application que le module configure lui-même. `default_locale` devient la variable d'environnement `SYSTEM_DEFAULTLOCALE` et `enable_login` devient `SECURITY_ENABLELOGIN` (`"true"`/`"false"`) ; toutes deux vont dans la spec du pod, de sorte que toute modification de l'une ou l'autre entraîne le redémarrage (rolling) du pod. `application_display_name` et `application_description` sont des libellés réservés aux opérateurs.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Stirling-PDF (lab)"     # shows up in the dashboard title
default_locale           = "de-DE"                  # SYSTEM_DEFAULTLOCALE
application_version      = "latest"                 # leave as-is for now; see Explore further
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Le tableau de bord est mis à jour sur place et le Deployment déploie un nouveau pod (RollingUpdate : le nouveau pod devient Ready avant que l'ancien ne s'arrête). La sonde de démarrage (startup probe) laisse environ cinq minutes à la JVM et à LibreOffice pour démarrer. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Stirling-PDF (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
kubectl exec -n "$NS" "$WL" -c "$APP" -- printenv SYSTEM_DEFAULTLOCALE  # de-DE
```

Ouvrez `$URL` dans une nouvelle session de navigateur : l'interface s'ouvre désormais en allemand. *Le titre du tableau de bord et la transmission de l'environnement ont été vérifiés sur `App_GKE`, Groupe 3 ; le rendu de la locale relève du comportement du produit Stirling-PDF, non testé sur ce module.*

#### Pour aller plus loin {#explore-further-1}

- **Propre connexion de Stirling-PDF.** Définissez `enable_login = true` et **Update**, puis confirmez que
  `kubectl exec -n "$NS" "$WL" -c "$APP" -- printenv SECURITY_ENABLELOGIN` affiche `true` et que
  `$URL` présente désormais une page de connexion. Trois choses à savoir avant de vous y fier, toutes *non testées sur ce module* :
  - Le module ne définit **aucun identifiant initial**, de sorte que le premier compte est celui que Stirling-PDF crée de lui-même au premier démarrage avec la connexion activée — lisez la documentation de Stirling-PDF pour votre version et changez ce mot de passe immédiatement.
  - Le module ne monte **aucun stockage**. Les comptes d'utilisateurs stockés par Stirling-PDF résident sur le disque éphémère du pod, ils sont donc perdus lorsque le pod est remplacé, et chaque pod ajouté par le HPA possède le sien. Pour un accès persistant, l'IAP (Lab 20) constitue l'alternative au niveau de la plateforme.
  - Les sondes et la vérification de santé du Gateway appellent `/api/v1/info/status`. Si votre version de Stirling-PDF place ce chemin derrière la connexion, le pod ne devient jamais Ready et le Gateway renvoie 503 — vérifiez `curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/info/status"` immédiatement après la modification, et définissez `enable_login = false` s'il n'est pas à 200.
- **Épingler une version.** `application_version` est le tag de l'image. Définissez-le sur un tag de version spécifique de Stirling-PDF existant sur Docker Hub (par exemple, l'un d'eux issu de la page des releases du projet), faites un apply, et relisez l'image : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'`. Le socle copie d'abord ce tag dans Artifact Registry ; il n'y a pas de Cloud Build. Un tag qui n'existe pas échoue lors de la copie et la charge de travail conserve son image précédente. *Chemin d'image préconstruit vérifié sur Homepage_GKE (exécution représentative du 18/11/2026).*

#### Points de vigilance {#watch-out-for-1}

- `application_name` est la base de chaque nom — espace de noms (namespace), Service, Gateway et buckets. Le modifier crée un second déploiement à côté du premier. Pour cette raison, il n'est pas sécurisé pour les mises à jour.
- Avec le `latest` par défaut, l'image que vous exécutez est celle de `latest` lors de sa dernière copie ; épinglez un tag pour tout ce que vous avez besoin de reproduire.
- Laisser `enable_login = false` sur une URL publique signifie que n'importe qui peut utiliser votre instance pour traiter des documents avec votre processeur. Associez-le à l'IAP (Lab 20) ou à Cloud Armor (Lab 21).

#### Rétablir {#revert-1}

```hcl
application_display_name = "Stirling-PDF"
default_locale           = "en-US"
enable_login             = false
application_version      = "latest"
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Dimensionner le pod Stirling-PDF et son plafond d'autoscaling, identifier les champs d'exécution que ce module ne prend pas en compte, et apprendre quels paramètres ne prennent effet qu'à la création de la charge de travail.

**Vous allez :** augmenter le plafond du HPA et allonger le délai d'expiration (timeout) de l'équilibreur de charge pour les gros documents · constater que `min_instance_count` ne déplace pas le seuil minimal (floor) du HPA · modifier la taille du pod et voir son remplacement · voir ce que supprime le passage au VPA. **Temps :** 25 min · **Coût :** chaque pod supplémentaire ajouté par le HPA est facturé pour son CPU/mémoire demandé (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour un provisionnement d'infrastructure seul. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active le dimensionnement automatique vertical des pods (VPA) pour ajuster automatiquement les requêtes de CPU et de mémoire. Recommandé pour GKE Autopilot afin de réduire les coûts. |
| `container_image_source` | `"prebuilt"` | **No** | Détermine l'origine de l'image de conteneur. Utilisez 'prebuilt' pour l'image officielle StirlingPDF, ou 'custom' pour compiler à partir du code source. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods. Doit être d'au moins 1 pour GKE. |
| `max_instance_count` | `3` | Oui | Nombre maximal de réplicas de pods. Sert de plafond de coûts. |
| `container_image` | `""` | Yes | URI de l'image de conteneur. Laissez vide pour utiliser l'image StirlingPDF par défaut. (ex. : 'us-docker.pkg.dev/my-project/my-repo/stirlingpdf:latest') |
| `container_port` | `8080` | Yes | Port TCP sur lequel écoute StirlingPDF à l'intérieur du conteneur. Par défaut, 8080. |
| `container_resources` | voir `variables.tf` | Yes | Limites de ressources CPU et mémoire pour le conteneur Stirling-PDF. Stirling-PDF exécute une JVM ainsi que LibreOffice et nécessite un seuil minimal de 2Gi de mémoire ; augmentez cette valeur pour les charges de travail lourdes d'OCR/conversion. |
| `timeout_seconds` | `60` | Oui | Nombre maximal de secondes pendant lesquelles l'équilibreur de charge attend la réponse d'un pod backend. Plage valide : 0–3600. (par exemple, 60) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' ou 'h2c'. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur depuis son registre source vers Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux (rate limits) de Docker Hub. |
| `enable_cloudsql_volume` | `false` | Yes | Injecte un sidecar Cloud SQL Auth Proxy. StirlingPDF n'utilise pas de base de données — laissez à false. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers pour la socket Unix de Cloud SQL Auth Proxy. Non utilisé par Stirling-PDF. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |

**Ce qui est pris en compte et ce qui ne l'est pas sur ce module** (suivi via `stirlingpdf.tf` et le socle) :

- `max_instance_count` → le `maxReplicas` du HPA. **Pris en compte.**
- `min_instance_count` → **non pris en compte.** Le wrapper écrase la configuration de l'application avec `min_instance_count = 1`, et le socle lit le seuil minimal (floor) du HPA à partir de cette configuration, de sorte que le `minReplicas` du HPA reste toujours égal à 1, quelle que soit la valeur saisie. (Le plan vérifie toujours min ≤ max.)
- `container_resources` → seuls `cpu_limit` et `memory_limit` parviennent au pod ; la configuration de Stirling-PDF transmet au socle des requêtes `null`, de sorte que `cpu_request` et `mem_request` sont ignorés et Autopilot définit des requêtes égales aux limites. Une limite modifiée entraîne le remplacement du pod.
- `container_port` → **non pris en compte.** Le socle récupère le port depuis la configuration de l'application, ce qui le fixe à 8080.
- `container_image`, `container_image_source`, `application_version` (Groupe 3) → pris en compte ; voir le Lab 3.
- `enable_cloudsql_volume` doit rester `false` : avec `database_type = "NONE"`, le plan le refuse.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 300        # LB backend timeout: large OCR/conversion jobs run long
min_instance_count = 2          # try it: the HPA floor will NOT change (see Verify)
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le HPA et la politique de backend du Gateway sont mis à jour sur place. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa "$SERVICE" -n "$NS"                     # MINPODS 1  MAXPODS 5
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.timeoutSec}{"\n"}'   # 300
kubectl get pods -n "$NS" -l app="$APP"                 # still one pod at idle
```

Attendu : `MAXPODS 5` mais `MINPODS 1` — le `min_instance_count = 2` que vous avez saisi a été appliqué sans erreur (green) et n'a rien changé. *Le seuil minimal (floor) est lu à partir du code (`StirlingPDF_GKE/stirlingpdf.tf` et `App_GKE/modules.tf`) — code uniquement ; la tuyauterie du HPA et du timeout a été vérifiée sur `App_GKE`, Groupe 4 ; non re-exécutée sur Stirling-PDF.*

#### Pour aller plus loin {#explore-further-2}

- **Redimensionner le réplica en cours.** Définissez `container_resources = { cpu_limit = "2000m", memory_limit = "4Gi" }`
  et faites un apply, puis lisez le réplica :
  `kubectl get pods -n "$NS" -l app="$APP" -o custom-columns="NAME:.metadata.name,CPU:.spec.containers[0].resources.limits.cpu,MEM:.spec.containers[0].resources.limits.memory"`.
  Le réplica est remplacé et affiche 2 CPU / 4Go (Autopilot peut arrondir une taille à une valeur autorisée). Remettez-le à
  `{ cpu_limit = "1000m", memory_limit = "2Gi" }` ensuite. *Lecture à partir du code
  (`App_GKE/container_sizes.tf`).*
- **VPA au lieu de HPA.** `enable_vertical_pod_autoscaling = true` supprime le HPA et ajoute un
  VPA (`kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa` ; `kubectl get hpa -n "$NS"` affiche **No
  resources found**). Le socle refuse normalement un VPA avec un plancher supérieur à 1, mais il vérifie le plancher qu'il utilise réellement — fixé à 1 ici — de sorte que sur ce module, la règle de protection ne se déclenche jamais et un
  `min_instance_count = 2` saisi aux côtés du VPA est simplement ignoré. *Code uniquement.* Avec le VPA, il n'y a pas de scale-out, conservez donc le HPA sauf raison contraire.
- **Déclencher le scale-out.** Lancez plusieurs gros jobs OCR en même temps depuis différents onglets du navigateur et observez
  `kubectl get hpa "$SERVICE" -n "$NS" -w` ; le HPA ajoute des réplicas lorsque le processeur dépasse sa cible.
  Stirling-PDF ne conserve aucun état de session, de sorte que n'importe quel réplica peut servir n'importe quelle requête. *Non mesuré sur ce
  module.*

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` ne sont modifiables qu'à **la création** sur un
  déploiement en cours d'exécution : apply vert, aucun diff, aucune modification.
- Ne descendez pas en dessous du plancher de mémoire de 2Go ; les conversions LibreOffice en ont besoin.
- Ne choisissez pas `container_image_source = "custom"` bien que le formulaire le propose : la
  configuration de Stirling-PDF n'embarque aucun Dockerfile, et la condition préalable du module de build refuse un
  build sans instructions Dockerfile. *Code uniquement.*

#### Rétablir {#revert-2}

```hcl
max_instance_count              = 3
timeout_seconds                 = 60
min_instance_count              = 1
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
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques supplémentaires injectées dans le conteneur Stirling-PDF. La connexion (SECURITY_ENABLELOGIN) et la locale (SYSTEM_DEFAULTLOCALE) sont définies via enable_login / default_locale ; utilisez ceci pour toute surcharge supplémentaire de Stirling-PDF (par ex. &#123; SYSTEM_MAXFILESIZE = "100" }) |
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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/lab"  # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
  SYSTEM_MAXFILESIZE = "100"                # a Stirling-PDF setting (the variable's own example)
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
# -> 5 / https://<a-b-c-d>.nip.io/lab / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/lab
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
```

Un réplica qui est `1/1 Running` constitue en soi une preuve ici : un `secretKeyRef` impossible à résoudre empêche un réplica de démarrer. Stirling-PDF ignore les variables `LAB_*` ; elles démontrent seulement la livraison. `SYSTEM_MAXFILESIZE` est lu par Stirling-PDF lui-même — ce qu'il limite, et dans quelle unité, relève du comportement de Stirling-PDF qui n'a *pas été testé ici*. Ce module ne crée aucun secret Secret Manager propre, de sorte que le Secret Kubernetes `$PREFIX-secrets` ne contient que ce que vous y ajoutez. *Vérifié sur `App_GKE`, Groupe 5 ; non re-exécuté sur Stirling-PDF.*

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double soulignement (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait pivoter quoi que ce soit — il programme uniquement des notifications, et ce module ne possède aucun secret propre auquel les appliquer.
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

> **Objectif :** isoler l'espace de noms Stirling-PDF avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement, tout en maintenant le chemin de la Gateway opérationnel.

**Vous allez :** activer la segmentation réseau · prouver que Stirling-PDF dessert toujours les requêtes via la Gateway et reste inaccessible depuis un autre espace de noms · ajuster le délai de grâce et le délai d'expiration du déploiement.
**Temps :** 20 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite une flotte enregistrée ; le service mesh nécessite Cloud Service Mesh — tous deux sont optionnels et non requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Oui | Active Multi-Cluster Services en créant un ServiceExport. Nécessite la fonctionnalité GKE Hub MCS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Active l'injection de service mesh Istio pour l'espace de noms de l'application. Nécessite Cloud Service Mesh ou Anthos Service Mesh. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de service Kubernetes (par exemple, 'ClusterIP', 'LoadBalancer' ou 'NodePort'). |
| `workload_type` | `null` | **No** | Kubernetes workload type. StirlingPDF is stateless; use 'Deployment'. |
| `termination_grace_period_seconds` | `30` | Oui | Nombre de secondes pendant lesquelles Kubernetes attend après SIGTERM avant de terminer de force le conteneur. Plage valide : 0–3600. |
| `enable_network_segmentation` | `false` | **Non** | Crée des ressources NetworkPolicy Kubernetes pour restreindre le trafic entre réplicas. Recommandé pour les déploiements durcis. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour une découverte automatique. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour les ressources de l'application. Laissez vide pour une génération automatique. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"None"` | Oui | Mode d'affinité de session pour le service Kubernetes. StirlingPDF est sans état ; utilisez 'None' pour une répartition de charge équitable. |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 120     # let a long conversion finish before the pod is killed
deployment_timeout               = 2400    # the JVM + LibreOffice start is slow on a cold node
session_affinity                 = "None"  # stateless: any pod can serve any request
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; le modèle de réplica change (délai de grâce), le Deployment déploie donc un nouveau
réplica (RollingUpdate — l'ancien réplica continue de desservir le trafic jusqu'à ce que le nouveau soit Ready). 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# Stirling-PDF still serves through the Gateway (the policy admits Google's LB and health-check ranges)
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/v1/info/status"                     # 200
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 120
```

La règle autorise le trafic à l'intérieur de l'espace de noms, depuis les plages du balanceur de charge et des sondes de santé de Google, DNS, l'IP privée de l'instance Cloud SQL, le serveur NFS et Redis. Stirling-PDF n'utilise aucun
des trois derniers : il traite les téléchargements dans le réplica et ne nécessite aucune connexion sortante pour le faire.
*Vérifié sur `Odoo_GKE`, Groupe 6 ; non re-exécuté sur
Stirling-PDF.*

#### Pour aller plus loin {#explore-further-4}

- Lancez un réplica jetable dans un autre espace de noms et essayez d'atteindre Stirling-PDF directement — la requête doit
  expirer :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local:8080/api/v1/info/status`
  (lisez le port du Service avec `kubectl get svc "$SERVICE" -n "$NS"` s'il n'est pas 8080).
- Lisez les règles de trafic sortant (egress) ; la règle Cloud SQL est présente alors même que Stirling-PDF n'a pas de base de données.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne tolèrent pas les modifications sans redéploiement : les changer délocalise
  l'application (et recrée la Gateway ainsi que son IP réservée). Si vous deviez les fixer, fixez-les aux
  valeurs dérivées visibles aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy` **est actif**, malgré la mention "Not referenced" dans sa description : le
  module le transmet et le socle l'utilise à la place de sa propre inférence. Laissé à `null`, le
  socle choisit `RollingUpdate` (pas de NFS), ce qui convient à une application sans état ; `Recreate` ne ferait
  qu'ajouter une interruption à chaque déploiement. Vérifiez-le avec
  `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`. *Code uniquement.*
- `workload_type` est préférable de laisser `null` (Deployment) ; `StatefulSet` est couvert dans le Lab 7.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité
  de plateforme sous-jacente fait échouer l'apply ou ne produit aucun effet utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Attribuer à chaque réplica son propre disque de blocs persistant en faisant passer la charge de travail à un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en un StatefulSet avec un PVC HDD de 10 GiB · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod et relire le marqueur depuis le pod de remplacement.
**Temps :** 35 min · **Coût :** un disque persistant standard de 10 GiB par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | Active les modèles de PVC dans le StatefulSet. StirlingPDF est sans état — laissez à null. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC du StatefulSet. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true. (ex. : '10Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin du système de fichiers pour le PVC par pod. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes pour les PVC du StatefulSet. (ex. : 'standard-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) pour le StatefulSet. Laissez à null pour utiliser les valeurs par défaut du module. |
| `stateful_pod_management_policy` | `null` | Oui | Politique de gestion des pods pour le StatefulSet ('OrderedReady' ou 'Parallel'). |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet ('RollingUpdate' ou 'OnDelete'). |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez sur 0 pour ne pas le définir. |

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
stateful_fs_group              = 1000            # any non-zero GID makes the PVC group-writable for a non-root app user
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne peuvent pas être mis à jour en toute sécurité. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata   # a real block device

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/info/status"   # 200, still serving
```

#### Pour aller plus loin {#explore-further-5}

- Avec NFS activé (Lab 13), essayez de définir `stateful_pvc_mount_path` à une valeur égale à `nfs_mount_path` : le plan échoue — *"A container cannot mount two volumes at one path."* (Un conteneur ne peut pas monter deux volumes sur un même chemin.) |
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue en même temps que les paramètres de taille et de chemin associés s'ils sont manquants.
- Lorsque le HPA effectue un scale-out (Lab 4), un deuxième réplica `$SERVICE-1` ne démarre qu'après que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par réplica n'est pas du stockage partagé. (`min_instance_count` ne peut pas forcer un deuxième réplica sur ce module ; voir le Lab 4.)

**Pourquoi Stirling-PDF n'en a pas besoin.** Le marqueur prouve le mécanisme, pas un besoin : Stirling-PDF traite chaque document dans un répertoire de travail propre à chaque requête et ne conserve rien entre les requêtes, de sorte que le disque resterait vide et coûterait de l'argent. Le seul cas où un disque pourrait importer est `enable_login = true` (Lab 3), dont les comptes sont stockés par Stirling-PDF sur le disque local — à un chemin situé dans l'image que ce guide n'a pas vérifié, ne montez donc le PVC à cet endroit qu'après confirmation. *La conversion en StatefulSet et l'enchaînement écriture-redémarrage-lecture ont été vérifiés sur `App_GKE`, Groupe 7 ; non rejoués sur Stirling-PDF.*

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet : le modifier ultérieurement applique un changement vert sans effet réel.
- Revenir à un Deployment remplace à nouveau la charge de travail : deux rollouts, chacun avec le démarrage de la JVM prenant plusieurs minutes.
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

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "5"       # max_instance_count (3) pods x 1 vCPU + a surge pod + a Job
quota_cpu_limits      = "5"
quota_memory_requests = "10Gi"    # 3 x 2Gi + surge + headroom; binary suffix: "10Gi", never "10"
quota_memory_limits   = "10Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` montre le pod Stirling-PDF unique (pas de sidecar ; requêtes égales aux limites, 1 CPU / 2 Go) bien en deçà de `Hard`. `quota_max_pods`, `quota_max_services` et `quota_max_pvcs` sont déclarés sur ce module mais **non transmis** (voir l'Annexe), de sorte que les comptes de pods, de Services et de PVC ne sont pas plafonnés, peu importe ce que vous saisissez. *Vérifié sur `App_GKE`, Groupe 8 ; non rejoué sur Stirling-PDF.*

#### Pour aller plus loin {#explore-further-6}

- Définir `quota_memory_requests = "8"` : le plan échoue sur la validation des variables avant qu'aucun changement ne soit opéré.
- Réduisez le quota juste au-dessus de l'utilisation actuelle (par exemple `quota_cpu_requests` égal à la valeur utilisée) et effectuez une modification de version ou un `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surcapacité (surge) est refusé (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris vos Jobs et CronJobs, les services supplémentaires (Lab 11) et chaque pod ajouté par le HPA. Dimensionnez pour le pic — `max_instance_count` pods plus un pod de surcapacité (surge) — et non pour le régime permanent.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les déploiements progressifs (deadlock).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Comprendre le PodDisruptionBudget déjà présent dans le socle — et pourquoi, avec le plancher fixe d'un seul pod de ce module, il ne permet aucune éviction volontaire — et répartir les réplicas entre les zones.

**Vous allez :** lire le PDB de base et son `ALLOWED DISRUPTIONS` · choisir entre le conserver et laisser les mises à niveau des nœuds déplacer le pod · ajouter des contraintes de répartition par topologie (topology spread constraints) et les observer sur le manifeste du pod.
**Temps :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget pour limiter l'indisponibilité simultanée des pods lors de perturbations volontaires. |
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods qui doivent rester disponibles lors de perturbations volontaires. (ex. : '1', '50%') |
| `enable_topology_spread` | `false` | Oui | Ajoute des TopologySpreadConstraints pour répartir les pods de manière équitable entre les zones. Recommandé pour la production avec min_instance_count > 1. |
| `topology_spread_strict` | `false` | Oui | Lorsque défini sur true, utilise 'DoNotSchedule' si la contrainte de répartition ne peut pas être satisfaite. Utilisé uniquement lorsque enable_topology_spread est true. |

**Ce que le socle possède déjà.** Le socle crée le PDB lorsque
`enable_pod_disruption_budget = true` et `max_instance_count` est supérieur à 1 — et la valeur par défaut
de Stirling-PDF `max_instance_count` est 3, le socle dispose donc de `${PREFIX}-pdb` avec `minAvailable: 1`.
Cependant, le plancher du HPA sur ce module est fixé à **un** pod (Lab 4), de sorte qu'au repos, un seul pod s'exécute et le
PDB autorise **zéro** perturbation volontaire : le drainage d'un nœud ou une mise à niveau Autopilot doit attendre que le
PDB se libère (GKE finit par abandonner l'attente et procède à l'éviction après un délai imparti) au lieu de déplacer le pod immédiatement.
Vous ne pouvez pas résoudre ce problème en augmentant `min_instance_count` ici, car ce champ n'est pas pris en compte à chaud (live).

#### Étape 1 — Lire le socle, puis configurer {#step-1--read-the-baseline-then-configure}

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"            # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 0 (one pod running)
```

```hcl
pdb_min_available      = "0"      # allow the single pod to be evicted for maintenance
enable_topology_spread = true     # matters once the HPA adds pods
topology_spread_strict = false    # safe with few replicas/zones
```

Définir `enable_pod_disruption_budget = false` à la place supprime entièrement le PDB ; dans les deux cas,
vous acceptez une brève interruption pendant le drainage d'un nœud, ce qui, pour un outil sans état (stateless) doté d'un temps de démarrage de l'ordre de 2 à 5 minutes, constitue généralement le bon compromis.

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Le PDB est mis à jour en place et le modèle de pod acquiert les contraintes de répartition (mise à
jour par roulement). ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 0  ALLOWED DISRUPTIONS 1
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

*PDB et contraintes de répartition vérifiés sur `App_GKE`,
Groupe 9 ; non rejoués sur Stirling-PDF.* Le constat d'absence de perturbations au niveau du socle découle du
code (`App_GKE/pdb.tf` et le plancher fixe dans `StirlingPDF_GKE/stirlingpdf.tf`) — *code uniquement*.

#### Pour aller plus loin {#explore-further-7}

- Définissez `max_instance_count = 1` (Lab 4) : le socle ignore complètement le PDB
  (`kubectl get pdb -n "$NS"` → **No resources found**), car un PDB appliqué à un seul réplica n'a
  aucun sens.
- Définir `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant
  chaque réplica bloquerait définitivement les drains de nœuds.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de pods en cours d'exécution bloque chaque drainage jusqu'à ce que GKE le supplante.
  Avec ce module, c'est l'état par défaut au repos.
- Les contraintes de répartition n'ont rien à répartir lorsqu'un seul pod s'exécute.

#### Rétablir {#revert-7}

```hcl
pdb_min_available      = "1"
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand le pod Stirling-PDF est démarré, vivant et prêt — ce qui, sur GKE, pilote également la vérification de santé de la Gateway — et ajouter une surveillance synthétique et basée sur les métriques.

**Vous allez :** apprendre quels sont les quatre champs de sondes actifs à chaud · allonger la sonde de vivacité (liveness) et vérifier sa mise à jour sur le pod ainsi que dans le `HealthCheckPolicy` de la Gateway · créer un test de disponibilité (uptime check) ciblant l'hôte `nip.io` · ajouter une politique d'alerte personnalisée.
**Temps :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** le `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness). Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v1/info/status", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup). Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v1/info/status", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). Exemple : &#123; enabled = false, path = "/api/v1/info/status", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Sonde de démarrage transmise à StirlingPDF_Common. |
| `liveness_probe` | voir `variables.tf` | Oui | Sonde de vivacité transmise à StirlingPDF_Common. |

**Quels champs de sondes sont actifs sur ce module.** Les sondes de Stirling-PDF proviennent de `startup_probe`
et `liveness_probe` : le wrapper transmet les deux à la configuration de l'application Stirling-PDF,
qui les transmet à son tour au socle. `liveness_probe` pilote les sondes de vivacité (liveness) **et** de disponibilité (readiness),
et le `HealthCheckPolicy` de la Gateway les reflète. `startup_probe_config` et `health_check_config`
sont déclarés et transmis, mais le socle ne les lit pas tant que la configuration de l'application
fournit des sondes ; par conséquent, les modifier s'applique en vert sans rien changer sur le pod.
La configuration de Stirling-PDF définit également une `readiness_probe` que le socle GKE ne
lit pas. Les valeurs par défaut :

- `startup_probe` — **HTTP** `GET /api/v1/info/status`, délai initial de 20 s, délai d'expiration de 5 s, toutes les
  10 s, 30 échecs autorisés (environ cinq minutes). Le commentaire de la variable en indique la raison : sur un nœud Autopilot froid, l'image (JVM avec LibreOffice et OCR) a pris deux à quatre minutes pour lier le port 8080, et une fenêtre précédente de 70 secondes l'a supprimée juste au moment où elle terminait son démarrage.
- `liveness_probe` — **HTTP** `GET /api/v1/info/status`, délai initial de 120 s, délai d'expiration de 5 s, toutes les
  30 s, 3 échecs. Le chemin renvoie littéralement un code 200, ce dont la sonde de santé de la Gateway a besoin.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/v1/info/status"   # must return a literal 200
  initial_delay_seconds = 120
  timeout_seconds       = 10                      # a busy OCR pod answers slowly
  period_seconds        = 30
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/api/v1/info/status"
  check_interval = "300s"        # note the field name: check_interval
  timeout        = "10s"
}
alert_policies = [{
  name               = "lab-memory-limit"
  metric_type        = "kubernetes.io/container/memory/limit_utilization"   # a GAUGE metric
  comparison         = "COMPARISON_GT"
  threshold_value    = 0.85        # conversions near the 2Gi limit are the OOM warning sign
  duration_seconds   = 300
  aggregation_period = "60s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-8}

**Update**. Le modèle de pod change (une mise à jour par roulement), le `HealthCheckPolicy` est mis à jour, et un test de disponibilité et une règle d'alerte sont créés. ~5–8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: httpGet /api/v1/info/status, timeoutSeconds 10, failureThreshold 5
# startup:            httpGet /api/v1/info/status, initialDelaySeconds 20, periodSeconds 10, failureThreshold 30
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/v1/info/status

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/v1/info/status   300s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-memory-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** montre que le test réussit depuis plusieurs régions.
*Le fait que la sonde `/api/v1/info/status` renvoie une vérification de santé correcte de la Gateway du premier coup, avec la Gateway répondant 200, a été consigné dans la référence 2026-08-12 ; le test de disponibilité et la règle d'alerte ont été vérifiés sur `App_GKE`, Groupe 10 ; non réexécuté sur Stirling-PDF.*

#### Pour aller plus loin {#explore-further-8}

- Modifiez `health_check_config.path` en `/nope` et faites un apply : les sondes du pod ne changent pas — relisez-les comme ci-dessus. C'est le champ inerte, démontré.
- Provoquez intentionnellement une panne de la sonde de vivacité (`liveness_probe.path = "/nope"`) : Stirling-PDF renvoie un code autre que 200, kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et
  `kubectl get pods` montre l'augmentation des redémarrages — chaque redémarrage coûte un autre démarrage JVM de plusieurs minutes.
  Rétablissez sans tarder.

#### Points de vigilance {#watch-out-for-8}

- Ne réduisez pas `startup_probe` en deçà de quelques minutes ; le pod est supprimé en plein démarrage sur un nœud froid.
- Un test de disponibilité n'est créé que lorsque l'point de terminaison possède un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé, ou
  la Gateway avec `enable_custom_domain = true` (la valeur par défaut ici).
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie 3xx ou 204 satisfait kubelet mais fait échouer la sonde de santé de la Gateway (qui nécessite un code 200 littéral). Ne pointez pas `liveness_probe.path` vers `/` à moins d'avoir vérifié qu'il renvoie 200 au niveau du pod.

#### Rétablir {#revert-8}

```hcl
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/v1/info/status",
  initial_delay_seconds = 120, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
uptime_check_config = { enabled = false, path = "/api/v1/info/status" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objective:** Exécuter des jobs ponctuels dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**You will:** ajouter une chaîne de deux jobs ordonnés (Stirling-PDF n'a pas de jobs par défaut, il n'y a donc rien à réinitialiser) · ajouter un CronJob qui vérifie le point de terminaison d'état de Stirling-PDF et l'exécuter à la demande · ajouter un compagnon `nginx` et lire l'URL injectée pour celui-ci.
**Time:** 30 min · **Cost:** un petit pod supplémentaire · **Prerequisites / external setup:** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Kubernetes à exécuter avant l'application. StirlingPDF ne nécessite aucun job d'initialisation. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut est false ici, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors simultanément. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou donnez au dépendant une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'initialisation y s'achèvent avant la création du Service. |
| `cron_jobs` | `[]` | Yes | Tâches de cluster planifiées (par exemple, pour la gestion périodique du cache). |
| `additional_services` | `[]` | **No** | Services GKE sidecar ou auxiliaires. La suppression d'une entrée disposant d'un persistent_volume entraîne la suppression de ce disque ainsi que de ses données. |

#### Étape 1 — Configurer {#step-1--configure-8}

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
  name     = "lab-status"
  schedule = "0 3 * * *"              # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  # in-cluster call to the app's Service; read the port with kubectl get svc if it is not 8080
  args     = ["curl -s -o /dev/null -w 'status %{http_code}\\n' http://<SERVICE>:8080/api/v1/info/status"]
}]
additional_services = [{
  name  = "nginx"                     # -> Service <SERVICE>-nginx, env NGINX_URL
  image = "nginx:alpine"
  port  = 80
}]
```

Remplacez `<SERVICE>` par la valeur de `$SERVICE`.

#### Étape 2 — Appliquer {#step-2--apply-9}

**Update**. Deux Jobs, un CronJob, un Deployment + Service pour `nginx`, et une mise à jour par roulement de l'application (elle intègre `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE
kubectl logs -n "$NS" job/"$SERVICE"-lab-base --all-containers

kubectl get cronjob "$SERVICE-lab-status" -n "$NS"                       # SCHEDULE 0 3 * * *
kubectl create job lab-status-manual --from=cronjob/"$SERVICE"-lab-status -n "$NS"
kubectl wait --for=condition=complete job/lab-status-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-status-manual                              # status 200

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl exec -n "$NS" "$WL" -c "$APP" -- printenv NGINX_URL              # http://<SERVICE>-nginx:80
kubectl run lab-curl -n "$NS" --rm -it --image=curlimages/curl --restart=Never -- \
  curl -s -o /dev/null -w '%{http_code}\n' "http://$SERVICE-nginx:80"    # 200
```

Stirling-PDF ignore lui-même `NGINX_URL` ; le compagnon démontre uniquement l'URL injectée et son
accessibilité. *Vérifié sur `App_GKE`, Groupe 11 ;
non réexécuté sur Stirling-PDF.* L'ajout de `additional_services` modifie le modèle de pod de l'application, ce qui entraîne le déploiement progressif d'un nouveau pod Stirling-PDF.

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son `args` pour que le Job soit
  recréé). Les deux Jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ;
  seul `execute_on_apply = true` indique à Terraform d'attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → chaîné → profond). Un cinquième niveau ou un
  cycle fait échouer le plan en nommant les jobs non positionnés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les Jobs ne sont recréés que lorsque leur définition change ; un apply sans modification laisse les
  Jobs terminés tranquilles.
- Les pods compagnons comptent pour une ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod. Avec la segmentation réseau activée (Lab 6), le trafic au sein de l'espace de noms est autorisé, de sorte que le CronJob atteint toujours l'application.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-status-manual -n "$NS"`) ; le module
  ne les gère pas.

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

#### Étape 1 — Configurer {#step-1--configure-9}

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

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster vérifie les images. Ces deux éléments sont définis dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et ils comptent alors pour chaque pod du cluster. L'image Stirling-PDF mise en miroir est admise sous `ALWAYS_ALLOW` ; le chemin d'attestation de condensé (digest) pour les images préconstituées n'a pas été testé sur un module. *Vérifié sur `App_GKE`, Groupe 12 ; non réexécuté sur Stirling-PDF.*

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Sur ce module, un déclencheur CI/CD réétiquette l'image **préconstituée** plutôt que d'en construire une (le module socle la met en miroir dans Artifact Registry à cet effet) ; un dépôt avec votre propre Dockerfile n'a de sens qu'avec `container_image_source = "custom"`, que ce module ne peut pas construire (Lab 4). Avec un dépôt et un jeton, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez à l'aide de `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez un commit (push) et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` nécessitent une approbation.

#### Pour aller plus loin {#explore-further-10}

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

> **Objective:** Monter le partage NFS partagé dans le pod Stirling-PDF, prouver que les fichiers qui s'y trouvent survit à un remplacement de pod, et comprendre pourquoi un outil PDF sans état le laisse vide.

**You will:** activer le partage sur un chemin de votre choix · écrire, redémarrer, lire · observer le basculement de la stratégie de déploiement vers `Recreate` · confirmer que Stirling-PDF n'écrit rien lui-même à cet emplacement.
**Time:** 20 min · **Cost:** aucun (serveur NFS partagé) · **Prerequisites / external setup:** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS). StirlingPDF est sans état (stateless) et ne nécessite pas de NFS. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers pour le montage NFS à l'intérieur du conteneur. Utilisé uniquement lorsque enable_nfs est à true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la machine virtuelle GCE NFS intégrée (inline) lorsqu'aucun serveur existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

(`job_active_deadline_seconds` est déclaré sur ce module mais n'est pas transmis par
`StirlingPDF_GKE/main.tf`, de sorte que le délai d'expiration (deadline) du job par défaut du socle s'applique, peu importe ce que vous définissez.)

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/shared"        # any path; Stirling-PDF does not read it
nfs_volume_name = "lab-nfs-vol"
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `enable_nfs` n'est pas sécurisé pour les mises à jour). Le modèle de pod change et, le NFS
étant désormais monté, le socle fait basculer le Deployment en `Recreate` : l'ancien pod s'arrête avant
que le nouveau ne démarre, prévoyez donc une interruption de quelques minutes le temps que la JVM démarre. ~5-8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# Run a PDF operation in the UI, then look again: only your marker is there
kubectl exec -n "$NS" "$WL" -c "$APP" -- ls -A /srv/shared
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # REDIS empty (enable_redis = false)
```

*Vérifié sur `App_GKE`, Groupe 13 — montage déplacé et
écriture-redémarrage-lecture prouvés ; non réexécuté sur Stirling-PDF.* Le fait que Stirling-PDF n'écrive rien sur le
partage découle de sa conception (les téléversements sont traités dans un répertoire de travail propre à chaque requête à l'intérieur
du conteneur) et du fait que le module ne monte rien pour lui — *non mesuré sur ce module*.

#### Pour aller plus loin {#explore-further-11}

- Avec `enable_nfs = true`, l'adresse du serveur NFS est également l'hôte Redis par défaut (Lab 15), c'est
  pourquoi le module associe les deux pour les applications qui utilisent Redis. Stirling-PDF n'utilise ni l'un ni l'autre.

#### Points de vigilance {#watch-out-for-11}

- La stratégie `Recreate` qu'entraîne le NFS transforme chaque déploiement ultérieur en panne. Pour
  Stirling-PDF, il n'y a aucune raison de garder le partage actif.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7)
  pour ceux-ci.

#### Rétablir {#revert-11}

```hcl
enable_nfs      = false
nfs_mount_path  = "/mnt/nfs"
nfs_volume_name = "nfs-data-volume"
```

La stratégie revient à `RollingUpdate`. Le fichier marqueur reste sur le partage
(`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer à l'aide d'une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec versionnage · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `false` | **No** | Détermine si le module provisionne des buckets GCS. StirlingPDF est sans état (stateless) et ne nécessite généralement aucun stockage persistant. |
| `storage_buckets` | `[]` | **No** | Configurations des buckets Cloud Storage. Utilisé uniquement lorsque create_cloud_storage est à true. |
| `gcs_volumes` | `[]` | **No** | Volumes GCS Fuse à monter à l'intérieur du conteneur. |
| `manage_storage_kms_iam` | `false` | **No** | Crée le trousseau de clés KMS CMEK et accorde le rôle d'chiffreur/déchiffreur au compte de service GCS. |
| `enable_artifact_registry_cmek` | `false` | **No** | Crée une clé KMS pour Artifact Registry et active le chiffrement CMEK des images de conteneurs. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. |
| `delete_untagged_images` | `true` | Yes | Supprime automatiquement les images sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement basé sur un socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas (vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours, la valeur par défaut de Services_GCP). |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images peuvent être supprimées d'Artifact Registry. Définissez à 0 pour désactiver.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement basé sur un socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas (vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours, la valeur par défaut de Services_GCP). |

#### Étape 1 — Configurer {#step-1--configure-11}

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
  # mount_options REPLACES the defaults, so restate them; uid/gid make the mount writable
  # by the app's user — replace 1000 with what `id` prints in the pod (see Verify)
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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve. La sortie `id` vous indique sous quel utilisateur l'image Stirling-PDF s'exécute ; s'il s'agit de root, les options uid/gid sont inutiles mais inoffensives. Stirling-PDF lui-même ne lit pas le point de montage ; un bucket n'est utile que pour les fichiers que vous déplacez vous-même vers l'intérieur ou l'extérieur. *Vérifié sur `App_GKE`, Groupe 14 ; non réexécuté sur Stirling-PDF.*

#### Pour aller plus loin {#explore-further-12}

- Retirez les options `uid`/`gid`/mode et écrivez à nouveau. Sur un Deployment, le montage appartient alors à root et un processus non root obtient typiquement `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire accessible en écriture pour les utilisateurs non root. (Sur un StatefulSet avec `stateful_fs_group` défini, le fsGroup le rend inscriptible pour le groupe à la place — c'est ainsi que cela a fonctionné lors des tests.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegardes `gcs-$SERVICE-backups` (Lab 17) existe indépendamment de `storage_buckets` ; `create_cloud_storage = true` est ce qui permet à `storage_buckets` de créer quoi que ce soit.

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

> **Objectif :** Comprendre exactement quelles variables Redis le module injecte, avec et sans mot de passe — et pourquoi Stirling-PDF, qui ne les lit jamais, doit garder Redis désactivé.

**Vous allez :** activer Redis par rapport au Redis du serveur NFS partagé · lire les variables injectées · définir `redis_auth` et voir `REDIS_URL` disparaître et `REDIS_AUTH` apparaître sous forme de secret.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun. Stirling-PDF n'utilise pas Redis, ce lab inspecte donc uniquement la configuration injectée.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Active Redis pour la limitation du taux (rate limiting) et la détection de bots de StirlingPDF. Recommandé pour les déploiements publics. Lorsqu'il est défini sur true et qu'aucun redis_host n'est fourni, utilise 127.0.0.1 par défaut (sidecar). |
| `redis_host` | `""` | Yes | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser 127.0.0.1 par défaut lorsque enable_redis est à true (par ex. '10.0.0.5'). |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute (par ex. '6379'). |
| `redis_auth` | `""` | Yes | Mot de passe d'authentification pour le serveur Redis. Laisse vide si Redis ne requiert pas d'authentification. Traité comme sensible. Définir une valeur MODIFIE également ce que le module socle injecte : tant qu'il est vide, le module socle injecte REDIS_URL (redis://host:port) ; une fois défini, le module socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne soit jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

**Corrections aux descriptions ci-dessus.** Stirling-PDF ne dispose d'aucune limitation du taux (rate limiting) ni de détection de bots
basées sur Redis, et rien dans le module ne câble Redis à celui-ci — la formulation « limitation du taux et détection de bots »
a été reprise d'un autre module. Avec `enable_redis = true` et sans `redis_host`, le
socle n'utilise **pas** par défaut `127.0.0.1` ou un sidecar : il utilise l'adresse
du serveur NFS partagé, et le plan refuse la combinaison à moins que `enable_nfs = true` ou un serveur NFS ne soit
découvrable dans le projet.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_redis = true                        # default host = the NFS server (Services_GCP)
redis_port   = "6379"
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Le pod se redéploie avec le nouvel environnement. ~5 minutes. Si le plan échoue avec l'erreur *"When
enable_redis is true, either redis_host must be set, enable_nfs must be true, or an NFS server
must be discoverable…"*, votre projet ne contient pas de serveur NFS partagé — définissez `redis_host` sur un Redis que
vous exécutez, ou passez ce lab.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6379
# REDIS_URL   redis://10.x.x.x:6379
```

Définissez maintenant `redis_auth = "lab-redis-password"` et **Update** à nouveau. Réexécutez la commande : `REDIS_URL`
a disparu et `REDIS_AUTH` est un `secretKeyRef` vers `<PREFIX>-explicit-secrets`. Stirling-PDF se comporte
de manière identique du début à la fin. *Vérifié sur `App_GKE`,
Groupe 15 ; non réexécuté sur Stirling-PDF.*

#### Points de vigilance {#watch-out-for-13}

- Activer Redis ici ne rapporte rien d'autre que des variables d'environnement ; laissez `enable_redis = false`.
- Avec la segmentation réseau (Lab 6) activée, la NetworkPolicy gagne une règle de trafic sortant (egress) vers l'hôte Redis.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_auth   = ""
```

Toutes les variables `REDIS_*` disparaissent du pod.

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** comprendre la configuration « sans base de données » de Stirling-PDF et les vérifications (guards) qui garantissent sa cohérence.

**Vous allez :** confirmer qu'il n'y a pas de base de données, d'utilisateur ou de proxy Cloud SQL · voir le plan refuser un moteur de base de données, une rotation et le proxy · apprendre quels champs de ce groupe n'ont aucun effet sur Stirling-PDF.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **Non** | Type de base de données Cloud SQL. StirlingPDF n'utilise pas de base de données — ceci doit rester 'NONE'. |
| `application_database_name` | `"stirlingpdfdb"` | Oui | Nom de la base de données. Non applicable à StirlingPDF. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles dérivent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé pour compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"stirlingpdfuser"` | Oui | Utilisateur de la base de données. Non applicable à StirlingPDF. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles dérivent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non utilisé par Stirling-PDF. Plage valide : 16–64. AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version de Secret Manager alors que la base de données conserve toujours la précédente, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier apply. |
| `enable_postgres_extensions` | `false` | Oui | Active les extensions PostgreSQL. Non applicable à StirlingPDF. |
| `postgres_extensions` | `[]` | Oui | Extensions PostgreSQL à installer. Non applicable à StirlingPDF. |
| `enable_mysql_plugins` | `false` | Oui | Active les plugins MySQL. Ne s'applique pas à StirlingPDF. |
| `mysql_plugins` | `[]` | Oui | Plugins MySQL à installer. Ne s'applique pas à StirlingPDF. |
| `enable_auto_password_rotation` | `false` | Oui | Active la rotation automatique des secrets. Ne s'applique pas à la clé de session de StirlingPDF. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après une rotation de secret avant de redémarrer les pods (par ex., 90). |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** `database_type = "NONE"` est la seule valeur proposée par le formulaire et la validation propre du module (`StirlingPDF_GKE/validation.tf`) en refuse toute autre, car une base de données serait provisionnée sans jamais être lue. Avec cette option, le socle ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe, aucun sidecar proxy et aucun job de base de données. Par conséquent, `application_database_name`, `application_database_user` et `database_password_length` ne modifient rien ; les paires `postgres_extensions` et `mysql_plugins` n'ont pas de base de données sur laquelle agir ; les alias `db_*_env_var_name` n'ont aucune connexion à associer ; et `rotation_propagation_delay_sec` n'est lu que lors de la rotation. (La description de `enable_auto_password_rotation` mentionne une « clé de session » ; Stirling-PDF n'en a pas — le module ne crée aucun secret.)

#### Étape 1 — Configurer {#step-1--configure-13}

Soumettez, un par un, chacun de ces éléments et lisez l'erreur du plan :

```hcl
database_type = "POSTGRES"               # refused by the module: Stirling-PDF does not use a database
```

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

```hcl
enable_cloudsql_volume = true            # Group 4 field; refused: no instance for the proxy
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. Chacune échoue au stade du plan — la première avec le message *« StirlingPDF does not use a database. database_type must be 'NONE'… »*, les autres avec un message nommant `database_type` `"NONE"` ; rien ne change.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl get jobs,cronjobs -n "$NS"                                                                       # no db-* jobs
```

*Les vérifications sont intégrées à la validation du module et du socle ; la configuration « sans base de données » sur GKE a été vérifiée sur Homepage_GKE (exécution représentative du 18/11/2026). La référence Stirling-PDF (12/08/2026) indiquait que le groupe 16 n'était pas applicable et mentionnait un pod `1/1`.*

#### Points de vigilance {#watch-out-for-14}

- N'essayez pas de contourner la vérification : Stirling-PDF n'a nulle part où utiliser de base de données.

#### Rétablir {#revert-14}

```hcl
database_type                 = "NONE"
enable_auto_password_rotation = false
enable_cloudsql_volume        = false
```

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** comprendre pourquoi la sauvegarde de base de données du socle n'a rien à sauvegarder sur Stirling-PDF, et ce qu'il est préférable de protéger à la place.

**Vous allez :** confirmer qu'il n'y a pas de CronJob d'export · voir que `backup_retention_days` n'a
rien sur quoi agir · voir le plan refuser un import. **Temps :** 10 min · **Coût :** aucun ·
**Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron pour les jobs de sauvegarde. StirlingPDF est sans état ; ceci s'applique uniquement si des sauvegardes sont configurées. |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket GCS de sauvegarde. |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import unique pendant le déploiement. Ne s'applique pas à StirlingPDF. |
| `backup_source` | `"gcs"` | Oui | Type de source de sauvegarde. Ne s'applique pas à StirlingPDF. |
| `backup_format` | `"sql"` | Oui | Format de fichier de sauvegarde. Ne s'applique pas à StirlingPDF. |
| `backup_file` | `"backup.sql"` | Yes | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true. (par ex., 'backup.sql', '2024-01-15-dump.sql.gz') |

**Ce qui s'applique ici.** Le CronJob d'export, sa planification et l'import fonctionnent tous sur une base de données Cloud SQL ou, pour un site qui en est dépourvu, sur un disque dédié, le disque partagé ou ses buckets. Avec `database_type = "NONE"`, le socle ne trouve aucune instance et ne crée ni `db-export` ni `files-export` CronJob, de sorte que `backup_schedule` ne change rien — et comme `NONE` est la seule option proposée par le formulaire, cela ne pourra jamais être le cas sur ce module. Le bucket de sauvegardes `gcs-$SERVICE-backups` est tout de même créé, et `backup_retention_days` n'a rien sur quoi agir : il ne s'agit pas d'une règle de cycle de vie du bucket, mais de la durée après laquelle un job de sauvegarde supprime ses propres archives, et ce site ne comporte aucun job de sauvegarde. `enable_backup_import = true` est refusé au moment du plan ; `backup_source`, `backup_file` et `backup_format` ne sont lus que lors d'un import. `backup_uri` (un champ d'annexe) est inerte.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
backup_retention_days = 21          # no effect here: this site has no backup job
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. Ce site n'a pas de job de sauvegarde, la valeur n'a donc aucun effet sur lequel agir ; la charge de travail n'est pas modifiée. ~2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjobs -n "$NS"                                                        # no …-db-export, no …-files-export
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Envoyez à présent `enable_backup_import = true` et lisez l'erreur du plan : *« enable_backup_import = true, but this site has no database, no disk of its own, no shared disk and no bucket of its own: there is nothing to restore into. »* Rien n'est modifié. *La vérification et son message proviennent du code du socle (`App_GKE/validation.tf`, règle 6) ; ils ne sont pas exécutés sur Stirling-PDF.*

**Quoi protéger à la place.** Stirling-PDF ne conserve aucune donnée : les documents sont traités à la demande lors de chaque requête puis renvoyés. Ce qu'il convient de reproduire, c'est la **configuration** — les paramètres de ce déploiement (conservés par la plateforme) et, si vous en avez épinglé un, le `application_version`. Si vous avez activé `enable_login` (Lab 3), ses comptes résident sur le disque éphémère du pod et ne font l'objet d'aucune sauvegarde.

#### Points de vigilance {#watch-out-for-15}

- Le bucket de sauvegardes est supprimé avec le déploiement et, sur ce module, il ne contient rien, sauf si vous y déposez quelque chose.

#### Rétablir {#revert-15}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** comprendre que les scripts SQL personnalisés nécessitent une base de données et que le module les refuse au lieu de ne rien faire silencieusement.

**Vous allez :** soumettre la fonctionnalité et lire le refus au moment de la génération du plan (plan-time).
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS. Non applicable à StirlingPDF (pas de base de données). |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS pour les scripts SQL. Ne s'applique pas à StirlingPDF. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin pour les scripts SQL dans le bucket GCS. Ne s'applique pas à StirlingPDF. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL en tant qu'utilisateur root de la base de données. Ne s'applique pas à StirlingPDF. |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. Stirling-PDF n'en a pas.

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour**. Le plan échoue : *"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not "NONE")."* Rien n'est modifié. `custom_sql_scripts_use_root` est lu uniquement par ce job.

#### Étape 3 — Vérifier {#step-3--verify-16}

La dernière opération du déploiement indique l'échec du plan, et Stirling-PDF continue de répondre (`curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/info/status"` → 200). *La vérification est intégrée à la validation du socle ; l'exécution de référence a classé le groupe 18 comme non applicable par conception (12/08/2026).*

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Comprendre l'équilibreur de charge global Gateway API par l'intermédiaire duquel Stirling-PDF est publié par défaut — son certificat `nip.io`, sa sonde de santé et son IP statique — et le rattacher à votre propre domaine.

**Vous allez :** consulter la Gateway créée par la référence · voir sa sonde de santé refléter la sonde de vivacité de Stirling-PDF · ajouter votre propre domaine · comprendre l'effet du renommage de l'IP statique.
**Durée :** 30 min (l'émission du certificat représente la majeure partie) · **Coût :** un équilibreur de charge applicatif externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Balises réseau appliquées aux nœuds et pods GKE pour le ciblage des règles de pare-feu VPC. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les balises de ses machines. |
| `enable_custom_domain` | `true` | **No** | Provisionne un Ingress Kubernetes pour le routage de domaine personnalisé. Requis pour la terminaison SSL personnalisée. |
| `application_domains` | `[]` | **No** | Noms de domaine personnalisés pour l'Ingress de l'application. Utilisé uniquement lorsque enable_custom_domain est défini sur true. (par ex., ['search.example.com']) |
| `reserve_static_ip` | `true` | Yes | Provisionne une IP externe statique mondiale pour l'équilibreur de charge. Recommandé pour un mappage DNS stable. |
| `static_ip_name` | `""` | **No** | Nom de la ressource d'adresse IP statique. Laissez vide pour une génération automatique. |

Les descriptions mentionnent « Ingress » ; sur ce socle, `enable_custom_domain` active une Gateway Gateway API, et non un Ingress.

#### Étape 1 — Configurer {#step-1--configure-16}

La configuration de base a déjà activé la Gateway (`enable_custom_domain = true`, `application_domains = []`, `reserve_static_ip = true`), commencez donc directement par l'étape 3 pour la relire. Pour ajouter votre propre domaine :

```hcl
enable_custom_domain = true
application_domains  = ["pdf.example.com"]   # your domain
reserve_static_ip    = true
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Mise à jour**. Un certificat Certificate Manager pour votre domaine est ajouté au mappage de certificats de la Gateway ; l'adresse IP de la Gateway ne change pas. Après l'apply, créez un enregistrement `A` pour le domaine pointant vers l'IP de la Gateway (`$GW_IP`) et accédez au nouvel hôte une fois la résolution DNS effectuée. Stirling-PDF ne génère aucun lien absolu basé sur une URL publique configurée dans ce module, de sorte qu'il dessert l'hôte que vous utilisez.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/v1/info/status

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/v1/info/status"   # 200
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé
`PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant
cet intervalle. *La Gateway répondant 200, avec une sonde de santé dérivée correctement de la
sonde `/api/v1/info/status`, a été enregistrée dans la référence de base du 12-08-2026 ; les domaines personnalisés et le renommage d'IP statique sont vérifiés sur
`App_GKE` (Groupe 19).*

#### Pour aller plus loin {#explore-further-13}

- **Confirmez qu'il n'y a pas de deuxième porte.** `kubectl get svc "$SERVICE" -n "$NS"` affiche `ClusterIP`
  avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé sous la forme
  `ClusterIP`, de sorte que rien n'atteint les pods autour d'IAP ou de Cloud Armor. L'élément `NodePort` n'est pas converti
  et ses ports de nœud ne se trouvent pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Désactiver la Gateway** (`enable_custom_domain = false`) : la Gateway, le certificat et l'IP
  globale sont supprimés, une IP régionale `$SERVICE-lb-ip` est réservée, et le Service devient un
  `LoadBalancer` L4 en HTTP simple. Lisez la nouvelle adresse avec `kubectl get svc "$SERVICE" -n "$NS"`.
  Ractivez-la ensuite. *Code uniquement sur Stirling-PDF.*
- **Renommage d'IP statique (non sûr pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway
  — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec
  `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change : le socle fusionne
  la valeur dans une variable locale que rien ne lit.

#### Points de vigilance {#watch-out-for-16}

- Activer ou désactiver la Gateway modifie l'adresse publique : activée, l'IP du LB régional est libérée ;
  désactivée, une nouvelle IP régionale est réservée. Mettez à jour les enregistrements DNS et les favoris en conséquence.
- Utilisez la forme en **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points se résout également mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers
  l'IP de la passerelle.
- Fichiers volumineux : le délai d'attente du backend de l'équilibreur de charge est de `timeout_seconds` (Lab 4, par défaut 60 s) ;
  un long job OCR transitant par la Gateway nécessite son augmentation.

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
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la passerelle active (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes de la phase de plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active Identity-Aware Proxy pour exiger une authentification d'identité Google avant d'accéder à StirlingPDF. Recommandé pour les déploiements internes. |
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

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous accédez à la grille d'outils Stirling-PDF (ou à sa propre page de connexion, si vous avez activé `enable_login` au Lab 3 — l'IAP constituant alors une deuxième barrière). Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé par l'IAP. Pour une boîte à outils PDF ouverte, l'IAP est le moyen le plus simple d'empêcher des inconnus de l'utiliser. *Les gardes au moment du plan ont été vérifiés sur `App_GKE` (Groupe 20) et la redirection 302 vers la connexion Google sur `Odoo_GKE` (Groupe 20) ; non réexécutés sur Stirling-PDF.*

#### Pour aller plus loin {#explore-further-14}

- La sonde de santé de la Gateway n'est pas affectée par IAP : `kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS"` reste inchangé et le pod demeure Ready.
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

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Update** (avertissement : `enable_cloud_armor` n'est pas sûr pour les mises à jour). La Gateway est déjà active sur la référence de base, la règle est donc simplement attachée à son service de backend. Environ 10 minutes, plus le temps nécessaire au certificat.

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

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

*Vérifié sur `Odoo_GKE`, Groupe 21 — 403 XSS/SQLi après ~7 min ; non réexécuté sur Stirling-PDF.* Cloud Armor inspecte les lignes de requête et les en-têtes ; il ne scanne pas les fichiers PDF que vous téléchargez.

#### Pour aller plus loin {#explore-further-15}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/v1/info/status"; done | sort | uniq -c`) — dès que la règle basée sur le taux se déclenche, les réponses passent à `429`.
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

La stratégie est détachée et supprimée ; la Gateway reste, car `enable_custom_domain = true` la maintient.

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

#### Étape 1 — Configurer {#step-1--configure-18}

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

kubectl rollout restart "$WL" -n "$NS"  # generates API activity (image pull, Secret sync); or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-16}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-19}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) pour chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut interrompre simultanément les tirages d'images et les lectures Secret Manager.

*Vérifié sur `App_GKE`, Groupe 22 ; non réexécuté sur Stirling-PDF.*

#### Rétablir {#revert-20}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — contrôleur, pods, autoscaler et budget de perturbation (disruption budget) :

   ```bash
   kubectl get deploy,pods,hpa,pdb -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory; watch memory during OCR/conversion
   ```

2. **Mettre à l'échelle** en modifiant `max_instance_count` et en cliquant sur **Update** sur la page des détails du
   déploiement — le module gère la spécification de la charge de travail et le HPA, la mise à l'échelle constitue donc une modification de configuration, et non
   un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le prochain apply). Le plancher
   est fixé à un pod sur ce module (Lab 4), l'application ne peut donc pas être parquée par configuration ; pour
   libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).
   Stirling-PDF est sans état (stateless), la mise à l'échelle horizontale ne nécessite donc aucune affinité de session.

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** ; le nouveau
   tag est copié dans Artifact Registry et le Deployment se met à jour (RollingUpdate — l'ancien pod
   sert le trafic jusqu'à ce que le nouveau soit Ready). Il n'y a pas de schéma ni d'étape de migration.

4. **Redémarrer les pods** pour intégrer une image `latest` recopiée ou un secret modifié :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=600s
   ```

5. **Filtrer l'accès.** L'instance par défaut est ouverte à quiconque accède à l'URL. Placez IAP en amont
   (Lab 20), activez la connexion propre à Stirling-PDF (Lab 3, avec ses réserves), et/ou associez Cloud Armor
   (Lab 21) pour limiter les abus.

6. **Optimiser pour les documents volumineux** en augmentant la limite de mémoire et
   `timeout_seconds` (Lab 4), et en plafonnant les transferts via `environment_variables` (Lab 5).

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Stirling-PDF's Spring Boot log
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="stirlingpdf"` (votre `application_name`) pour l'application uniquement,
   ou `severity>=ERROR` pour les échecs.

2. **Surveillance (Monitoring)** — avec `support_users` configuré (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE
   Application - GKE Dashboard**, et consultez **Alerting → Policies** (utilisation du processeur et de la mémoire,
   ainsi que votre alerte du Lab 10) et **Uptime checks** (Lab 10). Une mémoire proche de la limite de 2 GiB lors
   des conversions constitue le signal pour redéployer avec plus de mémoire. La page **Kubernetes Engine → Workloads**
   affiche le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — **Network services → Load balancing** affiche le taux de requêtes, la latence et
   l'état de santé du backend pour la Gateway, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque le socle a été testé groupe par groupe
sur un projet en direct.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre
  le cluster et lit son état en usurpant l'identité de `resource_creator_identity` ; si cet
  emprunt d'identité est refusé, la lecture de l'état échoue. Le module **fait désormais échouer le plan** avec
  le message *"Cluster '…' was discovered … but its status could not be read"* et la commande
  `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité.
- **Pod non Ready / redémarrage au démarrage :** l'image intègre une JVM, LibreOffice et OCR, et
  peut nécessiter deux à quatre minutes pour lier le port 8080 sur un nœud Autopilot froid. La sonde de démarrage
  prévoit environ cinq minutes ; ne la raccourcissez pas.

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est une **interruption par sonde** (probe kill) et non un dépassement de mémoire (out-of-memory) (qui signale
  `OOMKilled`).
- **`OOMKilled` lors d'une conversion :** la limite de 2 Gio est le plancher pour LibreOffice ; une OCR intensive
  peut nécessiter 4 Gio. Augmentez `container_resources` (Lab 4) ; le pod est remplacé avec la nouvelle taille.
- **La passerelle renvoie 503 / 404 / pas de TLS :** attendez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure
  pour le certificat. Si le problème persiste, testez le chemin de santé sur le pod — la vérification de santé de la passerelle
  attend un littéral `200` sur `/api/v1/info/status`. Si vous avez activé `enable_login` (Lab 3), vérifiez
  que ce chemin est toujours public. `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte
  aucune information utile ; fiez-vous à la réponse HTTP via l'équilibreur de charge.
- **Les transferts volumineux échouent via la passerelle mais fonctionnent via un port-forward :** augmentez
  `timeout_seconds` (Lab 4).
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8),
  `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet —
  réduisez la taille d'autres applications).
- **Échec de la copie d'image :** un tag `application_version` épinglé qui n'existe pas sur Docker Hub fait échouer
  l'étape de mise en miroir ; la charge de travail conserve son image précédente. Vérifiez le tag et le journal de déploiement.
- **Un paramètre « appliqué » mais rien n'a changé :** consultez la section *Attention* (Watch out for) du lab —
  `min_instance_count` et `container_port` (non actifs sur ce module), `health_check_config` /
  `startup_probe_config` (non lus), `network_tags`,
  `cloud_armor_policy_name`, les champs de base de données et de sauvegarde, les paramètres de rétention du registre
  (inactifs sur un socle), et les clés d'objet mal orthographiées (ignorées silencieusement).

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue de suppression) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail Kubernetes et l'espace de noms, le HPA et le PDB, le bucket de sauvegardes, les éventuels jobs que vous avez ajoutés, la passerelle, son IP statique et son certificat, la règle Cloud Armor et les objets de surveillance. Stirling-PDF ne possède ni base de données ni secret applicatif à supprimer. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le serveur NFS, le registre partagé) sont gérées séparément et ne sont pas supprimées ici.

**Ce que laissent les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Job manuel `lab-status-manual` | Supprimé avec l'espace de noms ; supprimez plus tôt avec `kubectl delete job lab-status-manual -n "$NS"` |
| Lab 14 | Trousseau de clés KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu |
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

La libération d'une adresse IP statique peut prendre 20 à 30 minutes après la suppression de son équilibreur de charge ; si la suppression
échoue sur une adresse encore utilisée, patientez et réessayez.

---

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
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Modifier cette valeur ne change rien ; elle est conservée pour que les configurations existantes puissent toujours être analysées. |
| `resource_creator_identity` | voir `variables.tf` | Yes (Oui) | E-mail du SA (compte de service) créateur utilisé pour les liaisons IAM. (par ex., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `gke_cluster_selection_mode` | `"primary"` | Yes (Oui) | Stratégie de choix du cluster cible. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `explicit_secret_values` | `{}` | Yes (Oui) | Valeurs sensibles brutes à injecter directement dans les secrets Kubernetes. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Yes (Oui) | Chemin d'accès au répertoire contenant les scripts. Utilise par défaut le répertoire de scripts intégré au module s'il est vide. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `ingress_settings` | `"all"` | Yes (Oui) | Paramètres d'entrée (Ingress). Non référencé dans GKE — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes (Oui) | Paramètre de trafic sortant (egress) du VPC. Non référencé dans GKE — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `display_name` | `"Stirling-PDF"` | Oui | Nom explicite pour le déploiement Stirling-PDF. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `description` | voir `variables.tf` | Oui | Brève description du déploiement Stirling-PDF. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour une découverte automatique. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** (Non) | CIDR pour le sous-réseau GKE intégré lorsqu'un VPC existe mais qu'aucun cluster GKE n'est présent. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pods` | `""` | Yes (Oui) | Nombre maximal de pods autorisés dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_services` | `""` | Yes (Oui) | Nombre maximal de services Kubernetes autorisés dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pvcs` | `""` | Yes (Oui) | Nombre maximal de PVC autorisés dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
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
| Lab 3 — Application Identity | Renommer ce que voient les opérateurs, modifier la locale de l'interface, activer la propre authentification de Stirling-PDF et épingler la version de l'image |
| Lab 4 — Runtime & Scaling | Dimensionner le pod et son plafond HPA, voir quels paramètres d'exécution ce module ignore, et comprendre lesquels ne prennent effet qu'à la création |
| Lab 5 — Environment Variables & Secrets | Transmettre les paramètres de Stirling-PDF sous forme de variables d'environnement, injecter un secret Secret Manager et observer le déplacement automatique des valeurs ressemblant à des identifiants dans un Secret Kubernetes |
| Lab 6 — GKE Backend & Cluster | Verrouiller l'espace de noms avec une NetworkPolicy, prouver que Stirling-PDF dessert toujours le trafic via la passerelle et ajuster les délais d'arrêt et de déploiement |
| Lab 7 — StatefulSet / PVC | Convertir la charge de travail en StatefulSet avec un disque par pod, prouver la persistance avec une séquence écriture-redémarrage-lecture, et comprendre pourquoi un outil PDF sans état n'en a pas besoin |
| Lab 8 — Resource Quota | Plafonner la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les mises à jour progressives et la montée en charge du HPA continuent de fonctionner |
| Lab 9 — Reliability | Lire le PodDisruptionBudget déjà présent dans la ligne de base, comprendre pourquoi il autorise zéro éviction lorsqu'un seul pod tourne, et ajouter des contraintes de répartition par zone |
| Lab 10 — Observability | Ajuster les sondes `/api/v1/info/status` (qui pilotent également la vérification de santé de la passerelle), et ajouter un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Monter le partage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi Stirling-PDF n'y écrit jamais |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire depuis le pod et le chiffrer avec CMEK |
| Lab 15 — Redis Cache | Découvrir précisément quelles variables Redis le module injecterait et pourquoi Stirling-PDF les ignore |
| Lab 16 — Database Backend | Comprendre la configuration « sans base de données » de Stirling-PDF et les vérifications au moment de la planification (plan-time) qui garantissent sa cohérence |
| Lab 17 — Backup & Maintenance | Comprenez pourquoi la sauvegarde de la base de données n'a rien à sauvegarder ici, et ce qu'il vaut mieux protéger à la place |
| Lab 18 — Custom SQL Scripts | Comprenez pourquoi les scripts SQL personnalisés sont refusés sur Stirling-PDF, qui ne possède pas de base de données SQL |
| Lab 19 — Access & Networking | Revoyez le répartiteur de charge Gateway API par lequel Stirling-PDF est publié par défaut, son certificat `nip.io` et sa sonde de santé, et ajoutez votre propre domaine |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google en amont de la boîte à outils PDF ouverte avec IAP |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
