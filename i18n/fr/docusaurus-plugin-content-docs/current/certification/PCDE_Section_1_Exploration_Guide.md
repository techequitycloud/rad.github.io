---
title: "Préparation PCDE - Section 1 : Conception de solutions de bases de données évolutives"
description: "Préparez-vous à la section 1 de l'examen PCDE (Conception de solutions de bases de données évolutives) grâce aux labs de déploiement RAD pratiques sur Google Cloud."
---

<!-- translated-from: docs/certification/PCDE_Section_1_Exploration_Guide.md @ 2ea88681 sha256:3bfaa1a2b574 -->

# Guide de préparation à la certification PCDE : Section 1 — Concevoir des solutions de bases de données cloud innovantes, évolutives et hautement disponibles (~32 % de l'examen) {#pcde-certification-preparation-guide-section-1--design-innovative-scalable-and-highly-available-cloud-database-solutions-32-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/pcde_section1.png" alt="Guide de préparation à la certification PCDE : Section 1 — Concevoir des solutions de bases de données cloud innovantes, évolutives et hautement disponibles (~32 % de l'examen)" style={{maxWidth: "100%", borderRadius: "8px"}} />

> 📚 **Guide d'examen officiel :** [Certification Professional Cloud Database Engineer](https://cloud.google.com/learn/certification/cloud-database-engineer) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Ce guide couvre la section 1 de l'examen Professional Cloud Database Engineer (PCDE) — la plus importante, représentant environ un tiers des questions. Elle met en œuvre `Services_GCP` (qui provisionne Cloud SQL PostgreSQL/MySQL, Firestore Enterprise et Memorystore Redis — ainsi qu'AlloyDB, mais uniquement dans un projet Google Cloud que vous apportez, jamais sur un projet géré par RAD) avec les modèles de connectivité associés de `App_CloudRun` et `App_GKE`. Avant de commencer, déployez le profil **relational-baseline** depuis le [plan de labs PCDE](PCDE_Certification_Guide.md) ; les sous-sections 1.2 et 1.4 utilisent également les profils **ha-production** et **multi-engine**, ainsi que le profil **alloydb-ai** si vous disposez d'un projet personnel dans lequel le déployer.

---

## 1.1 Analyser les variables pertinentes pour planifier la capacité et l'utilisation de la base de données {#11-analyze-relevant-variables-to-perform-database-capacity-and-usage-planning}

> ⏱ ~45 min · 💰 aucun coût supplémentaire au-delà du profil relational-baseline · ⚙️ Nécessite : déploiement par défaut (`create_postgres = true`)

**Pourquoi l'examen aborde ce sujet** — Les questions sur la capacité évaluent votre aptitude à traduire des métriques de charge de travail (connexions, taille de l'ensemble de travail, IOPS, ratio lecture/écriture) en un palier de machine et une configuration de stockage, ainsi que votre compréhension des conséquences financières : les vCPU et la RAM impactent linéairement le coût de l'instance, le choix entre SSD et HDD arbitre entre IOPS et prix, et un stockage surdimensionné ne peut pas être réduit. Attendez-vous à des scénarios du type « le ratio de succès du cache tampon est faible — faut-il ajouter de la mémoire ou des vCPU ? », où la bonne réponse est la modification ciblée la moins coûteuse.

**Comment RAD l'implémente** — Le dimensionnement est entièrement paramétré dans `Services_GCP` :

| Variable | Valeur par défaut | Ce qu'elle dimensionne |
|---|---|---|
| `postgres_tier` / `mysql_tier` | `db-custom-1-3840` | Machine Cloud SQL : `db-custom-<vCPUs>-<RAM MiB>` — la valeur par défaut est de 1 vCPU / 3,75 Go |
| `postgres_database_flags` | `[{ name = "max_connections", value = "200" }]` | Capacité de connexion, ajustable par charge de travail |
| `alloydb_cpu_count` | `2` (validé : 2, 4, 8, 16, 32, 64) | Taille des nœuds principaux *et* du pool de lecture AlloyDB (projet personnel uniquement) |
| `redis_memory_size_gb` | `1` (validé de 1 à 300) | Capacité de l'ensemble de travail Memorystore |

Le stockage n'est délibérément *pas* une variable : l'instance PostgreSQL est fixée à un disque PD_SSD débutant à 10 Go avec le redimensionnement automatique du disque activé et sans limite supérieure (illimité), de sorte que le disque grossit automatiquement à mesure que les données arrivent — une réponse gérée au problème du « dimensionnement du stockage pour la croissance ». L'édition de l'instance est fixée à Enterprise. La même configuration s'applique à MySQL.

**Essayez par vous-même**
1. Dans votre portail de déploiement, remplacez `postgres_tier` par `db-custom-1-3840` à `db-custom-2-7680` (2 vCPU / 7,5 Go) et appliquez les modifications. Il s'agit d'un `PATCH` sur place qui redémarre l'instance.
2. Observez le changement dans **Console > SQL > cloudsql-\<prefix\>-postgres > Edit > Machine configuration**, puis confirmez depuis la CLI :

   ```bash
   gcloud sql instances describe cloudsql-<prefix>-postgres \
     --format="table(settings.tier, settings.dataDiskType, settings.dataDiskSizeGb, settings.storageAutoResize)"
   ```
3. Vérifiez la limite de connexions configurée par défaut par le flag :

   ```bash
   gcloud sql instances describe cloudsql-<prefix>-postgres \
     --format="value(settings.databaseFlags)"
   ```
4. Vous savez que cela a fonctionné lorsque la sortie de la description indique le nouveau palier et `storageAutoResize: True` avec `PD_SSD`.

**Auto-évaluation**
<details>
<summary>Q1 : Une charge de travail de reporting sur une instance db-custom-1-3840 affiche une utilisation de la mémoire de 95 % et de fréquents accès disque, mais le processeur stagne à 20 %. Quelle modification unique dans ce module résout ce problème de la manière la plus rentable ?</summary>

A : Remplacez `postgres_tier` par une configuration personnalisée dotée de plus de RAM (par exemple `db-custom-2-13312`) plutôt que d'ajouter des vCPU. Les paliers personnalisés de Cloud SQL permettent de dimensionner la mémoire pour agrandir le cache tampon — ce qui transforme les lectures sur disque en accès au cache —, sans payer pour du processeur inutilisé. L'ajout de stockage ou de réplicas ne résoudrait pas un problème d'ensemble de travail trop grand pour tenir dans la RAM.
</details>

<details>
<summary>Q2 : Pourquoi le module active-t-il le redimensionnement automatique du disque au lieu de provisionner un grand disque dès le départ, et quel est le piège irréversible à retenir pour l'examen ?</summary>

A : Le redimensionnement automatique vous permet de payer uniquement pour le stockage réellement utilisé tout en évitant une panne par saturation du disque. Le piège : le stockage augmente tout seul, mais **ne diminue jamais tout seul** — et réduire la taille du disque dans les paramètres est refusé. Google propose désormais une opération distincte de [réduction du stockage](https://docs.cloud.google.com/sql/docs/postgres/shrink-instance-storage-capacity), à lancer à la main et à planifier en prévoyant une interruption. Avant elle, il fallait exporter les données et les importer dans une nouvelle instance, et d'anciennes questions attendent encore cette réponse.
</details>

**Au-delà des modules** — Les modules utilisent toujours `PD_SSD` ; l'examen évalue également les cas où le stockage HDD est acceptable (rarement — archivage/faibles IOPS uniquement) et compare la tarification SSD par Go à la tarification des instances. Ils fixent également l'édition Cloud SQL à `ENTERPRISE` ; étudiez l'édition Enterprise Plus (limites par instance plus élevées, cache de données, maintenance avec interruption quasi nulle) dans la page de documentation sur les « Éditions Cloud SQL ». Exercez-vous à l'estimation avec le simulateur de coût officiel et `gcloud sql tiers list`.

**⚠️ Piège d'examen** — `max_connections` est limité par la mémoire de l'instance : augmenter le flag sans redimensionner le palier génère une pression mémoire par connexion et provoque des redémarrages dus à des erreurs OOM (Out Of Memory). Dimensionnez d'abord la mémoire, puis les connexions (ou utilisez un gestionnaire de connexions — voir la section 1.3).

---

## 1.2 Évaluer les options de haute disponibilité et de reprise après sinistre de la base de données en fonction des exigences {#12-evaluate-database-high-availability-and-disaster-recovery-options-given-the-requirements}

> ⏱ ~60 min · 💰 REGIONAL double approximativement le coût de l'instance ; chaque réplica ajoute un coût équivalent à celui d'une instance · ⚙️ Nécessite : profil ha-production

**Pourquoi l'examen aborde ce sujet** — Les questions sur la haute disponibilité (HA) et la reprise après sinistre (DR) consistent à faire correspondre le *rayon d'impact* toléré par une exigence à la topologie la moins coûteuse capable d'y faire face : zonale (pas de basculement) → régionale / HA (standby synchrone dans une seconde zone, même région) → réplica de lecture inter-région (asynchrone, résiste à la perte d'une région mais nécessite une promotion). Vous devez également savoir ce que chaque option protège ou ne protège pas : la haute disponibilité régionale (REGIONAL HA) protège contre la panne d'une zone, mais pas contre une mauvaise manipulation `DELETE` — c'est le rôle de la récupération à un instant dans le passé (PITR) (voir la section 2.3).

**Comment RAD l'implémente** — Dans `Services_GCP` :

| Variable | Valeur par défaut | Comportement |
|---|---|---|
| `postgres_database_availability_type` | `ZONAL` | Définit `REGIONAL` pour un serveur principal HA avec un standby doté d'un basculement automatique |
| `mysql_database_availability_type` | `ZONAL` | Même choix pour l'instance MySQL |
| `create_postgres_read_replica` / `create_mysql_read_replica` | `false` | Ajoute des réplicas de lecture (type d'instance `READ_REPLICA_INSTANCE`) |
| `postgres_read_replica_count` / `mysql_read_replica_count` | `1` | Distribution (fan-out) des réplicas |
| `availability_regions` | `["us-central1"]` | Liste ≥ 2 régions et les réplicas sont placés dans `availability_regions[1]` — un réplica de DR **inter-région** |

Le placement des réplicas suit la liste des régions : lorsque deux régions ou plus sont configurées, les réplicas sont placés dans la seconde région ; sinon, ils restent dans la région principale. Les réplicas sont toujours ZONALES, et l'adresse IP privée de chaque réplica est publiée dans Secret Manager en tant que `cloudsql-<prefix>-postgres-replica-host` afin que les applications puissent répartir les lectures. Les sauvegardes et la PITR (la machine à remonter le temps de la DR) sont configurées en dur sur le serveur principal — voir la section 2.3.

Les fenêtres de maintenance **sont** configurées sur les instances Cloud SQL : `sql_maintenance_window_day` (de 1 à 7, basé sur le lundi, par défaut `7` = dimanche), `sql_maintenance_window_hour` (de 0 à 23 UTC, par défaut `3`) et `sql_maintenance_update_track` (`"stable"`/`"canary"`/`"week5"`, par défaut `"stable"`) configurent la fenêtre de maintenance sur les serveurs principaux PostgreSQL et MySQL. Memorystore Redis fixe de la même manière la maintenance au dimanche à 02:00 UTC.

**Essayez par vous-même**
1. Appliquez le profil ha-production (`postgres_database_availability_type = "REGIONAL"`, `create_postgres_read_replica = true`, `availability_regions = ["us-central1", "us-east1"]`).
2. Dans **Console > SQL**, le serveur principal indique désormais « Haute disponibilité (régionale) » et un réplica `cloudsql-<prefix>-postgres-replica` apparaît dans us-east1. Vérifiez la topologie :

   ```bash
   gcloud sql instances list \
     --format="table(name, region, gceZone, settings.availabilityType, instanceType)"
   ```
3. Déclenchez un basculement manuel (l'examen s'attend à ce que vous connaissiez cette commande — elle fait basculer le serveur principal vers la zone de standby) :

   ```bash
   gcloud sql instances failover cloudsql-<prefix>-postgres
   ```
4. Vous savez que cela a fonctionné lorsque `gcloud sql instances describe cloudsql-<prefix>-postgres --format="value(gceZone)"` indique une zone différente de celle d'avant le basculement, et que le réplica liste toujours `instanceType: READ_REPLICA_INSTANCE` dans la région secondaire.

**Auto-évaluation**
<details>
<summary>Q1 : Un client exige que la base de données survive à une panne complète de région avec un objectif de point de récupération (RPO) de l'ordre de la minute, mais les lectures/écritures pendant le fonctionnement normal doivent rester dans une seule région pour des raisons de latence. Quels sont les deux paramètres de module qui permettent d'y parvenir, et quelle étape manuelle reste nécessaire en cas de sinistre ?</summary>

A : `postgres_database_availability_type = "REGIONAL"` (HA au niveau de la zone avec basculement automatique) plus `availability_regions = ["primary", "secondary"]` avec `create_postgres_read_replica = true` (réplica inter-région asynchrone, RPO = décalage de réplication, généralement de quelques secondes à quelques minutes). En cas de perte de région, vous devez toujours **promouvoir** le réplica (`gcloud sql instances promote-replica`) et rediriger les applications — le basculement inter-région n'est pas automatique.
</details>

<details>
<summary>Q2 : Pourquoi l'activation de la seule disponibilité REGIONAL est-elle insuffisante pour une exigence de récupération de type « nous avons accidentellement supprimé une table » ?</summary>

A : Le standby HA est une copie synchrone — la `DROP TABLE` y est répliquée instantanément. Les erreurs logiques ou d'opérateur se récupèrent grâce à la récupération à un instant dans le passé (activée dans ce module avec 7 jours de journaux de transactions) ou à des sauvegardes, et non par la haute disponibilité. La haute disponibilité répond aux pannes d'infrastructure ; la PITR répond aux défaillances de données.
</details>

<details>
<summary>Q3 : Où configurer le moment où Cloud SQL applique la maintenance, et que fait ce module à ce sujet ?</summary>

A : Via la fenêtre de maintenance de l'instance (`gcloud sql instances patch <name> --maintenance-window-day=SUN --maintenance-window-hour=2`) et les périodes de refus de maintenance facultatives. Ce module en définit une de manière déclarative — `sql_maintenance_window_day`/`sql_maintenance_window_hour`/`sql_maintenance_update_track` (valeurs par défaut : dimanche, 03:00 UTC, `stable`) sur les deux moteurs. Pour les besoins de l'examen, sachez que les instances HA subissent d'abord une maintenance glissante sur le standby, et qu'il est possible de s'abonner à des notifications de maintenance par instance.
</details>

**Au-delà des modules** — Les périodes de refus de maintenance et les notifications de maintenance ne sont pas configurées ici (la fenêtre elle-même l'est — voir ci-dessus) : entraînez-vous sur `gcloud sql instances patch --deny-maintenance-period-start-date/--deny-maintenance-period-end-date` et consultez la page de documentation « À propos de la maintenance sur les instances Cloud SQL ». Les topologies d'*écriture* véritablement multirégionales (configurations multirégionales Spanner, clusters secondaires AlloyDB avec basculement) sont également hors champ pour ces modules — étudiez les documentations « Configurations d'instances Spanner » et « Réplication inter-région AlloyDB ».

**⚠️ Piège d'examen** — Un réplica de lecture n'est **pas** un standby HA. Le standby REGIONAL est synchrone, invisible (pas de chaîne de connexion) et bascule automatiquement ; un réplica est asynchrone, accessible en lecture et doit être promu manuellement. Les questions qui mentionnent un « basculement automatique » font référence à la disponibilité REGIONAL, jamais aux réplicas.

---

## 1.3 Déterminer comment les applications se connecteront à la base de données {#13-determine-how-applications-will-connect-to-the-database}

> ⏱ ~60 min · 💰 aucun coût supplémentaire · ⚙️ Nécessite : profil relational-baseline (+ éventuellement `enable_cmek = true`, `enable_audit_logging = true` sur Services_GCP)

**Pourquoi l'examen aborde ce sujet** — Les questions sur la connectivité évaluent le choix entre IP privée, IP publique avec réseaux autorisés, et Cloud SQL Auth Proxy/connecteurs ; la manière dont le chiffrement est appliqué en transit (modes SSL) et au repos (géré par Google ou CMEK) ; l'emplacement des identifiants ; et la traçabilité des accès. La combinaison Auth Proxy + IP privée + Secret Manager présentée ici est le modèle de production recommandé par Google.

**Comment RAD l'implémente** — Trois couches :

*Chemin réseau.* La plateforme alloue une plage interne /16 réservée au peering VPC et établit une connexion d'accès aux services privés (PSA) vers le service Service Networking. Chaque base de données s'y connecte ensuite de manière privée : PostgreSQL et MySQL désactivent l'adresse IPv4 publique et se lient au réseau privé du VPC ainsi qu'à la plage allouée ; AlloyDB (projet personnel uniquement) se connecte au même VPC ; Redis utilise le VPC comme réseau autorisé avec `redis_connect_mode` (par défaut `DIRECT_PEERING`). Aucune base de données ne possède d'adresse IP publique.

*Chiffrement en transit.* PostgreSQL impose le mode SSL `ENCRYPTED_ONLY` ; MySQL est assoupli à `ALLOW_UNENCRYPTED_AND_ENCRYPTED` (une différence délibérée entre moteurs qu'il est bon de noter).

*Connexion des applications et identifiants.* Dans `App_CloudRun`, `enable_cloudsql_volume` (par défaut `true`) monte un volume Cloud SQL sur `cloudsql_volume_mount_path` (par défaut `/cloudsql`) — le connecteur Cloud SQL géré de Cloud Run exposant un socket Unix par nom de connexion. Dans `App_GKE`, le même flag injecte un conteneur **sidecar Cloud SQL Auth Proxy** exécuté avec `--private-ip` et le port de la base de données. Les mots de passe sont générés aléatoirement et stockés uniquement dans Secret Manager (par exemple `secret-cloudsql-<prefix>-postgres-root-password`) ; les applications les reçoivent via des références de secrets, jamais en clair. Gestion des clés : `enable_cmek` (par défaut `false`) chiffre les instances à l'aide d'une clé KMS gérée par le client (période de rotation `cmek_key_rotation_period`, par défaut `7776000s`). Audit : `enable_audit_logging` (par défaut `false`) active les journaux d'audit `ADMIN_READ`/`DATA_READ`/`DATA_WRITE` pour tous les services, ce qui inclut l'API Cloud SQL Admin.

**Essayez par vous-même**
1. Confirmez que l'instance ne possède pas d'adresse publique et que le chiffrement SSL est appliqué :

   ```bash
   gcloud sql instances describe cloudsql-<prefix>-postgres \
     --format="yaml(ipAddresses, settings.ipConfiguration.sslMode, settings.ipConfiguration.ipv4Enabled)"
   ```
2. Dans **Console > Cloud Run > \<service\> > Revisions > Volumes**, recherchez le volume `cloudsql` associé au nom de connexion de l'instance. Sur GKE, `kubectl get pod -n <namespace> -o jsonpath='{.items[0].spec.containers[*].name}'` liste le sidecar `cloud-sql-proxy`.
3. Connectez-vous comme le ferait un opérateur — récupérez le mot de passe root dans Secret Manager et utilisez psql via un Cloud SQL Auth Proxy (l'instance disposant d'une IP privée, exécutez cette commande depuis une machine virtuelle ou un poste de travail doté d'un accès VPC, ou depuis un pod GKE) :

   ```bash
   export PGPASSWORD=$(gcloud secrets versions access latest \
     --secret=secret-cloudsql-<prefix>-postgres-root-password)
   ./cloud-sql-proxy --private-ip <project>:<region>:cloudsql-<prefix>-postgres &
   psql -h 127.0.0.1 -U postgres -d postgres -c "SELECT version();"
   ```
4. Vous savez que cela a fonctionné lorsque psql renvoie la chaîne de version de PostgreSQL 17 et que la sortie de la description indique `ipv4Enabled: false` avec `sslMode: ENCRYPTED_ONLY`.

**Auto-évaluation**
<details>
<summary>Q1 : Une application s'exécutant en dehors du VPC (un centre de données partenaire) doit atteindre cette instance Cloud SQL. L'instance dispose uniquement d'une adresse IP privée. Quelles sont les options légitimes ?</summary>

A : Soit étendre la connectivité privée (Cloud VPN / Interconnect vers le VPC, étant donné que les plages en peering PSA sont joignables à travers le VPC grâce à l'exportation de routes personnalisées — ce que cette plateforme active déjà sur le peering), soit exécuter le Cloud SQL Auth Proxy dans un emplacement disposant d'une connectivité au VPC et permettre au partenaire de s'y connecter. Activer une adresse IP publique et des réseaux autorisés est possible mais contredit la posture de sécurité ; l'examen privilégie le maintien d'une IP privée et la correction du chemin réseau.
</details>

<details>
<summary>Q2 : Pourquoi le module GKE déploie-t-il un sidecar Auth Proxy alors que la base de données possède déjà une IP privée qu'elle pourrait joindre directement ?</summary>

A : Le proxy ajoute un protocole TLS vérifié par IAM et basé sur des certificats sans qu'il soit nécessaire de gérer des certificats clients : chaque connexion est autorisée par rapport au compte de service du pod (Workload Identity) et chiffrée de bout en bout, quels que soient les paramètres du pilote. Les connexions directes par IP privée fonctionnent, mais le proxy offre un chiffrement uniforme, une application des règles IAM et une stabilité du nom de connexion en cas de basculement — le modèle recommandé par Google attendu à l'examen.
</details>

**Au-delà des modules** — **Les gestionnaires de connexions de sessions (session poolers) ne sont pas implémentés.** Le *Managed Connection Pooling* intégré de Cloud SQL et le modèle avec PgBouncer intermédiaire sont des sujets d'examen — étudiez « Managed connection pooling » dans la documentation de Cloud SQL, et sachez quand un gestionnaire (des milliers de connexions sans serveur de courte durée) l'emporte sur l'augmentation de `max_connections`. Les *politiques d'audit* d'accès aux données par service plus restrictives que le commutateur allServices de ce module, ainsi que les points de terminaison Private Service Connect pour Cloud SQL (par opposition au peering PSA), méritent également une lecture de la documentation.

**⚠️ Piège d'examen** — Le Cloud SQL Auth Proxy *authentifie la connexion* ; il ne connecte **pas** l'utilisateur à la base de données. Vous avez toujours besoin soit d'un mot de passe de base de données, soit de l'authentification de base de données IAM (section 2.1) pour la connexion proprement dite.

---

## 1.4 Évaluer les solutions de bases de données appropriées sur Google Cloud {#14-evaluate-appropriate-database-solutions-on-google-cloud}

> ⏱ ~75 min · 💰 coût modéré à élevé tant que les profils multi-engine et alloydb-ai sont actifs — supprimez-les ensuite · ⚙️ Nécessite : profil multi-engine (+ alloydb-ai dans un projet personnel)

**Pourquoi l'examen aborde ce sujet** — Les questions d'évaluation de solutions vous fournissent des qualificatifs de charge de travail — relationnelle, globale, orientée colonnes, de type document, cache, recherche vectorielle/sémantique, analytique — ainsi que des contraintes (compatibilité lift-and-shift, licences, effectifs opérationnels, conformité) et vous demandent quel produit convient. Les critères de différenciation à assimiler : la compatibilité (Cloud SQL/AlloyDB exécutent de véritables instances PostgreSQL/MySQL), l'extensibilité des écritures horizontales (Spanner/Bigtable), le modèle de documents (Firestore), le cache sub-milliseconde (Memorystore), l'analytique (BigQuery), et le coût total de possession (TCO) entre services gérés et autogérés.

**Comment RAD l'implémente** — La plateforme vous permet de faire fonctionner quatre moteurs fondamentalement différents côte à côte, ainsi qu'un point de comparaison autogéré :

| Moteur | Bascule (valeur par défaut) | Ce qu'il faut étudier à son sujet |
|---|---|---|
| Cloud SQL PostgreSQL 17 | `create_postgres` (`true`) | Moteur relationnel géré par défaut ; structuré / transactionnel |
| Cloud SQL MySQL 8.4 | `create_mysql` (`false`) | Choix du moteur guidé par la compatibilité applicative (ex. applications de type WordPress) |
| AlloyDB pour PostgreSQL (projet personnel uniquement) | `enable_alloydb` (`false`) | Compatible PostgreSQL, conçu pour les charges mixtes OLTP/analytiques et l'IA — il fournit un moteur orienté colonnes et prend en charge pgvector avec ScaNN ; pool de lecture via `enable_alloydb_read_pool` |
| Firestore Enterprise | `create_firestore` (`false`) | NoSQL de type document / semi-structuré ; la plateforme crée une base de données Firestore Native nommée en édition Enterprise, puis active l'accès aux données compatible MongoDB via l'API REST — compatibilité du protocole réseau MongoDB pour les applications documentaires migrées en lift-and-shift |
| Memorystore Redis | `create_redis` (`false`) | Cache en mémoire / magasin de sessions ; compromis sur les paliers et la persistance |
| Redis autogéré + VM NFS | `create_network_filesystem` (`true`) | Redis s'exécute sur un groupe d'instances géré e2-small que vous patcher, sauvegardez et contrôlez vous-même — la moitié « non gérée » de la comparaison entre services gérés et non gérés |

Sous l'angle de l'IA générative : AlloyDB est la plateforme vectorielle désignée par le module lorsque vous pouvez l'y déployer (projet personnel), et sur Cloud SQL — disponible partout — les modules d'application peuvent installer des extensions PostgreSQL (notamment `vector`) par le biais du job d'installation des extensions (`CREATE EXTENSION` en tant qu'utilisateur postgres — voir la section 2.5). Les leviers réglementaires qui influencent la *configuration* des moteurs sont également présents : `enable_cmek`, `enable_audit_logging` et `enable_vpc_sc` (projet personnel uniquement) s'appliquent uniformément aux moteurs que vous activez. Notez que la plateforme intègre même un détail opérationnel multi-moteur du monde réel : un délai de 120 secondes entre la création des deux instances Cloud SQL pour éviter les conflits liés au Service Networking.

**Essayez par vous-même**
1. Appliquez le profil multi-engine, puis inventoriez ce qu'un projet exécute désormais :

   ```bash
   gcloud sql instances list --format="table(name, databaseVersion, region)"
   gcloud redis instances list --region=us-central1
   gcloud firestore databases list --format="table(name, type, locationId)"
   ```
2. Si vous disposez d'un projet personnel, appliquez-y le profil alloydb-ai et inspectez le cluster (les projets gérés par RAD ne peuvent pas exécuter AlloyDB — ignorez cette étape et lisez plutôt la vue d'ensemble d'AlloyDB) :

   ```bash
   gcloud alloydb clusters describe alloydb-<prefix>-cluster --region=us-central1
   gcloud alloydb instances list --cluster=alloydb-<prefix>-cluster \
     --region=us-central1 --format="table(name, instanceType, machineConfig.cpuCount)"
   ```
3. Dans **Console > Firestore > Databases**, ouvrez la base de données nommée (l'édition Enterprise ne prend pas en charge `(default)` — le module génère `firestore-<prefix>-db` lorsque `firestore_database_id` est vide) et notez le paramètre de compatibilité MongoDB.
4. Vous savez que cela a fonctionné lorsque Firestore indique l'édition Enterprise dans l'emplacement choisi (et, dans un projet personnel, la liste AlloyDB affiche une instance `PRIMARY` et une instance `READ_POOL`).

**Auto-évaluation**
<details>
<summary>Q1 : Une équipe migre une application MongoDB vers Google Cloud et souhaite un service géré sans réécrire la couche d'accès aux données. Quelle option démontrée par cette plateforme convient, et quelle est sa limite ?</summary>

A : Firestore Enterprise avec accès aux données compatible MongoDB (exactement ce que provisionne la plateforme). Elle communique via le protocole réseau MongoDB avec un backend entièrement géré. Limites : il doit s'agir d'une base de données *nommée* (pas de `(default)`), et la compatibilité couvre la surface des pilotes courants, pas toutes les fonctionnalités de MongoDB — vérifiez la parité des fonctionnalités avant de vous engager, ce qui constitue en soi une réponse de type examen.
</details>

<details>
<summary>Q2 : Quand choisirait-on AlloyDB plutôt que Cloud SQL pour PostgreSQL, sachant que les deux sont compatibles PostgreSQL et figurent tous deux dans ce module (AlloyDB uniquement dans un projet personnel) ?</summary>

A : Lorsque la charge de travail combine OLTP et lectures analytiques lourdes ou recherche vectorielle : AlloyDB ajoute un moteur orienté colonnes, pgvector indexé par ScaNN, des pools de lecture extensibles (de 1 à 20 nœuds ici) et des performances supérieures par instance — moyennant un coût plancher plus élevé (minimum 2 vCPU, pas de palier à cœur partagé, comme le montre la validation `alloydb_cpu_count`). CRUD léger à petit budget → Cloud SQL ; HTAP/AI ou mise à l'échelle agressive des lectures → AlloyDB.
</details>

<details>
<summary>Q3 : L'équipe de conformité impose des clés gérées par le client et des pistes d'audit d'accès aux données pour chaque base de données. Quelles sont les deux variables qui satisfont à cette exigence pour l'ensemble des moteurs de la plateforme, et quelle préoccupation au niveau de l'organisation subsiste ?</summary>

A : `enable_cmek = true` (CMEK sur Cloud SQL et AlloyDB via la clé KMS partagée `cloudsql`) et `enable_audit_logging = true` (journaux d'audit DATA_READ/DATA_WRITE pour tous les services). Préoccupation subsistante : les contraintes des règles d'organisation (par exemple `constraints/gcp.restrictNonCmekServices`, restrictions de localisation) ne sont *pas* gérées par ces modules — elles résident au niveau de l'organisation ou du dossier et l'examen s'attend à ce que vous sachiez qu'elles priment sur tout ce que fait un module au niveau du projet.
</details>

**Au-delà des modules** — Non implémentés, mais évaluables à l'examen : **Spanner** (extensibilité des écritures horizontales, cohérence externe, configurations multirégionales), **Bigtable** (orienté colonnes, séries temporelles, latence de l'ordre de la milliseconde à grande échelle), **BigQuery** (analytique ; ainsi que les *requêtes fédérées* vers Cloud SQL — étudiez `EXTERNAL_QUERY()` pour le sous-thème « solutions de bases de données multiples / fédération »), **Memorystore pour Memcached** et **Vertex AI Vector Search** pour la recherche d'embeddings au-delà de pgvector. Le point sur les services gérés par rapport aux services non gérés de la section 1.4 mentionne également le **matériel nu** (Bare Metal Solution, généralement pour les charges de travail Oracle qui ne peuvent pas migrer vers un moteur géré) et les **offres de bases de données partenaires** (bases de données tierces de Google Cloud Marketplace, et Oracle Database@Google Cloud) — sachez quand chacune d'elles surpasse un moteur géré par Google. L'évaluation des **dépendances entre applications et bases de données**, l'effet des **règles d'organisation** (les contraintes de localisation des ressources et de CMEK restreignent les moteurs et les régions que vous pouvez choisir), et les conceptions **hybrides** s'étendant sur plusieurs technologies (exportations, fédération, sur site et cloud) relèvent également uniquement de la documentation ici. À essayer dans un projet bac à sable : `gcloud spanner instances create test --config=regional-us-central1 --nodes=1 --description=test` et une requête fédérée BigQuery via `bq query --use_legacy_sql=false 'SELECT * FROM EXTERNAL_QUERY("<connection>", "SELECT 1;")'`. Pour vous entraîner à la prise de décision, la page de l'arbre de décision « Options de bases de données Google Cloud » constitue la lecture ayant la plus haute valeur ajoutée.

**⚠️ Piège d'examen** — L'expression « compatible PostgreSQL » apparaît à trois reprises dans le catalogue Google : Cloud SQL (PostgreSQL réel), AlloyDB (compatible PostgreSQL, moteur de stockage Google) et l'interface PostgreSQL de Spanner (dialecte PostgreSQL, non compatible au niveau du protocole réseau avec tous les pilotes/extensions). Les questions qui mentionnent des extensions PostgreSQL existantes ou des pilotes exotiques éliminent généralement l'interface PG de Spanner.
