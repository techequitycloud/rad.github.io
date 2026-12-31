---
title: "TechnitiumDNS sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez TechnitiumDNS sur GKE Autopilot dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/TechnitiumDNS_GKE.md @ ce7fdd13 sha256:a2465739a77e -->

# TechnitiumDNS sur GKE Autopilot — Guide de lab {#technitiumdns-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/TechnitiumDNS_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 30 à 50 minutes, la plus grande partie consistant à attendre le premier déploiement et le certificat Gateway ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble du lab de bout en bout environ 7 à 8 heures.

Technitium DNS Server est un serveur DNS auto-hébergé open-source : un serveur faisant autorité pour vos propres zones, un résolveur récursif avec blocage des publicités et des logiciels malveillants, ainsi que le support DNS-over-HTTPS/TLS. Il est géré depuis une console web intégrée et une API REST sur le port **5380**, et conserve l'ensemble de son état — paramètres du serveur, compte `admin` (`auth.config`), fichiers de zone, statistiques et journaux — sous forme de fichiers plats dans un répertoire unique, `/etc/dns`.

Le module **TechnitiumDNS on GKE Autopilot** déploie l'image officielle préconstruite `technitium/dns-server` (mise en miroir dans Artifact Registry ; `application_version = "latest"` par défaut) en tant que **Deployment** à réplica unique écoutant sur le port **5380**. Un bucket `gcs-<service>-config` est créé et monté en lecture-écriture sur **`/etc/dns`** via le pilote CSI GCS Fuse, et `DNS_SERVER_LOG_FOLDER_PATH = /etc/dns/logs` y place également les journaux. Un mot de passe administrateur de 24 caractères est généré dans Secret Manager et injecté en tant que `DNS_SERVER_ADMIN_PASSWORD` ; Technitium ne l'utilise que lors du tout premier démarrage pour créer le compte `admin`. Il n'y a **pas de base de données Cloud SQL** (`database_type = "NONE"`), pas de NFS, pas de Redis et pas de job d'initialisation. La console est publiée via une Gateway dotée d'un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`. Les éléments spécifiques à Technitium (image, port, environnement, le bucket de configuration et son point de montage, le secret du mot de passe) proviennent de la configuration partagée (`TechnitiumDNS_Common`) ; la configuration des sondes et le basculement PVC sont ajoutés par ce module GKE (`technitiumdns.tf`) ; tout le reste — réseau, jobs, sécurité et surveillance — provient du socle App_GKE.

**Ce que ce déploiement ne fait pas : répondre aux requêtes DNS.** Le DNS est servi sur le port 53 en UDP et en TCP. Ce module expose uniquement la console web et l'API REST sur le port 5380, via une Gateway HTTP(S) ; aucun Service ne publie le port 53, de sorte qu'aucun client situé en dehors du pod ne peut résoudre de noms via ce serveur, et les zones que vous créez ne sont servies nulle part. Le module l'indique dans sa propre description et dans un commentaire dans `technitiumdns.tf`. GKE lui-même pourrait gérer le DNS — via des Services L4 `LoadBalancer`, un par protocole, car un seul équilibreurs de charge L4 ne peut pas mélanger TCP et UDP —, mais ce module ne crée aucun Service de la sorte, et `extra_service_ports` est déclaré sans être transmis (Annexe). Considérez ce déploiement comme un endroit où gérer des zones et des paramètres, ou comme la console d'un serveur dont vous publiez vous-même le résolveur.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur l'administration DNS. C'est un lab multiple en un : chacun déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris en vous connectant en tant que `admin` et en prouvant qu'une zone survit au remplacement d'un pod. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Ce module regroupe certains paramètres différemment des autres modules GKE : IAP correspond au Groupe 5, les variables d'environnement partagent le Groupe 6 avec les paramètres du cluster, le calendrier de sauvegarde se trouve dans le Groupe 7 et les scripts SQL personnalisés dans le Groupe 9. Il n'y a pas de Groupes 18 ou 20. Après la base de référence, les labs sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière. Les groupes de bases de données, NFS et Redis ne contiennent rien pour Technitium ; leurs labs expliquent ce que font les paramètres et pourquoi cela n'a pas d'importance ici.
- **Partie 3 — Opérer, observer, dépanner, supprimer (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code du module socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

---

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer TechnitiumDNS avec les valeurs par défaut, vous connecter en tant que `admin` et identifier chaque ressource créée | 30 à 50 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et apposer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générés | 15 min | Non (alerte / tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs sans toucher aux noms de ressources, et épingler Technitium à une version exacte | 10 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le pod Technitium, comprendre pourquoi il reste à un réplica et apprendre quels paramètres d'exécution ne prennent effet qu'à la création | 20 min | Oui (pod plus grand) | Aucune |
| [Lab 5](#lab-5--identity-aware-proxy-group-5) | 5 | Exiger une connexion Google devant la console avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Transmettre des paramètres et secrets supplémentaires à Technitium, affiner le minutage de l'arrêt et du déploiement progressif, et isoler l'espace de noms avec une NetworkPolicy | 30 min | Négligeable (un secret) | Aucune |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Déplacer `/etc/dns` du bucket GCS vers un disque par pod sur un déploiement jetable, et observer l'impact sur le bucket | 35 min | Oui (disque de 10 Gio) | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec un ResourceQuota qui autorise tout de même un déploiement progressif et le conteneur secondaire GCS Fuse | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi un Technitium à réplica unique ne dispose pas de PodDisruptionBudget, ce qu'apportent les paramètres de répartition et pourquoi le SQL personnalisé n'a rien sur quoi s'exécuter | 15 min | Non | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes via `health_check_config` (la variable active sur ce module) et ajouter un test de disponibilité et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des Jobs ordonnés, un CronJob et un service secondaire que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Découvrir ce qu'ajouteraient les paramètres NFS et pourquoi l'état de Technitium n'est pas stocké sur NFS | 10 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Relire le bucket qui contient `/etc/dns`, ajouter un deuxième bucket et son point de montage sans perdre le premier, et les chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Voir ce que `enable_redis` injecte et confirmer que Technitium ne le lit jamais | 10 min | Non | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Comprendre la configuration « sans base de données » et pourquoi `database_type` doit rester `NONE` | 10 min | Non | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Découvrir comment la sauvegarde de fichiers copie le bucket de configuration de Technitium, comment fonctionne une restauration, et conserver vous-même une copie de `/etc/dns` | 15 min | Non | Aucune |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Relire la Gateway par défaut par laquelle la console est publiée, son certificat `nip.io` et sa sonde de santé, et ajouter votre propre domaine | 40 min | Oui (équilibreur de charge global + IP) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le taux de requêtes, et observer ce que `enable_cdn` fait et ne fait pas | 35 min | Oui (règle Armor, LB) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des journaux du projet ; examiner un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de journaux) | **VPC-SC nécessite une organisation** |

---

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer TechnitiumDNS depuis la plateforme RAD, vous connecter avec le mot de passe `admin` généré et localiser chaque ressource provisionnée dans le cluster et le projet.
- Expliquer clairement ce que sert ce déploiement (la console et l'API REST sur le port 5380) et ce qu'il ne sert pas (le DNS sur le port 53).
- Indiquer où réside l'état de Technitium et prouver qu'une zone est récupérée après le remplacement d'un pod.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en consultant la charge de travail, le job, le bucket ou la règle déployés.
- Modifier la variable de sonde réellement active sur ce module, et identifier les paramètres qu'elle affiche mais n'utilise pas.
- Exploiter, observer, dépanner et supprimer le déploiement.

---

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, le serveur NFS, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer ceci vous-même au préalable — la plateforme détecte automatiquement si le projet cible existe déjà et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Secret Manager et Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables de shell une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="technitiumdns"      # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --location="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # Deployment / Service / bucket / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, secrets, NetworkPolicy)
export WL="deploy/$SERVICE"                # Technitium runs as a Deployment
export ADMIN_SECRET="secret-${PREFIX}-${APP}-admin-password"
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"

# Two helpers used below:
# podenv    - the environment the Technitium container was given, read from the pod spec
podenv() { kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}={.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}'; }
# incluster - run curl from a throwaway pod inside the namespace
incluster() { kubectl run "lab-curl-$RANDOM" -n "$NS" --rm -i --restart=Never --quiet \
  --image=curlimages/curl -- "$@"; }
```

Réexécutez le bloc de noms dérivés après la Tâche 1, une fois que l'espace de noms existe. Deux variables supplémentaires proviennent du déploiement en cours d'exécution et sont définies dans la Tâche 1 : `HOST` (le nom d'hôte HTTPS public) et `URL`.
Certaines commandes du socle ci-dessous indiquent `LB_IP` ; la Tâche 1 la définit sur l'adresse de la Gateway.

---

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres nommés dans le lab, puis soumettez. La plateforme recalcule le plan (re-plans) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Modifiable sans risque ou non (Update-safe).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées propres au module. Un champ signalé comme sécurisé pour la mise à jour peut être modifié sur un déploiement en cours d'exécution. Un champ **ne disposant pas** de ce fanion affiche un avertissement avant que vous ne le modifiiez, car le changement peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet apporté par vos soins.
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un exemple.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis effectuez un **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'point de terminaison, ou une séquence écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres sont passés au vert sans rien modifier (ils sont signalés dans la section *Attention à* de chaque lab). Un apply réussi ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

Le socle de référence (baseline) correspond aux valeurs par défaut du module. Le Groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer ; il est donc traité ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous apportent : un pod Technitium (limites de 0,5 vCPU / 512 Mo) et exactement un réplica (`min_instance_count = max_instance_count = 1`, de sorte que le HPA reste à 1 pod) ; un **Deployment** avec la stratégie **RollingUpdate** (déduite car aucun NFS n'est monté) ; le bucket de configuration `gcs-<service>-config` monté sur `/etc/dns` via GCS Fuse ; le mot de passe administrateur dans Secret Manager, synchronisé dans l'espace de noms ; aucune base de données, aucun proxy Cloud SQL, aucun NFS, aucun Redis et aucun job d'initialisation ; une Gateway avec une IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; ainsi qu'un bucket de sauvegardes `gcs-<service>-backups`. Le Service est un `ClusterIP` sur le port 5380 uniquement.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **TechnitiumDNS (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur le **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Configurez `project_id`, conservez toutes les autres valeurs par défaut, et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas déjà, puis met en miroir l'image Technitium dans Artifact Registry (il n'y a pas de build), crée l'espace de noms, les buckets de configuration et de sauvegardes, le secret du mot de passe et sa synchronisation, le Deployment et la Gateway. Technitium crée sa configuration dans `/etc/dns` au premier démarrage. Un premier déploiement prend environ **15 à 30 minutes**, en plus du temps d'obtention du certificat.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique un succès, relancez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE`, `PREFIX` et `ADMIN_SECRET` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à un Deployment `$SERVICE` avec un pod (le conteneur de l'application ainsi que le conteneur d'accompagnement GCS Fuse injecté par le pilote CSI) ; un Service `ClusterIP` sur le port 5380 ; un HPA configuré de 1 à 1 pod, aucun PodDisruptionBudget (un seul réplica), aucun job, le CronJob `$SERVICE-files-export` (la sauvegarde des fichiers, Lab 17 ; lu à partir du code) ; et une Gateway `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les **Outputs** du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   La Gateway constitue le seul point d'entrée public. `service_type` prend par défaut la valeur `LoadBalancer`, mais tant que la Gateway se trouve sur le socle, elle crée le Service en tant que `ClusterIP`, de sorte que rien ne peut contourner l'IAP (Lab 5) ou Cloud Armor (Lab 21) — et rien ne publie non plus le port 53.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). |
| `project_id` | *(requis)* | **Non** | ID du projet GCP où les ressources sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant de locataire utilisé pour le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms séparé. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par ex. prod, dev, t1) — la limite supérieure est fixée par la limite de 30 caractères des ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** Technitium sert sa page de console sur `/` sans authentification ; c'est le chemin
   de chaque sonde et du test de santé (health check) du Gateway, qui a besoin d'un `200` littéral :

   ```bash
   curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "$URL/"
   curl -s "$URL/" | grep -o "<title>[^<]*</title>"          # <title>Technitium DNS Server</title>
   ```

   *Le titre et la connexion par mot de passe généré ci-dessous ont été enregistrés lors d'un test précédent (15-09-2026) ; le socle du 12-08-2026 a enregistré le Service répondant 200.*

   > Un certificat géré par Google et un Gateway flambant neufs peuvent prendre **5 à 15 minutes** après
   > la fin du déploiement avant que le HTTPS ne réponde, et le certificat jusqu'à une heure. En attendant, accédez au pod
   > par le biais d'un transfert de port : `kubectl port-forward -n "$NS" deploy/"$SERVICE" 5380:5380`, puis utilisez
   > `http://localhost:5380` à la place de `$URL`.

2. **Vérifiez ce qui a été attribué à Technitium :**

   ```bash
   podenv | grep -E "^DNS_SERVER_"
   # DNS_SERVER_WEB_SERVICE_HTTP_PORT=5380
   # DNS_SERVER_LOG_FOLDER_PATH=/etc/dns/logs
   # DNS_SERVER_ADMIN_PASSWORD=<PREFIX>-secrets      (a secretKeyRef: the value is in the Secret)
   kubectl exec -n "$NS" "$WL" -- sh -c 'df -h /etc/dns; ls /etc/dns'
   # a fuse filesystem ; the config files, zones/ and logs/
   ```

   Une variable adossée à un secret a un `.value` **vide** dans la spécification du pod — elle transite par
   `valueFrom.secretKeyRef`. Lisez `valueFrom` avant de conclure qu'un secret est manquant.

3. **Connectez-vous.** Lisez le mot de passe et ouvrez `$URL` dans un navigateur en tant que **`admin`** :

   ```bash
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Le mot de passe est appliqué **uniquement au premier démarrage**, lorsque `/etc/dns` ne contient pas encore de compte ; ensuite,
   le compte réside dans le bucket. Modifier le mot de passe dans la console est le seul moyen de
   le faire pivoter — une nouvelle version de secret est ignorée par une installation en cours d'exécution. Toute personne capable de lire le
   secret peut se connecter jusqu'à ce que vous le changiez.

4. **Prouvez que le stockage de zone persiste** — la même vérification qu'un test précédent a effectuée. Connectez-vous via l'API
   REST, créez une zone et un enregistrement (les chemins `/api/...` appartiennent à l'API de Technitium), supprimez le pod,
   et relisez-les avec une nouvelle connexion :

   ```bash
   PASS=$(gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT")
   TOKEN=$(curl -s "$URL/api/user/login?user=admin&pass=$PASS" \
     | python3 -c "import json,sys; print(json.load(sys.stdin)['token'])")
   curl -s "$URL/api/zones/create?token=$TOKEN&zone=lab.test&type=Primary"
   curl -s "$URL/api/zones/records/add?token=$TOKEN&domain=www.lab.test&zone=lab.test&type=A&ipAddress=10.0.0.10"
   gcloud storage ls "gs://gcs-$SERVICE-config/zones/"     # the zone file (it can take a moment to appear)

   kubectl delete pod -n "$NS" -l app="$APP"
   kubectl rollout status "$WL" -n "$NS" --timeout=600s
   TOKEN=$(curl -s "$URL/api/user/login?user=admin&pass=$PASS" \
     | python3 -c "import json,sys; print(json.load(sys.stdin)['token'])")
   curl -s "$URL/api/zones/records/get?token=$TOKEN&domain=www.lab.test&zone=lab.test"
   ```

   L'enregistrement est toujours là. Vérifier la connexion **et** la zone ensemble a son importance : un
   volume perdu ferait démarrer à Technitium un nouveau `admin` avec le même secret, de sorte que la connexion seule
   fonctionnerait toujours alors que les zones auraient disparu.

5. **N'oubliez pas : aucun client ne peut résoudre de noms sur ce déploiement.** La zone que vous avez créée n'est
   servie nulle part ; seuls la console et l'API sont joignables. `kubectl get svc -n "$NS"` indique le port
   5380 et rien d'autre.

Ce que le socle a provisionné, en un coup d'œil :

```bash
gcloud secrets list --project="$PROJECT" --filter="name~${PREFIX}-${APP}" --format="value(name)"   # the admin password
gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)" # config, backups
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.volumes[*]}{.name}{"  "}{.csi.volumeAttributes.bucketName}{"\n"}{end}'
```

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des étiquettes d'imputation des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels accorder l'accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. (par ex. &#123; environment = "dev", team = "platform" }) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les étiquettes soient **mises à jour sur place** sur l'espace de noms, le Deployment, les objets de compte de service (service account) et les buckets. Rien n'est remplacé. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Labels reached the live Kubernetes objects (they existed before this update)
kubectl get ns "$NS" --show-labels | tr ',' '\n' | grep -E "env=|cost-team="
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.labels}{"\n"}'          # contains cost-team: platform

# ...and the config bucket
gcloud storage buckets describe "gs://gcs-$SERVICE-config" --format="yaml(labels)"

# Monitoring objects created by support_users
gcloud beta monitoring channels list --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,type,labels.email_address)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,enabled)"                                      # cpu- and memory-utilization-alert
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "GKE Dashboard"
```

Attendu : les deux étiquettes présentes sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un second canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/" >/dev/null; done`) pour voir les panneaux de requêtes et de processeur bouger.

#### Points de vigilance {#watch-out-for}

- Les étiquettes doivent avoir des clés et des valeurs en minuscules (règles des étiquettes GCP). Une étiquette non valide fait échouer l'apply sur la première ressource GCP qui la rejette.
- `support_users` sert uniquement aux alertes. L'accès à la console est contrôlé par IAP (Lab 5) et par le compte `admin` propre à Technitium, et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

La réversion supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils apparaissent · comprendre pourquoi `application_name` est fixe · épingler `application_version` à une version exacte de Technitium.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** le `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où s'affiche le nom d'affichage.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `application_name` | `"technitiumdns"` | **Non** | Identifiant interne de l'application. (par ex. 'technitiumdns', 'technitiumdns-internal') |
| `application_display_name` | `"TechnitiumDNS"` | Oui | Nom lisible par l'homme pour l'application. (par ex. 'TechnitiumDNS', 'TechnitiumDNS Internal') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (par ex. 'Console d'administration du serveur DNS Technitium sur GKE') |
| `application_version` | `"latest"` | Oui | Tag de version appliqué à l'image conteneur. Utilisez un tag préfixé par postgresql (par ex. 'latest', 'postgresql-v2.11.3'). |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab TechnitiumDNS"               # shows up in the dashboard title
application_description  = "Lab DNS console"                  # documentation only
```

`application_name` nomme l'espace de noms, le Deployment, le bucket de configuration et le
secret de mot de passe ; le modifier sur un déploiement en cours d'exécution crée un Technitium nouveau et vide à côté de l'ancien
(nouveau bucket, nouveau mot de passe).

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Seul le tableau de bord est mis à jour sur place ; aucune modification de charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab TechnitiumDNS"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Pour aller plus loin {#explore-further-1}

- **Épingler une version :** définissez `application_version` sur un tag exact de `technitium/dns-server` (vérifiez
  les tags du projet sur Docker Hub ; les versions de Technitium ressemblent à `13.6.0`, sans préfixe). L'
  image est mise en miroir à nouveau sous le nouveau tag — il n'y a pas de build — et le pod est remplacé :
  `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. *Code uniquement
  sur TechnitiumDNS.*

#### Points de vigilance {#watch-out-for-1}

- La description du champ suggère un *"tag préfixé par postgresql"* tel que `postgresql-v2.11.3`.
  Ce texte a été copié depuis un autre module : Technitium ne publie aucun tag de ce type, et un tag qui n'
  existe pas fait échouer l'étape de mise en miroir. Utilisez un vrai tag Technitium.
- `application_version = "latest"` n'épingle rien : une future remise en miroir peut apporter un Technitium plus récent
  sans que vous l'ayez choisi. Copiez d'abord `/etc/dns` (Lab 17) avant de modifier les versions.

#### Rétablir {#revert-1}

```hcl
application_display_name = "TechnitiumDNS"
application_description  = "Technitium DNS Server admin console on GKE"   # or the value you had
application_version      = "latest"     # only if you pinned it
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler la taille du pod Technitium et le nombre d'instances en cours d'exécution, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et comprendre quels paramètres de runtime ne sont appliqués qu'à la création de la charge de travail.

**Vous allez :** relire les paramètres de runtime · augmenter le délai d'attente (timeout) de l'équilibreur de charge · modifier `container_resources`, le champ de taille ici, et voir le pod remplacé · comprendre pourquoi Technitium reste à un seul réplica · lire le rôle de `workload_type`.
**Durée :** 20 min · **Coût :** le plus grand pod est facturé selon sa taille jusqu'à ce que vous le rétablissiez · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure de support. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (VPA). Recommandé pour les clusters GKE Autopilot afin de réduire les coûts. |
| `container_image_source` | `"prebuilt"` | **Non** | Détermine la source de l'image de conteneur. Par défaut à 'prebuilt' (préconstituée) — l'image officielle technitium/dns-server fonctionne sans modification avec une configuration par variables d'environnement, aucun wrapper Cloud Build personnalisé n'est donc nécessaire. 'custom' est accepté pour des raisons de compatibilité ascendante, mais ce module ne fournit aucun Dockerfile par défaut. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods. Définit le champ minReplicas du HPA. (ex. : 1, 2) |
| `max_instance_count` | `1` | Oui | Nombre maximal autorisé de réplicas de pods. Définit le champ maxReplicas du HPA. (ex. : 10, 20) |
| `container_image` | `""` | Oui | URI de l'image déployée sur GKE. (ex. : 'us-docker.pkg.dev/cloudrun/container/hello') |
| `container_port` | `5380` | Oui | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. La console d'administration web de TechnitiumDNS utilise le port 5380 par défaut. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire pour le conteneur TechnitiumDNS. Exemple : &#123; cpu_limit = "500m", memory_limit = "512Mi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pendant laquelle l'équilibreur de charge attend la réponse d'un pod backend. Plage valide : 0–3600. (ex. : 300) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' pour HTTP/1.1 ou 'h2c' pour HTTP/2. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build. Dockerfile/Contexte pour les builds personnalisés. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image du conteneur depuis son registre source vers Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux des registres. |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un conteneur secondaire (sidecar) Cloud SQL Auth Proxy dans le pod GKE pour des connexions sécurisées par socket Unix vers Cloud SQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté. (ex. : '/cloudsql') |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués à la ressource Service Kubernetes. |
| `workload_type` | `"Deployment"` | **Non** | Type de contrôleur de charge de travail Kubernetes. Utilisez 'Deployment' pour les charges de travail sans état (valeur par défaut pour TechnitiumDNS). |

**Pourquoi un seul réplica.** Chaque pod Technitium monterait le **même** bucket de configuration sur `/etc/dns` et lirait et écrirait les mêmes fichiers de configuration, de zone et de journaux. Technitium est un serveur à instance unique : deux pods écraseraient mutuellement leurs fichiers et chacun ne connaîtrait que les modifications effectuées par son intermédiaire. Conservez `min_instance_count = max_instance_count = 1`. Sur GKE, il n'y a pas de réduction à zéro (scale-to-zero) : le socle exécute toujours au moins un pod, de sorte que les tâches planifiées de Technitium (mises à jour des listes de blocage, statistiques) continuent de tourner lorsque personne n'utilise la console.

**Les déploiements se chevauchent brièvement.** En l'absence de montage NFS, le socle déduit **RollingUpdate**, de sorte que lors d'une mise à jour, le nouveau pod démarre alors que l'ancien a encore `/etc/dns` de monté. Pour une console où les écritures sont rares, cela est généralement sans danger ; évitez d'apporter des modifications dans la console pendant le déploiement d'une mise à jour. *Non testé.* `deployment_strategy = "Recreate"` (Lab 6) supprime ce chevauchement au prix d'une courte interruption.

**Quels champs de taille sont en direct (live).** Sur ce module, `container_resources` est en direct : `technitiumdns.tf` transmet ses champs `cpu_limit`/`memory_limit` à la configuration de Technitium, ainsi que ses requêtes et ses champs de stockage éphémère au socle. Il n'y a pas de champs `cpu_limit`/`memory_limit` séparés sur ce formulaire. Une modification de la taille remplace le pod.

**`workload_type`** a pour valeur par défaut `Deployment`. `StatefulSet` n'a de sens qu'en association avec un disque par pod — le Lab 7 aborde ce sujet.

**`container_image_source`** est `prebuilt` : l'image officielle est récupérée et mise en miroir, rien n'est construit. `custom` effectuerait un build à partir d'un Dockerfile, et ce module n'en fournit aucun.

**`container_protocol`** reste `http1` : la console et l'API sont en HTTP/1.1 standard.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
timeout_seconds = 600            # LB backend timeout
container_resources = {
  cpu_limit    = "500m"
  memory_limit = "1Gi"           # the pod is replaced with this size (see Verify)
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le délai d'attente du backend est mis à jour sur la stratégie de passerelle (Gateway), et le pod est remplacé par la nouvelle taille (l'ancien et le nouveau pod se chevauchent brièvement, voir ci-dessus). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1: the pod is never doubled
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].resources}{"\n"}'
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600
```

Attendu : le Deployment affiche la taille que vous avez définie (CPU `500m` / `1Gi` ; Autopilot peut arrondir une taille à une valeur autorisée), et le pod est remplacé en conséquence. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- `enable_vertical_pod_autoscaling = true` (avec `min_instance_count = 1`) ajoute un VPA qui redimensionne le pod en le recréant — lisez sa recommandation avec `kubectl get vpa -n "$NS"` avant de lui faire confiance. *Code uniquement présent sur TechnitiumDNS.*
- `container_image = "technitium/dns-server:<tag>"` remplace l'image choisie par la configuration ; laissez-le vide et utilisez plutôt `application_version` (Lab 3).

#### Points de vigilance {#watch-out-for-2}

- **N'augmentez pas `max_instance_count` au-delà de 1.** Rien dans le module ne vous en empêche, et un second pod écrirait les mêmes fichiers dans le bucket.
- `service_annotations` et `service_labels` ne sont pris en compte qu'**au moment de la création** sur un déploiement en cours : apply vert, aucun diff, aucun changement. Redimensionnez pendant une période creuse : le pod est remplacé (le bucket conserve les données).
- Sur Autopilot, vous payez pour les **requêtes**. Si vous ne définissez pas de requêtes (requests), elles deviennent égales aux limites.
- `enable_cloudsql_volume = true` est refusé au moment du plan tant que `database_type = "NONE"` ; `cloudsql_volume_mount_path` n'a aucun effet.

#### Rétablir {#revert-2}

```hcl
timeout_seconds     = 300
container_resources = { cpu_limit = "500m", memory_limit = "512Mi" }
```

---

### Lab 5 — Identity-Aware Proxy (Groupe 5) {#lab-5--identity-aware-proxy-group-5}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes désignés, avant quiconque n'accède à la console.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée aboutir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la Gateway active (elle l'est par défaut via `enable_custom_domain = true`) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les vérifications au moment du plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active l'Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à la console d'administration de TechnitiumDNS. Fortement recommandé — autrement, la console ne repose que sur son propre mot de passe administrateur. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés à accéder via IAP. S'applique uniquement lorsque enable_iap est à true. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder via IAP. S'applique uniquement lorsque enable_iap est à true. (ex. : ['group:engineering@example.com']) |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth 2.0 pour IAP. Requis lorsque enable_iap est à true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est à true. |
| `iap_support_email` | `""` | Oui | E-mail de support affiché sur l'écran de consentement IAP. Requis lorsque enable_iap est à true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (APIs et services > Écran de consentement OAuth) : configurez-le (type *Interne* si votre projet se trouve au sein d'une organisation, sinon *Externe*), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (APIs et services > Identifiants > Créer des identifiants > ID client OAuth), type **Application Web**. Créez-le, puis modifiez-le pour ajouter l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant le nouvel ID client).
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
iap_support_email       = "<your-email>"
```

Essayez d'abord **sans** l'ID client/secret : le plan échoue — le paramètre `validation.tf` de ce module refuse `enable_iap = true` sans ces deux identifiants, et le socle effectue la même vérification. Renseignez-les ensuite et effectuez un **Update**. ~5–10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`* (Groupe 20), qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module. Sur ce module, les champs IAP constituent le Groupe 5.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous arrivez sur la page de connexion propre à Technitium (IAP se place en amont de la connexion `admin` de Technitium ; il ne la remplace pas). Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé par IAP.

#### Pour aller plus loin {#explore-further-3}

- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés en même temps).

#### Points de vigilance {#watch-out-for-3}

- IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un Service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Les scripts qui appellent l'API REST de Technitium via `$URL` (comme dans la Tâche 2) reçoivent une redirection de connexion Google au lieu du JSON une fois IAP activé. Utilisez un transfert de port (port-forward) pour le travail sur l'API, ou envoyez un jeton d'identité émis par IAP. *Non testé.*
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.

#### Rétablir {#revert-3}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` à `https://$HOST/` renvoie à nouveau 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** donner à Technitium des paramètres et des secrets supplémentaires, isoler l'espace de noms avec une NetworkPolicy, et ajuster le délai d'arrêt (grace period) et de déploiement, tout en maintenant le chemin du répartiteur de charge (load-balancer) opérationnel.

**Vous allez :** transmettre une variable d'environnement en clair · injecter un secret Secret Manager · observer une valeur nommée sous forme de jeton (token) devenir un Secret Kubernetes · activer la segmentation réseau et prouver que la console répond toujours · ajuster le délai de grâce et le délai d'expiration du déploiement.
**Durée :** 30 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1. Multi-Cluster Services nécessite une flotte enregistrée ; le service mesh nécessite Cloud Service Mesh — tous deux sont optionnels et ne sont pas utilisés ici.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans le pod au moment de l'exécution (runtime). À utiliser pour la configuration TechnitiumDNS non sensible, par exemple &#123; DNS_SERVER_DOMAIN = "dns.example.com", DNS_SERVER_FORWARDERS = "1.1.1.1,8.8.8.8" }. Consultez github.com/TechnitiumSoftware/DnsServer/blob/master/DockerEnvironmentVariables.md pour obtenir la liste complète des variables DNS_SERVER_*. |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation (par exemple, '2592000s' pour 30 jours). |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. Plage valide : 0–300 (par exemple, 30). |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE Autopilot cible. Laissez vide pour découvrir automatiquement un cluster géré par Services_GCP. |
| `namespace_name` | `""` | **Non** | Espace de noms (namespace) Kubernetes dans lequel la charge de travail TechnitiumDNS est déployée. Laissez vide pour générer automatiquement à partir de application_name et tenant_id. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site ainsi que ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez-y une sauvegarde. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes (par exemple, 'ClusterIP', 'NodePort', 'LoadBalancer'). |
| `session_affinity` | `"None"` | Oui | Affinité de session du Service Kubernetes. Utilisez 'None' pour le sans état (stateless) ou 'ClientIP' pour épingler les requêtes au même pod. |
| `enable_multi_cluster_service` | `false` | Oui | Enregistre le service auprès de GKE Multi Cluster Services pour le routage inter-cluster. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Injecte des proxys sidecar Anthos Service Mesh (Istio) dans le pod. |
| `termination_grace_period_seconds` | `30` | Oui | Secondes pendant lesquelles Kubernetes attend que le pod se termine avant de le supprimer de force (kill). (par exemple, 30) |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes à attendre que le déploiement GKE atteigne un état sain avant de signaler un échec (par exemple, 600). |
| `network_tags` | `[]` | Oui | Balises (tags) réseau GCE appliquées aux nœuds GKE du cluster. Utilisé pour les règles de pare-feu. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les balises de ses machines. |
| `enable_network_segmentation` | `false` | **Non** | Applique des règles NetworkPolicy Kubernetes pour restreindre le trafic de pod à pod au sein de l'espace de noms. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de démarrer le nouveau). Laissez null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

Ce module place les paramètres de variables d'environnement dans le même groupe que les paramètres du cluster.

**Les variables `DNS_SERVER_*` propres à Technitium sont des paramètres de premier démarrage.** La description de
`environment_variables` suggère `DNS_SERVER_DOMAIN` et les paramètres de relais (forwarder). Technitium lit
ces éléments, comme le mot de passe administrateur, lorsqu'il crée sa configuration lors du tout premier démarrage ; sur un
déploiement dont le `/etc/dns` contient déjà une configuration, on s'attend à ce qu'ils n'aient aucun effet,
et c'est dans la console que vous les modifiez. *Comportement amont (upstream) ; non exercé pour ce guide.* Ce
lab utilise donc des variables de lab neutres pour illustrer le mécanisme.

`deployment_strategy` est transmis au socle (`TechnitiumDNS_GKE/main.tf`) même si sa
description indique *"Non référencé"*. Laissé à `null`, le socle déduit `RollingUpdate` (aucun NFS
n'est monté) ; `"Recreate"` arrête l'ancien pod avant que le nouveau ne démarre (Lab 4).

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Éinglez le réplica
à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Ensuite dans **Update** :

```hcl
environment_variables = {
  LAB_MODE      = "demo"                    # plain value
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
enable_network_segmentation      = true     # default-deny with explicit allow rules
termination_grace_period_seconds = 60
deployment_timeout               = 2400
deployment_strategy              = "Recreate"   # optional: no overlap on /etc/dns during updates
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Une NetworkPolicy est créée, les Secrets sont mis à jour, et le pod Technitium est
remplacé. ~5–10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_GKE`* pour la distribution des variables d'environnement et des secrets, et sur `Homepage_GKE` (exécution représentative du 18-11-2026) pour la NetworkPolicy, qui appellent le même code du socle ; ces étapes n'ont pas été réexécutées sur ce module.

```bash
podenv | grep -E "^LAB_"
# LAB_MODE       demo
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get networkpolicy -n "$NS"                                   # <PREFIX>-namespace-isolation
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"  "}{.spec.template.spec.terminationGracePeriodSeconds}{"\n"}'   # Recreate  60
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                     # 200: the Gateway path still works
```

La politique autorise le trafic à l'intérieur de l'espace de noms, les plages du répartiteur de charge et des sondes de santé, le DNS,
le TCP sortant 443, le serveur NFS et le port Redis.

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez de joindre Technitium directement — cela devrait
  expirer (timeout) : `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local:5380/`.
- Ajoutez une nouvelle version au secret et observez le Secret Kubernetes suivre dans un délai d'environ 2 minutes ; le
  pod en cours d'exécution (**running**) conserve l'ancienne valeur jusqu'à son redémarrage.

#### Points de vigilance {#watch-out-for-4}

- **Le trafic sortant est limité au port 443** (plus le DNS, le NFS et Redis). La résolution récursive
  et les relais de Technitium utilisent le port 53, et les URL de listes de blocage en HTTP pur utilisent le port 80 — la segmentation
  étant activée, ceux-ci ne peuvent pas quitter le pod. Les listes de blocage en HTTPS continuent de se télécharger. *Code uniquement.*
- `gke_cluster_name` et `namespace_name` ne peuvent pas être mis à jour en toute sécurité (not update-safe) : les modifier déplace l'application
  (et recrée la Gateway ainsi que son IP réservée). Si vous deviez les épingler, épinglez-les sur les
  valeurs dérivées que vous voyez aujourd'hui (`$CLUSTER`, `$NS`).
- `service_type` est ignoré tant que la Gateway est activée (Tâche 1) ; `LoadBalancer` devient `ClusterIP`.
- `network_tags` est accepté et ne change rien sur les nœuds (Autopilot les gère).
- `secret_rotation_period` planifie uniquement des notifications ; il ne fait pivoter (rotate) rien du tout — et le
  mot de passe administrateur n'est de toute façon pas relu après le premier démarrage.

#### Rétablir {#revert-4}

```hcl
environment_variables            = {}
secret_environment_variables     = {}
enable_network_segmentation      = false
termination_grace_period_seconds = 30
deployment_timeout               = 1800
deployment_strategy              = null
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Déplacer le `/etc/dns` de Technitium d'un bucket GCS vers un disque blocs par pod sur un déploiement jetable, prouver la persistance avec une séquence écriture–redémarrage–lecture et observer ce qu'il advient du bucket.

**Vous allez :** découvrir comment le module bascule le montage · convertir en StatefulSet avec un PVC HDD de 10 Gio à l'adresse `/etc/dns` · vous connecter, créer une zone, supprimer le pod et relire la zone · lire les deux champs de sauvegarde de ce groupe.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio (conservé jusqu'à ce que vous le supprimiez) · **Prérequis / configuration externe :** un déploiement **jetable** — le changement démarre Technitium sur un disque vide et supprime le bucket de configuration.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron pour le job automatisé de sauvegarde de la base de données. Laissez vide pour désactiver (par ex., '0 2 * * *' pour tous les jours à 02:00 UTC). |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS (par ex., 7, 30). |
| `stateful_pvc_enabled` | `null` | **Non** | Active les modèles de PersistentVolumeClaim dans la spécification du StatefulSet (PVC de type bloc, et non gcsfuse). TechnitiumDNS conserve par défaut ses données de configuration, de zone et de journalisation sur un volume GCS FUSE à l'emplacement /etc/dns ; définissez cette valeur sur true (avec stateful_pvc_mount_path = /etc/dns) pour utiliser à la place un véritable périphérique bloc — le module désactive alors automatiquement le volume GCS afin d'éviter un double montage. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true (par ex., '20Gi'). |
| `stateful_pvc_mount_path` | `"/etc/dns"` | **Non** | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC par pod est monté. Pour TechnitiumDNS, il s'agit de /etc/dns (zones, paramètres, journaux) (par ex., '/etc/dns'). |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet (par ex., 'standard-rwo', 'premium-rwo'). |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) en même temps que le StatefulSet. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés, mis à jour et supprimés dans le StatefulSet (par ex., 'OrderedReady' ou 'Parallel'). |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet : 'RollingUpdate' ou 'OnDelete'. |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez sur 0 pour laisser fsGroup non défini. |

**Fonctionnement de la bascule.** `technitiumdns.tf` définit `enable_gcs_storage_volume = !stateful_pvc_enabled`.
Avec `stateful_pvc_enabled = true`, la configuration de Technitium abandonne à la fois son volume `/etc/dns`
**et** son bucket `config`, et le PVC est monté sur `stateful_pvc_mount_path`, qui pointe
déjà par défaut vers le bon chemin, à savoir `/etc/dns`. Un seul chemin, un seul propriétaire : il n'y a pas de double montage à résoudre.

**Ce qu'il advient du bucket.** Le bucket de configuration est déclaré avec `force_destroy = true`. Par conséquent,
le supprimer de la liste des buckets du module **le supprime avec son contenu** — vos zones, vos paramètres
et vos journaux — lors du même apply. Le nouveau disque démarre vide, Technitium crée une configuration
neuve et un nouveau `admin` avec le mot de passe récupéré depuis Secret Manager. Copiez d'abord `/etc/dns`
si les données ont de l'importance (Lab 17). *Lu à partir du code ; non testé lors d'un test.*

**Les deux champs de sauvegarde** de ce groupe. Technitium ne possède pas de base de données. Le socle ne crée donc
pas de CronJob `db-export`, mais crée à la place le CronJob `<service>-files-export` sur `backup_schedule`.
Dans la configuration de base, ce job copie le bucket de configuration dans `files/config/` de
`gcs-<service>-backups` et n'écrit aucun archive, de sorte que `backup_retention_days` n'a rien à supprimer.
Avec le disque de ce lab, le pod planifié effectue un instantané du disque, crée un disque temporaire
à partir de celui-ci, et le job `<service>-files-archive` écrit `backups/backup-<time>.tar.gz` à partir de ce dernier ;
une fois qu'une nouvelle archive est terminée, il supprime ses propres archives de plus de `backup_retention_days`
jours et conserve les trois plus récentes. Il ne s'agit pas d'une règle de cycle de vie de bucket. *Lu à partir du code du socle
(`App_GKE/files_backup.tf`) ; non exécuté sur Technitium.*

#### Étape 1 — Configurer {#step-1--configure-4}

Sur un déploiement jetable :

```hcl
workload_type              = "StatefulSet"
stateful_pvc_enabled       = true
stateful_pvc_mount_path    = "/etc/dns"     # the default — Technitium's data directory
stateful_pvc_size          = "10Gi"
stateful_pvc_storage_class = "rad-hdd-rwo"     # HDD: keeps SSD_TOTAL_GB quota free
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Le formulaire avertit : `workload_type` et `stateful_pvc_enabled` ne sont pas de type update-safe. Le Deployment
`$SERVICE` est **détruit**, le bucket de configuration est supprimé et un StatefulSet `$SERVICE` est créé
sur un disque vide. Environ 10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`* (Groupe 7) pour le mécanisme du StatefulSet et du PVC ; la bascule du montage Technitium relève *uniquement du code*.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl exec -n "$NS" "$SERVICE-0" -- sh -c 'df -h /etc/dns; ls /etc/dns'
# a block device (not fuse) ; a fresh configuration
gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}-config"   # empty: the bucket is gone
```

Répétez la tâche 2, étape 4 (créer `lab.test`, supprimer le pod avec
`kubectl delete pod "$SERVICE-0" -n "$NS"`, relire l'enregistrement). Technitium s'exécute en tant que root, par conséquent
`stateful_fs_group = 0` convient (un test précédent a confirmé l'utilisateur du processus).

#### Pour aller plus loin {#explore-further-5}

- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue au lieu de supprimer silencieusement le disque.

#### Points de vigilance {#watch-out-for-5}

- **Effectuez cette opération uniquement sur un déploiement jetable.** La bascule supprime le bucket de configuration et son
  contenu ; le retour arrière ne les restitue pas — il crée un nouveau bucket vide.
- `stateful_fs_group` n'est disponible qu'au moment de la création sur un StatefulSet.
- La classe par défaut `standard-rwo` repose sur des disques SSD et le quota régional `SSD_TOTAL_GB` est faible sur
  les projets de lab ; la mise à l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un
  bogue du fournisseur). Le changement a généralement bien pris effet : exécutez à nouveau la commande **Update** sans modification.

#### Rétablir {#revert-5}

```hcl
workload_type              = "Deployment"
stateful_pvc_enabled       = null
stateful_pvc_storage_class = "standard-rwo"
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`) sur un bucket de configuration
**neuf et vide** : Technitium démarre une configuration fraîche. **Les PVC ne sont pas supprimés avec le
StatefulSet** — supprimez-le pour cesser de payer : `kubectl delete pvc data-$SERVICE-0 -n "$NS"`.

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner les totaux de processeur, de mémoire et de nombres d'objets que l'espace de noms peut utiliser, avec un dimensionnement permettant d'accueillir un déploiement (rollout) ainsi que le sidecar GCS Fuse.

**Vous allez :** créer un ResourceQuota avec de la marge de manœuvre · lire l'utilisation en direct par rapport à celui-ci · constater que le plan rejette une valeur de mémoire sous forme de nombre entier nu.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application. |
| `quota_cpu_requests` | `""` | Oui | Requêtes de processeur (CPU requests) totales autorisées pour l'ensemble des pods de l'espace de noms. Laissez vide pour ne fixer aucun quota (par ex., '4', '4000m'). |
| `quota_cpu_limits` | `""` | Oui | Limites de processeur (CPU limits) totales autorisées pour l'ensemble des pods de l'espace de noms. Laissez vide pour ne fixer aucun quota (par ex., '8', '8000m'). |
| `quota_memory_requests` | `""` | Oui | Requêtes de mémoire (memory requests) totales autorisées pour l'ensemble des pods de l'espace de noms. Doit utiliser des suffixes d'unités binaires (par ex., '4Gi', '8192Mi'). |
| `quota_memory_limits` | `""` | Oui | Limites de mémoire (memory limits) totales autorisées pour l'ensemble des pods de l'espace de noms. Doit utiliser des suffixes d'unités binaires (par ex., '8Gi', '16384Mi'). |

Les quatre champs de taille sont transmis au socle ; une valeur vide laisse cette dimension
illimitée. Les limites de nombre d'objets (`pods`, `services`, `persistentvolumeclaims`) ne figurent pas sur le
formulaire de ce module, ce sont donc les valeurs par défaut du socle qui s'appliquent : 20 pods, 10 Services, 5 PVC. Le sidecar GCS Fuse
injecté par le pilote CSI est également comptabilisé ; le socle lui attribue des limites explicites (250m de CPU,
256 Mio) afin qu'un quota puisse l'admettre.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "2"       # Technitium (0.5) + its Fuse sidecar, twice over for a
quota_cpu_limits      = "4"       # RollingUpdate surge or a Job
quota_memory_requests = "2Gi"     # binary suffix: "2Gi", never "2"
quota_memory_limits   = "4Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Hard: requests.cpu 2, limits.cpu 4, requests.memory 2Gi, limits.memory 4Gi, pods 20, services 10, persistentvolumeclaims 5
```

Résultat attendu : `Used` affiche le pod Technitium unique, bien en deçà de `Hard`.

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_memory_requests = "8"` : le plan échoue lors de la validation des variables avant qu'aucun changement ne soit effectué.

#### Points de vigilance {#watch-out-for-6}

- Le quota comptabilise **chaque** pod de l'espace de noms — Technitium, les Jobs ainsi que tout autre élément `additional_services`
  (Lab 11). Avec **RollingUpdate** (la valeur par défaut inférée), une mise à jour exécute brièvement deux pods Technitium ; un quota dimensionné exactement pour un seul pod bloque le déploiement.

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
quota_cpu_requests    = ""
quota_cpu_limits      = ""
quota_memory_requests = ""
quota_memory_limits   = ""
```

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objective:** voir ce qui maintient un Technitium à réplica unique disponible lors de perturbations volontaires, ce qu'ajoutent les paramètres de répartition et pourquoi les champs SQL personnalisés de ce groupe n'ont rien sur quoi s'exécuter.

**Vous allez :** confirmer l'absence de PodDisruptionBudget à un réplica · ajouter des contraintes de répartition topologique et les lire sur la spec du pod · comprendre pourquoi les scripts SQL personnalisés ne s'exécutent jamais ici.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket GCS contenant les scripts SQL. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin dans le bucket GCS pour les scripts SQL. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL personnalisés en tant qu'utilisateur administrateur de la base de données (root). |
| `enable_pod_disruption_budget` | `true` | Yes | Crée un PodDisruptionBudget (PDB) Kubernetes qui limite le nombre de pods pouvant être indisponibles simultanément lors de perturbations volontaires. |
| `pdb_min_available` | `"1"` | Yes | Nombre ou pourcentage minimal de pods qui doivent rester disponibles lors de perturbations volontaires (par ex., '1', '50%'). |
| `enable_topology_spread` | `false` | Yes | Ajoute des contraintes TopologySpreadConstraints Kubernetes pour répartir uniformément les pods entre les zones de nœuds GKE. |
| `topology_spread_strict` | `false` | Yes | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition topologique. Lorsque défini à true, les pods sont rejetés si la contrainte de répartition ne peut pas être satisfaite. |

**Ce qui s'applique ici.** Le socle crée un PodDisruptionBudget uniquement lorsque
`max_instance_count` est supérieur à 1 (`App_GKE/pdb.tf`), et Technitium reste à un seul réplica (Lab 4),
de sorte que `enable_pod_disruption_budget` et `pdb_min_available` n'ont aucun effet. Une mise à niveau de nœud
évince le pod unique et le Deployment le redémarre avec le même bucket — une courte interservice
de la console. `enable_topology_spread` et `topology_spread_strict` sont transmis et ajoutent
des contraintes au modèle de pod, mais avec un seul pod, il n'y a rien à répartir.

**Les scripts SQL personnalisés** s'exécutent sur la base de données Cloud SQL de l'application. Technitium n'en a pas. Avec
`enable_custom_sql_scripts = true`, le plan échoue : *"enable_custom_sql_scripts = true requires
database_type to be set to a valid database engine (not "NONE")."* (`App_GKE/validation.tf`).
Laissez cette option désactivée.

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_topology_spread = true
topology_spread_strict = false    # never strict with one replica
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Le modèle de pod reçoit les contraintes, le pod est donc remplacé. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`* (Groupe 9), qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pdb -n "$NS"                                    # No resources found (one replica)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
kubectl get jobs -n "$NS"                                   # no …-custom-sql-scripts
```

L'omission du PDB à un réplica et la protection SQL sont lues directement dans le code (`App_GKE/pdb.tf`,
`App_GKE/validation.tf`) — *code uniquement* sur TechnitiumDNS.

#### Points de vigilance {#watch-out-for-7}

- Augmenter le nombre de réplicas pour obtenir un PDB n'est pas possible ici (Lab 4).
- Activer `enable_custom_sql_scripts` est refusé au moment du plan ; rien n'est modifié.

#### Rétablir {#revert-7}

```hcl
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objective:** Ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt — via les variables réellement actives sur ce module — et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** modifier les minutages des sondes de vivacité et de disponibilité (readiness) via `health_check_config` et les observer sur le pod en cours d'exécution **ainsi que** dans la vérification de santé de la Gateway · allonger la sonde de démarrage (startup probe) · créer un test de disponibilité (uptime check) · ajouter une règle d'alerte personnalisée.
**Temps :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :** `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Yes | Configuration de la sonde de vivacité (Liveness Probe). La console web de Technitium expose son chemin racine ('/') sans authentification dès son démarrage. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Yes | Configuration de la sonde de démarrage (Startup Probe). Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 20, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | voir `variables.tf` | **No** | Configuration du test de disponibilité (Uptime Check). Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

**Quels paramètres de sonde sont actifs.** `technitiumdns.tf` associe `liveness_probe = var.health_check_config`
et `startup_probe = var.startup_probe_config` à la configuration de Technitium, et le
socle lit ses sondes à partir de cette configuration. Ainsi, sur ce module, contrairement à la plupart des modules GKE :

- **`health_check_config` est actif.** Il pilote les sondes de vivacité et de disponibilité (readiness) du kubelet et,
  étant donné que le socle la met en miroir dans le champ `HealthCheckPolicy` de la Gateway, la vérification de santé
  du répartiteur de charge l'utilise également — ce qui nécessite un code **200** explicite. Sa valeur par défaut est `/`, où Technitium sert sa
  page de console sans authentification.
- **`startup_probe_config` est actif** et a également pour valeur par défaut `/` (20 s de délai initial, 30 tentatives espacées de 10 s
  — soit environ cinq minutes pour un premier démarrage).

Le compte rendu de test du 2026-08-12 mentionne le même câblage (« `health_check_config` est le paramètre actif »).

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"                # must return a literal 200
  initial_delay_seconds = 30
  timeout_seconds       = 10
  period_seconds        = 20                 # visible change (default 30)
  failure_threshold     = 4
}
startup_probe_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"
  initial_delay_seconds = 20
  timeout_seconds       = 10
  period_seconds        = 10
  failure_threshold     = 36                 # up to ~6 minutes
}
uptime_check_config = {
  enabled        = true
  path           = "/"
  check_interval = "60s"                     # note the field name: check_interval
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

**Update**. Le modèle de pod change (le pod est remplacé), le champ `HealthCheckPolicy` est mis à jour,
et un test de disponibilité ainsi qu'une règle d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.periodSeconds}{"  "}{.spec.template.spec.containers[0].readinessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].startupProbe.failureThreshold}{"\n"}'
# 20  /  36
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

#### Pour aller plus loin {#explore-further-7}

- Exécutez la sonde de la même manière que le kubelet, depuis l'intérieur de l'espace de noms, sans suivre les redirections :
  `POD_IP=$(kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].status.podIP}'); incluster -s -o /dev/null -w '%{http_code}\n' "http://$POD_IP:5380/"` → attendez-vous à `200`.

#### Points de vigilance {#watch-out-for-8}

- **Modification de `health_check_config`.** Il n'y a pas de champ `liveness_probe` sur ce formulaire. Les conseils rédigés
  pour d'autres modules GKE (« `health_check_config` est inerte, modifiez `liveness_probe` ») sont inversés
  ici.
- Ne pointez `health_check_config` que vers un chemin qui renvoie un code 200 explicite. Un chemin d'API tel que
  `/api/user/session/get` nécessite un jalon (token) et échouerait, ce qui amènerait le kubelet à redémarrer le pod et la
  Gateway à renvoyer des erreurs 503.
- Voir `gcloud compute backend-services get-health` afficher `EMPTY` n'est d'aucun secours ; c'est la réponse HTTP
  renvoyée par la Gateway qui constitue le signal.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées
  sans erreur et la valeur par défaut est utilisée.

#### Rétablir {#revert-8}

```hcl
health_check_config  = { enabled = true, path = "/" }
startup_probe_config = { enabled = true, path = "/" }
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs ponctuels de configuration dans un ordre contrôlé, un CronJob planifié et un service connexe que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs (Technitium n'en a aucun par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un service connexe `nginx` et lire son URL injectée.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs d'initialisation. Jobs Kubernetes à exécuter avant le démarrage de l'application. TechnitiumDNS ne nécessite aucun job d'initialisation de base de données (pas de base de données externe) ; cette liste est transmise telle quelle pour tout job de bootstrap personnalisé que vous souhaitez ajouter (par exemple, le pré-remplissage de zones). IMPORTANT sur GKE : depend_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT (COMPLETION). execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), qui est défini sur false par défaut ici. Par conséquent, un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les init jobs y s'exécutent entièrement avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Tâches de cluster planifiées (par ex., '0 2 * * *'). |
| `additional_services` | `[]` | **Non** | Services GKE sidecar ou d'assistance. La suppression d'une entrée dotée d'un persistent_volume entraîne la suppression de ce disque ainsi que de ses données. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
initialization_jobs = [
  {                                   # Technitium has no default job, so nothing needs restating
    name             = "lab-base"
    image            = "curlimages/curl:8.11.1"
    command          = ["sh", "-c"]
    args             = ["echo base start; sleep 45; echo base done"]
    execute_on_apply = true           # Terraform WAITS for it -> dependents start after it COMPLETES
  },
  {
    name            = "lab-dependent"
    image           = "curlimages/curl:8.11.1"
    command         = ["sh", "-c"]
    args            = ["echo dependent start"]
    depends_on_jobs = ["lab-base"]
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

#### Étape 2 — Appliquer {#step-2--apply-8}

**Mise à jour (Update).** Nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de Technitium (qui intègre `NGINX_URL`). Le premier apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE

kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # gke cron ran

kubectl get deploy -n "$NS"                                              # $SERVICE, $SERVICE-nginx
podenv | grep -E "^NGINX_URL="
incluster -s -o /dev/null -w '%{http_code}\n' "http://$SERVICE-nginx:80"   # 200
```

#### Pour aller plus loin {#explore-further-8}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (changez son `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` fait en sorte que Terraform attende leur **achèvement**.
- Un job peut appeler l'API de Technitium au sein du cluster sur `http://$SERVICE:5380/api/...` — par exemple pour créer des zones à partir d'un script. Il a besoin du mot de passe administrateur : faites référence au secret du module avec `secret_env_vars`. *Code uniquement.*

#### Points de vigilance {#watch-out-for-9}

- La configuration de Technitium reconstruit chaque job à partir d'une liste fixe de champs (name, image, command, args, env, secret env, resources, retries, mounts, dependencies, `execute_on_apply`, `script_path`) ; toute autre clé est ignorée. Attribuez à chaque job son propre `image`.
- Un job peut monter le compartiment de configuration par son nom (`mount_gcs_volumes = ["config"]`), mais ne doit pas y écrire pendant que Technitium s'exécute — cela constituerait un deuxième rédacteur sur les mêmes fichiers.
- Les jobs d'initialisation s'exécutent en même temps que Technitium ; sur GKE, ils ne bloquent pas le Deployment.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer Binary Authorization pour cette application, observer ce que cela fait et ne fait pas, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub et du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization en mode `ALWAYS_ALLOW` et consulter la politique du cluster et du projet · parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur (trigger) Cloud Build qui compile et déploie automatiquement l'application lorsque du code est poussé (push) sur le dépôt GitHub configuré. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui | Jeton d'accès personnel GitHub (PAT) utilisé pour authentifier Cloud Build auprès du dépôt GitHub. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Recommandé pour les dépôts au niveau d'une organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. Utilisé uniquement lorsque enable_cicd_trigger est à true. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer le pipeline de CI/CD vers un pipeline Google Cloud Deploy géré. Nécessite que enable_cicd_trigger soit à true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Étapes de Cloud Deploy (Cloud Deploy Stages). Définit le pipeline de promotion. La suppression d'une étape de la liste entraîne la suppression de la base de données et des compartiments de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les vérifie et que la politique du projet exige des attestations. Ces deux éléments sont définis dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_binary_authorization = true   # the policy stays as it is; the default lets every image run
```

`binauthz_evaluation_mode` est un champ masqué que ce module déclare mais ne transmet jamais au socle (Appendix), de sorte que le mode correspond toujours à la valeur par défaut du socle, à savoir `ALWAYS_ALLOW`.

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour (Update)** (le formulaire avertit : non update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # Technitium still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations et que le cluster vérifie les images ; ces deux paramètres sont configurés dans `Services_GCP`. Chaque pod du cluster est alors soumis à la même politique.

Le déclencheur de CI/CD (CI/CD trigger) construit une image à partir du Dockerfile de **votre** dépôt. Technitium est déployé à partir d'une image amont pré-construite et ce module ne fournit aucun Dockerfile, de sorte que le pipeline n'a de sens que si vous maintenez votre propre image Technitium.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → History** compiler et déployer (rollout) une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (delivery pipeline, `gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-9}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestor de la politique, y compris lors des retours arrière (rollbacks).

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de chaque espace de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur de CI/CD est refusé au moment du plan (plan time) — les versions (releases) proviennent exclusivement du pipeline.
- Sous Cloud Deploy, chaque étape constitue un espace de noms distinct doté de sa propre charge de travail ; chaque étape disposerait de sa propre configuration Technitium. *Code uniquement.*

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** voir ce que les paramètres NFS ajouteraient au pod et pourquoi l'état de Technitium ne se trouve pas sur NFS.

**Vous allez :** confirmer que le socle de base ne monte aucun NFS · lire ce que `enable_nfs = true` modifierait · comprendre pourquoi `/etc/dns` reste sur le bucket.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs est à true. (ex. : '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base de la VM GCE NFS intégrée. L'ID de déploiement y est ajouté pour garantir l'unicité. (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Ce qui s'applique ici.** `enable_nfs` a pour valeur par défaut `false` et Technitium n'utilise jamais de partage NFS : son état se trouve dans `/etc/dns` sur le bucket de configuration (ou sur le disque du lab 7). Activer NFS monte l'export NFS partagé de Services_GCP sur `nfs_mount_path` (`/mnt/nfs`), où rien n'écrit, et cela change la stratégie de mise à jour inférée de `RollingUpdate` à `Recreate`. C'est également ce qui rend l'adresse Redis hébergée sur NFS disponible (lab 15), que Technitium n'utilise pas non plus. Laissez-le désactivé.

#### Étape 1 — Configurer {#step-1--configure-10}

Rien à modifier.

#### Étape 2 — Appliquer {#step-2--apply-10}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Homepage_GKE` (exécuté le 18/11/2026)*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'                       # RollingUpdate
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.volumes[?(@.nfs)].name}{"\n"}'  # empty: no NFS volume
podenv | grep -E "^NFS_SERVER_IP=" || echo "no NFS variables"
```

#### Points de vigilance {#watch-out-for-11}

- Ne définissez pas `nfs_mount_path = "/etc/dns"` avec NFS activé : le plan refuse deux volumes sur un même chemin et, si tel n'était pas le cas, les données de Technitium seraient déplacées vers un partage vide.

#### Rétablir {#revert-11}

Rien à annuler.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** relire le bucket qui détient `/etc/dns`, ajouter un deuxième bucket et le monter sans perdre le premier, et chiffrer les buckets avec une clé gérée par le client.

**Vous allez :** lire le montage `/etc/dns` depuis le pod · ajouter un bucket `assets` et le monter sur `/srv/gcs` à côté du montage `config` · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK.
**Durée :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Contrôle si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Configurations supplémentaires de buckets Cloud Storage. Le bucket de configuration de TechnitiumDNS (monté sur /etc/dns) est créé automatiquement ; conservez la valeur par défaut sauf si vous avez besoin de buckets supplémentaires. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse supplémentaires montés via CSI. Le bucket de configuration de TechnitiumDNS (monté sur /etc/dns) est ajouté automatiquement, sauf si stateful_pvc_enabled = true (le PVC bloc prend le pas sur ce chemin). |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini à true, crée un trousseau de clés KMS CMEK et accorde au compte de service GCS le rôle de chiffreur/déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini à true, crée une clé KMS pour Artifact Registry et active le chiffrement au repos des images de conteneurs. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs les plus récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Si défini à true, supprime automatiquement les images de conteneurs sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet là-bas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées d'Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 30)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet là-bas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |

**Comment TechnitiumDNS utilise ce groupe.** La configuration de Technitium ajoute un bucket, `gcs-$SERVICE-config` (via la liste de buckets propre au module, il existe donc quoi que vous mettiez dans `storage_buckets`), et le monte avec GCS Fuse sur `/etc/dns`, en lecture-écriture. Tout ce que Technitium conserve — paramètres, `auth.config`, fichiers de zone, statistiques et journaux — s'y trouve.

**Vos entrées `gcs_volumes` sont ajoutées à ce montage.** Le socle fusionne votre liste et celle du module par `name` (`App_GKE/modules.tf`, `final_gcs_volumes_raw`). Seule une entrée nommée `config` remplace le montage `/etc/dns`, n'utilisez donc pas ce nom. Avec un autre chemin, Technitium écrit une nouvelle configuration de premier lancement sur le disque éphémère du pod, et vos zones disparaissent de la vue (elles sont toujours dans le bucket). *Lu à partir du code ; non testé dans un test.*

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets
  versioning_enabled = true
}]
gcs_volumes = [
  {
    name       = "assets"              # matches name_suffix, so bucket_name is derived
    mount_path = "/srv/gcs"            # NOT /etc/dns
    readonly   = false
    # mount_options REPLACES the defaults, so restate them
    mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                     "file-mode=0664", "dir-mode=0775"]
  },
]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec les deux montages. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module. Le fait que `/etc/dns` soit le montage GCS Fuse du bucket de configuration a été observé sur TechnitiumDNS lors d'un test précédent (09/09/2026).

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].volumeMounts[*]}{.name}{"  "}{.mountPath}{"\n"}{end}'
# config  /etc/dns   and   assets  /srv/gcs    — if /etc/dns is missing, see Watch out for
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
kubectl exec -n "$NS" "$WL" -- sh -c 'echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

Connectez-vous ensuite (tâche 2, étape 3) : votre zone `lab.test` de la tâche 2 est toujours répertoriée, ce qui montre que le montage `config` a survécu.

#### Pour aller plus loin {#explore-further-10}

- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (lab 17) est créé indépendamment de `storage_buckets`.
- Technitium s'exécute en tant que root, les montages Fuse sont donc accessibles en écriture sans les options `uid=`/`gid=`.

#### Points de vigilance {#watch-out-for-12}

- **Ne nommez pas une entrée `gcs_volumes` par `config`.** Avec un autre chemin, cela déplace Technitium sur le disque éphémère du pod sans erreur. Relisez les montages après chaque mise à jour touchant ce champ.
- Une écriture via GCS Fuse peut prendre un moment avant d'apparaître dans le bucket (un test précédent a montré qu'un fichier de zone apparaissait peu de temps après que l'API a répondu `ok`).
- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **avec son contenu**. Le bucket `config` est ajouté par le module et n'est pas affecté — sauf par le basculement du lab 7.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne changent rien sur un socle Services_GCP, dont le registre partagé gère sa propre politique.

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []        # the module's own /etc/dns mount stays
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** voir ce que `enable_redis` injecte dans le pod et confirmer que Technitium ne l'utilise pas.

**Vous allez :** activer Redis avec l'hôte par défaut · lire les variables injectées · le désactiver à nouveau.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** le serveur NFS de Services_GCP (qui héberge également Redis) ou votre propre hôte Redis.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Nécessite un hôte : `redis_host`, ou NFS (vérification au moment du plan). Définissez `false` pour les applications qui n'utilisent pas Redis. |
| `redis_host` | `""` | Oui | Hôte Redis ; vide = l'IP du serveur NFS (Redis est co-hébergé sur la VM NFS de Services_GCP). |
| `redis_port` | `"6379"` | Oui | Port ; validé en tant que nombre au moment du plan. |

**Ce qui s'applique ici.** `enable_redis` prend par défaut la valeur `false`, ce qui est correct : Technitium n'a pas de client Redis. L'activer amène le socle à injecter `REDIS_HOST`, `REDIS_PORT` et `REDIS_URL` ; si `redis_host` est vide, l'hôte est le serveur NFS de Services_GCP, qui héberge conjointement Redis, et le plan vérifie qu'un hôte existe. Technitium ignore ces trois éléments. L'enregistrement du 12-08-2026 a exécuté ce groupe dans sa rotation avec `redis_host` vide et il a réussi — le socle a injecté l'adresse Redis hébergée sur NFS. `redis_auth` est déclaré mais n'est pas transmis par ce module (Annexe).

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_redis = true
redis_host   = ""        # empty = the NFS server's IP
redis_port   = "6379"
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour**. Le pod est remplacé avec trois variables d'environnement supplémentaires. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; ce groupe a également réussi sur TechnitiumDNS dans l'enregistrement GKE du 12-08-2026.

```bash
podenv | grep -E "^REDIS_"
# REDIS_HOST=<the NFS server IP>  REDIS_PORT=6379  REDIS_URL=redis://<the NFS server IP>:6379
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"     # 200: nothing changed for Technitium
```

#### Points de vigilance {#watch-out-for-13}

- Rien n'utilise ces variables. Activer Redis ici ne fait qu'ajouter du bruit de configuration.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** comprendre la configuration « sans base de données » de Technitium, pourquoi `database_type` doit rester `NONE`, et constater que les autres paramètres de base de données n'ont aucun effet.

**Vous allez :** confirmer qu'il n'y a pas de base de données Cloud SQL, d'utilisateur ou de proxy · voir quels champs de ce groupe n'ont aucun effet · comprendre pourquoi modifier `database_type` provisionnerait une base de données que rien n'utilise.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `database_type` | `"NONE"` | **Non** | Moteur de base de données. TechnitiumDNS n'a pas de base de données externe (les zones/configurations/logs sont des fichiers plats locaux sous /etc/dns), cette valeur est donc définie sur NONE par défaut. (ex. : 'NONE') |
| `application_database_name` | `"technitiumdns"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. Inerte — aucune base de données n'est provisionnée lorsque database_type est NONE. (ex. : 'technitiumdns') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles dérivent le vrai nom de la base de données du NOM DU SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"technitiumdns"` | Oui | Nom d'utilisateur de la base de données créé pour l'application. Inerte — aucune base de données n'est provisionnée lorsque database_type est NONE. (ex. : 'technitiumdns') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles dérivent l'utilisateur réel du NOM DU SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, ce qui empêche tout retour arrière. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation des extensions PostgreSQL listées dans postgres_extensions. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application. (ex. : ['uuid-ossp', 'pg_trgm']) |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation des plugins MySQL. Non applicable — TechnitiumDNS n'a pas de base de données. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL. Non applicable — TechnitiumDNS n'a pas de base de données. |
| `enable_auto_password_rotation` | `false` | Oui | Active la rotation automatique du mot de passe de l'utilisateur de base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Temps d'attente en secondes, après l'écriture d'un nouveau mot de passe de base de données dans Secret Manager, avant de redémarrer les pods GKE. (ex. : 90) |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** Technitium conserve tout dans des fichiers plats sous `/etc/dns` ; `database_type` a pour valeur par défaut `"NONE"`. Le socle ne trouve donc aucune instance Cloud SQL à utiliser et ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe, aucun sidecar proxy ni aucun job de base de données. Tous les autres champs de ce groupe sont transmis et lus uniquement lorsqu'une base de données existe.

**Sur ce module, `database_type` est actif.** `technitiumdns.tf` fusionne la valeur `database_type` du formulaire dans la configuration de Technitium, et le socle lit le type de base de données à partir de cette configuration. Ainsi, contrairement à la variante Cloud Run où la valeur du formulaire est ignorée, configurer `POSTGRES_15` ici amènerait le socle à créer une base de données, un utilisateur, un secret de mot de passe et les variables d'environnement de base de données — dont aucun n'est lu par Technitium. Laissez-le à `NONE`. *Code uniquement.*

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_auto_password_rotation = true     # accepted; nothing to rotate
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. L'apply réussit et rien n'est créé. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Homepage_GKE` (exécuté de référence du 18-11-2026)*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[*].spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
podenv | grep -E "^DB_" || echo "no DB_ variables"
```

Le résultat de l'absence de rotation est lu à partir du code (`App_Common/modules/app_secrets/rotation.tf`, qui nécessite également une base de données) — *code uniquement*. L'enregistrement du 12-08-2026 a marqué ce groupe comme non applicable.

#### Points de vigilance {#watch-out-for-14}

- Un apply vert ici signifie que rien n'a été fait, et non que la rotation est active.
- `enable_cloudsql_volume = true` (Groupe 4) est refusé au moment du plan tant que `database_type = "NONE"`.
- Ne modifiez pas `database_password_length` en espérant un effet ; il n'y a pas de mot de passe. (Le mot de passe Technitium `admin` est un secret distinct à longueur fixe.)

#### Rétablir {#revert-14}

```hcl
enable_auto_password_rotation = false
```

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** voir comment le socle sauvegarde un site sans base de données sur Technitium (une copie de son bucket de configuration), comment fonctionne une restauration et comment conserver vous-même une copie de `/etc/dns`.

**Vous allez :** trouver le CronJob `files-export` · lire le rôle des champs d'import sur un site sans base de données · copier le bucket de configuration vers le bucket de sauvegardes. **Durée :** 15 min · **Coût :** faible (stockage du bucket de sauvegardes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de base de données unique lors du déploiement. |
| `backup_source` | `"gcs"` | Oui | Laisser à `gcs` : sur GKE, l'import ne lit que le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_file` | `"backup.sql"` | Oui | Nom du fichier de sauvegarde à importer. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde (ex. : 'sql', 'tar', 'gz', 'auto'). |

Technitium ne dispose pas de base de données Cloud SQL, aucun CronJob `db-export` ni aucun job d'import de base de données n'est donc créé. Un site sans base de données dispose à la place d'une sauvegarde de ses fichiers : le CronJob `$SERVICE-files-export`, sur `backup_schedule` (Groupe 7). Dans la configuration de base, il copie le bucket de configuration dans `files/config/` du bucket de sauvegardes `gcs-$SERVICE-backups` : une copie unique que chaque exécution met à jour, et dans laquelle rien n'est jamais supprimé. Il n'y a pas d'archive, donc `backup_retention_days` (Groupe 7) n'a rien à supprimer ici.

`enable_backup_import = true` correspond à la restauration de cette sauvegarde dans un **nouveau** site : déployez-le avec `deploy_application = false`, copiez le dossier (`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), puis mettez à jour avec `deploy_application = true` et `enable_backup_import = true` (`backup_file` reste sur sa valeur par défaut ; un site muni d'un seul bucket n'a pas d'archive à nommer). Le pod comporte une première étape, `files-import`, qui recopie les fichiers dans le bucket de configuration uniquement si le bucket est vide, et une seule fois. Sur un site dont le bucket contient déjà des fichiers, l'étape s'arrête avec une erreur et le nouveau pod ne démarre pas. La restauration lit uniquement le bucket de sauvegardes (`backup_source = "gcs"`). *Extrait du code du socle (`App_GKE/files_backup.tf`, `import-files-backup.sh`) ; non exécuté sur Technitium.*

#### Étape 1 — Configurer {#step-1--configure-14}

Rien à modifier. Laissez `enable_backup_import = false` sur ce site : son bucket contient des fichiers.

#### Étape 2 — Appliquer {#step-2--apply-14}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Extrait du code du socle ; non exécuté sur ce module.*

```bash
kubectl get cronjobs -n "$NS"                               # $SERVICE-files-export
gcloud storage ls "gs://gcs-$SERVICE-backups/"               # files/ after the first run
```

**Protéger Technitium.** Tout se trouve dans le bucket de configuration. Outre la copie planifiée, vous pouvez en effectuer une vous-même au moment de votre choix, idéalement pendant qu'aucune modification n'est apportée dans la console :

```bash
gcloud storage cp -r "gs://gcs-$SERVICE-config/*" "gs://gcs-$SERVICE-backups/config-$(date +%Y%m%d)/"
```

Technitium propose également une exportation **Settings → Backup** dans sa console. *Code uniquement — aucune de ces méthodes n'a été utilisée pour ce guide.*

#### Points de vigilance {#watch-out-for-15}

- Le bucket de sauvegardes est supprimé avec le déploiement ; conservez les copies importantes ailleurs.
- Le passage d'un disque au Lab 7 supprime le bucket de configuration : effectuez cette copie au préalable.

#### Rétablir {#revert-15}

Rien à annuler.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** consulter l'équilibreur de charge mondial Gateway API par l'intermédiaire duquel la console est publiée par défaut — avec son certificat `nip.io` sans configuration — puis ajouter votre propre domaine et comprendre ce que contrôlent les paramètres d'IP statique.

**Vous allez :** consulter la Gateway, le certificat et la sonde de santé déjà présents dans la configuration de base · voir la sonde de santé refléter `health_check_config` · apprendre l'impact d'un changement de domaine et de la désactivation de la Gateway · comprendre pourquoi rien de tout cela n'emporte de DNS.
**Durée :** 40 min (l'émission du certificat représente l'essentiel du temps) · **Coût :** un équilibreur de charge d'application externe mondial et une IP mondiale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_custom_domain` | `true` | **Non** | Provisionne une ressource Ingress Kubernetes pour acheminer le trafic en utilisant les noms d'hôtes spécifiés dans application_domains. |
| `application_domains` | `[]` | **Non** | Noms de domaine personnalisés à associer à l'Ingress de l'application. Utilisé uniquement lorsque enable_custom_domain est défini sur true. (ex. : ['analytics.example.com']) |
| `reserve_static_ip` | `false` | Oui | Provisionne une adresse IP externe statique mondiale pour l'équilibreur de charge. Par défaut à false — la console d'administration de TechnitiumDNS n'intégrant pas d'URL auto-réféférente dans sa configuration au démarrage, une IP LoadBalancer éphémère suffit et préserve le quota d'IP statiques du projet souvent restreint (par exemple 8 adresses au total sur Qwiklabs). Définissez sur true pour les déploiements de production nécessitant une IP stable. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laissez vide pour une génération automatique. |

**Rôle des valeurs par défaut.** `enable_custom_domain = true` active la Gateway. Le socle réserve ensuite une IP mondiale nommée `$SERVICE-gateway-ip` pour cette dernière, **quelle que soit la valeur de `reserve_static_ip`**, et émet un certificat géré par Google pour le nom d'hôte `nip.io` de cette IP. `reserve_static_ip` (par défaut `false`) régit uniquement l'adresse d'un service `LoadBalancer`, que la Gateway remplace par `ClusterIP` — il n'a donc aucun effet avec les valeurs par défaut.

**Pas de port 53.** La Gateway est un équilibreur de charge HTTP(S) : elle transfère les requêtes HTTP sur les ports 80/443 vers le port 5380. Elle ne peut pas acheminer le DNS, et sa désactivation vous laisserait un service `LoadBalancer` uniquement sur le port 5380. La publication d'un récurseur nécessiterait des services `LoadBalancer` TCP et UDP distincts sur le port 53, que ce module ne crée pas.

#### Étape 1 — Configurer {#step-1--configure-15}

La configuration de base s'exécute déjà avec ces valeurs — commencez par l'étape 3 pour les consulter :

```hcl
enable_custom_domain = true      # Gateway + managed certificate (the default)
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
```

Pour utiliser votre propre domaine à la place, définissez `application_domains = ["dns-admin.example.com"]` et, après l'apply, créez un enregistrement `A` pointant vers l'IP de la Gateway.

#### Étape 2 — Appliquer {#step-2--apply-15}

Rien à appliquer pour la consultation. Avec votre propre domaine : **Update** ; un certificat pour le domaine est ajouté et reste `PROVISIONING` jusqu'à ce que le DNS pointe vers l'IP de la Gateway. Comptez environ 10 minutes, puis jusqu'à une heure pour le certificat. Les objets de la configuration de base sont une IP mondiale `$SERVICE-gateway-ip`, une Gateway `$PREFIX-gateway`, un HTTPRoute `$PREFIX-route`, un `HealthCheckPolicy`, un `GCPBackendPolicy`, et des objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `App_GKE`*, qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE" --format="table(name,address,addressType)"
# $SERVICE-gateway-ip   <a.b.c.d>   EXTERNAL      (reserved although reserve_static_ip = false)

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors health_check_config (the live probe variable on this module)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

kubectl get svc "$SERVICE" -n "$NS"                          # ClusterIP, 5380/TCP, EXTERNAL-IP <none>
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"    # 200 once the certificate is ACTIVE
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et l'émission du certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette période.

#### Pour aller plus loin {#explore-further-11}

- **Désactiver la Gateway** (`enable_custom_domain = false`) : le service devient un `LoadBalancer` doté d'une IP externe régionale sur le port 5380 en HTTP simple, et la Gateway, le certificat ainsi que `gateway-ip` sont supprimés. La console est alors accessible à l'adresse `http://<ip>:5380` — le mot de passe administrateur transite en clair sur Internet, et IAP ainsi que Cloud Armor ne s'appliquent plus. Préférez la Gateway. *Code uniquement.*
- Lorsque la Gateway est active, `uptime_check_config = { enabled = true, path = "/" }` (Lab 10) sonde `https://<a-b-c-d>.nip.io/`.

#### Points de vigilance {#watch-out-for-16}

- L'activation ou la désactivation de la Gateway modifie l'adresse publique. Mettez à jour vos favoris ainsi que tous les enregistrements DNS.
- Utilisez la forme en **tiret** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également l'adresse mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.
- La description de `reserve_static_ip` indique que la console ne requiert pas d'adresse fixe. Cela concerne le service ; la Gateway réserve sa propre IP mondiale indépendamment, et la suppression du déploiement la libère.

#### Rétablir {#revert-16}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
```

Supprimez tout enregistrement DNS que vous auriez créé. (Si vous aviez désactivé la Gateway, sa réactivation crée une nouvelle IP mondiale et un hôte `nip.io` — réexécutez la Tâche 1, étape 4.)

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** placer un WAF Cloud Armor devant la console pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément le rôle de `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor sur la Gateway déjà présente dans le socle · trouver la règle associée au service de backend de la Gateway · voir les sondes d'attaque SQLi/XSS passer de 200 à 403 · comprendre pourquoi le CDN n'est pas adapté à une console d'administration.
**Durée :** 35 min (propagation des règles : ~5–10 min) · **Coût :** une règle Cloud Armor (frais mensuels et par règle) et l'équilibreur de charge mondial · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR admin. IP autorisées pour l'accès privilégié (ex. : ['203.0.113.0/24']). |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsqu'il est désactivé, aucune règle n'est associée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur le backend de l'Ingress GKE. S'applique uniquement lorsque enable_custom_domain est défini sur true. |

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Update** (attention : `enable_cloud_armor` n'est pas compatible avec une mise à jour directe). La règle est créée et associée au backend de la Gateway. Compter environ 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules.priority,rules.action,rules.description)"
# 100 allow (admin), 1000-1003 deny(403), 2000 rate_based_ban, 2147483647 allow

BS=$(gcloud compute backend-services list --project="$PROJECT" --global \
  --filter="securityPolicy~$SERVICE-waf-policy" --format="value(name)")
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="yaml(securityPolicy,enableCDN)"

curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

#### Pour aller plus loin {#explore-further-12}

- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors le code 200, car la priorité 100 vous autorise avant les règles du WAF.
- `enable_cdn = true` force uniquement le chemin de la Gateway ; le module ne peut pas activer le CDN (la règle de backend de GKE ne comporte pas de champ CDN). Vous pourriez l'activer hors bande avec `gcloud compute backend-services update "$BS" --global --enable-cdn`, mais mettre en cache une console d'administration connectée et son API est rarement souhaitable. *Code uniquement.*

#### Points de vigilance {#watch-out-for-17}

- Les règles mettent **5 à 10 minutes** à se propager ; un code 200 immédiat sur une sonde d'attaque ne signifie pas un échec.
- `cloud_armor_policy_name` ne permet pas de sélectionner une règle — seule la règle propre au module est systématiquement associée.
- Le WAF inspecte également les appels d'API. La valeur d'un enregistrement ou l'URL d'une liste de blocage qui ressemble à du SQL ou à un script peut être rejetée avec un code 403. *Non testé.*
- Armor et le CDN ne protègent que le chemin de la Gateway, qui est l'unique chemin tant que la Gateway est active.

#### Rétablir {#revert-17}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La règle est dissociée et supprimée ; la Gateway reste en place, car `enable_custom_domain = true` la maintient.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur doit disposer du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier requiert `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'activation de la journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique des périmètres VPC Service Controls autour des API GCP utilisées par ce module. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. Découverte automatique si vide (ex. : ['10.0.0.0/16']). |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur true, les violations VPC-SC sont enregistrées dans les journaux sans être bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la règle Access Context Manager VPC-SC. Découvert automatiquement à partir du projet si vide. |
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

**Update** (avertissement sur `enable_audit_logging`). Compter environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"    # a pod start reads the synced secret; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-13}

- Dans **IAM et administration → Journaux d'audit**, observez les cases à cocher par service configurées par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-18}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut perturber simultanément le téléchargement d'images, le montage GCS Fuse de `/etc/dns` et les lectures Secret Manager.

#### Rétablir {#revert-18}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez la charge de travail :**

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container, incl. the Fuse sidecar
   ```

2. **Ne mettez pas Technitium à l'échelle (scale-out).** `max_instance_count` doit rester à 1 (Lab 4). Sur GKE, le socle conserve toujours au moins un réplica (pod), il n'y a donc pas de mise à l'échelle à zéro (scale-to-zero) ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Task 6).

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; l'image est récupérée et mise en miroir (aucun build) et le pod est remplacé.
   Copiez d'abord `/etc/dns` (Lab 17) et préférez un tag Technitium exact à `latest` (Lab 3).

4. **Redémarrez le pod** pour qu'il prenne en compte une nouvelle image sous le même tag :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=600s
   ```

5. **Gérez le compte administrateur.** Modifiez le mot de passe `admin` dans la console (**Administration**) ; une nouvelle version de `$ADMIN_SECRET` n'est **pas** lue par une installation existante. Notez l'endroit où vous conservez le vrai mot de passe — le secret ne contient alors que la valeur du premier démarrage (first-boot).

6. **Il n'y a pas de base de données à inspecter.** L'état de Technitium réside dans les fichiers du bucket de configuration :

   ```bash
   gcloud storage ls -r "gs://gcs-$SERVICE-config/" | head -40
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — Technitium écrit ses propres logs de requêtes et de serveur dans `/etc/dns/logs` (donc dans le bucket) et la sortie de son processus dans le log du conteneur :

   ```bash
   kubectl logs -n "$NS" "$WL" --tail=50
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   gcloud storage ls "gs://gcs-$SERVICE-config/logs/"
   ```

   Filtre de l'explorateur de logs (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `severity>=ERROR` pour les échecs. Les pages **Logs** et **Dashboard** de la console affichent les mêmes fichiers et les propres statistiques de Technitium.

2. **Monitoring** — avec `support_users` défini (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et consultez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (Lab 10). **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par réplica.

3. **Load-balancer view** — **Network services → Load balancing** affiche le taux de requêtes, la latence et l'intégrité du backend de la Gateway, et les décisions de Cloud Armor apparaissent dans les logs de requêtes du répartiteur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, plus les modes de défaillance enregistrés pour ce module.

- **"DNS does not resolve."** Attendu : le port 53 n'est pas desservi (Vue d'ensemble). Seuls la console et l'API sur le port 5380 sont accessibles.
- **Gateway returns 503 while the pod is `Running`.** La sonde de santé (health probe) de la Gateway nécessite un `200` littéral et suit `health_check_config` (Lab 10). Vérifiez ce qu'elle utilise —
  `kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}'`
  — puis attendez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat.
  `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas informatif ; fiez-vous à la réponse HTTP via la Gateway.
- **The generated password no longer signs in.** Quelqu'un l'a modifié dans la console, ce qui est le seul moyen de le changer ; le secret ne conserve que la valeur du premier démarrage.
- **The generated password signs in but the zones are gone.** Technitium a démarré sur un `/etc/dns` vide et a amorcé un nouveau `admin` avec le même secret. Vérifiez le point de montage :
  `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].volumeMounts}'`. La
  cause habituelle est une entrée `gcs_volumes` qui vous est propre nommée `config` (Lab 14), ou le commutateur du Lab 7. Si le montage est correct, le champ `server` de l'API nommant un réplica qui n'existe plus est le signe que la configuration a survécu (un test précédent utilisait exactement cela).
- **A zone created through the API is not yet in the bucket.** Latence d'écriture de GCS Fuse : le fichier apparaît quelques instants plus tard.
- **The apply succeeded but there is no workload (no namespace, no pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, le plan **échoue** désormais avec l'erreur *"Cluster '…' was discovered … but its status could not be read"* et la commande exacte `gcloud … --impersonate-service-account` pour reproduire le problème. Corrigez l'autorisation d'emprunt d'identité, ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod not Ready / CrashLoopBackOff:** inspectez les événements et les logs :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> --previous
  ```

  `exitCode 137` avec `reason: Error` est une **interruption par sonde** (probe kill), et non une saturation de la mémoire (out-of-memory), qui indique `OOMKilled`. Un réplica bloqué `ContainerCreating` avec une erreur de montage `gcsfuse` indique un problème avec le bucket ou l'accès du compte de service de la charge de travail (workload identity) à celui-ci.
- **Pending pod:** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8), `Insufficient cpu/memory` pendant que Autopilot ajoute un nœud (veuillez patienter), ou `FailedScaleUp` (quota de processeur du projet — réduisez les autres applications).
- **A setting "applied" but nothing changed:** vérifiez la section *Watch out for* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `service_type` (remplacé par la Gateway), `reserve_static_ip` (rien à actionner avec la Gateway), `network_tags`, `cloud_armor_policy_name`, les champs de la base de données, les paramètres de rétention du registre (inactifs sur un socle), les variables `DNS_SERVER_*` de Technitium après le premier démarrage, et les clés d'objet mal orthographiées (ignorées silencieusement).
- **StatefulSet update fails with "Missing Resource Identity After Update"** (uniquement après le Lab 7) : un bug du fournisseur. Relancez un **apply** à l'identique.
- **Image mirror failed:** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente. Un tag `application_version` inexistant échoue ici (Lab 3).

Consultez la section *Configuration Pitfalls* du Guide de configuration pour les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail Technitium
et l'espace de noms, le secret du mot de passe administrateur, les buckets de configuration et de sauvegarde **avec leur contenu**
(toutes les zones et tous les paramètres), les jobs Kubernetes, la Gateway et son IP globale, la politique Cloud Armor
et les objets de surveillance. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le serveur NFS,
le registre) sont gérées séparément et ne sont pas supprimées ici. **Exportez d'abord tout ce que vous souhaitez
conserver** (Lab 17).

**Ce que laissent les labs de fonctionnalités — supprimez-le vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | Le PersistentVolumeClaim (et son disque) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-le, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Job manuel `lab-cron-manual` | Supprimé avec l'espace de noms ; supprimez-le plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau de clés KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 17 | Copies faites en dehors du bucket de sauvegarde | Supprimez-les là où vous les avez placées |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 5 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service de backend lorsque la Gateway est supprimée |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
gcloud secrets list --project="$PROJECT" --filter="name~${PREFIX}-${APP}"     # empty
```

Une IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son répartiteur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; elles sont configurées par la plateforme.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif et les fonctionnalités du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Carte explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette carte (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements (toggles) create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent fidèlement 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; basculer vers des services gérés Cloud Memorystore/Filestore est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `40` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Impose que le module Services_GCP soit déployé avant ce module. Lorsque cette option est vraie (true), le déploiement échoue au moment de la planification (plan) avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources de prérequis intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Métadonnées uniquement. |
| `sql_instance_name` | `""` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom d'une instance Cloud SQL existante à utiliser. Laissez vide pour une découverte automatique. |
| `sql_instance_base_name` | `"app-sql"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom de base pour l'instance Cloud SQL intégrée (inline). |
| `resource_creator_identity` | voir `variables.tf` | Oui | Compte de service du créateur. Liaisons IAM (ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com'). |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service à emprunter lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `network_name` | `""` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom du réseau VPC à utiliser. Laissez vide pour une découverte automatique. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Stratégie pour choisir le cluster cible. Non référencé. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Plage CIDR pour le sous-réseau GKE intégré. Non référencé. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Mode d'application de la politique Binary Authorization. Non référencé. |
| `explicit_secret_values` | `{}` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé. |
| `scripts_dir` | `""` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Non référencé. |
| `job_execution_wait_timeout` | `900` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'avorter, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se figer jusqu'à l'expiration du délai d'attente global du build. Définissez cette valeur au moins sur le temps d'exécution propre au job plus une marge. |
| `prereq_subnet_cidr_override` | `""` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Remplacement du sous-réseau VPC intégré (inline). Intégré uniquement. |
| `redis_auth` | `""` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec AUTH activé, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les logs, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à cet état. La définition d'une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement en clair et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |
| `extra_service_ports` | `[]` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même réplica. Reflète la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** `/28` du plan de contrôle du cluster intégré. Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Budget de temps réel (wall-clock budget) pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB et non du démarrage du réplica. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, le premier job après une période d'inactivité attend donc qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives de backoff_limit. Déclaré ici pour refléter le socle ; main.tf ne le transmet pas, la valeur par défaut propre à App_GKE s'applique donc — le même modèle inactif que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Application Identity | Renommez ce que voient les opérateurs sans toucher aux noms des ressources, et épinglez Technitium à une version exacte |
| Lab 4 — Runtime & Scaling | Dimensionnez le pod Technitium, comprenez pourquoi il reste à un réplica, et apprenez quels paramètres d'exécution ne prennent effet qu'à la création |
| Lab 5 — Identity-Aware Proxy | Exigez une connexion Google devant la console avec IAP |
| Lab 6 — GKE Backend & Cluster | Transmettez des paramètres et secrets supplémentaires à Technitium, ajustez le timing d'arrêt et de déploiement progressif, et isolez l'espace de noms avec une NetworkPolicy |
| Lab 7 — StatefulSet / PVC | Déplacez `/etc/dns` du bucket GCS vers un disque par pod sur un déploiement jetable, et observez ce qui arrive au bucket |
| Lab 8 — Resource Quota | Plafonnez la consommation de l'espace de noms avec une ResourceQuota qui autorise tout de même un déploiement progressif et le sidecar GCS Fuse |
| Lab 9 — Reliability | Comprenez pourquoi un Technitium à réplica unique n'a pas de PodDisruptionBudget, ce qu'apportent les paramètres de répartition, et pourquoi le SQL personnalisé n'a rien à exécuter |
| Lab 10 — Observability | Ajustez les sondes via `health_check_config` — la variable dynamique de ce module — et ajoutez un test de disponibilité ainsi qu'une alerte personnalisée |
| Lab 11 — Workload Automation | Exécutez des jobs ordonnés, un CronJob et un service annexe que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Découvrez ce qu'ajouteraient les paramètres NFS, et pourquoi l'état de Technitium ne se trouve pas sur NFS |
| Lab 14 — Cloud Storage | Relisez le bucket qui héberge `/etc/dns`, ajoutez un deuxième bucket et montez-le sans perdre le premier, et chiffrez-les avec CMEK |
| Lab 15 — Redis Cache | Voyez ce que `enable_redis` injecte, et confirmez que Technitium ne le lit jamais |
| Lab 16 — Database Backend | Comprenez la configuration « sans base de données », et pourquoi `database_type` doit rester `NONE` |
| Lab 17 — Backup & Maintenance | Voyez comment la sauvegarde de fichiers copie le bucket de configuration de Technitium, comment fonctionne une restauration, et conservez vous-même une copie de `/etc/dns` |
| Lab 19 — Access & Networking | Relisez la Gateway par laquelle la console est publiée par défaut, son certificat `nip.io` et son test de santé, et ajoutez votre propre domaine |
| Lab 21 — Cloud Armor & CDN | Attachez un WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le taux de requêtes, et voyez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — VPC Service Controls & Audit Logging | Activez l'audit des logs du projet ; lisez un périmètre VPC Service Controls en mode simulation (dry-run) |
