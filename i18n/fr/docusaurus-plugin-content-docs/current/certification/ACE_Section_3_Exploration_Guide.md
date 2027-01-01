---
title: "Préparation à l'examen ACE - Section 3 : Exploitation de solutions cloud"
description: "Préparez-vous à la section 3 de l'examen Associate Cloud Engineer (ACE) — assurer le bon fonctionnement d'une solution cloud — grâce à des labs pratiques RAD sur Google Cloud."
---

<!-- translated-from: docs/certification/ACE_Section_3_Exploration_Guide.md @ ab01ef0f sha256:58635dc772fb -->

# Guide de préparation à la certification ACE : Section 3 — Assurer le bon fonctionnement d'une solution cloud (~30 % de l'examen) {#ace-certification-preparation-guide-section-3--ensuring-the-successful-operation-of-a-cloud-solution-30-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/ace_section3.png" alt="ACE Certification Preparation Guide: Section 3 — Ensuring the successful operation of a cloud solution (~30% of the exam)" style={{maxWidth: "100%", borderRadius: "8px"}} />

> 📚 **Guide d'examen officiel :** [Certification Associate Cloud Engineer](https://cloud.google.com/learn/certification/cloud-engineer) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Ce guide couvre la section 3 de l'examen — les opérations du jour 2 — à l'aide des modules de socle de la plateforme RAD. `App_CloudRun` et `App_GKE` portent l'essentiel de la charge (révisions, trafic, CI/CD, sauvegardes, alertes) ; `Services_GCP` fournit les alertes d'infrastructure et les journaux d'audit. Déployez le profil **Serverless application** (ainsi que le profil **Kubernetes application** pour les labs `kubectl` et le profil **Operations & security add-ons** pour le point 3.4) depuis la [carte des labs](ACE_Certification_Guide.md).

---

## 3.1 Gestion des ressources de calcul {#31-managing-compute-resources}

> ⏱ ~90 min · 💰 faible ; chaque exécution des étapes de Cloud Deploy déploie son propre service — supprimez les ressources après le lab · ⚙️ Requiert : le profil Serverless application ; `enable_cicd_trigger` + un dépôt GitHub pour le lab CI/CD

**Pourquoi l'examen aborde ce sujet** — Exploiter des ressources de calcul implique de déployer de nouvelles versions en toute sécurité (canary / bleu-vert via la répartition du trafic), de dimensionner les ressources manuellement et automatiquement, et d'administrer un cluster Kubernetes depuis la ligne de commande (`kubectl get/describe/logs/scale`). Attendez-vous à des questions sur le transfert de trafic Cloud Run entre révisions et sur le diagnostic de pods. Le guide actuel liste également l'inventaire GKE, les pools de nœuds, l'autoscaling horizontal et vertical de Pods, les requêtes de ressources de Pods Autopilot, l'accès de GKE à Artifact Registry, l'autoscaling Cloud Run, la répartition du trafic entre Cloud Run, les fonctions Cloud Run et GKE, l'attachement de GPU/TPU, le déploiement d'un agent vers Agent Runtime sur Gemini Enterprise Agent Platform (anciennement Vertex AI Agent Engine), la gestion de notebooks dans Gemini Enterprise Agent Platform Workbench (anciennement Vertex AI Workbench) et BigQuery, ainsi que les environnements de développement tels que Cloud Workstations.

**Comment RAD l'implémente** —

*Révisions et trafic (Cloud Run) :* chaque mise à jour sur le portail crée une nouvelle révision ; `max_revisions_to_retain` (par défaut `7`) supprime les anciennes révisions inactives. `traffic_split` (par défaut `[]` = 100 % sur la dernière) prend une liste d'entrées `{ type, revision, percent, tag }` dont la somme doit être exactement égale à 100 (validé lors du plan), par exemple 90 % `TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST` / 10 % sur une révision nommée — un déploiement canary déclaratif.

*CI/CD :* `enable_cicd_trigger` (par défaut `false`) avec `github_repository_url` et `github_token` crée un déclencheur Cloud Build (`cicd_trigger_config.branch_pattern` par défaut `"^main$"`) qui compile avec Kaniko, pousse vers Artifact Registry, et soit met à jour le service directement, soit — lorsque `enable_cloud_deploy = true` est actif — crée une release Cloud Deploy via `cloud_deploy_stages` (par défaut `dev` → `staging` → `prod`, avec `require_approval = true` sur la prod). Notez que `enable_cloud_deploy = true` sans `enable_cicd_trigger = true` est rejeté au moment du plan — les releases Cloud Deploy proviennent exclusivement du pipeline CI/CD.

*Opérations Kubernetes (App_GKE) :* le HPA s'étend de `min_instance_count` (par défaut `1`) à `max_instance_count` (par défaut `3`) ; `enable_pod_disruption_budget` (par défaut `true`) crée un PDB avec `pdb_min_available` (par défaut `"1"`, ignoré lorsque `max_instance_count = 1`) ; `enable_resource_quota` (par défaut `false`) limite l'espace de noms à `quota_cpu_requests`/`quota_cpu_limits` (par défaut `"4"`), `quota_memory_requests` (par défaut `"4Gi"`) / `quota_memory_limits` (par défaut `"8Gi"`) — les valeurs de mémoire *doivent* comporter un suffixe binaire (`Gi`/`Mi`), appliqué par une validation au moment du plan, car Kubernetes traite un simple `"4"` comme 4 octets et bloquerait toute planification. `cron_jobs` déploie des CronJobs Kubernetes. La charge de travail est un Deployment par défaut ; `stateful_pvc_enabled = true` en fait un StatefulSet, dont les Pods conservent un nom stable et disposent chacun de leur propre disque persistant. `enable_vertical_pod_autoscaling` (par défaut `false`) ajoute un VPA aux côtés du HPA, et `container_resources` est rendu dans les requêtes de Pod qu'Autopilot planifie et facture.

*Accès à Artifact Registry :* les images résident dans l'Artifact Registry du projet (les images publiques y sont mises en miroir par `enable_image_mirroring`, par défaut `true`), et le compte de service des nœuds GKE `gke-sa-{prefix}` détient `roles/artifactregistry.reader`, ce qui suffit à un cluster pour effectuer un pull depuis un dépôt du même projet.

*Opérations Compute Engine :* la VM NFS `Services_GCP` s'exécute dans un MIG doté de sondes de santé d'auto-guérison et d'un calendrier de clichés quotidiens avec une conservation de 7 jours — un exemple concret de protection de VM basée sur des clichés.

**À essayer**
1. Déployez un changement visible (par exemple, définissez une variable d'environnement dans `environment_variables`), puis répartissez le trafic dans le portail : `traffic_split = [{ type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 90 }, { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<service>-0000X", percent = 10, tag = "previous" }]`. Vérifiez, puis exercez-vous à l'équivalent impératif testé à l'examen :
   ```bash
   gcloud run revisions list --service=<service-name> --region=us-central1
   gcloud run services update-traffic <service-name> --region=us-central1 \
     --to-revisions=<service>-0000X=10,LATEST=90
   gcloud run services describe <service-name> --region=us-central1 --format="yaml(status.traffic)"
   ```
2. Sur GKE, exercez-vous sur la boucle principale `kubectl` :
   ```bash
   gcloud container clusters get-credentials gke-cluster-1 --region=us-central1
   kubectl get pods -n <namespace> -o wide
   kubectl describe pod <pod-name> -n <namespace>
   kubectl logs <pod-name> -n <namespace> --tail=50
   kubectl scale deployment <name> -n <namespace> --replicas=3   # HPA will reconcile this
   kubectl get pdb,resourcequota -n <namespace>
   ```
3. Avec la CI/CD activée, poussez un commit vers `main` et observez : `gcloud builds list --limit=3`, puis **Cloud Deploy > Delivery pipelines** pour promouvoir dev → staging et approuver la prod (`gcloud deploy rollouts approve ...` est la commande CLI équivalente).
4. Vous saurez que cela a fonctionné lorsque `status.traffic` affichera votre répartition 90/10 et que la révision étiquetée répondra sur sa propre URL d'étiquette.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Cinq minutes après une release, les taux d'erreur explosent sur la nouvelle révision Cloud Run. Quel est le moyen le plus rapide d'effectuer un retour arrière (rollback) ?</summary>

A : `gcloud run services update-traffic <service> --to-revisions=<previous-revision>=100`. Les révisions sont immuables, de sorte que la précédente est toujours déployée et active — le basculement du trafic est instantané et ne nécessite ni recompilation ni nouveau déploiement. C'est exactement ce que déclare `traffic_split` sous forme de code Terraform.
</details>

<details>
<summary>Q2 : Vous exécutez <code>kubectl scale deployment app --replicas=10</code> mais les pods reviennent immédiatement à 3 réplicas. Pourquoi ?</summary>

A : Un HorizontalPodAutoscaler gère le nombre de réplicas (le module en crée un s'étendant de `min_instance_count` à `max_instance_count`, avec un max par défaut de 3). Le HPA ramène le dimensionnement manuel dans ses limites ; pour augmenter la capacité, vous devez modifier `max_instance_count` (ou éditer/supprimer le HPA), et non le Deployment.
</details>

<details>
<summary>Q3 : Lors de la maintenance du cluster, pourquoi au moins un pod de l'application reste-t-il toujours actif ?</summary>

A : `enable_pod_disruption_budget` (vrai par défaut) crée un PDB avec `minAvailable: 1`, de sorte que les interruptions volontaires (drainage de nœuds, mises à niveau) ne peuvent pas expulser le dernier pod disponible. Notez que cela ne protège pas contre les pannes involontaires telles que les plantages de nœuds.
</details>

**Au-delà des modules** — Les flux de travail SSH sur VM ne font pas partie des modules d'application : entraînez-vous à `gcloud compute ssh <vm> --tunnel-through-iap` (la règle `fw-allow-iap-ssh` du module pour `35.235.240.0/20` l'autorise déjà vers la VM NFS), `gcloud compute instances list --filter="status=RUNNING"`, aux clichés à la demande (`gcloud compute disks snapshot`), à la création d'images à partir de disques et aux mises à jour progressives de MIG (`gcloud compute instance-groups managed rolling-action start-update`). Étudiez également les commandes d'ajout/redimensionnement/autoscaling/suppression de pools de nœuds GKE Standard (`gcloud container node-pools create|update --enable-autoscaling|delete`), qu'Autopilot masque. De plus, les éléments suivants ne sont pas touchés par les modules : la répartition du trafic sur GKE (pondérée `backendRefs` dans un `HTTPRoute` Gateway API) et sur les fonctions Cloud Run (`gcloud run services update-traffic`, puisqu'elles s'exécutent sur Cloud Run) ; l'attachement de GPU (`gcloud compute instances create --accelerator=type=nvidia-l4,count=1`, pools de nœuds GPU GKE ou `nodeSelector` Autopilot, services GPU Cloud Run) et de TPU (machines virtuelles TPU, pools de nœuds TPU GKE) ; le déploiement d'un agent vers Agent Runtime depuis l'ADK ou le SDK Agent Platform ; la création et l'arrêt d'instances Workbench et l'exécution de notebooks dans BigQuery Studio ; ainsi que les configurations Cloud Workstations et les stations de travail en tant qu'environnements de développement gérés et contrôlés par IAM.

**⚠️ Piège d'examen** — `gcloud run deploy` envoie toujours 100 % du trafic vers la nouvelle révision *sauf* si le service a été précédemment configuré pour un contrôle manuel du trafic (`--no-traffic` / répartitions explicites). Si une question indique « déployer sans acheminer de trafic », la réponse implique `--no-traffic` et des étiquettes (tags), reflétant le champ `traffic_split` `tag` ici.

---

## 3.2 Gestion du stockage et des solutions de données {#32-managing-storage-and-data-solutions}

> ⏱ ~60 min · 💰 négligeable (stockage dans le bucket de sauvegarde) · ⚙️ Requiert : profil Serverless application avec une base de données (`database_type` ≠ `NONE`)

**Pourquoi l'examen aborde ce sujet** — Les opérations de données du jour 2 : exécuter et restaurer des sauvegardes, comprendre la restauration à un instant dans le passé (PITR) par rapport à la restauration par cliché, gérer le cycle de vie des objets et se connecter aux bases de données pour exécuter des requêtes. Les questions de scénario testent généralement si vous savez *quel* mécanisme de récupération correspond à un RPO donné et comment réduire automatiquement les coûts de stockage. Le guide actuel couvre également l'estimation des coûts de stockage, l'examen de l'état des jobs Dataflow et BigQuery, la sauvegarde de Firestore, Spanner, AlloyDB et Bigtable ainsi que de Cloud SQL, la gestion du parc de bases de données depuis Database Center, et la configuration de clés de chiffrement gérées par le client (CMEK).

**Comment RAD l'implémente** — `App_CloudRun`/`App_GKE` approvisionnent un pipeline automatisé de sauvegarde logique : un job Cloud Scheduler déclenche un job Cloud Run qui exécute l'export de sauvegarde à `backup_schedule` (par défaut `"0 2 * * *"` UTC), exportant la base de données de l'application vers un bucket GCS de sauvegarde dédié dont la règle de cycle de vie supprime les objets de plus de `backup_retention_days` (par défaut `7`). Les restaurations sont prises en charge nativement : `enable_backup_import` (par défaut `false`) avec `backup_source` (`gcs` ou `gdrive`), `backup_file` et `backup_format` exécute un job d'importation unique. `enable_custom_sql_scripts` (par défaut `false`) exécute les fichiers `.sql` provenant de `custom_sql_scripts_bucket`/`custom_sql_scripts_path` dans l'ordre lexicographique (un chemin non vide est requis lors du plan), éventuellement en tant qu'utilisateur de base de données racine.

Indépendamment de ces exports logiques, l'instance Cloud SQL elle-même conserve 7 sauvegardes quotidiennes automatisées (04:00 UTC) avec PITR activé et une conservation des journaux de transactions de 7 jours. L'hygiène des buckets est illustrée par la couche de stockage d'objets de la plateforme : `versioning_enabled` par bucket, `lifecycle_rules` (âge, nombre de versions plus récentes, transitions de classe de stockage), politique de suppression différée (soft-delete) et `public_access_prevention` (par défaut `enforced`).

*CMEK :* le paramètre `enable_cmek` (par défaut `false`) de `Services_GCP` crée un trousseau de clés Cloud KMS et des clés (dont la rotation intervient tous les `cmek_key_rotation_period`, par défaut `"7776000s"` = 90 jours) et accorde à l'agent de service géré par Google de chaque produit le rôle `roles/cloudkms.cryptoKeyEncrypterDecrypter` afin que Cloud SQL, AlloyDB, Artifact Registry et Cloud Storage puissent chiffrer à l'aide de votre clé. Configurez cette option lors du **premier** déploiement uniquement : la clé d'une ressource est figée lors de sa création, l'activer ultérieurement remplace l'instance Cloud SQL (ainsi que ses données) et le dépôt Artifact Registry.

**À essayer**
1. Déclenchez une sauvegarde immédiatement au lieu d'attendre l'heure planifiée :
   ```bash
   gcloud scheduler jobs list --location=us-central1
   gcloud scheduler jobs run <backup-job-name> --location=us-central1
   gcloud run jobs executions list --region=us-central1 --limit=3
   gcloud storage ls -l gs://<backup-bucket>/
   ```
2. Inspectez la partie relative aux sauvegardes gérées : `gcloud sql backups list --instance=<instance-name>` et `gcloud sql instances describe <instance-name> --format="yaml(settings.backupConfiguration)"` — notez `transactionLogRetentionDays: 7`.
3. Ajoutez une transition de cycle de vie à un bucket dans le portail (`lifecycle_rules` avec une règle basée sur l'âge `SetStorageClass` vers `NEARLINE`), redéployez et vérifiez : `gcloud storage buckets describe gs://<bucket> --format="yaml(lifecycle_config)"`.
4. Exécutez un script SQL personnalisé : téléchargez `001_create_table.sql` vers un bucket, configurez `enable_custom_sql_scripts = true` avec le chemin du bucket, redéployez et lisez les journaux du job avec `gcloud run jobs executions describe <execution> --region=us-central1`.
5. Vous saurez que cela a fonctionné lorsqu'un nouveau dump horodaté apparaîtra dans le bucket de sauvegarde et que `gcloud sql backups list` affichera les 7 sauvegardes automatiques conservées.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Un ingénieur a supprimé une table à 14:32. Le dernier dump nocturne date de 02:00. Quelle est la méthode de récupération entraînant la perte de données minimale, et pourquoi est-elle disponible ici ?</summary>

A : La récupération à un instant dans le passé (Point-in-time recovery ou PITR) — restaurez (clonez) l'instance Cloud SQL à 14:31. Le PITR est activé sur l'instance avec une conservation des journaux de transactions de 7 jours, de sorte que n'importe quelle seconde de cette fenêtre est récupérable ; le dump GCS de 02:00 ferait perdre 12,5 heures d'écritures. L'examen s'attend à ce que vous sachiez que le PITR crée une nouvelle instance plutôt que de remonter le temps sur l'existante.
</details>

<details>
<summary>Q2 : Comment maîtriser les coûts d'un bucket de sauvegarde sans aucun nettoyage manuel ?</summary>

A : Une règle de cycle de vie des objets qui supprime les objets de plus de N jours — c'est exactement ce que configure `backup_retention_days` sur le bucket de sauvegarde. La gestion du cycle de vie est évaluée quotidiennement par GCS lui-même ; aucun job ni tâche cron n'est requis de votre côté.
</details>

**Lab optionnel** — Dans [Data Pipeline](https://docs.radmodules.dev/docs/labs/Data_Pipeline), examinez l'état du job de la manière décrite par l'examen : l'historique d'exécution d'une requête planifiée, `bq ls -j` pour les jobs BigQuery, et la page des jobs Dataflow pour le job batch.

**Au-delà des modules** — `gcloud sql connect` mérite d'être testé mais ne fonctionnera pas directement contre ces instances car elles n'ont pas d'IP publique — connectez-vous via le proxy d'authentification Cloud SQL (`cloud-sql-proxy <connection-name>`) ou Cloud SQL Studio dans la console. Étudiez également : les sauvegardes à la demande (`gcloud sql backups create --instance=...`), les surfaces de sauvegarde inter-produits (export/import Firestore vers GCS, GKE Backup — notez que `Services_GCP` possède `enable_gke_backup`, par défaut `false`, un planning `0 3 * * *`, et une conservation de 30 jours), l'historique des jobs BigQuery (`bq ls -j`) et le calculateur de prix pour l'estimation des coûts de stockage. Sont également exclus des modules : les sauvegardes programmées et le PITR pour Firestore, les sauvegardes Spanner et Bigtable, les sauvegardes et restaurations d'AlloyDB à la demande (le cluster AlloyDB du module, lorsque `enable_alloydb = true` est actif, dispose déjà d'une politique de sauvegarde hebdomadaire automatisée conservant 7 sauvegardes — inspectez-la avec `gcloud alloydb backups list --region=us-central1`, puis entraînez-vous à `gcloud alloydb backups create`), l'état des jobs Dataflow (`gcloud dataflow jobs list` / `describe`), l'exécution de requêtes sur BigQuery (`bq query`), Firestore, Spanner (`gcloud spanner databases execute-sql`) et Bigtable (`cbt read`), ainsi que **Database Center** — la vue de la console à l'échelle du parc sur l'état de santé, l'inventaire et les recommandations pour Cloud SQL, AlloyDB, Spanner, Bigtable, Firestore et Memorystore.

**⚠️ Piège d'examen** — Le *versionnage* des objets et la *suppression* par cycle de vie interagissent : la suppression d'un objet versionné crée une version non courante qui continue d'être facturée jusqu'à ce qu'une règle de `num_newer_versions`/âge ne l'élimine définitivement. « Nous avons activé le versionnage et les coûts de stockage ont doublé » est un scénario classique.

---

## 3.3 Gestion des ressources réseau {#33-managing-networking-resources}

> ⏱ ~40 min · 💰 une IP statique réservée mais non attachée est facturée à l'heure — libérez-la après le lab · ⚙️ Requiert : le profil Kubernetes application (pour `reserve_static_ip`) ou tout déploiement Cloud Armor

**Why the exam cares** — Opérations sur des réseaux en production : réservation d'IP statiques internes/externes, ajout de sous-réseaux ou extension de plages à mesure que les charges de travail augmentent, et maintien à jour des règles de pare-feu. L'examen privilégie `gcloud compute addresses` et les commandes d'extension de sous-réseau, et le guide actuel ajoute les routes statiques personnalisées, l'exploitation de Cloud DNS et Cloud NAT, ainsi que la gestion des règles de pare-feu VPC et des politiques Cloud NGFW.

**Comment RAD l'implémente** — Deux schémas opérationnels sont actifs :
- *IP statiques :* le paramètre `reserve_static_ip` (par défaut `true`) de `App_GKE` réserve une IP externe statique **globale** pour la passerelle / l'équilibreur de charge (remplacement optionnel `static_ip_name`) ; `App_CloudRun` crée de même une IP statique globale lorsque son équilibreur de charge est activé, et la machine virtuelle NFS `Services_GCP` détient une adresse *interne* réservée afin que l'IP du partage survive au remplacement d'instance.
- *Sous-réseaux par région :* l'ajout d'une région à `availability_regions` dans `Services_GCP` crée un nouveau sous-réseau, un routeur et une passerelle NAT dans cette région lors du prochain apply sans toucher aux sous-réseaux existants.
- *Cloud NAT :* chaque région obtient un Cloud Router et une passerelle NAT (`{network}-nat-gw-{region}`) — inspectez-les avec `gcloud compute routers nats describe <nat-name> --router=<router-name> --region=us-central1`.
- *Règles de pare-feu VPC :* le module gère ses propres règles basées sur des tags et des plages (voir la section 2.3) ; listez-les et inspectez-les avec `gcloud compute firewall-rules list/describe` plutôt que de les modifier directement en place.

**À essayer**
1. Listez les adresses réservées et identifiez celles qui sont globales ou régionales, internes ou externes :
   ```bash
   gcloud compute addresses list
   gcloud compute addresses describe <address-name> --global
   ```
2. Dans le portail, définissez `reserve_static_ip = false` sur App_GKE et redéployez ; observez que la passerelle utilise désormais une IP éphémère qui peut changer lors de la recréation — puis remettez-la à `true` (hygiène de production).
3. Exercez-vous aux commandes manuelles de l'examen dans votre projet :
   ```bash
   gcloud compute addresses create lab-ip --region=us-central1
   gcloud compute addresses delete lab-ip --region=us-central1 --quiet
   ```
4. Vous saurez que cela a fonctionné lorsque `gcloud compute addresses list` affichera l'adresse globale du module avec le statut `IN_USE` (attachée à une règle de transfert).

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Après un redéploiement de maintenance, les clients signalent que le DNS ne résout plus l'application. L'IP de la passerelle a changé. Qu'est-ce qui a été mal configuré ?</summary>

A : L'équilibreur de charge utilisait une IP éphémère (`reserve_static_ip = false`). Les IP externes éphémères peuvent changer chaque fois que la ressource frontale est recréée ; les points de terminaison de production référencés par le DNS doivent utiliser une adresse statique réservée — c'est exactement la raison pour laquelle le module utilise par défaut `true`.
</details>

<details>
<summary>Q2 : Un équilibreur de charge d'application externe global nécessite une adresse IP. Réservation régionale ou globale ?</summary>

A : Globale (`gcloud compute addresses create NAME --global`). Les équilibreurs de charge globaux utilisent une adresse anycast unique ; les adresses régionales s'attachent à des ressources régionales (machines virtuelles, règles de transfert d'équilibreur de charge régional). Choisir la mauvaise portée est une option de mauvaise réponse fréquente.
</details>

**Au-delà des modules** — Sont exclus : les routes statiques personnalisées, la gestion du peering VPC, les opérations sur les enregistrements Cloud DNS, et l'extension de la plage d'IP d'un sous-réseau (le module crée des sous-réseaux mais vous devriez vous entraîner à en agrandir un) : `gcloud compute networks subnets expand-ip-range <subnet> --region=us-central1 --prefix-length=23` (extension uniquement — les plages ne peuvent jamais être réduites). Examinez également **Réseau VPC > Routes** pour comprendre les routes générées par le système par rapport aux routes personnalisées avec des sauts suivants (`gcloud compute routes create lab-route --network=<vpc> --destination-range=192.168.100.0/24 --next-hop-gateway=default-internet-gateway`), entraînez-vous aux modifications d'enregistrements Cloud DNS (`gcloud dns record-sets create` dans une zone de brouillon), et gérez les règles et associations d'une politique de pare-feu réseau Cloud NGFW (`gcloud compute network-firewall-policies rules update`).

**⚠️ Piège d'examen** — Une IP statique externe réservée qui n'est *attachée à rien* génère tout de même des frais ; la libération des adresses inutilisées est une réponse standard pour le nettoyage des coûts (et une recommandation Active Assist).

---

## 3.4 Surveillance et journalisation (Monitoring et logging) {#34-monitoring-and-logging}

> ⏱ ~75 min · 💰 l'activation des journaux d'audit augmente le volume et le coût de Cloud Logging · ⚙️ Requiert : `support_users` configuré ; `configure_email_notification = true` + `notification_alert_emails` sur Services_GCP ; `enable_audit_logging = true` pour le lab d'audit

**Pourquoi l'examen aborde ce sujet** — Vous devez lire et filtrer les journaux dans l'explorateur de journaux (Logs Explorer), créer des politiques d'alerte sur des métriques, comprendre les canaux de notification, savoir quels journaux d'audit existent par défaut (Admin Activity : toujours actif ; Data Access : sur opt-in), et diagnostiquer les charges de travail à partir de leur télémétrie. Le guide actuel va plus loin : métriques personnalisées, journaux de flux VPC (VPC Flow Logs) et journaux de pare-feu, exportation de journaux, buckets de journaux, Log Analytics et le routeur de journaux (Log Router), outils de diagnostic (Cloud Trace, Cloud Profiler, Query Insights, index advisor), tableau de bord Personalized Service Health, Ops Agent, Google Cloud Managed Service for Prometheus, Gemini Cloud Assist pour Cloud Monitoring, Active Assist et Cloud Hub.

**Comment RAD l'implémente** —

*Métriques et alertes :* la configuration de `support_users` crée des canaux de notification par e-mail ainsi que des politiques d'alerte intégrées — pour Cloud Run, utilisation du processeur > 90 % et utilisation de la mémoire > 90 % (P99 sur des fenêtres de 60 s, via la couche de surveillance de la plateforme) ; `alert_policies` (par défaut `[]`) ajoute des politiques de seuil personnalisées sur n'importe quel type de métrique, filtrées automatiquement sur votre service. `Services_GCP` ajoute des alertes d'infrastructure lorsque `configure_email_notification = true` avec `notification_alert_emails` : processeur/mémoire/disque Cloud SQL par rapport à `alert_cpu_threshold`/`alert_memory_threshold`/`alert_disk_threshold` (tous par défaut à `80`), et politiques de processeur/mémoire/instance hors ligne pour la machine virtuelle NFS — l'alerte mémoire de la VM NFS lit la métrique `agent.googleapis.com/memory/percent_used` de l'Ops Agent. Un tableau de bord Cloud Monitoring est créé par application.

*Sondes :* `startup_probe_config` et `health_check_config` définissent des sondes de démarrage et de vivacité HTTP/TCP sur les deux plateformes — une vérification de santé de style Kubernetes que vous pouvez observer dans la spécification de révision/pod.

*Agents et Prometheus :* le script de démarrage de la VM NFS installe l'**Ops Agent**, qui alimente son alerte `agent.googleapis.com/memory/percent_used`. Les clusters GKE activent **Google Cloud Managed Service for Prometheus** (`managed_prometheus { enabled = true }`).

*Diagnostics :* `enable_query_insights` (Services_GCP, par défaut `false`) active Cloud SQL Query Insights pour les instances principales PostgreSQL et MySQL.

*Journalisation :* les clusters GKE acheminent les journaux `SYSTEM_COMPONENTS` et `WORKLOADS`. `enable_audit_logging` (par défaut `false`) active les journaux d'audit d'accès aux données `allServices` ADMIN_READ/DATA_READ/DATA_WRITE ainsi que des configurations explicites pour Secret Manager et KMS.

*Tests de disponibilité (Uptime checks) :* `uptime_check_config` (par défaut `{ enabled = false, path = "/" }` — vous devez configurer `enabled = true` ; `check_interval` par défaut `"60s"`, `timeout` par défaut `"10s"`) crée un `<service>-uptime-check` — une sonde GET HTTP provenant de plusieurs régions mondiales — ainsi qu'une politique `<service>-uptime-check-alert` sur `monitoring.googleapis.com/uptime_check/check_passed` qui notifie les canaux `support_users` (via la couche de surveillance de la plateforme). La sonde n'est créée que lorsque le point de terminaison est accessible publiquement (par exemple, un domaine personnalisé, l'hôte d'équilibreur de charge nip.io, ou l'URL run.app avec `ingress_settings = "all"`) ; les déploiements exclusivement internes n'en ont pas. La sortie `uptime_check_names` renvoie le nom de la sonde créée.

**À essayer**
1. Listez la surveillance créée par les modules :
   ```bash
   gcloud beta monitoring channels list --format="table(displayName, labels.email_address)"
   gcloud alpha monitoring policies list --format="table(displayName, enabled)"
   ```
   (Console : **Monitoring > Alerting** et **Monitoring > Dashboards**. Si votre service est accessible publiquement, ouvrez également **Monitoring > Uptime checks** et recherchez `<service>-uptime-check` effectuant des sondes depuis plusieurs régions.)
2. Lisez les journaux de votre application avec des filtres de type examen :
   ```bash
   gcloud logging read 'resource.type="cloud_run_revision" AND severity>=ERROR' --limit=10
   gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"' --limit=10
   ```
3. Activez `enable_audit_logging = true`, redéployez, effectuez une action (lisez la valeur d'un secret dans la console), puis recherchez-la :
   ```bash
   gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access" AND protoPayload.serviceName="secretmanager.googleapis.com"' --limit=5
   ```
4. Rendez une sonde défectueuse exprès : définissez `health_check_config.path` sur `/broken`, redéployez et observez l'échec de la révision qui ne parvient pas à devenir prête (Cloud Run) ou la boucle de redémarrage du pod (`kubectl describe pod` affiche des sondes de vivacité en échec). Restaurez la configuration initiale.
5. Vous saurez que cela a fonctionné lorsque la liste des politiques affichera les alertes processeur/mémoire et que l'étape 3 renverra une entrée d'accès aux données nommant votre principal.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : La sécurité demande « qui a lu le mot de passe de la base de données mardi dernier ? » — pouvez-vous répondre avec les paramètres par défaut ?</summary>

A : Non. Les *lectures* de secrets sont des événements d'audit d'accès aux données (DATA_READ), qui sont désactivés par défaut ; seule l'activité d'administration (par exemple, la modification des rôles IAM, la création de secrets) est toujours active. Avec `enable_audit_logging = true`, le module active les journaux d'accès aux données pour Secret Manager (et tous les services), ce qui permet de répondre à la question à partir de l'explorateur de journaux.
</details>

<details>
<summary>Q2 : Une politique d'alerte existe et sa condition est remplie, mais aucun e-mail n'est envoyé. Quel est le premier élément à vérifier ?</summary>

A : Les canaux de notification — une politique sans canal (ou avec des canaux non vérifiés) évalue les conditions mais ne prévient personne. En termes RAD : `support_users`/`notification_alert_emails` doit être non vide, ce qui crée et attache les canaux de messagerie.
</details>

<details>
<summary>Q3 : Un pod GKE est en état CrashLoopBackOff. Donnez la séquence de diagnostic en deux commandes.</summary>

A : `kubectl describe pod <pod> -n <ns>` (événements : erreurs de téléchargement d'image, OOMKilled, sondes en échec) puis `kubectl logs <pod> -n <ns> --previous` (sortie du conteneur planté, et non du redémarrage actuel). Le drapeau `--previous` est le détail que l'examen affectionne.
</details>

**Au-delà des modules** — Sont exclus : les récepteurs de journaux (log sinks) / exportations Log Router (vers BigQuery, Cloud Storage ou Pub/Sub pour un système sur site ou tiers), les buckets de journaux personnalisés et Log Analytics, les métriques personnalisées (métriques basées sur les journaux, ou métriques d'application écrites via l'API Monitoring / OpenTelemetry), les journaux de flux VPC et la journalisation des règles de pare-feu, l'instrumentation Cloud Trace/Profiler et l'index advisor. Entraînez-vous à : créer une métrique de compteur basée sur les journaux à partir d'une requête de l'explorateur de journaux, créer un récepteur (sink) avec `gcloud logging sinks create`, mettre à niveau un bucket de journaux vers Log Analytics et l'interroger avec SQL, activer les journaux de flux sur un sous-réseau (`gcloud compute networks subnets update <subnet> --region=us-central1 --enable-flow-logs`) et la journalisation sur une règle de pare-feu (`--enable-logging`). Connaissez la différence entre le bucket `_Required` (activité d'administration et autres journaux requis, conservation de 400 jours, immuable) et `_Default` (conservation de 30 jours par défaut). Parcourez également, par rapport à votre propre déploiement : le tableau de bord **Personalized Service Health** (incidents Google affectant vos projets), **Gemini Cloud Assist** dans Cloud Monitoring (interrogez-le sur une métrique ou une alerte), les recommandations **Active Assist** (ressources inactives, dimensionnement, privilèges excessifs) et **Cloud Hub** (une vue unique des événements actifs et de l'état de santé des applications).

**⚠️ Piège d'examen** — Les journaux d'audit d'activité d'administration sont gratuits et toujours actifs ; les journaux d'audit d'accès aux données sont sur opt-in, payants et à volume élevé (BigQuery est le seul service dont l'accès aux données est activé par défaut). Confondre ces deux notions est l'erreur la plus fréquente de la section 3.4.
