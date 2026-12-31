---
title: "Préparation PCDE Section 4 : Déploiement de bases de données scalables"
description: "Préparez la section 4 de l'examen PCDE — déployer des bases de données scalables et hautement disponibles dans Google Cloud — grâce à des labs de déploiement RAD pratiques sur Google Cloud."
---

<!-- translated-from: docs/certification/PCDE_Section_4_Exploration_Guide.md @ 2ea88681 sha256:f29ba5c55be5 -->

# Guide de préparation à la certification PCDE : Section 4 — Déployer des bases de données scalables et hautement disponibles dans Google Cloud (~20 % de l'examen) {#pcde-certification-preparation-guide-section-4--deploy-scalable-and-highly-available-databases-in-google-cloud-20-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/pcde_section4.png" alt="Guide de préparation à la certification PCDE : Section 4 — Déployer des bases de données scalables et hautement disponibles dans Google Cloud (~20 % de l'examen)" style={{maxWidth: "100%", borderRadius: "8px"}} />

> 📚 **Guide d'examen officiel :** [Certification Professional Cloud Database Engineer](https://cloud.google.com/learn/certification/cloud-database-engineer) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Ce guide couvre la section 4 de l'examen Professional Cloud Database Engineer (PCDE) — et c'est la section où ce dépôt *contient* le corrigé. « Automatiser le provisionnement d'instances de base de données » correspond littéralement à ce que fait `Services_GCP` : chaque déploiement Cloud SQL, Redis et Firestore de la plateforme (ainsi qu'AlloyDB, dans un projet que vous fournissez) repose sur de l'infrastructure as code déclarative appliquée via votre portail de déploiement ou Cloud Build. Le mécanisme de haute disponibilité (HA), de réplica et de surveillance provient de `Services_GCP` ; le comportement de basculement applicatif est observé via `App_CloudRun`/`App_GKE`. Déployez le profil **ha-production** issu de la [carte des labs PCDE](PCDE_Certification_Guide.md) avant de commencer.

---

## 4.1 Appliquer des concepts pour implémenter des bases de données scalables et hautement disponibles dans Google Cloud {#41-apply-concepts-to-implement-scalable-and-highly-available-databases-in-google-cloud}

> ⏱ ~90 min · 💰 modéré à élevé tant que ha-production est appliqué (REGIONAL ≈ 2× le coût d'une instance ; chaque réplica ≈ +1 instance) — revenez à ZONAL / sans réplica ensuite · ⚙️ Nécessite : le profil ha-production

**Pourquoi l'examen y accorde de l'importance** — La section 1 vous demandait de *choisir* une conception de haute disponibilité (HA) ; la section 4 vous demande de l'*implémenter et de le prouver* : provisionner la topologie HA, déployer et mettre à l'échelle des réplicas en lecture, répliquer entre les régions, vérifier que le basculement fonctionne réellement (un plan de reprise après sinistre non testé est l'anti-modèle favori de l'examen), automatiser le provisionnement pour que les environnements soient reproductibles, et surveiller les signaux HA (retard de réplication, événements de basculement, état de santé des instances) plutôt que de se limiter au CPU.

**Comment RAD l'implémente** —

*Provisionnement HA, de manière déclarative.* L'ensemble de la topologie repose sur des variables définies sur `Services_GCP` :

| Capacité | Variable (par défaut) | Ressource obtenue |
|---|---|---|
| Principal HA | `postgres_database_availability_type` (`ZONAL`) → `REGIONAL` | Une instance principale Cloud SQL avec un secours synchrone + un basculement automatique (de même pour `mysql_database_availability_type`) |
| Réplicas en lecture | `create_postgres_read_replica` (`false`), `postgres_read_replica_count` (`1`) | Une instance de réplica en lecture Cloud SQL (type `READ_REPLICA_INSTANCE`), toujours ZONAL |
| Placement multi-région | `availability_regions` (`["us-central1"]`) | Avec ≥ 2 régions, les réplicas atterrissent dans la seconde région ; sinon, ils restent dans la région principale |
| Scale-out du pool de lecture (projet que vous fournissez uniquement) | `enable_alloydb_read_pool` (`false`), `alloydb_read_pool_node_count` (`1`, 1–20) | Une instance de pool de lecture AlloyDB (type `READ_POOL`) |
| Cache HA | `redis_tier` (`BASIC`) → `STANDARD_HA` | Memorystore avec un réplica de basculement automatique ; la plateforme *bloque* BASIC lors de la planification si `resource_labels.environment = "production"` |

*Provisionnement automatisé.* Il s'agit d'infrastructure as code de bout en bout : `tofu init → plan → apply` (exécuté par le pipeline de création/mise à jour de la plateforme en CI), réapplication idempotente, séquencement des dépendances (les instances dépendent de la connexion Service Networking ; un délai de 120 s sépare les deux instances Cloud SQL), et découverte plutôt que duplication dans la couche applicative (App_Common trouve l'instance de la plateforme par son libellé `managed-by = services-gcp` ; `App_CloudRun` provisionne une instance PostgreSQL 17 ZONAL intégrée (inline) équivalente uniquement lorsqu'aucune n'existe). Le cycle de vie du réplica est également codifié : les réplicas sont reconstruits si l'instance principale est remplacée.

*Surveillance des bases de données HA.* La plateforme intègre des règles d'alerte sur le CPU, la mémoire et le disque sur `resource.type = "cloudsql_database"` reliées à des canaux de messagerie (`configure_email_notification`, `notification_alert_emails`) ; chaque réplica publie en outre son point de terminaison en tant que secret `<replica-name>-host` afin que les consommateurs basculent leurs lectures de manière délibérée. Côté application, `uptime_check_config` (par défaut `{ enabled = false, path = "/" }`) crée une sonde synthétique `<service>-uptime-check` ainsi qu'une alerte en cas d'échec une fois activée, dès lors que le point de terminaison de l'application est accessible publiquement — fournissant une détection prête à l'emploi de l'impact visible pour les utilisateurs lors des tests de basculement (les déploiements strictement internes n'en ont pas).

**Essayer**
1. Appliquez le profil ha-production et cartographiez le parc d'instances :

   ```bash
   gcloud sql instances list \
     --format="table(name, region, gceZone, settings.availabilityType, instanceType, state)"
   ```
   Attendez-vous à voir l'instance principale en tant que `REGIONAL` dans us-central1 et le réplica en tant que `READ_REPLICA_INSTANCE` dans us-east1.
2. **Tester la haute disponibilité (HA)** — notez la zone actuelle, forcez un basculement et chronométrez-le :

   ```bash
   gcloud sql instances describe cloudsql-<prefix>-postgres --format="value(gceZone)"
   gcloud sql instances failover cloudsql-<prefix>-postgres
   gcloud sql operations list --instance=cloudsql-<prefix>-postgres --limit=3
   ```
   Pendant l'exécution, accédez à l'URL de l'application (ou consultez l'élément `<service>-uptime-check` créé par le module dans **Console > Monitoring > Uptime checks**) pour observer la brève coupure de connexion — le connecteur Cloud SQL se reconnecte au même nom de connexion sans aucune modification de configuration.
3. **Mettre à l'échelle les lectures** — augmentez la valeur de `postgres_read_replica_count` à `2` dans le portail, appliquez les modifications et confirmez que le nouveau réplica apparaît dans la région secondaire ; vérifiez ensuite l'état de la réplication depuis l'instance principale via psql : `SELECT client_addr, state, replay_lag FROM pg_stat_replication;`.
4. **Tester la promotion pour reprise après sinistre (DR)** (opération destructive pour l'état de réplication du réplica — à effectuer sur le second réplica, jetable) :

   ```bash
   gcloud sql instances promote-replica cloudsql-<prefix>-postgres-replica-1
   gcloud sql instances describe cloudsql-<prefix>-postgres-replica-1 \
     --format="value(instanceType, settings.availabilityType)"
   ```
   Notez l'état actuel du point de vue de Terraform : l'instance promue a dérivé par rapport à l'état déclaré, et le prochain `tofu plan` cherchera à la réconcilier — la promotion est une action d'urgence (break-glass), et non un workflow géré au sein de ces modules.
5. **Prouver la reproductibilité** — la promesse d'automatisation de cette section : exécutez un plan sur la configuration inchangée et examinez les modifications proposées. Le portail ne propose pas d'action de planification isolée — une action **Update** planifie puis applique — exécutez donc `tofu plan` depuis le répertoire du module par rapport à l'état du déploiement, ou lisez la section du plan dans les logs du build **Update**.

   Vous saurez que cela a fonctionné lorsque l'opération de basculement se terminera avec l'instance principale dans une nouvelle zone, que l'instance promue indiquera `CLOUD_SQL_INSTANCE` (n'étant plus un réplica), et qu'un nouveau `tofu plan` sur la configuration *non modifiée* ne révélera aucun changement inattendu (idempotence) — tandis que le plan post-promotion signalera clairement la dérive.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Lors d'un test de basculement de l'instance REGIONAL, l'application s'est reconnectée automatiquement sans aucune modification de configuration. Pourquoi, et quel modèle de connexion de cette plateforme a rendu cela possible ?</summary>

A : Le basculement HA de Cloud SQL conserve l'identité de l'instance : le nom de connexion et l'adresse IP privée sont transférés vers le secours promu. Comme l'application se connecte via le volume du connecteur Cloud SQL (Cloud Run) ou le proxy d'authentification (sidecar Auth Proxy sur GKE) désigné par le *nom de connexion* (connection name), et lit ses identifiants depuis Secret Manager, aucun élément côté client n'a fait référence à la zone défaillante. Les adresses IP zonales en dur constituent l'anti-modèle que cette conception évite.
</details>

<details>
<summary>Q2 : Un scénario exige qu'un trafic de lecture soit desservi dans deux régions et nécessite un runbook documenté en cas de perte de région. Quelles variables permettent de construire cette topologie, et quelles sont les deux étapes qui restent manuelles ?</summary>

A : `availability_regions = ["us-central1", "us-east1"]`, `postgres_database_availability_type = "REGIONAL"`, `create_postgres_read_replica = true`, `postgres_read_replica_count ≥ 1` — les réplicas sont placés dans la région secondaire et leurs points de terminaison sont publiés en tant que secrets. Actions manuelles en cas de sinistre : la promotion du réplica (`gcloud sql instances promote-replica`) et la réorientation des applications vers le point de terminaison promu (par exemple, la mise à jour du secret contenant l'hôte). Le basculement inter-région n'est jamais automatique pour Cloud SQL — un point fréquemment abordé à l'examen.
</details>

<details>
<summary>Q3 : Pourquoi le provisionnement basé sur Terraform constitue-t-il en soi un contrôle de haute disponibilité, et pas seulement une commodité ?</summary>

A : La reproductibilité est la clé de la récupérabilité : l'ensemble des bases de données (instances, indicateurs, réseaux, secrets, alertes) peut être recréé dans un autre projet ou une autre région à partir du code avec `tofu apply`, et la dérive de configuration est détectée par `tofu plan`. Des instances créées manuellement via la console ne peuvent pas être reconstruites de manière fiable sous la pression d'un incident. L'examen formule cela sous l'intitulé « automatiser le provisionnement d'instances » — l'infrastructure as code (IaC) associée à une réplication idempotente constitue la réponse attendue.
</details>

**Au-delà des modules** — Trois lacunes à étudier : (1) **les workflows gérés de promotion inter-région** — les modules déploient le réplica mais ne disposent pas d'automatisation pour la promotion ou les runbooks ; lisez les rubriques « Promoting replicas » et « Cross-region replicas for disaster recovery » dans la documentation Cloud SQL, y compris la manière de rétablir la réplication après une promotion ; (2) **les systèmes d'écriture multi-région** — les configurations d'instances multi-régions Spanner et les clusters secondaires AlloyDB (`gcloud alloydb clusters create-secondary`) dotés de sémantiques de basculement (switchover/failover) ; (3) **l'alerte sur le retard de réplication** — le module déclenche des alertes sur le CPU, la mémoire et le disque, mais pas sur `cloudsql.googleapis.com/database/replication/replica_lag` ; entraînez-vous à ajouter cette alerte dans **Console > Monitoring > Alerting** ou via `gcloud alpha monitoring policies create` dans un projet bac à sable, car le retard constitue *le* signal de santé HA par excellence pour les topologies de réplicas en lecture.

**⚠️ Piège d'examen** — `gcloud sql instances failover` ne fonctionne que sur les instances REGIONAL (HA) ; l'exécuter sur une instance ZONAL échoue car il n'existe pas de secours. De plus, la promotion est à sens unique : un réplica promu devient une instance principale autonome ; pour récupérer un réplica, vous devez en créer un nouveau et réamorcer les données. Les propositions distractrices suggérant de « rétrograder (demote) » l'instance promue pour effectuer un retour arrière (failback) sont incorrectes pour Cloud SQL.
