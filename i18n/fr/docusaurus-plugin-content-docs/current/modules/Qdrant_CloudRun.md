---
title: "Qdrant sur Google Cloud Run"
description: "Référence de configuration pour déployer Qdrant sur Google Cloud Run avec le module RAD : variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Qdrant_CloudRun.md @ cd6b5825 sha256:c1c1b33b7b79 -->

# Qdrant sur Google Cloud Run {#qdrant-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Qdrant_CloudRun.png" alt="Qdrant on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Qdrant est une base de données vectorielles haute performance et un moteur de recherche par similarité conçu pour les charges de travail d'IA — pipelines RAG, systèmes de recommandation, recherche sémantique et stockage d'embeddings. Ce module déploie Qdrant sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Qdrant ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, veuillez vous référer au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Coût de Qdrant sur RAD et comparaison {#what-qdrant-costs-on-rad-and-how-that-compares}

**L'exécution de Qdrant dans votre propre projet Google Cloud coûte environ 19,14 $ US par mois en infrastructure, plus des frais de module uniques de 40 crédits RAD** (dimensionné à 1 vCPU / 1 GiB sur une instance Cloud Run "warm" toujours active). RAD prélève les frais de module une seule fois, au moment du déploiement — jamais lors d'une mise à jour (Update) —, et les builds sont inclus dans le prix. L'utilisation de Google Cloud proprement dite est facturée sur votre propre compte de facturation au tarif public de Google. Sur un projet **géré par RAD**, les mêmes ressources sont comptabilisées par heure en crédits au tarif public majoré de la marge de RAD — environ 17 crédits/jour — et les frais de module sont réduits de 10 %, soit 36 crédits. Consultez la section « Mettre en pause gratuitement » ci-dessous pour savoir comment arrêter un déploiement Qdrant géré par RAD sans aucun coût d'exécution, jusqu'à ce que vous en ayez à nouveau besoin (ou consultez le [guide GKE](Qdrant_GKE.md) si vous avez besoin de Kubernetes).

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| Élément | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 40 crédits (une seule fois) | 36 crédits (une seule fois) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | ~19,14 $/mois, facturé à votre propre compte de facturation au prix catalogue de Google | ~17 crédits/jour, mesurés à l'heure au prix catalogue + marge de RAD |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 1 GiB (chaud) | 13,14 |
| Cloud NAT et réseau | 5 |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 |
| **Total** | **19,14 $** |

### Comment cela se compare {#how-it-compares}

- Nous n'avons pas pu vérifier de prix SaaS commercial actuel et directement comparable pour ce projet open-source exact, la comparaison honnête est donc un serveur nu autogéré : Hetzner CPX22 (2 vCPU/4 Go, ~24 $/mois), un Droplet DigitalOcean 2 vCPU/4 Go (~24 $/mois) ou une instance GCP Compute Engine e2-standard-2 (2 vCPU/8 Go, ~49 $/mois). L'empreinte de cette application (1 vCPU ou moins, 1 GiB ou moins) est inférieure à n'importe laquelle de ces catégories, de sorte qu'une machine nue autogéré de taille équivalente coûterait moins cher que les chiffres ci-dessus — mais vous auriez toujours à votre charge chaque correctif, sauvegarde et mise à jour de sécurité.
- RAD ne prétend **pas** battre un VPS nu sur le prix affiché — ce n'est généralement pas le cas. Ce que RAD ajoute pour le même montant ou un montant similaire est une base de données gérée, des identifiants stockés dans Secret Manager, la surveillance et la mise à jour en un clic, dont aucun n'est offert gratuitement par un VPS nu.
- Sur un VPS nu, c'est vous qui appliquez les correctifs de sécurité du système d'exploitation/de la base de données, effectuez et testez les sauvegardes, et renouvelez les certificats ; Cloud SQL géré, Secret Manager et la surveillance de RAD gèrent les trois pour vous.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'option phare sur un projet **géré par RAD**, et elle est gratuite pendant la pause. La suppression
d'un projet géré par RAD commence par délier sa facturation, puis demande à Google de supprimer le projet lui-même —
la suppression logicielle récupérable de 30 jours de Google. Contrairement à la suppression d'un seul module, cela ne démantèle
pas la base de données, une VM ou la ressource de calcul une par une : l'ensemble du projet s'arrête simplement,
et comme la facturation est déjà déliée, rien n'est facturé pendant qu'il attend.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration — dans les 30 jours, et uniquement par le propriétaire du projet — demande à Google de récupérer le
projet et de rattacher son compte de facturation, puis vous demande d'exécuter la mise à jour sur chaque déploiement pour
confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les
mêmes ressources déjà présentes : c'est une vérification, pas une reconstruction, et une mise à jour ne facture jamais
les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit. Ce qu'il faut : vous devez être propriétaire du projet (pas seulement avoir
RAD qui gère sa facturation), vous devez le restaurer vous-même dans les 30 jours — après cela, Google
le supprime définitivement — et la restauration est admise comme la création d'un nouveau projet, donc votre solde de crédits
achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier sandbox que la plupart des utilisations d'étude et de démo conviennent). Google indique que la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.

**Une véritable lacune :** les sauvegardes nocturnes sont écrites dans un compartiment (bucket) à l'intérieur du projet, et ce compartiment conserve les objets supprimés pendant seulement 7 jours (suppression douce Cloud Storage, telle que configurée par le module), ne comptez donc pas sur le compartiment de sauvegarde une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé ce déploiement et souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un compartiment hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'autre levier, pour un **propre projet** (ou un projet géré par RAD dont la fenêtre de restauration de 30 jours est expirée), consiste à supprimer complètement Qdrant et à le redéployer plus tard. Un redéploiement entraîne à nouveau des frais de module (les builds sont inclus) — **40 crédits** au total pour ce module.

La suppression ne fait économiser de l'argent qu'une fois que Qdrant serait resté inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution — pour ce module, cela représente environ 7 jours d'inactivité ou plus, sur la base de son coût d'exécution de 19,14 $ US/mois mentionné ci-dessus. La majeure partie de ce coût d'exécution provient généralement de la base de données et de toute machine virtuelle de fichiers/cache partagée, et celles-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise. Par conséquent, supprimer cette application seule ne fait économiser que sa propre part de calcul si d'autres éléments partagent le projet.

**Conservez d'abord les données :** les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par
  carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les propres frais de RAD et les estimations de crédits quotidiens ; [Resource Manager : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration.

## 1. Vue d'ensemble {#1-overview}

Qdrant s'exécute en tant que service Cloud Run v2 (Gen2) avec un bucket Cloud Storage monté via GCS FUSE pour le stockage persistant des collections. Le déploiement assemble un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Service Qdrant, 1 vCPU / 1 GiB par défaut, `min_instance_count = 1` |
| Stockage persistant | Cloud Storage via GCS FUSE | Bucket `<prefix>-storage` monté sur `/qdrant/storage` via Gen2 GCS FUSE CSI |
| Secrets | Secret Manager | Clé API facultative (`QDRANT__SERVICE__API_KEY`) |
| Trafic entrant (Ingress) | URL Cloud Run / Cloud Load Balancing | `internal` par défaut (VPC uniquement) ; équilibreur de charge HTTPS optionnel avec Cloud Armor |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de base de données SQL, pas de Redis.** Qdrant gère son propre stockage intégré. Aucune instance Cloud SQL ni dépendance Redis n'est créée.
- **Instance unique par défaut.** `max_instance_count = 1` est fortement recommandé. Qdrant est un magasin à écriture unique : plusieurs instances écrivant sur le même point de montage GCS FUSE corrompraient les collections.
- **Un seul conteneur utilise les données à la fois.** Lors d'une mise à jour, Cloud Run démarre la nouvelle version alors
  que l'ancienne s'exécute encore, et toutes deux écriraient les mêmes fichiers dans le bucket. Un petit conteneur supplémentaire
  (`rad-one-owner`) évite cela : le nouveau conteneur attend que l'ancien se soit arrêté, de sorte que le site
  n'est pas accessible pendant un bref instant lors d'une mise à jour (environ 30 à 90 secondes mesurées). Au plus un
  conteneur s'exécute, également avec un `max_instance_count` plus élevé. La **première** mise à jour d'un site antérieur à
  cette modification prend plus de temps (environ 5 minutes mesurées). Ne définissez pas manuellement la mise à l'échelle à plus d'un
  conteneur et ne répartissez pas les visiteurs entre deux versions ; consultez le guide App_CloudRun.
- **Trafic entrant interne par défaut.** `ingress_settings = "internal"` restreint l'accès au VPC. Le passage à `"all"` (Internet public) nécessite `enable_api_key = true` — une validation au moment du plan bloque la combinaison d'un trafic entrant public sans clé API.
- **L'environnement d'exécution Gen2 est requis** pour les montages GCS FUSE. Le module utilise par défaut `execution_environment = "gen2"`.
- **Deux points de terminaison de santé distincts.** Le démarrage utilise `/readyz` ; la vivacité utilise `/livez`. Ne pointez jamais la sonde de vivacité sur `/readyz` — Qdrant s'auto-déclare temporairement non prêt lors du chargement de grandes collections, ce qui provoque des redémarrages de conteneurs intempestifs.
- **gRPC nécessite le protocole `h2c`.** Cloud Run n'expose pas le port 6334. Utilisez `container_protocol = "h2c"` et un client gRPC sur le port principal si gRPC est nécessaire.
- **Redis est déclaré mais inerte.** `enable_redis` prend par défaut la valeur `true` au niveau des variables (la valeur par défaut du socle `App_CloudRun`), mais la variable `main.tf` de `Qdrant_CloudRun` force en dur `enable_redis = false` lors de l'appel à `App_CloudRun`, indépendamment de la valeur de la variable — `redis_host`, `redis_port` et `redis_auth` n'ont aucun effet. Qdrant n'a aucune dépendance de mise en cache.
- **Le build du conteneur est figé par `Qdrant_Common`.** `container_image`, `container_image_source`, `container_build_config` et `container_resources` ne sont déclarés que pour le respect des conventions du socle — `Qdrant_Common` définit en interne l'image réelle (`qdrant/qdrant`), la source du build (`custom`, via un Dockerfile enveloppe léger) et le dimensionnement des ressources, et ignore ces quatre variables.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — Le service Qdrant {#a-cloud-run--the-qdrant-service}

Qdrant s'exécute en tant que service Cloud Run v2. Chaque déploiement crée une révision immuable. Le service s'adapte entre le nombre minimal et maximal d'instances en fonction de la concurrence des requêtes.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud Storage — Stockage persistant de Qdrant {#b-cloud-storage--qdrant-persistent-storage}

Qdrant conserve son journal WAL, les données de ses collections, ses fichiers d'index HNSW et ses métadonnées à l'emplacement `/qdrant/storage` à l'intérieur du conteneur. Ce chemin s'appuie sur un bucket Cloud Storage (`<prefix>-storage`) monté via GCS FUSE. Le bucket est provisionné automatiquement par le module.

- **Console :** Cloud Storage → Buckets — recherchez le bucket `*-storage`.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/
  gcloud storage ls gs://<storage-bucket>/collections/
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour plus de détails sur GCS FUSE et les options CMEK.

### C. Secret Manager — clé API Qdrant {#c-secret-manager--qdrant-api-key}

Lorsque `enable_api_key = true`, une clé API alphanumérique de 32 caractères est générée
et stockée dans Secret Manager. Elle est injectée en tant que `QDRANT__SERVICE__API_KEY` à
l'exécution, exigeant que tous les appelants REST et gRPC passent `api-key: <key>` dans les en-têtes de requête.

- **Console :** Sécurité → Secret Manager — recherchez un secret nommé
  `<resource-prefix>-api-key`.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<api-key-secret> --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### D. Réseau et ingress {#d-networking--ingress}

Par défaut, le service n'est accessible que depuis l'intérieur du VPC (`ingress_settings =
"internal"`). Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, de Cloud CDN et de Cloud Armor peut être superposé lorsque le service doit être accessible depuis l'extérieur du VPC.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

Les journaux des conteneurs sont acheminés vers Cloud Logging ; les métriques Cloud Run sont acheminées vers Cloud Monitoring. Des tests de disponibilité (uptime checks) optionnels (visant `/readyz`) et des politiques d'alerte sont disponibles.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" \
    --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Qdrant {#3-qdrant-application-behaviour}

> **La dernière minute peut manquer après un crash.** La base de données en direct, avec ses collections, réside dans un bucket Cloud Storage, et le bucket reçoit les modifications un peu plus tard que l'écriture par l'application. Mesuré sur PocketBase : une copie du bucket avait 53 secondes de retard et 7 enregistrements sur 115 manquaient après une restauration à partir de celui-ci. Cela n'a pas été mesuré sur cette application, qui stocke ses données de la même manière. Il en va de même pour chaque sauvegarde nocturne, qui copie le bucket. Pour des travaux que vous ne pouvez pas répéter, utilisez [Qdrant_GKE](Qdrant_GKE.md), qui conserve par défaut la base de données sur son propre disque.

- **Aucun amorçage de base de données.** Qdrant gère son propre moteur de stockage intégré. Aucun job d'initialisation n'est injecté par défaut. Le service démarre immédiatement après que le conteneur est prêt.
- **Chargement des collections au démarrage.** Qdrant charge en mémoire toutes les collections depuis GCS FUSE pendant le démarrage. Pour les instances comportant de grandes collections, le démarrage peut prendre des dizaines de secondes. La sonde de démarrage (`/readyz`) attend que cela soit terminé avant que le trafic ne soit envoyé à l'instance.
- **Endpoints de vivacité et de disponibilité distincts.** `/readyz` renvoie 503 pendant le chargement des collections ; `/livez` renvoie toujours 200 tant que le processus est vivant. La sonde de vivacité utilise `/livez` pour éviter les redémarrages intempestifs du conteneur pendant le chargement des collections. Ne remplacez pas la sonde de vivacité par `/readyz`.
- **Contrainte d'écriture unique.** Plusieurs instances Cloud Run ne peuvent pas partager en toute sécurité le même chemin de stockage GCS FUSE. Conservez `max_instance_count = 1`. Passez à l'échelle verticale (augmentez le CPU et la mémoire) pour un débit plus élevé.
- **gRPC sur HTTP/2.** Cloud Run n'expose pas de second port pour gRPC. Utilisez `container_protocol = "h2c"` conjointement avec un client gRPC qui se connecte via HTTP/2 sur le port 6333 si gRPC est nécessaire.
- **Tâches planifiées.** Utilisez `cron_jobs` pour planifier des instantanés périodiques de collections Qdrant via l'API REST ou pour des routines de maintenance personnalisées, exécutées en tant que Cloud Run Jobs.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Qdrant sont répertoriés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `qdrant` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Qdrant Vector Database` | Nom convivial affiché dans la console. |
| `description` | _(set)_ | Description du service Cloud Run affichée dans l'interface utilisateur de la plateforme. |
| `application_description` | _(set)_ | Champ de description alternatif mis en miroir par le socle ; alimente la même description de service Cloud Run. |
| `application_version` | `latest` | Tag de version de l'image Qdrant ; épingler à un tag semver pour la production (par exemple `v1.9.0`). |
| `enable_api_key` | `false` | Génère une clé API aléatoire dans Secret Manager ; requis avant de configurer `ingress_settings = "all"`. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par instance. Augmentez à `2000m`–`4000m` pour les builds d'index de production et les requêtes concurrentes. |
| `memory_limit` | `1Gi` | Mémoire par instance. Qdrant charge les index HNSW en RAM — la taille doit être dimensionnée en fonction des dimensions des collections et du nombre de vecteurs. |
| `min_instance_count` | `1` | Instances minimales. Maintenez ≥ 1 pour éviter les démarrages à froid lors du chargement des index HNSW. |
| `max_instance_count` | `1` | Instances maximales. Maintenez à 1 — Qdrant est un stockage à écriture unique. |
| `container_port` | `6333` | Port de l'API REST de Qdrant. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages GCS FUSE. |
| `timeout_seconds` | `300` | Durée maximale des requêtes (0–3600 s). Augmentez cette valeur pour les gros upserts par lots ou les opérations d'instantané. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Qdrant dans Artifact Registry pour éviter les limites de débit de Docker Hub. |
| `container_protocol` | `http1` | Utilisez `h2c` pour activer HTTP/2 pour les clients gRPC se connectant via le port 6333. |
| `traffic_split` | `[]` | Attribution du trafic entre les révisions pour les déploiements canary ou blue-green. |
| `max_revisions_to_retain` | `7` | Nombre maximal de révisions Cloud Run à conserver. Non référencé — aucun effet sur le déploiement dans ce module d'application. |
| `enable_cloudsql_volume` | `false` | Injecte un sidecar Cloud SQL Auth Proxy. Non applicable — Qdrant n'a pas de base de données SQL ; laissez `false`. |
| `cloudsql_volume_mount_path` | `/cloudsql` | Non applicable — Qdrant n'a pas de base de données Cloud SQL. |
| `service_annotations` / `service_labels` | `{}` | Annotations / labels personnalisés du service Cloud Run. |
| `container_image_source` / `container_image` / `container_build_config` / `container_resources` | `custom` / `""` / _(set)_ / _(set)_ | Déclaré uniquement pour la mise en miroir des conventions du socle. `Qdrant_Common` fixe l'image réelle, la source du build et la forme des ressources ; ces quatre éléments n'ont aucun effet. |

### Groupe 5 — Contrôle d'accès et d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `internal` | `internal` (VPC uniquement, recommandé), `all` (nécessite `enable_api_key = true`), ou `internal-and-cloud-load-balancing`. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Comment le trafic sortant est acheminé via le connecteur VPC. |
| `enable_iap` | `false` | Exiger la connexion Google via Identity-Aware Proxy. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets. Utilisez les clés `QDRANT__…` pour remplacer la configuration de Qdrant. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Période de rappel de rotation de Secret Manager (30 jours par défaut). |
| `prereq_subnet_cidr_override` | `""` | Remplacement pour le CIDR du sous-réseau principal VPC intégré. À définir uniquement lors d'un nouvel apply d'un déploiement existant pour éviter le remplacement de ressources. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_uri` / `backup_format` | options de restauration | Restauration lors du déploiement, uniquement dans un **nouveau** site : le job `SERVICE-files-import` recopie le bucket de stockage depuis `files/storage/` du bucket de sauvegardes, et ce uniquement dans un bucket qui ne contient aucun fichier (sur un site en cours d'exécution, il s'arrête avec une erreur et ne modifie rien). Il n'y a pas d'archive, le paramètre du fichier de sauvegarde peut donc rester à sa valeur par défaut ; copiez d'abord le dossier `files/` de l'ancien site dans le nouveau bucket de sauvegardes. Voir *A site that has only buckets* dans [App_CloudRun](App_CloudRun.md). *Lu à partir du code ; non exécuté en direct.* Le stockage a été copié fichier par fichier pendant que Qdrant s'exécutait et n'est pas vérifié : comme après une coupure de courant. |
| `backup_file` | `backup.sql` | Nom de fichier de la sauvegarde à importer ; utilisé uniquement lorsque `enable_backup_import = true`. Répertorié dans la plateforme sous Group 13 (Jobs). |
| `additional_services` | `[]` | Services Cloud Run supplémentaires déployés aux côtés de Qdrant (par exemple, un worker sidecar ou un proxy). Non utilisé par défaut. |
| `additional_containers` | `[]` | Conteneurs sidecar au sein du pod partageant le même service Cloud Run et localhost. Non utilisé par défaut — Qdrant n'a pas de processus compagnon. |

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard Cloud Build / Cloud Deploy pour App_CloudRun — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `github_app_installation_id`,
`cicd_trigger_config`, `enable_cloud_deploy`, `cloud_deploy_stages`,
`enable_binary_authorization`, `binauthz_evaluation_mode` (non référencé —
sa modification n'a aucun effet sur ce module d'application).

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — NFS et SQL personnalisé {#group-9--nfs--custom-sql}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Qdrant utilise GCS pour le stockage — n'activez NFS que pour les jobs d'initialisation personnalisés qui nécessitent un système de fichiers partagé. Nécessite Gen2. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |
| `nfs_instance_name` | `""` | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour la découverte automatique. |
| `nfs_instance_base_name` | `app-nfs` | Nom de base pour une VM GCE NFS intégrée (inline). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `nfs_volume_name` | `nfs-data-volume` | Nom du volume Cloud Run pour le montage NFS. À surcharger pour un deuxième partage NFS. |
| `enable_custom_sql_scripts` | `false` | Non applicable — Qdrant n'a pas de base de données SQL. |
| `custom_sql_scripts_bucket` / `custom_sql_scripts_path` / `custom_sql_scripts_use_root` | `""` / `""` / `false` | Non applicable — accepté uniquement pour des raisons de compatibilité avec le module socle. |

### Groupe 10 — Équilibreur de charge, CDN et rétention d'images {#group-10--load-balancer-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner un équilibreur de charge HTTPS global + WAF Cloud Armor. |
| `admin_ip_ranges` | `[]` | CIDR exemptés des règles WAF. |
| `application_domains` | `[]` | Noms de domaine personnalisés pour l'équilibreur de charge HTTPS (SSL géré par Google). |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'équilibreur de charge HTTPS. |
| `max_images_to_retain` | `7` | Nombre maximal d'images de conteneurs récentes à conserver dans Artifact Registry. |
| `delete_untagged_images` | `true` | Supprime automatiquement les images sans tag d'Artifact Registry. |
| `image_retention_days` | `30` | Nombre de jours après lesquels les images peuvent être supprimées. Définissez sur `0` pour désactiver. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionne le bucket de stockage GCS. |
| `storage_buckets` / `gcs_volumes` | `[]` | Buckets supplémentaires / montages GCS FUSE. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `enable_redis` | `true` (valeur par défaut) | **Inerte.** `main.tf` code en dur `enable_redis = false` lors de l'appel `App_CloudRun`, quelle que soit cette valeur — Qdrant n'a pas de dépendance de mise en cache. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | **Inerte** — jamais transmis, puisque Redis est désactivé en dur. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

Non applicable — Qdrant n'a pas de base de données SQL. `database_type` est transmis à
`App_CloudRun`, mais sa valeur par défaut (`NONE`) est la seule prise en charge ; la
modifier ne fournirait pas à Qdrant une connexion de base de données fonctionnelle, car
`Qdrant_Common` n'intègre jamais les identifiants de base de données dans le conteneur. Les éléments suivants sont
acceptés uniquement pour des raisons de compatibilité avec le module socle et n'ont aucun effet : `sql_instance_name`,
`sql_instance_base_name`, `database_password_length`, `application_database_name`,
`application_database_user`, `db_password_env_var_name`,
`enable_postgres_extensions`, `postgres_extensions`, `enable_mysql_plugins`,
`mysql_plugins`, `enable_auto_password_rotation`, `rotation_propagation_delay_sec`,
`db_host_env_var_name`, `db_user_env_var_name`, `db_name_env_var_name`,
`db_port_env_var_name`, `service_url_env_var_name`.

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Qdrant ne nécessite pas de job d'initialisation par défaut ; ne fournissez que des tâches de chargement de données ou de migration personnalisées. |
| `cron_jobs` | `[]` | Jobs Cloud Run récurrents pour les snapshots de collection périodiques ou la maintenance. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | `/readyz`, délai de 15s | Sonde HTTP — Qdrant signale qu'il est prêt une fois toutes les collections chargées. |
| `liveness_probe` | `/livez`, délai de 30s | Sonde HTTP — point de terminaison de vivacité dédié non affecté par l'état de chargement de la collection. |
| `startup_probe_config` | `enabled=true, path=/readyz` | Autre interface de sonde de démarrage au niveau du socle. |
| `health_check_config` | `enabled=true, path=/livez` | Autre interface de sonde de vivacité au niveau du socle. |
| `uptime_check_config` | désactivé, `/readyz` | Test de disponibilité Cloud Monitoring. |
| `alert_policies` | `[]` | Politiques d'alerte métrique. |

### Group 15 — Advanced Networking {#group-15--advanced-networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `network_name` | `""` | Nom du réseau VPC à utiliser. Laissez vide pour découvrir automatiquement un unique réseau géré par Services_GCP ; requis uniquement lorsqu'il y en a plusieurs dans le projet. |

### Groupe 23 — VPC Service Controls et journalisation d'audit {#group-23--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

### Group 0 — Module Metadata (advanced/internal) {#group-0--module-metadata-advancedinternal}

Au-delà des métadonnées destinées à la plateforme (`module_description`, `module_documentation`,
`module_dependency`, `module_services`, `credit_cost`, `require_credit_purchases`,
`enable_purge`, `public_access`, `shared_users`, `technical_support_users`,
`resource_creator_identity`, `impersonation_service_account`,
`require_services_gcp_module`), trois variables contrôlent le provisionnement
interne de la plateforme et ne sont généralement pas définies manuellement : `requires_services` (indique à la
plateforme quelles ressources `Services_GCP` provisionner automatiquement pour ce module —
utilise par défaut le chemin de la VM de calcul NFS/Redis gratuite, et non Memorystore/Filestore managé),
`job_execution_wait_timeout` (`900`s — durée pendant laquelle le déploiement attend un
job d'initialisation avant d'abandonner), et `module_writable_secret_ids` (`{}` —
droits d'écriture Secret Manager pour les hooks post-installation ; inutilisé par Qdrant).

---

## 5. Sorties {#5-outputs}

Retourné lors d'un déploiement réussi — le moyen le plus rapide de localiser et
d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `qdrant_url` | URL VPC interne pour l'API REST Qdrant (port 6333). Accessible uniquement depuis le même VPC lorsque `ingress_settings = "internal"`. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration personnalisés. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_api_key` | `true` (tout déploiement externe) | Critique | Sans clé API, tout appelant pouvant atteindre le service peut lire, modifier ou supprimer toutes les collections. |
| `ingress_settings` | `internal` (par défaut) | Critique | Définir sur `"all"` sans `enable_api_key = true` est bloqué au moment du plan ; cela exposerait Qdrant à l'internet public. |
| `application_name` | défini une seule fois | Critique | Immuable après le premier déploiement ; toute modification recrée le stockage et entraîne la perte de toutes les collections. |
| `max_instance_count` | `1` | Élevé | L'écriture par plusieurs instances sur le même chemin GCS FUSE corrompt les collections — Qdrant est un stockage à écrivain unique. |
| `liveness_probe` path | `/livez` (par défaut) | Élevé | Pointer la vivacité sur `/readyz` provoque des redémarrages intempestifs du conteneur chaque fois qu'une grande collection est chargée depuis GCS. |
| `memory_limit` | ≥ `4Gi` pour la production | Élevé | La valeur par défaut `1Gi` ne prend en charge que les petites collections de test ; les erreurs OOM (out of memory) mettent fin à toutes les requêtes en cours et déclenchent un rechargement complet de l'index depuis GCS. |
| `execution_environment` | `gen2` (par défaut) | Élevé | GCS FUSE nécessite Gen2 ; les déploiements Gen1 avec `enable_nfs = true` échouent au moment du plan. |
| `application_version` | épingler à semver pour la production | Moyen | L'utilisation de `latest` peut entraîner une mise à niveau involontaire du format de stockage qui rend les collections existantes illisibles. |
| `min_instance_count` | `1` | Moyen | La mise à l'échelle à zéro (scale-to-zero) entraîne un rechargement à froid de toutes les collections depuis GCS lors de la requête suivante ; à éviter pour les charges de travail sensibles à la latence. |
| `timeout_seconds` | `300` | Moyen | Les recherches ANN de grande taille, les insertions par lot (batch upserts) ou les opérations de snapshot peuvent dépasser la valeur par défaut — augmentez à `600` ou plus pour les charges de travail lourdes. |
| `enable_iap` / `enable_cloud_armor` | activer pour les déploiements exposés | Élevé | Sans contrôles d'accès, l'API REST Qdrant est accessible par n'importe quel appelant sur le réseau autorisé. |
| `secret_propagation_delay` | `30` | Moyen | Dans les grands projets, la réplication Secret Manager peut dépasser 30 s ; augmentez à `60` pour éviter de lire un secret de clé API vide. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |
| `enable_backup_import` | `false` sauf en cas de restauration dans un nouveau site | Critique | Sur un site en cours d'exécution dont le bucket contient déjà des fichiers, le job d'importation `SERVICE-files-import` s'arrête avec une erreur et la mise à jour échoue ; rien n'est modifié. La restauration ne s'effectue que dans un nouveau site. |
| `enable_redis` / `redis_host` / `redis_port` / `redis_auth` | conserver les valeurs par défaut | Faible | Inerte — `main.tf` désactive Redis en dur, quelles que soient ces valeurs. Les définir n'a aucun effet et ne constitue pas une erreur de configuration. |
| `database_type` / `sql_instance_name` and the other Group 12 database variables | leave at defaults | Faible | Sans effet pour Qdrant — `Qdrant_Common` n'injecte jamais les identifiants de base de données dans le conteneur, modifier ces valeurs ne crée donc pas de connexion valide à la base de données. |
| `container_image` / `container_image_source` / `container_build_config` / `container_resources` | leave at defaults | Faible | Sans effet — `Qdrant_Common` fixe l'image réelle, la source du build et le gabarit de ressources. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, trafic entrant et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à Qdrant, partagée avec la variante GKE, est décrite dans **[Qdrant_Common](Qdrant_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Hands-on lab: Qdrant on Cloud Run](../labs/Qdrant_CloudRun.md) — déployez-le étape par étape, avec les captures d'écran de la console et les commandes à chaque étape.
- [Qdrant on GKE Autopilot](Qdrant_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Qdrant Common — Configuration d'application partagée](Qdrant_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés d'[Elasticsearch on GKE Autopilot](Elasticsearch_GKE.md), [MongoDB on GKE Autopilot](MongoDB_GKE.md), [Meilisearch on GKE Autopilot](Meilisearch_GKE.md) dans la solution **Shared Data Services**.
