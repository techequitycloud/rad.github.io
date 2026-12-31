---
title: "Ntfy sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Ntfy sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Ntfy_GKE.md @ ce7fdd13 sha256:073efda65b8b -->

# Ntfy sur GKE Autopilot — Guide de lab {#ntfy-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Ntfy_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (tâches 1 et 2) environ 30 à 45 minutes, dont une grande partie passée à attendre le build de l'image, le premier déploiement et le certificat de la Gateway ; chaque lab de fonctionnalité prend 5 à 40 minutes ; chaque lab postérieur au socle est facultatif et indépendant.

[ntfy](https://ntfy.sh) est un serveur de notification open source de type publication/abonnement : un script ou un service envoie un message via une requête HTTP `PUT`/`POST` simple vers un *topic*, et les téléphones, navigateurs et autres scripts abonnés à ce topic le reçoivent. Ce module le déploie sur **GKE Autopilot** à partir de la plateforme partagée Services_GCP : une image de wrapper légère construite avec Cloud Build (`FROM binwiederhier/ntfy:<version>`, `latest` épinglé à `v2.39.0`) dont le script de démarrage exécute `ntfy serve` sur le port **80**. ntfy ne nécessite **aucune base de données** (`database_type = "NONE"`) : il conserve son cache de messages dans un fichier SQLite local, `/var/cache/ntfy/cache.db`, situé par défaut sur son propre disque (Lab 7) ou sur le disque partagé (Lab 13). Le module ne crée aucun secret ni bucket d'application, et ntfy démarre **ouvert** : toute personne pouvant accéder à l'URL peut publier et s'abonner tant que vous ne configurez pas le contrôle d'accès propre à ntfy.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les applications clientes de ntfy. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie un socle, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 et 2).** Déployer un socle avec les valeurs par défaut et le vérifier via un cycle aller-retour de publication et d'interrogation. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalité.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après le socle, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun énonce son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration, d'apply, de vérification, d'exploration et de retour arrière. Sur le formulaire de ntfy, certains groupes regroupent des paramètres que d'autres modules séparent (le Groupe 6 contient les variables d'environnement et le backend Kubernetes ; le Groupe 7 le StatefulSet et le calendrier de sauvegarde ; le Groupe 9 le PDB et le SQL personnalisé) ; chaque lab le signale. Les groupes 16 et 17 n'ont aucune action requise car il n'y a pas de base de données ; leurs labs expliquent pourquoi et présentent les protections. Ce module ne comporte ni Groupe 18 ni Groupe 20 sur son formulaire : le SQL personnalisé se trouve dans le Lab 9 et IAP dans le Lab 5.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer ntfy avec les valeurs par défaut, publier un message, le relire et identifier chaque ressource créée | 30–45 min | Socle | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que les opérateurs voient (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le pod ntfy, comprendre pourquoi il doit rester à un seul réplica et apprendre quels paramètres d'exécution ne prennent effet qu'à la création | 30 min | Oui (plus de pods, brièvement) | Aucun |
| [Lab 5](#lab-5--identity-aware-proxy-group-5) | 5 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Petit | **Écran de consentement OAuth + client OAuth** |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Injecter la configuration ntfy et les secrets Secret Manager, structurer le Service Kubernetes et isoler l'espace de noms avec une NetworkPolicy tout en maintenant le service ntfy actif | 35 min | Non | Aucun (vous créez un secret) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Déplacer le cache de messages de ntfy sur un disque persistant dédié par pod avec un StatefulSet et **prouver** la persistance via un cycle publication-redémarrage-interrogation ; déplacer le calendrier de sauvegarde | 35 min | Oui (un disque de 10 Gio) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec une ResourceQuota dimensionnée pour que les mises à jour progressives (rolling updates) fonctionnent toujours | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi un ntfy à réplica unique ne dispose d'aucun PodDisruptionBudget, ce qu'un PDB apporte avec deux pods et pourquoi le SQL personnalisé est refusé | 20 min | Oui (un second pod, brièvement) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Placer le cache de messages de ntfy sur le partage NFS partagé et prouver qu'un message survit au remplacement d'un pod | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire des données et les chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Découvrir exactement quelles variables Redis le module injecterait et pourquoi ntfy ne les utilise pas | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Comprendre la configuration « sans base de données » de ntfy et les gardes au moment du plan qui la maintiennent cohérente | 10 min | Non | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Voir pourquoi la sauvegarde de base de données n'a rien à sauvegarder ici, et comment protéger le cache de messages de ntfy à la place | 15 min | Non | Aucun |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Relire l'équilibreur de charge Gateway API par lequel ntfy est publié par défaut, son certificat `nip.io` et sa sonde de santé, et ajouter votre propre domaine | 40 min | Oui (équilibreur de charge global + IP) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer ntfy depuis la plateforme RAD, publier un message et le relire, et localiser chaque ressource qu'il provisionne dans le cluster et le projet.
- Choisir où réside le cache de messages de ntfy — éphémère, NFS ou un disque par pod — et prouver ce choix avec un cycle publication–redressement–interrogation (publish–restart–poll).
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en relisant la charge de travail, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, le serveur NFS, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Secret Manager et Monitoring. `kubectl` nécessite au moins **Développeur Kubernetes Engine** (Kubernetes Engine Developer).
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="ntfy"               # application_name (Group 3) — change if you chose another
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
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy, secrets)
export WL="deploy/$SERVICE"                # ntfy runs as a Deployment by default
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

> **Un paramètre à modifier pour ce lab : `stateful_pvc_enabled = false`.** Le module conserve les messages sur un disque par défaut.
> Le lab commence sans ce disque, afin que le Lab 7 puisse montrer la différence. Sur un site que vous utilisez, laissez-le activé.

La base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous apportent : un pod ntfy (CPU `1000m` / limites `512Mi`) et exactement un réplica (`min_instance_count = max_instance_count = 1`) ; un **Deployment** (`workload_type =
"Deployment"`) avec la stratégie RollingUpdate, car rien n'est monté ; le cache de messages
`/var/cache/ntfy/cache.db` sur le disque **éphémère** du pod (`enable_nfs = false`, sans PVC) ; pas de base de données, pas de proxy Cloud SQL et pas de Redis ; une Gateway avec une IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io`
(`enable_custom_domain = true`) ; aucun secret ; et un bucket, `gcs-<service>-backups`, que le
socle (foundation) crée toujours. `storage_buckets` est vide, il n'y a donc pas de buckets applicatifs.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Ntfy (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** [Conversational Assistant] si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis construit l'image de wrapper avec Cloud Build, crée l'espace de noms et le bucket de sauvegardes, puis le Deployment et la Gateway. ntfy crée son fichier de cache au premier démarrage ; il n'y a pas de job d'installation. Un premier déploiement prend environ **15 à 30 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique un succès, relancez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,pvc,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à un Deployment `$SERVICE` avec un pod (`1/1` — pas de conteneur secondaire proxy [sidecar]), sans PVC, sans job ni CronJob, et une Gateway `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est activée, le Service ntfy est créé en tant que
   `ClusterIP` même si `service_type` utilise par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP
   (Lab 5) ou Cloud Armor (Lab 21).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP où les ressources sont déployées. (ex. 'mon-projet-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé (Health).** `/v1/health` est le chemin des sondes de démarrage, de vivacité (liveness) et de disponibilité (readiness), ainsi que du contrôle de santé (health check) de la Gateway, qui nécessite un littéral `200` :

   ```bash
   curl -s "${URL}/v1/health"; echo                  # {"healthy":true}
   ```

   > Un certificat géré par Google flambant neuf et une Gateway peuvent prendre **5 à 15 minutes** après la fin du déploiement avant que HTTPS ne réponde, et le certificat jusqu'une heure. Entre-temps, accédez au pod via un transfert de port (port-forward) : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, puis
   > `curl -s http://localhost:8080/v1/health`.

2. **Publication et relecture (Publish and read back).** Il n'y a pas de connexion (sign-in) : le ntfy de base est ouvert. Publiez un message sur un topic de votre choix, puis interrogez le topic pour récupérer les messages en cache :

   ```bash
   export TOPIC="lab-$(date +%s)"                   # topics are public names — pick an unguessable one
   curl -s -d "hello from the lab" "${URL}/${TOPIC}"; echo        # the message as JSON, with an id
   curl -s "${URL}/${TOPIC}/json?poll=1"                          # the same message, from the cache
   ```

   Ouvrez `$URL` dans un navigateur pour accéder à l'application web de ntfy et abonnez-vous au topic pour voir les messages arriver en direct (`curl -s "${URL}/${TOPIC}/json"` les diffuse en flux sur la ligne de commande ; Ctrl-C pour arrêter).

   *`/v1/health` 200 et une publication suivie d'une interrogation du cache ont été enregistrées sur ce module lors de la version de référence (baseline) du 10-09-2026. Cet enregistrement ne contient pas de corps de réponse, les commentaires ci-dessus décrivent donc les réponses documentées de ntfy, et non une sortie capturée.*

3. **Emplacement du cache.** Sur la version de référence, il se trouve sur le propre disque du conteneur :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $NTFY_CACHE_FILE; df -h /var/cache/ntfy'
   # /var/cache/ntfy/cache.db   overlay ... /     (ephemeral)
   ```

   Par conséquent, chaque message mis en cache jusqu'à présent disparaît lorsque le pod est remplacé. Les labs 7 et 13 le rendent durable.

4. **Accès ouvert.** Toute personne qui apprend l'URL et le nom d'un topic peut y lire et y écrire. Avant d'utiliser ce déploiement pour quoi que ce soit de réel, configurez les propres utilisateurs et le contrôle d'accès de ntfy (un fichier d'authentification plus `NTFY_AUTH_DEFAULT_ACCESS`, consultez la documentation de ntfy) sur un stockage durable, ou placez IAP (Lab 5) en amont — ce qui bloque également les applications mobiles qui ne peuvent pas se connecter à Google. *Non testé ici.*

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
| `resource_labels` | `{}` | Yes | Libellés clé-valeur appliqués à toutes les ressources créées par ce module. (par ex., &#123; environment = "dev", team = "platform" }) |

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

Attendu : les deux étiquettes présentes sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `Ntfy - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

*Vérifié le `App_GKE`, Groupe 2 ; non re-exécuté sur ntfy.*

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/v1/health" >/dev/null; done`) pour voir les panneaux de requêtes et de processeur bouger.

#### Points de vigilance {#watch-out-for}

- Les clés/valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé non valide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 5), et non par cette liste.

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
| `application_name` | `"ntfy"` | **No** | Identifiant interne de l'application (par exemple, « ntfy », « ntfy-analytics »). |
| `application_display_name` | `"Ntfy"` | Yes | Nom lisible par l'humain pour l'application (par exemple, « Ntfy », « Ntfy Analytics »). |
| `application_description` | see `variables.tf` | Yes | Brève description de l'objectif de l'application (par exemple, « Ntfy sur GKE »). |
| `application_version` | `"latest"` | Yes | Tag de version appliqué à l'image de conteneur. Utilisez un tag préfixé par « v » (par exemple, « latest », « v2.39.0 »). |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab ntfy"                          # shows up in the dashboard title
application_description  = "ntfy lab deployment"               # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab ntfy"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Vérifié le `App_GKE`, Groupe 3 ; non rejoué sur ntfy.*

#### Pour aller plus loin {#explore-further-1}

- **Incrémentation de version :** définissez `application_version = "v2.39.0"` (les tags ntfy commencent par `v` ; `latest` est épinglé à cette version, l'image est donc la même mais le tag change). *Code uniquement sur ntfy*. Surveillez **Cloud Build → History** pour un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, une image reconstruite sous un tag réutilisé est donc tout de même tirée.

#### Points de vigilance {#watch-out-for-1}

- Une montée de version reconstruit l'image — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- La référence utilise RollingUpdate (rien n'est monté), un déploiement exécute donc brièvement deux pods ntfy ; avec le cache sur le disque éphémère, les messages mis en cache sur l'ancien pod sont perdus avec lui. Avec NFS (Lab 13), la stratégie devient **Recreate**.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Ntfy"
application_description  = "Ntfy push notification server on GKE Autopilot"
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
| `deploy_application` | `true` | **No** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure de support. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Active l'autoscaling vertical des pods (VPA). Recommandé pour les clusters GKE Autopilot afin de réduire les coûts. |
| `container_image_source` | `"custom"` | **No** | Détermine la manière dont l'image de conteneur est sourcée. Utilisez « custom » (par défaut) pour construire une image wrapper via Cloud Build, ou « prebuilt » pour déployer directement l'image Ntfy officielle. |
| `min_instance_count` | `1` | Yes | Nombre minimal de répliques de pods. Définit le champ minReplicas du HPA (par exemple, 1, 2). |
| `max_instance_count` | `1` | Yes | Nombre maximal de réplicas de pods autorisés. Définit le champ maxReplicas du HPA. (ex. : 10, 20) |
| `container_image` | `""` | Yes | URI de l'image déployée sur GKE. (ex. : 'us-docker.pkg.dev/cloudrun/container/hello') |
| `container_port` | `80` | Yes | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. Ntfy utilise le port 80 par défaut. |
| `container_resources` | see `variables.tf` | Yes | Limites de processeur / mémoire pour le conteneur Ntfy. Exemple : &#123; cpu_limit = "1000m", memory_limit = "512Mi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Yes | Durée maximale en secondes pendant laquelle l'équilibreur de charge attend la réponse d'un pod de backend. Plage valide : 0–3600. (ex. : 300) |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' pour HTTP/1.1 ou 'h2c' pour HTTP/2. |
| `container_build_config` | see `variables.tf` | Yes | Configuration de build. Dockerfile / contexte pour les builds personnalisés. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **No** | Met en miroir l'image de conteneur depuis son registre source vers Artifact Registry avant le déploiement. Recommandé pour éviter les limites de débit des registres. |
| `enable_cloudsql_volume` | `false` | Yes | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE pour des connexions sécurisées par socket Unix vers Cloud SQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix du proxy d'authentification Cloud SQL est monté. (p. ex., '/cloudsql') |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |
| `workload_type` | `"Deployment"` | **No** | Type de contrôleur de charge de travail Kubernetes. Utilisez « Deployment » pour les charges de travail sans état (par défaut pour Ntfy). |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
container_resources = {
  cpu_limit    = "2000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "1Gi"
  cpu_request  = "500m"
  mem_request  = "512Mi"        # mem_request — a misspelt key is silently dropped
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le HPA est mis à jour sur place et met à l'échelle le Deployment à 2 pods en une minute ou deux. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA affiche `2/5` et deux pods s'exécutent. Comprenez maintenant pourquoi ntfy ne le devrait pas : publiez quelques messages et interrogez — chaque pod a son **propre** cache SQLite et ses propres abonnés, de sorte qu'une requête traitée par l'autre pod manque des messages, et qu'un abonné en direct connecté à un pod ne voit jamais un message publié par l'intermédiaire de l'autre :

```bash
for i in 1 2 3 4 5 6; do curl -s -o /dev/null -d "m$i" "$URL/$TOPIC"; done
for i in 1 2 3; do curl -s "$URL/$TOPIC/json?poll=1" | grep -c '"m[0-9]"'; done   # the counts differ between polls
```

*Code uniquement — ntfy n'a pas de bus de messages inter-pods ; non mesuré sur ce module.* Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à une valeur qu'il autorise) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

*Vérifié sur `App_GKE`, Groupe 4 ; non rejoué sur ntfy.* *L'enregistrement de test GKE indique que le Groupe 4 a réussi sur Ntfy_GKE.*

#### Pour aller plus loin {#explore-further-2}

- **Démontrer la protection du plan (plan guard) :** définissez `enable_vertical_pod_autoscaling = true` tout en activant `min_instance_count = 2`. La mise à jour échoue au plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'apply réussit, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Image préconstruite :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez-le pour voir le message. Une véritable image préconstruite doit écouter sur `container_port` et répondre au chemin de la sonde, sinon le déploiement n'atteint jamais l'état Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont applicables **uniquement à la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- **Maintenez ntfy à une seule réplique** (`min_instance_count = max_instance_count = 1`). ntfy n'a pas de bus de messages partagé, plus de pods divisent donc les sujets et les abonnés entre eux ; `session_affinity = "ClientIP"` (Lab 6) épingle uniquement un client, il ne fusionne pas les caches des pods.

- `container_resources` définit les limites via la configuration ntfy ; une modification remplace les pods, comme ci-dessus.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 1
timeout_seconds    = 300
container_resources = { cpu_limit = "1000m", memory_limit = "512Mi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

L'HPA redimensionne le déploiement à un seul pod.

---

**`workload_type`** (Groupe 4 sur le formulaire de ntfy) a pour valeur par défaut `"Deployment"`. Elle est définie explicitement, l'activation du disque par pod dans le Lab 7 nécessite donc également `workload_type = "StatefulSet"` — avec `stateful_pvc_enabled = true` seul, le plan échoue en nommant les deux paramètres. Le Lab 7 définit les deux.

---

### Lab 5 — Identity-Aware Proxy (Groupe 5) {#lab-5--identity-aware-proxy-group-5}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est obsolète) ; la Gateway active (elle l'est dans la référence) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes au moment du plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Active Identity-Aware Proxy (IAP) pour exiger une authentification d'identité Google avant que les utilisateurs ne puissent accéder à Ntfy. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Google Groups autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['group:engineering@example.com']) |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth 2.0 pour l'IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Yes | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Yes | E-mail de support affiché sur l'écran de consentement IAP. Recommandé lorsque enable_iap est défini sur true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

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

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion, vous voyez l'application web de ntfy. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé d'IAP. *Les gardes au moment du plan ont été vérifiés sur `App_GKE` (Groupe 20) et la redirection 302 vers la connexion Google sur `Odoo_GKE` (Groupe 20) ; non rejoués sur ntfy.*

#### Pour aller plus loin {#explore-further-3}

- **IAP bloque les clients pour lesquels ntfy existe.** `curl -d … "$URL/$TOPIC"` à partir d'un script et les applications téléphoniques ntfy ne peuvent pas finaliser une connexion Google ; avec IAP activé, elles reçoivent donc la redirection 302 au lieu de distribuer ou de recevoir des messages. IAP convient à un ntfy privé et exclusivement web ; pour les scripts et les téléphones, utilisez plutôt le contrôle d'accès propre à ntfy (Tâche 2). *Code uniquement.*
- Essayez `enable_cdn = true` avec l'IAP activée : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés ensemble.)

#### Points de vigilance {#watch-out-for-3}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée lors du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-3}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl -s "$URL/v1/health"` renvoie de nouveau `{"healthy":true}`. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---


---

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** injecter de la configuration et des secrets Secret Manager dans ntfy, façonner le service Kubernetes et isoler l'espace de noms avec une NetworkPolicy pendant que ntfy dessert toujours des requêtes.

**Vous allez :** ajouter des variables d'environnement en clair et secrètes et observer le mode de transmission de chacune ; voir une valeur en clair d'apparence sensible être déplacée dans un Kubernetes Secret ; activer la segmentation réseau et vérifier que ntfy répond toujours ; ajuster le délai de grâce (grace period) et le délai d'expiration du rollout.
**Durée :** 35 min · **Coût :** nul · **Prérequis / configuration externe :** aucun (vous créez un secret). Multi-Cluster Services nécessite un fleet enregistré et le service mesh nécessite Cloud Service Mesh — tous deux facultatifs et non utilisés ici.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans le pod au moment de l'exécution (runtime). À utiliser pour la configuration non sensible de Ntfy (par ex., &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association du nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Yes | Temps en secondes à attendre après la création d'un secret avant de continuer. Plage valide : 0–300. (par ex., 30) |
| `gke_cluster_name` | `""` | **No** | Nom du cluster GKE Autopilot cible. Laissez vide pour découvrir automatiquement un cluster géré par Services_GCP. |
| `namespace_name` | `""` | **Non** | Espace de noms (namespace) Kubernetes dans lequel la charge de travail Ntfy est déployée. Laissez vide pour un autogénération à partir de application_name et tenant_id. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez-y une sauvegarde. |
| `service_type` | `"LoadBalancer"` | **No** | Type de Service Kubernetes. (ex. : 'ClusterIP', 'NodePort', 'LoadBalancer') |
| `session_affinity` | `"None"` | Yes | Affinité de session du Service Kubernetes. Utilisez 'None' pour un service sans état ou 'ClientIP' pour épingler les requêtes au même pod. |
| `enable_multi_cluster_service` | `false` | Yes | Enregistre le service auprès de GKE Multi Cluster Services pour le routage inter-cluster. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **No** | Injecte des proxys sidecar Anthos Service Mesh (Istio) dans le pod. |
| `termination_grace_period_seconds` | `30` | Yes | Secondes pendant lesquelles Kubernetes attend la fin de l'exécution du pod avant de le supprimer de force (kill). (ex. : 30) |
| `deployment_timeout` | `1800` | Yes | Nombre maximal de secondes à attendre pour que le déploiement GKE atteigne un état sain avant de signaler un échec. (ex. : 600) |
| `network_tags` | `[]` | Oui | Balises réseau GCE appliquées aux nœuds GKE du cluster. Utilisées pour les règles de pare-feu. Non affichées dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les balises de ses machines. |
| `enable_network_segmentation` | `false` | **Non** | Applique des règles Kubernetes NetworkPolicy pour restreindre le trafic de pod à pod au sein de l'espace de noms. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

Sur le formulaire de ntfy, ce groupe associe deux éléments que d'autres modules séparent : les paramètres d'environnement et de secret (les cinq premières lignes) et les paramètres du backend Kubernetes (le reste).

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Épinglez le réplica
à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Puis dans **Update** :

```hcl
environment_variables = {
  NTFY_CACHE_DURATION = "24h"                 # an ntfy setting: keep messages a day (default 12h)
  LAB_SELF_URL        = "$(GKE_SERVICE_URL)"  # sentinel replaced with the service URL
  LAB_API_TOKEN       = "not-really-secret"   # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"             # env name -> Secret Manager secret name
}                                            # single underscores: the sync rejects "__"
secret_propagation_delay         = 45
enable_network_segmentation      = true       # default-deny with explicit allow rules
termination_grace_period_seconds = 60         # let open subscriber streams close
deployment_timeout               = 2400
```

Ne surchargez **pas** `NTFY_LISTEN_HTTP` ni `NTFY_CACHE_FILE` : le port doit correspondre à `container_port`
(80) et aux sondes, et le chemin du cache doit correspondre au volume que vous montez dans le lab 7 ou 13. Vos
valeurs sont fusionnées par-dessus celles du module, elles l'emporteraient donc.

#### Étape 2 — Appliquer {#step-2--apply-3}

**Mise à jour** (avertissement : `enable_network_segmentation` ne résiste pas aux mises à jour). Le secret est ajouté au SecretSync, une NetworkPolicy est créée et le modèle de pod (pod template) change, le pod est donc remplacé
(et, avec le cache sur le disque éphémère, ses messages en cache le sont également). 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
# How each variable is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^(LAB_|NTFY_)"
# NTFY_CACHE_DURATION  24h
# LAB_SELF_URL         https://<a-b-c-d>.nip.io
# LAB_API_KEY          <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN        <PREFIX>-explicit-secrets   (moved out of plain text)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_API_KEY'   # lab-secret-value

# The NetworkPolicy, and ntfy still serving through it
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40
curl -s "$URL/v1/health"; echo                               # {"healthy":true}
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'   # 60
```

Un pod qui est `1/1 Running` constitue en soi une preuve : un élément `secretKeyRef` non résolu empêche un pod de
démarrer. ntfy ignore les variables `LAB_*` ; elles servent uniquement à démontrer la transmission.
*Transmission de secret vérifiée sur `App_GKE` (Groupe 5) ; la
NetworkPolicy sur `Odoo_GKE` (Groupe 6) ; non réexécuté
sur ntfy. L'historique de test GKE indique que le Groupe 6 a réussi sur
Ntfy_GKE, sans plus de détails.*

#### Pour aller plus loin {#explore-further-4}

- Lancez un pod jetable dans un autre espace de noms et tentez de joindre ntfy directement — la requête doit expirer : `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/v1/health`.
- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`) :
  le Secret Kubernetes suit en deux minutes environ, mais le processus en cours d'exécution conserve l'ancienne
  valeur jusqu'à `kubectl rollout restart "$WL" -n "$NS"`.

#### Points de vigilance {#watch-out-for-4}

- Le push web de ntfy et le transfert en amont (upstream forwarding) effectuent des appels HTTPS **sortants** ; la NetworkPolicy autorise
  l'accès sortant HTTPS (egress), ils continuent donc de fonctionner. Vérifiez les règles d'accès sortant avant de vous appuyer sur tout autre
  port sortant.
- `secret_rotation_period` programme uniquement des **notifications** de rotation Secret Manager ; il ne fait
  rien pivoter.
- La description de `deployment_strategy` indique qu'il n'est jamais référencé, mais `main.tf` le transmet au
  socle : `"RollingUpdate"` ou `"Recreate"` prend effet sur le Deployment. Laissez-le
  `null` pour que le module choisisse Recreate lorsqu'un NFS est monté.
- `network_tags` est calculé par le socle mais aucune ressource ne le lit, il ne modifie donc rien.
- `gke_cluster_name` et `namespace_name` ne résistent pas aux mises à jour : les modifier déplace
  l'application. Ne les fixez qu'aux valeurs que vous voyez aujourd'hui (`$CLUSTER`, `$NS`).
- `service_type` n'est pas utilisé lorsque la Gateway est active (le Service est `ClusterIP`) ; il n'a d'importance
  qu'avec `enable_custom_domain = false`.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité
  de plateforme sous-jacente fait échouer l'apply ou ne produit aucun effet utile.

#### Rétablir {#revert-4}

```hcl
environment_variables            = {}
secret_environment_variables     = {}
secret_propagation_delay         = 30
enable_network_segmentation      = false
termination_grace_period_seconds = 30
deployment_timeout               = 1800
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** déplacer le cache de messages de ntfy sur un disque persistant par pod en basculant la charge de travail vers un StatefulSet, prouver qu'un message survit au remplacement d'un pod, et déplacer le planning de sauvegarde qui se trouve dans ce groupe sur le formulaire de ntfy.

**Vous allez :** convertir le Deployment en un StatefulSet doté d'un PVC HDD de 10 Gio sur `/var/cache/ntfy` · publier, supprimer le pod et récupérer le message par interrogation (poll) · trouver le CronJob `files-export` apporté par le disque.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** `TOPIC` de la tâche 2.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour le job automatisé de sauvegarde de base de données. Laissez vide pour désactiver. (par exemple, '0 2 * * *' pour une exécution quotidienne à 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex., 7, 30) |
| `stateful_pvc_enabled` | `true` | **Non** | Active les modèles de PersistentVolumeClaim (PVC templates) dans la spécification du StatefulSet (PVC de type bloc, et non gcsfuse). Ntfy s'exécute sans état (stateless) avec un cache SQLite éphémère par défaut ; définissez sur true (avec stateful_pvc_mount_path = /var/cache/ntfy) uniquement pour conserver l'historique des messages entre les redémarrages. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true. (par exemple, '20Gi') |
| `stateful_pvc_mount_path` | `"/var/cache/ntfy"` | **Non** | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC par pod est monté. Pour Ntfy, il s'agit du répertoire du cache SQLite (correspond à NTFY_CACHE_FILE). (par ex., '/var/cache/ntfy') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. (par exemple, 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) en plus du StatefulSet. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés, mis à jour et supprimés dans le StatefulSet. (par exemple, 'OrderedReady' ou 'Parallel') |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. 'RollingUpdate' ou 'OnDelete'. |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez à 0 pour laisser fsGroup non défini. |

**Ce qui s'applique ici.** `stateful_pvc_mount_path` a déjà pour valeur par défaut `/var/cache/ntfy`, le
répertoire de `NTFY_CACHE_FILE`, le disque atterrit donc exactement là où ntfy écrit. Le
module utilise ensuite lui-même un StatefulSet. `backup_schedule` se trouve
dans ce groupe sur le formulaire de ntfy. ntfy ne disposant d'aucune base de données, il n'y a pas de CronJob d'export de base de données ; avec
le disque de ce lab, le socle crée à la place le CronJob `$SERVICE-files-export` selon ce planning.
Son pod prend un instantané (snapshot) du disque, crée un disque temporaire à partir de celui-ci, et le job
`$SERVICE-files-archive` écrit `backups/backup-<time>.tar.gz` (les fichiers, ainsi qu'une copie vérifiée de
`cache.db`) sur `gcs-$SERVICE-backups` ; ces trois éléments sont supprimés par la suite. Une fois qu'une nouvelle archive est
terminée, le job supprime ses propres archives de plus de `backup_retention_days` et conserve les trois
plus récentes. *Lu dans le code du socle (`App_GKE/files_backup.tf`) ; non exécuté sur ntfy.*
Ne combinez **pas** ce lab avec NFS (Lab 13) : tous deux montent `/var/cache/ntfy`, et deux volumes sur
un même chemin sont rejetés par Kubernetes.

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/var/cache/ntfy" # the default: NTFY_CACHE_FILE's directory
stateful_pvc_storage_class     = "rad-hdd-rwo"        # HDD: keeps the tight SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 0                 # ntfy runs as root in this image (USER root)
backup_retention_days          = 21                # how long the backup job keeps its archives
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Update** (attention : `workload_type`, `stateful_pvc_enabled` et `stateful_headless_service` ne
sont pas sécurisés lors des mises à jour). Le Deployment est **remplacé** par un StatefulSet doté d'un PVC et d'un Service headless ; les messages mis en cache sur l'ancien pod sont perdus lors du basculement. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
export WL="sts/$SERVICE"
kubectl get sts,pvc -n "$NS"                        # sts/$SERVICE 1/1; data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /var/cache/ntfy   # a block device, not overlay
kubectl get cronjobs -n "$NS"                       # $SERVICE-files-export (with the disk of this lab)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Persistence: publish, replace the pod, poll the message back
curl -s -o /dev/null -d "before-restart" "$URL/$TOPIC"
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
curl -s "$URL/$TOPIC/json?poll=1" | grep before-restart          # still there
```

*Le journal de test GKE répertorie le Groupe 7 comme validé sur
Ntfy_GKE, sans autre détail. La conversion en StatefulSet et le cycle écriture–redémarrage–lecture sont vérifiés
sur `App_GKE` (Group 7) ; la publication–redémarrage–scrutation sur
un cache durable a été mesurée sur ce module avec NFS (Lab 13) et avec le disque de ce lab.*

#### Pour aller plus loin {#explore-further-5}

- Les messages expirent du cache après la durée de cache de ntfy (12 heures par défaut) quel que soit le
  stockage ; définissez `NTFY_CACHE_DURATION` (Lab 6) pour les conserver plus longtemps.

#### Points de vigilance {#watch-out-for-5}

- Le paramètre par défaut `stateful_pvc_storage_class` est `standard-rwo` (SSD), ce qui consomme le quota
  régional `SSD_TOTAL_GB` ; le lab le remplace par `rad-hdd-rwo`.
- Modifier ultérieurement `stateful_pvc_storage_class` ou `stateful_pvc_size` n'affecte que les **nouveaux** PVC ;
  le disque existant conserve sa classe et sa taille sans différence dans le plan.
- Une mise à jour de StatefulSet échoue parfois avec le message *"Missing Resource Identity After Update"* (un bogue
  du provider). Le changement a généralement bien pris effet : relancez **Update** sans modification.
- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet.

#### Rétablir {#revert-5}

```hcl
workload_type                  = "Deployment"
stateful_pvc_enabled           = false
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = null
stateful_pod_management_policy = null
stateful_update_strategy       = null
backup_retention_days          = 7
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas
supprimés avec le StatefulSet** — supprimez le disque pour cesser de payer :
`kubectl delete pvc "data-$SERVICE-0" -n "$NS"`.

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner les totaux de processeurs, de mémoire et d'objets que l'espace de noms peut consommer, avec un dimensionnement suffisant pour permettre les déploiements progressifs (rollouts) normaux.

**Vous allez :** créer un objet ResourceQuota avec une marge de sécurité · lire l'utilisation en direct associée · constater que le plan refuse une valeur de mémoire sous forme de nombre entier brut.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée une ResourceQuota Kubernetes dans l'espace de noms de l'application. |
| `quota_cpu_requests` | `""` | Oui | Requêtes CPU totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota. (ex. : '4', '4000m') |
| `quota_cpu_limits` | `""` | Oui | Limites totales de CPU autorisées pour l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota. (par exemple, '8', '8000m') |
| `quota_memory_requests` | `""` | Oui | Requêtes totales de mémoire autorisées pour l'ensemble des pods de l'espace de noms. Doit utiliser des suffixes d'unités binaires (par exemple, '4Gi', '8192Mi'). |
| `quota_memory_limits` | `""` | Oui | Limites totales de mémoire autorisées pour l'ensemble des pods de l'espace de noms. Doit utiliser des suffixes d'unités binaires (par exemple, '8Gi', '16384Mi'). |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.cpu, limits.memory
```

Attendu : `Used` montre le pod ntfy unique bien en deçà de `Hard`. Le formulaire de ntfy ne comporte pas de limites de nombre de pods, de Services ou de PVC.

*Vérifié sur `App_GKE`, Group 8 ; non réexécuté sur ntfy.* *Le journal de test GKE répertorie le Groupe 8 comme validé sur Ntfy_GKE (un `app-quota` avec `requests.cpu` sur 8 utilisé).*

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

> **Objectif :** comprendre pourquoi un ntfy à réplica unique n'a pas de PodDisruptionBudget, ce qu'un PDB et une répartition topologique apportent dès qu'il y a deux pods, et pourquoi les paramètres SQL personnalisés de ce groupe sont refusés.

**Vous allez :** relire l'absence de PDB · exécuter brièvement deux réplicas et voir apparaître le PDB et les contraintes de répartition · soumettre des scripts SQL personnalisés et observer le refus au moment de la planification.
**Temps :** 20 min · **Coût :** un deuxième pod, brièvement · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL. Requis lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. Requis lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |
| `enable_pod_disruption_budget` | `true` | Yes | Crée un PodDisruptionBudget (PDB) Kubernetes qui limite le nombre de pods pouvant être simultanément indisponibles lors de perturbations volontaires. |
| `pdb_min_available` | `"1"` | Yes | Nombre minimal ou pourcentage de pods qui doivent rester disponibles lors de perturbations volontaires (par ex., '1', '50%'). |
| `enable_topology_spread` | `false` | Yes | Ajoute des TopologySpreadConstraints Kubernetes pour répartir uniformément les pods entre les zones de nœuds GKE. |
| `topology_spread_strict` | `false` | Yes | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition topologique. Lorsque défini sur true, les pods sont rejetés si la contrainte de répartition ne peut pas être satisfaite. |

Sur le formulaire de ntfy, ce groupe contient également les quatre paramètres SQL personnalisés (Partie B).

#### Étape 1 — Configurer {#step-1--configure-6}

Avec un seul réplica par défaut, le module **ignore** le PDB, car `pdb_min_available = "1"`
sur un seul pod autoriserait zéro interruption et bloquerait les mises à niveau des nœuds. Pour en voir un, exécutez brièvement deux réplicas (le Lab 4 explique pourquoi ntfy ne doit pas rester dans cet état) :

```hcl
min_instance_count           = 2      # Group 4
max_instance_count           = 2
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
enable_topology_spread       = true
topology_spread_strict       = false
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Le PDB est créé, le modèle de pod intègre les contraintes de répartition (un rollout) et
le HPA passe à 2. ~5–10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
```

*Vérifié sur `App_GKE`, Group 9 ; non réexécuté sur ntfy.*

#### Partie B — Scripts SQL personnalisés {#part-b--custom-sql-scripts}

Des scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application ; ntfy n'en a pas. Soumettez :

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

Le plan échoue : *"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not "NONE")."* Rien n'est modifié ; `custom_sql_scripts_use_root` est lu uniquement par ce job. *Les gardes "pas de base de données" ont été vérifiés sur Homepage_GKE (exécuté de référence le 2026-11-18) ; non réexécuté sur ntfy.*

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque tout drainage et toute mise à niveau de GKE. Prévoyez une marge.
- `pdb_min_available = "50%"` sur un seul réplica arrondit à un pod et n'autorise aucune éviction.

#### Rétablir {#revert-7}

```hcl
min_instance_count        = 1
max_instance_count        = 1
enable_topology_spread    = false
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** configurer les délais des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) ciblant l'hôte par défaut `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité. Ntfy expose /v1/health pour les contrôles de santé. Exemple : &#123; enabled = true, type = "HTTP", path = "/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage. Exemple : &#123; enabled = true, type = "HTTP", path = "/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité. Exemple : &#123; enabled = true, path = "/v1/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

**Quelles variables sont actives.** Sur ntfy, le wrapper associe `startup_probe_config` à la sonde de démarrage et `health_check_config` à la sonde de vivacité (`ntfy.tf`) ; le socle dérive la sonde de disponibilité (readiness) et le contrôle de santé de la Gateway à partir de la sonde de vivacité. Ainsi, les deux champs de ce formulaire prennent effet — contrairement aux modules où ils sont inactifs.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
startup_probe_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/v1/health"
  initial_delay_seconds = 5
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 12      # up to ~100 s for a slow start
}
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/v1/health"   # must return a literal 200
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/"           # a real page, not the probe path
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

**Update**. Le modèle de pod est modifié (déploiement d'un nouveau rollout), un test de disponibilité et une règle d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 5,  timeoutSeconds 4, periodSeconds 8,  failureThreshold 12

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** montre que le test réussit depuis plusieurs régions.

*Vérifié sur `App_GKE`, Group 10 ; non réexécuté sur ntfy.*

#### Pour aller plus loin {#explore-further-7}

- Remplacez `uptime_check_config.path` par `/v1/health` (valeur par défaut du module) et comparez : cela prouve que le serveur répond, tandis que `/` prouve que l'application web est servie.
- Cassez intentionnellement la sonde de vivacité (`path = "/nope"`) : l'application renvoie 404, kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` montre que les redémarrages augmentent. Rétablissez la situation rapidement.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque le point de terminaison possède un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie 3xx ou 204 satisfait kubelet mais fait échouer la vérification de santé de la Gateway (qui nécessite un 200 littéral) dès que vous atteignez le lab 19.

#### Rétablir {#revert-8}

```hcl
startup_probe_config = { enabled = true, path = "/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }
health_check_config  = { enabled = true, path = "/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }
uptime_check_config  = { enabled = false, path = "/v1/health" }
alert_policies       = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'initialisation (ntfy n'en a aucun par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un composant frère `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs d'initialisation. Jobs Kubernetes à exécuter avant le démarrage de l'application. Ntfy initialise son schéma automatiquement au démarrage ; cette liste est utilisée pour le job db-init qui précrée la base de données et l'utilisateur. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors simultanément. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'initialisation s'y achèvent avant la création du Service. |
| `cron_jobs` | `[]` | Yes | Tâches de cluster planifiées (par ex., '0 2 * * *') |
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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'wget -qO- "$NGINX_URL" | head -c 60'
# <!DOCTYPE html>...
```

*Vérifié sur `App_GKE`, Group 11 ; non réexécuté sur ntfy.* L'utilisation propre de ntfy pour un CronJob consisterait en un script publiant sur un sujet selon un calendrier (`curl -d … http://$SERVICE/<topic>` depuis l'intérieur de l'espace de noms).

#### Pour aller plus loin {#explore-further-8}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- ntfy n'a pas de jobs d'initialisation par défaut. La configuration de ntfy transmet les champs de chaque job via une liste fixe, ce qui exclut `needs_db` et `needs_secrets` : les configurer n'a aucun effet ici.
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
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur Cloud Build qui compile et déploie automatiquement l'application lorsque du code est poussé vers le dépôt GitHub configuré. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub (PAT) utilisé pour authentifier Cloud Build auprès du dépôt GitHub. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. Préféré pour les dépôts au niveau de l'organisation. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration avancée pour le déclencheur Cloud Build. Utilisé uniquement lorsque enable_cicd_trigger est à true. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule le pipeline CI/CD vers un pipeline Google Cloud Deploy géré. Nécessite que enable_cicd_trigger soit défini sur true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Étapes Cloud Deploy (Cloud Deploy Stages). Définit le pipeline de promotion. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est déclaré sur ce module mais **n'est pas transmis au socle**, de sorte que le `ALWAYS_ALLOW` par défaut du socle s'applique toujours ici.

#### Étape 2 — Appliquer {#step-2--apply-9}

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

*Vérifié sur `App_GKE`, Groupe 12 ; non rejoué sur ntfy.*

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

> **Objectif :** placer le cache de messages de ntfy sur le partage NFS mutualisé et prouver qu'un message publié avant le remplacement d'un pod y survit.

**Vous allez :** activer NFS sur le chemin par défaut du module `/var/cache/ntfy` · vérifier que le fichier de cache se trouve sur le partage · publier, redémarrer, interroger.
**Durée :** 20 min · **Coût :** nul (serveur NFS mutualisé) · **Prérequis / configuration externe :** `TOPIC` de la tâche 2 ; Lab 7 rétabli (les deux labs montent `/var/cache/ntfy`).

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE. |
| `nfs_mount_path` | `"/var/cache/ntfy"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Par défaut à '/var/cache/ntfy', le répertoire contenant NTFY_CACHE_FILE (cache.db) -- et NON à un '/mnt/nfs' générique. ntfy conserve son historique de messages dans ce fichier SQLite, donc monter le partage ailleurs laisse le cache sur l'overlay éphémère du conteneur et enable_nfs n'a absolument aucun effet : vérifié en suivant les conseils de durabilité du module avec l'ancien défaut, qui montait un partage VIDE sur /mnt/nfs tandis que cache.db restait sur l'overlay. NFS (contrairement à gcsfuse) fournit le verrouillage POSIX dont SQLite a besoin, et les deux variantes fixent min=max=1, ce qui garantit un écrivain unique. Utilisé uniquement lorsque enable_nfs est à true. (par ex., '/var/cache/ntfy') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (inline). L'ID de déploiement est ajouté pour garantir l'unicité. (par ex., 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est recherché ou créé par la plateforme. |

`nfs_mount_path` a pour valeur par défaut `/var/cache/ntfy`, le répertoire de `NTFY_CACHE_FILE`, de sorte que l'activation
de NFS constitue toute la modification. Le partage est le répertoire `/share/<SERVICE>` axé sur l'application sur le
serveur NFS de Services_GCP. NFS fournit à SQLite le verrouillage POSIX dont il a besoin (ce que GCS Fuse ne ferait pas), et
ntfy exécute un écrivain unique (un seul réplica, et la stratégie Recreate que NFS sélectionne).

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_nfs     = true
nfs_mount_path = "/var/cache/ntfy"   # the default — NTFY_CACHE_FILE's directory
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (attention : `enable_nfs` ne prend pas en charge les mises à jour sans risque). Le modèle de pod change et le pod est
recréé ; la stratégie de déploiement devient **Recreate**. Les messages mis en cache sur le disque de l'ancien pod sont
perdus lors du changement. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'df -h /var/cache/ntfy; ls -l /var/cache/ntfy'
# <nfs-ip>:/share/<SERVICE>  nfs4 ...   and cache.db on it

# Persistence across a pod replacement
curl -s -o /dev/null -d "before-restart" "$URL/$TOPIC"
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
curl -s "$URL/$TOPIC/json?poll=1" | grep before-restart          # still there
```

*Mesuré sur Ntfy_GKE dans le compte rendu de test du 2026-09-10 :
avant le correctif de cette session, le point de montage se trouvait sur `/mnt/nfs` (un partage vide) alors que `/var/cache/ntfy` était
`overlay` ; après celui-ci, `/var/cache/ntfy` était le partage NFS, `cache.db` y résidait, et un message
publié avant le remplacement d'un pod y a survécu.*

#### Pour aller plus loin {#explore-further-10}

- Avec `enable_nfs = true`, `NFS_SERVER_IP` est injecté. `REDIS_HOST` reste vide car
  `enable_redis` est `false` ; NFS ne transporte que le cache ici.
- Définissez `nfs_mount_path` sur n'importe quel autre chemin et répétez le test : le partage se monte et reste vide,
  le cache reste sur `overlay`, et le message a disparu après le redémarrage — l'échec que la
  configuration de référence a corrigé. Ne l'essayez pas sur un déploiement dont vous conservez les messages.

#### Points de vigilance {#watch-out-for-11}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et
  vide tandis que les données restent sur le disque éphémère du pod — seul un cycle publication–redémarrage–interrogation
  le prouve.
- Conservez un seul réplica : deux pods ntfy écrivant dans un seul fichier SQLite via NFS dépassent ce que ntfy prend en charge.
- `job_active_deadline_seconds` est déclaré sur ce module mais n'est pas transmis au socle, de sorte que
  le paramètre par défaut du socle s'applique à chaque Job.

#### Rétablir {#revert-11}

```hcl
enable_nfs = false
```

Le pod revient au cache éphémère (et à RollingUpdate). Le répertoire de partage est supprimé lorsque
le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer à l'aide d'une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec versionnage · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Configurations des buckets Cloud Storage. Ntfy ne requiert pas de stockage de fichiers ; conservez la valeur par défaut à moins d'avoir besoin de buckets supplémentaires. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse. Monte des buckets GCS via CSI. |
| `manage_storage_kms_iam` | `false` | **No** | Lorsque cette valeur est à true, crée un trousseau de clés KMS CMEK et accorde au compte de service GCS le rôle de chiffreur/déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, crée une clé KMS Artifact Registry et active le chiffrement au repos des images de conteneurs. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définir à 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Yes | Lorsque cette valeur est à true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP, soit 30. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définissez sur 0 pour désactiver. (par ex., 30) REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : la définition de 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |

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
  # mount_options REPLACES the defaults, so restate them. ntfy runs as root in this
  # image (USER root), so no uid/gid options are needed to write
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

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

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

*Vérifié sur `App_GKE`, Groupe 14 (en tant qu'uid non-root avec des options uid/gid) ; non rejoué sur ntfy.*

#### Pour aller plus loin {#explore-further-11}

- Pour une application qui s'exécute en tant qu'utilisateur non-root, le montage nécessite les options `uid=`/`gid=` (ou un fsGroup sur un StatefulSet) : le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs non-root. ntfy n'en a pas besoin.
- **Ne placez pas le cache de ntfy sur ce bucket.** SQLite a besoin d'un verrouillage de fichiers que GCS Fuse ne peut pas fournir ; utilisez NFS (Lab 13) ou un disque (Lab 7). Un bucket ne convient aux pièces jointes de ntfy que si vous configurez vous-même un répertoire de pièces jointes (`NTFY_ATTACHMENT_CACHE_DIR`, avec `NTFY_BASE_URL`) ; le module ne configure ni l'un ni l'autre. *Non testé.*
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets` ; c'est le seul bucket dont dispose la référence.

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


---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** lire exactement quelles variables Redis le module injecterait, et constater que ntfy ne les utilise pas.

**Vous allez :** activer Redis avec NFS comme hôte et lire les variables injectées · le désactiver à nouveau.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun (ntfy n'utilise pas Redis, ce lab inspecte donc la configuration injectée).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Nécessite un hôte : `redis_host`, ou NFS (vérification au moment du plan). Définissez `false` pour les applications qui n'utilisent pas Redis. |
| `redis_host` | `""` | Oui | Hôte Redis ; vide = l'IP du serveur NFS (Redis est hébergé conjointement sur la VM NFS de Services_GCP). |
| `redis_port` | `"6379"` | Oui | Port ; validé en tant que nombre au moment du plan. |

ntfy ne prend pas en charge Redis : son cache est le fichier SQLite. Le module injecte uniquement les variables d'environnement
`REDIS_*`, qu'aucun élément de ntfy ne lit. `redis_auth` est déclaré sur ce module mais
masqué (Groupe 0) et n'est pas transmis au socle, de sorte que la variante de mot de passe ne peut pas être testée
ici.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_redis = true
enable_nfs   = true          # Group 13 — the default Redis host is the NFS server
redis_port   = "6379"
```

Avec `enable_redis = true`, `enable_nfs = false` et sans `redis_host`, le plan échoue : il n'y aurait
pas d'hôte Redis.

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour**. Le modèle de pod reçoit les variables (et le montage NFS, Lab 13) et le pod est
recréé. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{"\n"}{end}' | grep -E 'REDIS|NFS_SERVER'
# NFS_SERVER_IP  10.x.x.x
# REDIS_HOST     10.x.x.x       (the same address)
# REDIS_PORT     6379
# REDIS_URL      redis://10.x.x.x:6379
```

*Vérifié sur `App_GKE`, Groupe 15 ; non rejoué sur ntfy.*

#### Points de vigilance {#watch-out-for-13}

- Activer Redis pour une application qui ne l'utilise pas ne coûte rien directement mais transforme NFS en
  dépendance ; désactivez-le sur ntfy.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
enable_nfs   = false         # unless you are keeping Lab 13
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** comprendre la configuration « sans base de données » de ntfy et les vérifications qui garantissent sa cohérence.

**Vous allez :** confirmer qu'il n'y a pas de base de données, d'utilisateur ou de proxy Cloud SQL · voir le plan refuser la rotation et le proxy · apprendre quels champs de ce groupe n'ont aucun effet sur ntfy.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **Non** | Moteur de base de données. Ntfy n'a pas de base de données externe (le cache des messages est un SQLite local), cette valeur prend donc par défaut NONE. (par ex., 'NONE') |
| `application_database_name` | `"ntfy"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. (par ex., 'ntfy') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles dérivent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"ntfy"` | Oui | Nom d'utilisateur de l'utilisateur de base de données créé pour l'application. (par ex., 'ntfy') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles dérivent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **No** | Longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Yes | Active l'installation des extensions PostgreSQL listées dans postgres_extensions. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application (par ex. ['uuid-ossp', 'pg_trgm']). |
| `enable_mysql_plugins` | `false` | Oui | Permet l'installation de plugins MySQL. Non applicable à Ntfy (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL. Non applicable à Ntfy (PostgreSQL uniquement). |
| `enable_auto_password_rotation` | `false` | Yes | Active la rotation automatique du mot de passe de l'utilisateur de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Yes | Temps en secondes à attendre après l'écriture d'un nouveau mot de passe de base de données dans Secret Manager avant de redémarrer les pods GKE (par ex. 90). |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** `database_type = "NONE"` est la valeur par défaut de ntfy et doit le rester : ntfy conserve ses messages dans un fichier SQLite qu'il gère lui-même. Avec lui, le socle ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe, aucun sidecar proxy et aucun job de base de données. Par conséquent, `application_database_name`, `application_database_user` et `database_password_length` ne changent rien ; les paires `postgres_extensions` et `mysql_plugins` n'ont aucune base de données sur laquelle agir ; les alias `db_*_env_var_name` n'ont aucune connexion à aliaser ; et `rotation_propagation_delay_sec` est uniquement lu par la rotation.

#### Étape 1 — Configurer {#step-1--configure-13}

Soumettez, un par un, chacun de ces éléments et lisez l'erreur du plan :

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

```hcl
enable_cloudsql_volume = true            # Group 4 field; refused: no instance for the proxy
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Chacun échoue au plan avec un message nommant `database_type` `"NONE"` ; rien ne change.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv | grep -c -E "^DB_(HOST|NAME|USER|PASSWORD)="'   # 0
kubectl get jobs,cronjobs -n "$NS"                                                                       # no db-* jobs
```

*La configuration « sans base de données » sur GKE a été vérifiée sur Homepage_GKE (exécution représentative du 2026-11-18) ; la vérification est incluse dans la validation du socle (`App_GKE/validation.tf`) ; non réexécutée sur ntfy.* *Le groupe 16 a été enregistré comme « N/A (NONE) » pour Ntfy_GKE dans le compte rendu de test GKE.*

#### Points de vigilance {#watch-out-for-14}

- **Ne modifiez pas `database_type`.** Un moteur Cloud SQL créerait une base de données que ntfy ne lit jamais, ajouterait un proxy sidecar et des jobs de base de données, et activerait la rotation et les sauvegardes pour rien.

#### Rétablir {#revert-14}

```hcl
enable_auto_password_rotation = false
enable_cloudsql_volume        = false
```

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** comprendre pourquoi la sauvegarde de base de données du socle n'a rien à sauvegarder sur ntfy, et comment conserver à la place une copie du cache des messages.

**Vous allez :** confirmer l'absence de CronJob d'export · voir le plan refuser un import · copier `cache.db` hors du pod.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de base de données ponctuel lors du déploiement. |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_file` | `"backup.sql"` | Yes | Nom de fichier de la sauvegarde à importer. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde (par ex. 'sql', 'tar', 'gz', 'auto'). |

**Ce qui s'applique ici.** Le CronJob d'export et l'import fonctionnent sur une base de données Cloud SQL ou, pour un site dépourvu de celle-ci, sur son propre disque, le disque partagé ou ses buckets. Avec `database_type = "NONE"`, le socle ne trouve aucune instance et ne crée aucun CronJob `db-export` ou `files-export`, de sorte que `backup_schedule` (Lab 7) ne change rien et que `backup_retention_days` (Lab 7) n'a rien sur quoi agir : il s'agit de la durée après laquelle un job de sauvegarde supprime ses propres archives, et non d'une règle de cycle de vie de bucket. `enable_backup_import = true` est refusé au moment du plan ; `backup_source`, `backup_file` et `backup_format` sont uniquement lus par un import. Tout cela constitue la référence : avec le disque du Lab 7 (ou NFS, Lab 13), le site dispose d'un CronJob `files-export`, et un import correspond à la restauration de son archive dans un **nouveau** site.

#### Étape 1 — Configurer {#step-1--configure-14}

Sur la configuration de référence, soumettez `enable_backup_import = true` et lisez l'erreur de planification :
*"enable_backup_import = true, but this site has no
database, no disk of its own, no shared disk and no bucket of its own: there is nothing to restore
into."* (autrement dit : ce site n'a ni base de données, ni disque propre, ni disque partagé, ni bucket à lui ; il n'y a donc rien vers quoi restaurer la sauvegarde). Rien n'est modifié.

#### Étape 2 — Appliquer {#step-2--apply-14}

Rien à appliquer.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjobs -n "$NS"                                                        # no …-db-export, no …-files-export
gcloud storage ls "gs://gcs-$SERVICE-backups/"                                       # empty
```

*Lu à partir du code du socle (`App_GKE/files_backup.tf`, règle `validation.tf` 6) ; non exécuté sur ntfy.*

**Protection des messages de ntfy.** Le cache de ntfy a vocation à être éphémère par conception (12 heures par défaut) ; la plupart des déploiements ne le sauvegardent pas. Si vous le conservez plus longtemps (Lab 6) sur un stockage durable (Lab 7 ou 13), le CronJob `files-export` l'archive sur `backup_schedule` ; pour en faire une copie vous-même, copiez le fichier SQLite pendant que ntfy est en cours d'exécution :

```bash
POD=$(kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].metadata.name}')
kubectl exec -n "$NS" "$POD" -c "$APP" -- cat /var/cache/ntfy/cache.db > ntfy-cache.db
gcloud storage cp ntfy-cache.db "gs://gcs-$SERVICE-backups/"
```

Une copie effectuée au milieu d'une écriture peut être incohérente ; pour une copie propre, réalisez-la après une période d'inactivité. Si vous configurez des utilisateurs ntfy (un fichier d'authentification), conservez ce fichier sur un stockage durable et copiez-le de la même manière. *Code uniquement.*

#### Points de vigilance {#watch-out-for-15}

- Le bucket des sauvegardes est supprimé avec le déploiement (`force_destroy`), de même que le répertoire NFS. Conservez une copie en dehors du projet si cela est important.

#### Rétablir {#revert-15}

```hcl
enable_backup_import = false
```

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Comprendre l'équilibreur de charge global Gateway API via lequel ntfy est publié par défaut — son certificat `nip.io`, sa sonde de santé et son IP statique — et le déplacer vers votre propre domaine.

**Vous allez :** relire la Gateway déjà créée par la référence · voir sa sonde de santé refléter la sonde de vivacité (liveness) de ntfy · ajouter votre propre domaine · apprendre ce que fait le renommage de l'IP statique.
**Durée :** 40 min (l'émission du certificat représente l'essentiel du temps) · **Coût :** un équilibreur de charge d'application externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_domain` | `true` | **Non** | Provisionne une ressource Ingress Kubernetes pour acheminer le trafic en utilisant les noms d'hôtes spécifiés dans application_domains. |
| `application_domains` | `[]` | **Non** | Noms de domaines personnalisés à associer à l'Ingress de l'application. Utilisé uniquement lorsque enable_custom_domain est défini sur true. (ex. : ['analytics.example.com']) |
| `reserve_static_ip` | `true` | Oui | Provisionne une adresse IP externe statique globale pour l'équilibreur de charge. Recommandé pour les déploiements de production. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laissez vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-15}

La configuration de base a déjà activé la Gateway (`enable_custom_domain = true`, `application_domains = []`, `reserve_static_ip = true`), commencez donc directement par l'étape 3 pour la relire. Pour ajouter votre propre domaine :

```hcl
enable_custom_domain = true
application_domains  = ["ntfy.example.com"]   # your domain
reserve_static_ip    = true
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update**. Un certificat Certificate Manager pour votre domaine est ajouté à la carte de certificats de la Gateway ; l'IP de la Gateway ne change pas. Après l'apply, créez un enregistrement `A` pour le domaine pointant vers l'IP de la Gateway (`$GW_IP`). La Gateway de base se compose d'une IP globale `$SERVICE-gateway-ip`, d'une Gateway `$PREFIX-gateway`, d'un HTTPRoute `$PREFIX-route`, d'un `HealthCheckPolicy`, d'un `GCPBackendPolicy` et d'objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. ntfy déduit les URL de topics dans son application web à partir de l'adresse du navigateur, il dessert donc l'hôte que vous utilisez ; `NTFY_BASE_URL` n'est pas défini par le module (il ne sert que pour les pièces jointes et le push web, que la base ne configure pas).

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours

# The Gateway health check mirrors health_check_config
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /v1/health

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s "https://$HOST/v1/health"; echo        # {"healthy":true}
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL $DOMAIN'   # https://<a-b-c-d>.nip.io <a-b-c-d>.nip.io
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette fenêtre. *Les objets Gateway, les domaines personnalisés et le renommage d'IP statique sont vérifiés sur `App_GKE` (Groupe 19) ; non re-exécuté sur ntfy. L'enregistrement de test GKE note un `000` transitoire pendant que la Gateway attendait une adresse sous le quota d'adresses du projet, tandis que le chemin LoadBalancer simple servait des 200.*

#### Pour aller plus loin {#explore-further-12}

- **Confirmer l'absence de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé comme `ClusterIP`, de sorte que rien n'atteint les pods contournant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne sont pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- Avec la Gateway active, ajoutez `uptime_check_config = { enabled = true, path = "/" }` (Lab 10) : la vérification sonde désormais `https://<a-b-c-d>.nip.io`.
- **Renommage d'IP statique (non sûr pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` ne montre aucune nouvelle balise, NFS est toujours monté).

#### Points de vigilance {#watch-out-for-16}

- Activer ou désactiver la Gateway modifie l'adresse publique : activée, l'IP du LB régional est libérée ; désactivée, une nouvelle IP régionale est réservée. Mettez à jour les enregistrements DNS et les favoris en conséquence.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également l'adresse mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-16}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = []
```

Si vous avez renommé l'IP statique, le fait de revenir en arrière ré-adresse à nouveau la Gateway (nouvelle IP, nouvel hôte `nip.io`, nouveau certificat) — relisez `HOST` et `URL` (Tâche 1, étape 4). Supprimez tout enregistrement DNS que vous avez créé.

---


---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor sur la Gateway déjà présente dans le socle · trouver la politique associée au service backend de la Gateway · voir les sondes d'attaque SQLi/XSS passer de 200 à 403 · activer le CDN hors bande.
**Temps :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR admin. IP autorisées pour l'accès privilégié. (ex. : ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Yes (Oui) | Active Cloud CDN sur le backend de l'Ingress GKE. S'applique uniquement lorsque enable_custom_domain est défini sur true. |

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 5) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Update** (avertissement : `enable_cloud_armor` ne supporte pas les mises à jour). La politique est créée et attachée au backend de la Gateway ; la Gateway et son adresse ne changent pas. ~10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-17}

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

*Vérifié sur `Odoo_GKE`, Groupe 21 ; non re-exécuté sur ntfy.* — XSS/SQLi 403 après ~7 min. ntfy applique également ses propres limites de requêtes par visiteur ; derrière l'équilibreur de charge, il peut considérer chaque client comme le même visiteur sauf si `NTFY_BEHIND_PROXY` est défini, ce que le module ne fait pas. Un test en rafale peut donc obtenir `429` de ntfy lui-même — lisez le corps de la réponse pour le distinguer de `403`/`429` d'Armor. *Non testé.*

#### Pour aller plus loin {#explore-further-13}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/v1/health"; done | sort | uniq -c`) — dès que la règle basée sur le taux se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-17}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor ne protège que la Gateway. Une IP L4 externe restante sur le Service (section *Pour aller plus loin* du Lab 19) n'est pas protégée.
- La mise en cache CDN devant ntfy peut servir une réponse de scrutation (poll) obsolète ou rompre les abonnements en streaming ; laissez le CDN désactivé.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-17}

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

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique les périmètres VPC Service Controls autour des API GCP utilisées par ce module. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement si le champ est vide. (par ex., ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la règle Access Context Manager de VPC-SC. Découvert automatiquement à partir du projet si le champ est vide. |
| `enable_audit_logging` | `false` | **No** | Active Cloud Audit Logs de manière détaillée pour tous les services GCP pris en charge dans le projet. |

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

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # a new pod start generates audit entries, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

*Vérifié sur `App_GKE`, Groupe 22 ; non re-exécuté sur ntfy.*

#### Pour aller plus loin {#explore-further-14}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-18}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) pour chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-18}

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

2. **Scale** — pour ntfy, ne le faites pas : conservez `min_instance_count = max_instance_count = 1`, car chaque pod possède son propre cache et ses abonnés (Lab 4). Sur d'autres modules, vous modifieriez `min_instance_count` / `max_instance_count` et cliqueriez sur **Update** sur la page de détails du déploiement — le module gère la spécification de la charge de travail et le HPA, le dimensionnement est donc un changement de configuration et non un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le apply suivant). Le HPA ne réduit jamais le nombre d'instances en dessous de 1 réplica, donc `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Update the application version** en modifiant `application_version` via **Update** sur la page de détails du déploiement ; l'image wrapper est re-buildée avec Cloud Build et le pod est remplacé. Les tags ntfy commencent par `v` (par exemple `v2.39.0`) ; `latest` est épinglé à `v2.39.0` par le module. Les messages sur un cache éphémère sont perdus lors du remplacement.

4. **Redémarrez les pods** pour prendre en compte les secrets renouvelés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # your own jobs only; ntfy has none
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Check the cache** — taille et emplacement :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $NTFY_CACHE_FILE; ls -l /var/cache/ntfy; df -h /var/cache/ntfy'
   ```

7. **Turn on access control** avant une utilisation réelle : ntfy lit sa base de données d'utilisateurs depuis
   `NTFY_AUTH_FILE` et l'autorisation par défaut depuis `NTFY_AUTH_DEFAULT_ACCESS`
   (`deny-all` pour un serveur privé). Placez le fichier d'authentification sur un stockage persistant (Lab 7 ou 13), ajoutez les
   variables dans le Lab 6, puis créez les utilisateurs à l'intérieur du pod avec `ntfy user add`. *Comportement
   du produit ntfy, non testé ici.*

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # the start script prints Listen and Cache, then ntfy's own log
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="ntfy"` pour l'application uniquement, ou `severity>=ERROR` pour les échecs.

2. **Monitoring** — avec `support_users` défini (Lab 2), ouvrez **Monitoring → Dashboards → Ntfy - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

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
- **Messages disappear after a restart or a deploy:** le cache se trouve sur le disque éphémère du pod —
  la base. Vérifiez `df -h /var/cache/ntfy` à l'intérieur du pod ; utilisez le Lab 7 ou le Lab 13 pour le rendre
  persistant. Les messages expirent également après la durée du cache (12 heures par défaut).
- **A subscriber misses messages, or polls return different results:** plusieurs réplicas sont en
  cours d'exécution (Lab 4). Revenez à un seul.
- **The start log shows `WARN: cache dir … is not writable … falling back to /tmp/ntfy`:** le
  volume monté n'est pas accessible en écriture, le cache est donc allé sur l'`/tmp` éphémère. Vérifiez
  les droits de propriété du volume et les options de montage.
- **Scripts or phones get a 302 to Google:** IAP est activé (Lab 5) ; il bloque les clients autres que les navigateurs.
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

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : la charge de travail et l'espace de noms Kubernetes, le bucket de sauvegardes, les jobs Kubernetes, la passerelle et les adresses IP statiques, la règle Cloud Armor, les objets de surveillance et le répertoire du déploiement sur le partage NFS si vous l'avez activé. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que laissent les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Jobs manuels (`lab-cron-manual`) | Supprimé avec l'espace de noms ; supprimez plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 17 | `ntfy-cache.db` sur votre station de travail | Supprimez-le lorsque vous n'en avez plus besoin |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 5 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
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

### Notes spécifiques à ntfy pour les tâches 3 à 6 {#ntfy-specific-notes-for-tasks-36}

- **Le cache, c'est la donnée.** Chaque message géré par ntfy se trouve dans `/var/cache/ntfy/cache.db`. Sur la base de référence, il est éphémère ; le Lab 7 (disque) ou le Lab 13 (NFS) le rend durable — jamais les deux.
- **ntfy est ouvert par défaut.** Toute personne disposant de l'URL et d'un nom de topic peut publier et s'abonner tant que vous n'avez pas configuré le contrôle d'accès de ntfy (Tâche 3, étape 7).
- **Un seul réplica.** Chaque pod possède son propre cache et ses propres abonnés (Lab 4).
- **Chemin de santé.** `/v1/health` répond à `{"healthy":true}` sans identifiants ; utilisez-le pour les sondes et les tests de disponibilité.
- **Suppression (Tear-down).** La suppression du déploiement supprime l'espace de noms, tout disque basé sur un PVC uniquement si vous le supprimez (Lab 7), le répertoire NFS et le bucket de sauvegardes.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objet et les fonctionnalités du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affiché dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `40` | **No** (Non) | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde des crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Métadonnées uniquement. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Laissez vide pour une découverte automatique. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline). |
| `resource_creator_identity` | voir `variables.tf` | Oui | Compte de service du créateur (Creator SA). Attributions IAM. (ex. : 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour une découverte automatique. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster cible. Non référencé. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | Plage CIDR pour le sous-réseau GKE intégré. Non référencé. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Mode d'application pour la politique Binary Authorization. Non référencé. |
| `explicit_secret_values` | `{}` | Yes | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé. |
| `scripts_dir` | `""` | Yes | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Non référencé. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `prereq_subnet_cidr_override` | `""` | **No** (Non) | Remplacement du sous-réseau VPC intégré. Intégré (inline) uniquement. |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laisser vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification activée, définir cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie pouvant être stockée dans l'état Terraform, restreignez l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement, et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Identité de l'application | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionnez le pod ntfy, comprenez pourquoi il doit rester à un seul réplica, et découvrez quels paramètres d'exécution ne prennent effet qu'à la création |
| Lab 5 — Identity-Aware Proxy | Exiger une connexion Google en amont de l'application avec IAP |
| Lab 6 — GKE Backend & Cluster | Injectez la configuration ntfy et les secrets Secret Manager, formez le service Kubernetes et isolez l'espace de noms avec une NetworkPolicy pendant que ntfy continue de servir |
| Lab 7 — StatefulSet / PVC | Déplacez le cache de messages de ntfy sur un disque persistant par pod avec un StatefulSet et **prouvez** la persistance avec une séquence publier-redémarrer-interroger ; déplacez le calendrier de sauvegarde |
| Lab 8 — Quota de ressources | Plafonnez la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les rolling updates continuent de fonctionner |
| Lab 9 — Reliability | Découvrez pourquoi un ntfy à réplica unique n'obtient pas de PodDisruptionBudget, ce qu'un PDB fait avec deux pods, et pourquoi le SQL personnalisé est refusé |
| Lab 10 — Observabilité | Ajustez les sondes de démarrage, de vivacité et de disponibilité (readiness) (qui pilotent également la sonde de santé de la Gateway), et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Placez le cache de messages de ntfy sur le partage NFS partagé et prouvez qu'un message survit au remplacement d'un pod |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le pod avec GCS Fuse, écrivez-le et chiffrez-le avec CMEK |
| Lab 15 — Redis Cache | Lisez exactement quelles variables Redis le module injecterait et pourquoi ntfy ne les utilise pas |
| Lab 16 — Database Backend | Comprenez la configuration « sans base de données » de ntfy et les vérifications au moment du plan qui garantissent sa cohérence |
| Lab 17 — Backup & Maintenance | Découvrez pourquoi la sauvegarde de la base de données n'a rien à sauvegarder ici, et comment protéger à la place le cache de messages de ntfy |
| Lab 19 — Access & Networking | Révisez l'équilibreur de charge Gateway API par lequel ntfy est publié par défaut, son certificat `nip.io` et sa vérification de santé, et ajoutez votre propre domaine |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
