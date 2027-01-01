---
title: "Préparation à la section 1 du PCD : conception d'applications cloud-native scalables"
description: "Préparez-vous à la section 1 de l'examen PCD (conception d'applications cloud-native scalables) avec des labs de déploiement RAD pratiques sur Google Cloud."
---

<!-- translated-from: docs/certification/PCD_Section_1_Exploration_Guide.md @ ab01ef0f sha256:2f811c4235ed -->

# Guide de préparation à la certification PCD : Section 1 — Conception d'applications cloud-native hautement scalables, sécurisées et fiables (~32 % de l'examen) {#pcd-certification-preparation-guide-section-1--designing-highly-scalable-secure-and-reliable-cloud-native-applications-32-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/pcd_section1.png" alt="PCD Certification Preparation Guide: Section 1 — Designing highly scalable, secure, and reliable cloud-native applications (~32% of the exam)" style={{maxWidth: "100%", borderRadius: "8px"}} />

Ce guide couvre la plus grande section de l'examen PCD à l'aide des modules socles de la plateforme RAD. Vous manipulerez `App_CloudRun` (conception de services Cloud Run v2), `App_GKE` (conception de charges de travail Kubernetes) et `Services_GCP` (la base de données partagée, le cache et l'infrastructure de sécurité). Déployez le profil **Serverless baseline** depuis la [carte des labs](PCD_Certification_Guide.md) avant de commencer ; ajoutez le profil **Hardened edge** pour les points 1.1 (mise en cache / CDN) et 1.2 (IAP, rotation).

---

## 1.1 Conception d'applications et d'API performantes {#11-designing-high-performing-applications-and-apis}

> ⏱ ~90 min · 💰 faible (valeurs par défaut de mise à l'échelle à zéro) ; Memorystore et l'équilibreur de charge mondial sont facturés en continu s'ils sont activés · ⚙️ Nécessite : Serverless baseline ; Hardened edge pour les étapes CDN/Redis

**Pourquoi l'examen s'y intéresse** — Les scénarios du PCD vous demandent constamment de choisir entre Cloud Run et GKE, et d'ajuster la plateforme choisie : quand `min_instances > 0` l'emporte-t-il sur l'acceptation de démarrages à froid (cold starts), à quel moment la limitation du processeur (CPU throttling) entre les requêtes est-elle acceptable, comment déployer une révision en version canary sans redéployer, et où placer un cache ou un CDN dans le chemin des requêtes. Les critères de décision reposent sur le coût par rapport à la latence et au contrôle opérationnel : Cloud Run pour les charges de travail sans état (stateless) de type requête/réponse avec du trafic par rafales, GKE pour les charges de travail nécessitant des sidecars que vous contrôlez, des StatefulSets ou un réseau de pods granulaire.

**Comment RAD l'implémente** — Les deux modules socles exposent le même vocabulaire de mise à l'échelle avec des valeurs par défaut adaptées à chaque plateforme :

| Variable | Valeur par défaut App_CloudRun | Valeur par défaut App_GKE | Ce qu'elle contrôle |
|---|---|---|---|
| `min_instance_count` | `0` (mise à l'échelle à zéro) | `1` | seuil minimal de mise à l'échelle / HPA `minReplicas` |
| `max_instance_count` | `1` | `3` | seuil maximal de mise à l'échelle / HPA `maxReplicas` |
| `container_resources` | `cpu_limit = "1000m"`, `memory_limit = "512Mi"` | identique | ressources par instance/pod |
| `timeout_seconds` | `300` (0–3600) | `300` | délai d'attente (timeout) de la requête / du backend de l'équilibreur de charge |

Leviers de performance spécifiques à Cloud Run :

- `cpu_always_allocated` (par défaut `false`, c'est-à-dire une facturation basée sur les requêtes) — définissez `true` pour maintenir le processeur alloué entre les requêtes (planificateurs, workers de files d'attente, serveurs WebSocket). L'accélération du processeur au démarrage (startup CPU boost) est toujours activée, de même que l'affinité de session pour le service.
- `execution_environment` (par défaut `"gen2"`) — les validations au moment du plan nécessitent la gen2 pour les montages NFS (`enable_nfs`) et GCS Fuse (`gcs_volumes`).
- `traffic_split` (par défaut `[]` = 100 % vers la dernière version) prend une liste d'entrées `{ type, revision, percent, tag }` où `type` est `TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST` ou `TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION` ; la validation impose que la somme des pourcentages soit exactement égale à 100. L'option `tag` attribue à une révision une URL de prévisualisation stable.
- `max_revisions_to_retain` (par défaut `7`) supprime automatiquement les anciennes révisions ; les révisions traitant du trafic ne sont jamais supprimées.
- La concurrence des requêtes par instance n'est **pas** exposée — le service utilise la valeur par défaut de Cloud Run (80 requêtes simultanées par instance).
- `container_protocol` (par défaut `"http1"`) définit le port nommé sur le service Cloud Run : `"h2c"` fait basculer Cloud Run en mode HTTP/2 en clair de bout en bout — requis pour les services gRPC (gRPC repose sur HTTP/2) et utile pour les charges de travail de streaming ou à charges utiles importantes. Le conteneur doit diffuser du HTTP/2 en clair sur son port. Sur GKE, la même variable annonce `appProtocol kubernetes.io/h2c` sur le port du Service afin que les backends Gateway/Ingress communiquent en HTTP/2 avec les pods.

Sur GKE, la plateforme crée un HorizontalPodAutoscaler uniquement lorsque `max_instance_count > 1` **et** `enable_vertical_pod_autoscaling = false` sont définis, en ciblant une utilisation du processeur de 70 % et de la mémoire de 80 %.

Mise en cache : `Services_GCP` provisionne Memorystore avec `create_redis` (par défaut `false`), `redis_tier` (par défaut `BASIC` contre `STANDARD_HA`), `redis_memory_size_gb` (par défaut `1`), avec l'authentification (AUTH) activée. Côté application, `enable_redis` (valeur par défaut App_CloudRun `true`) injecte les variables d'environnement `REDIS_HOST`/`REDIS_PORT` (ainsi que `REDIS_URL` lorsqu'elle est déductible) — définissez `redis_host` sur l'adresse IP de Memorystore, sinon le module se replie sur le Redis de la VM NFS partagée. CDN : `enable_cdn` (par défaut `false`) place le service derrière un équilibreur de charge d'application externe mondial (l'accès entrant - ingress - est automatiquement forcé à `internal-and-cloud-load-balancing`).

Équilibrage de charge et affinité de session : Cloud Run ne nécessite aucun équilibreur de charge pour un service de base ; les modules n'ajoutent un équilibreur de charge d'application externe mondial que lorsque vous avez besoin de fonctionnalités de périphérie (`enable_cloud_armor`, `enable_cdn`, domaines personnalisés). Sur GKE, le Service est un `LoadBalancer` par défaut et `enable_custom_domain` bascule vers un équilibreur de charge L7 mondial Gateway API. L'affinité de session est activée par défaut de manière stricte sur le service Cloud Run et définie par `session_affinity` (par défaut `"ClientIP"`) sur le Service GKE — sachez que l'affinité de Cloud Run repose sur les meilleurs efforts (best-effort, basée sur les cookies) et n'est pas garantie.

Basculement (failover) et réplication : `Services_GCP` expose directement le choix entre zonal et régional — `postgres_database_availability_type = "REGIONAL"` (veille synchrone dans une autre zone, basculement automatique), `create_postgres_read_replica` (réplicas asynchrones, placés dans la deuxième région de `availability_regions` lorsqu'elle est spécifiée — localité des lectures inter-régions et reprise après sinistre), et `redis_tier = "STANDARD_HA"` (Memorystore répliqué). Cloud Run est en soi un service régional qui répartit automatiquement les instances entre les zones ; les clusters Autopilot sont régionaux.

Orchestration : `cron_jobs` (App_CloudRun) déploie chaque entrée sous forme de job Cloud Run avec un déclencheur Cloud Scheduler (cron `schedule`, `paused` pour suspendre) — la composante Cloud Scheduler de l'objectif. Les Workflows et Cloud Tasks ne sont pas provisionnés par les modules, et Eventarc n'apparaît que dans le mécanisme de rotation des secrets (voir le point 1.2).

**Essayez par vous-même**

1. Dans le portail, définissez `max_instance_count = 3` et redéployez. Dans **Console > Cloud Run > votre service > Revisions**, remarquez qu'une nouvelle révision a été créée — les modifications de configuration créent toujours des révisions.
2. Déployez une modification mineure (par exemple, une nouvelle entrée `environment_variables`), puis définissez `traffic_split` pour envoyer 10 % du trafic vers la nouvelle révision :

   ```bash
   gcloud run revisions list --service=<service-name> --region=us-central1
   gcloud run services update-traffic <service-name> --region=us-central1 \
     --to-revisions=<old-revision>=90,<new-revision>=10
   gcloud run services describe <service-name> --region=us-central1 \
     --format="yaml(status.traffic)"
   ```

   (Effectuer cette opération via la variable `traffic_split` permet de maintenir l'état Terraform comme faisant autorité ; l'interface en ligne de commande (CLI) est celle testée à l'examen.)
3. Basculez `cpu_always_allocated = false`, appliquez et inspectez la révision : l'onglet **Console > Cloud Run > service > Revisions > Containers tab** indique « CPU is only allocated during request processing » (Le processeur est uniquement alloué pendant le traitement des requêtes).
4. Générez de la charge (`hey` ou une boucle de `curl`) et observez **Cloud Run > service > Metrics > Container instance count** grimper vers 3 puis redescendre à 0.
5. Vous savez que cela a fonctionné lorsque le graphique de trafic de l'onglet Revisions affiche la répartition 90/10 et que le nombre d'instances revient à zéro une fois la charge arrêtée.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Une API sensible à la latence sur Cloud Run présente des pics de p99 à 4 secondes après des périodes d'inactivité. Quels sont les deux paramétrages qui résolvent ce problème, et quel est le compromis en termes de coûts ?</summary>

A : Définissez `min_instance_count >= 1` pour conserver une instance chaude (ce qui élimine les démarrages à froid et facture l'instance inactive en continu) et configurez `cpu_always_allocated = true` pour que l'initialisation en arrière-plan ne soit pas bridée entre les requêtes. Le compromis consiste à payer le temps d'instance même en l'absence de trafic — c'est l'exact opposé de la valeur par défaut de mise à l'échelle à zéro.
</details>

<details>
<summary>Q2 : Vous devez déployer une modification risquée auprès de 5 % des utilisateurs avec un retour arrière immédiat (rollback). Comment procédez-vous sur Cloud Run sans équilibreur de charge ?</summary>

R : Déployez la modification en tant que nouvelle révision et utilisez la répartition du trafic basée sur les révisions (`traffic_split` / `gcloud run services update-traffic`) pour y acheminer 5 %, éventuellement avec un `tag` pour obtenir une URL de test directe. Le retour arrière (rollback) consiste à acheminer 100 % du trafic vers la révision précédente — aucun build ni redéploiement n'est nécessaire, car les révisions sont immuables. La même répartition peut servir à un test A/B, mais l'objectif diffère : un déploiement canari (canary) cherche à savoir si la nouvelle version est sûre, un test A/B cherche à déterminer quelle version offre de meilleures performances. Cloud Run attribue les requêtes par pourcentage. Par conséquent, activez l'affinité de session (session affinity) ou effectuez le routage par en-tête ou cookie au niveau d'un équilibreur de charge lorsqu'un utilisateur doit continuer à voir la même variante.
</details>

<details>
<summary>Q3 : Dans quel cas choisiriez-vous App_GKE plutôt qu'App_CloudRun pour le même conteneur ?</summary>

A : Lorsque la charge de travail nécessite un stockage stable par pod (StatefulSet via `stateful_pvc_enabled`), des contrôles natifs Kubernetes (NetworkPolicy, ResourceQuota, PDB, topologie de répartition), des protocoles longue durée non-HTTP, ou des sidecars que vous définissez vous-même. Cloud Run l'emporte pour les requêtes HTTP sans état par rafales en raison de la mise à l'échelle à zéro et de la facturation par requête.
</details>

**Au-delà des modules** — L'examen teste également la conception d'API et les modèles asynchrones que les modules n'implémentent pas : le versioning d'API et les spécifications OpenAPI derrière **API Gateway** ou **Apigee**, y compris leur limitation de débit (quotas / coupures de trafic ou spike arrest), l'authentification par clé d'API/JWT et les analyses d'API (essayez `gcloud api-gateway gateways list` dans un projet bac à sable), le code d'application gRPC (l'aspect plateforme est couvert — `container_protocol = "h2c"` est l'équivalent module de `gcloud run deploy --use-http2` — mais l'écriture du service/client gRPC relève de l'étude personnelle), la publication/souscription **Pub/Sub** et les choix entre flux poussés (push) et tirés (pull), **Cloud Tasks** pour un dispatching limité par débit, **Workflows** pour l'orchestration multi-étapes, et les déclencheurs **Eventarc** (les modules n'utilisent Eventarc qu'en interne pour la rotation des secrets). Sachez identifier quand chaque orchestrateur convient : Cloud Scheduler pour les déclencheurs temporels, Cloud Tasks pour le dispatching explicite par tâche avec nouvelles tentatives et contrôle de débit, Eventarc pour réagir aux événements, Workflows pour séquencer des appels avec gestion de l'état et des erreurs. Étudiez également la répartition du trafic sur **GKE** (Gateway API pondéré `backendRefs` entre deux Services, ou un maillage — le HTTPRoute du module cible un seul backend), ainsi que l'ajustement de la concurrence sur Cloud Run (`--concurrency`) puisque les modules fixent la valeur par défaut à 80.

**⚠️ Piège d'examen** — L'association « Min instances = 0 » et « CPU always allocated » (Processeur toujours alloué) est une contradiction que les candidats ratent : avec `min_instance_count = 0`, vous payez toujours le temps d'instance complet tant que des instances existent si le processeur est constamment alloué. La mise à l'échelle à zéro ne fait économiser de l'argent entre les requêtes que si les instances s'arrêtent réellement.

---

## 1.2 Conception d'applications sécurisées {#12-designing-secure-applications}

> ⏱ ~75 min · 💰 faible (quelques centimes pour Secret Manager ; clés KMS ~0,06 $/clé/mois ; IAP gratuit) · ⚙️ Nécessite : Profil Hardened edge (`enable_iap`, `enable_auto_password_rotation`) ; ajoutez `enable_binary_authorization` sur les deux modules

**Pourquoi l'examen s'y intéresse** — Les questions de sécurité du PCD portent sur *l'endroit où résident les identifiants et qui peut appeler quoi* : les secrets doivent parvenir au code au moment de l'exécution (jamais intégrés aux images ou à l'état), l'authentification de l'utilisateur final doit intervenir avant que le trafic n'atteigne l'application (IAP), et seules des images dont la construction est prouvée doivent s'exécuter (Binary Authorization). On attend de vous que vous sachiez quel mécanisme résout quel problème, et non que vous administriez l'organisation.

**Comment RAD l'implémente** —

*Les secrets à l'exécution.* `secret_environment_variables` (dictionnaire associant nom de variable d'environnement et nom de secret Secret Manager) est restitué sur le service Cloud Run sous la forme d'une référence de secret épinglée à la version `latest` — le texte en clair n'entre jamais dans l'état Terraform ni dans l'image. Le mot de passe de la base de données est généré automatiquement (`database_password_length`, par défaut 32 dans App_CloudRun) et stocké dans Secret Manager par la couche de gestion des secrets de la plateforme. Sur GKE, les secrets arrivent via l'extension Secret Manager : la plateforme crée un `SecretProviderClass` (fournisseur `gke`) qui synchronise les secrets Secret Manager dans un Secret Kubernetes que les pods consomment via `secretKeyRef` — l'extension elle-même (`secret-manager+secret-sync-v1`) est activée sur le cluster via gcloud.

*Rotation.* `secret_rotation_period` (par défaut `"2592000s"` = 30 jours) configure la notification de rotation de Secret Manager. Seule, elle se contente de publier sur un sujet Pub/Sub ; `enable_auto_password_rotation` (par défaut `false`) boucle la boucle : un déclencheur Eventarc active un service Cloud Run de répartition qui exécute un job Cloud Run de rotation. La logique de rotation repose sur une double version sans interruption de service (zero-downtime) : `ALTER USER` d'abord, ajout de la nouvelle version du secret, attente pendant `rotation_propagation_delay_sec` (par défaut `90`), puis *désactivation* (et non destruction) de l'ancienne version afin que `latest` reste sans ambiguïté et que le retour arrière (rollback) soit toujours possible.

*IAP.* `enable_iap` (par défaut `false`) active IAP pour le service Cloud Run v2 (phase de lancement BETA). Une validation au moment du plan exige au moins une entrée dans `iap_authorized_users` ou `iap_authorized_groups` ; la plateforme accorde `roles/run.invoker` à l'agent de service IAP et `roles/iap.httpsResourceAccessor` à vos principaux (principals). Sans IAP, les services publics reçoivent une liaison `allUsers` → `roles/run.invoker`. Sur GKE, IAP requiert en outre `iap_oauth_client_id`, `iap_oauth_client_secret` et `iap_support_email`.

*Chaîne d'approvisionnement.* `enable_binary_authorization` avec `binauthz_evaluation_mode` (par défaut `"ALWAYS_ALLOW"`, les options incluant `REQUIRE_ATTESTATION` et `ALWAYS_DENY`) crée un attesteur adossé à KMS ; le pipeline CI signe les images (voir la section 2). `enable_vulnerability_scanning` (Services_GCP, par défaut `false`) active l'analyse d'Artifact Analysis pour le dépôt partagé.

*Protection de la périphérie (Edge).* `enable_cloud_armor` (par défaut `false`) déploie une règle WAF (`{service}-waf-policy`) dotée de règles OWASP préconfigurées (injections SQL, XSS, LFI/RCE), d'Adaptive Protection et d'une limite de débit de 500 requêtes/min/IP derrière un équilibreur de charge HTTPS mondial. **`application_domains` est facultatif** — si aucun n'est défini, le module dérive un certificat géré par Google `<ip-dashed>.nip.io` sans configuration préalable, de sorte que l'équilibreur de charge dispose toujours d'un nom d'hôte. La contrainte opérationnelle s'exerce dans l'autre *sens* : `enable_cdn = true` nécessite `enable_cloud_armor = true`, car le CDN se rattache à l'équilibreur de charge que provisionne Cloud Armor. La limitation de débit de Cloud Armor est l'équivalent le plus proche dans les modules de la limitation de débit applicative associée par l'examen à Apigee/API Gateway (1.1). Fonctionnalités de durcissement supplémentaires : `enable_cmek` (Services_GCP, par défaut `false`) pour les clés gérées par le client (CMEK) avec `cmek_key_rotation_period` par défaut `7776000s` (90 jours), `enable_audit_logging` (par défaut `false`) pour les journaux d'audit DATA_READ/DATA_WRITE, et `enable_network_segmentation` (App_GKE, par défaut `false`) pour les NetworkPolicies délimitées par espace de noms.

*Rétention des données.* Les entrées `storage_buckets` acceptent `lifecycle_rules` (conditions d'âge, de version plus récente et de transition de classe de stockage) — Object Lifecycle Management, rendu par la couche de stockage d'objets de la plateforme. Les **stratégies de rétention** des buckets et le **verrouillage de la politique de rétention** (WORM) ne sont pas exposés par les modules.

*Gestion des vulnérabilités.* `enable_vulnerability_scanning` (Services_GCP) active Artifact Analysis pour le dépôt partagé, et `enable_security_command_center` / `enable_scc_notifications` (Services_GCP, par défaut `false`, réservé aux projets "bring-your-own project") activent Security Command Center et acheminent ses conclusions (findings) vers un sujet Pub/Sub. Les modules affichent ces conclusions ; les *résoudre* — reconstruire sur une image de base corrigée, mettre à jour une dépendance, redéployer — constitue la compétence de développeur évaluée à l'examen.

*Communication de service à service.* La sortie (egress) de Cloud Run utilise la **sortie VPC directe** (`vpc_egress_setting`, par défaut `"PRIVATE_RANGES_ONLY"` ; pas de connecteur Serverless VPC Access), Cloud SQL et Memorystore sont atteints via un **accès aux services privés** (pas d'adresse IP publique), `enable_network_segmentation` (App_GKE) ajoute des NetworkPolicies Kubernetes, et `configure_cloud_service_mesh` (Services_GCP) avec `configure_service_mesh` (App_GKE) activent Cloud Service Mesh avec injection de sidecar — les paramètres du maillage nécessitent un projet apporté par vos soins (Bring-Your-Own Project ; les API GKE Enterprise ne sont pas autorisées dans les projets gérés par RAD). Chaque charge de travail s'exécute sous un compte de service dédié respectant le principe du moindre privilège (section 4.2).

**Essayez par vous-même**

1. Ajoutez un secret personnalisé : créez `MY_API_KEY` dans **Console > Security > Secret Manager**, puis définissez `secret_environment_variables = { MY_API_KEY = "<secret-name>" }` et redéployez. Vérifiez dans **Cloud Run > service > Revisions > Variables & Secrets** qu'il indique « Secret reference » et non une valeur en clair.
2. Activez la rotation (`enable_auto_password_rotation = true`) et inspectez les composants en action :

   ```bash
   gcloud secrets list --filter="name~rotation OR name~password"
   gcloud secrets versions list <db-password-secret-name>
   gcloud eventarc triggers list --location=us-central1
   gcloud run jobs list --region=us-central1   # look for the rotator job
   ```

3. Activez l'IAP avec votre utilisateur dans `iap_authorized_users`, puis prouvez la mise en place de la barrière de sécurité :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" https://<service-url>/        # 302/403 anonymous
   curl -s -o /dev/null -w "%{http_code}\n" \
     -H "Authorization: Bearer $(gcloud auth print-identity-token)" https://<service-url>/
   ```

4. Vous savez que cela a fonctionné lorsque la liste des versions de secrets affiche une nouvelle version ENABLED (activée) et une version précédente DISABLED (désactivée) après le déclenchement d'une rotation, et que les requêtes anonymes cessent de renvoyer le code 200 une fois l'IAP activé.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Votre application lit DB_PASSWORD à partir d'une variable d'environnement provenant de Secret Manager avec la version « latest ». Une rotation écrit une nouvelle version alors que 20 instances sont en cours d'exécution. Que se passe-t-il, et comment la conception RAD évite-t-elle une panne ?</summary>

A : Les instances en cours d'exécution conservent la valeur qu'elles ont résolue au démarrage — les références de secrets dans les variables d'environnement se résolvent au démarrage de l'instance, et non à chaque requête. Le mécanisme de rotation évite les dysfonctionnements en gérant une double version : la base de données accepte le nouveau mot de passe (`ALTER USER`) avant que la nouvelle version du secret ne soit publiée, l'ancienne version du secret n'est désactivée qu'après un délai de propagation, et la charge de travail est redémarrée pour que les nouvelles instances récupèrent la version « latest ». Une réponse d'examen doit mentionner que les secrets de type variable d'environnement nécessitent une nouvelle révision ou un redémarrage pour être actualisés.
</details>

<details>
<summary>Q2 : Une équipe doit garantir que seules les images construites par son pipeline CI s'exécutent en production. Quelles sont les deux variables RAD qui permettent de réaliser cela, et que se passe-t-il pour une image poussée manuellement ?</summary>

A : `enable_binary_authorization = true` et `binauthz_evaluation_mode = "REQUIRE_ATTESTATION"`. Le pipeline CI signe chaque image avec l'attesteur adossé à KMS après la construction ; une image construite localement et poussée directement vers Artifact Registry ne possède pas d'attestation, l'admission est donc refusée au moment du déploiement (l'application est configurée en mode blocage et journal d'audit - block-and-audit-log).
</details>

<details>
<summary>Q3 : Vous activez `enable_cloud_armor = true` sans définir `application_domains`. Que se passe-t-il ?</summary>

A : Le déploiement s'effectue avec succès. Le module provisionne automatiquement un certificat SSL géré par Google `<ip-dashed>.nip.io` sans configuration préalable (`security.tf`, `use_nip_io` / `nip_io_cert`), de sorte que l'équilibreur de charge HTTPS mondial dispose toujours d'un nom d'hôte auquel se lier. Un nom de domaine est facultatif et non obligatoire.

La validation qui exigeait auparavant un domaine à cet endroit a été **supprimée** — `App_CloudRun/validation.tf` le conserve uniquement sous la forme du commentaire 19 : « (removed) Cloud Armor no longer requires a custom domain ».

La contrainte qui *existe* s'exerce dans l'autre sens : **`enable_cdn = true` requiert `enable_cloud_armor = true`** (précondition 26). Cloud CDN se rattache à l'équilibreur de charge HTTPS mondial que provisionne Cloud Armor ; sans celui-ci, il n'y a aucun backend auquel rattacher le CDN.
</details>

**Au-delà des modules** — Étudiez Identity Platform (authentification des utilisateurs finaux / CIAM — les modules ne gèrent que l'IAP pour les identités Google), les flux de tokens OAuth 2.0/OIDC, la validation des JWT et la différence entre les jetons d'accès (access tokens) et les jetons d'identité (ID tokens), Workload Identity Federation (du code exécuté en dehors de Google Cloud échange son propre token OIDC ou SAML contre des identifiants de courte durée, de sorte qu'aucune clé de compte de service n'est stockée), l'AlloyDB Auth Proxy (les modules connectent uniquement Cloud SQL via un proxy d'authentification), les politiques de conservation des buckets Cloud Storage et le verrouillage de conservation (retention lock), les URL signées par rapport à IAM pour l'accès aux objets, ainsi que Web Security Scanner. Les contrôles de service VPC (VPC Service Controls) existent dans les modules (`enable_vpc_sc`, en mode simulation (dry-run) par défaut, avec des exclusions de sondes de permissions gracieuses), mais les questions de conception de périmètre vont plus loin — lisez la documentation sur les règles d'entrée/sortie (ingress/egress) de VPC-SC.

**⚠️ Piège d'examen** — `secret_rotation_period` seul ne fait pivoter absolument rien. Il programme uniquement une *notification* Pub/Sub. Quelque chose doit consommer cette notification et écrire une nouvelle version — dans RAD, il s'agit de `enable_auto_password_rotation` ; à l'examen, il s'agit d'« une fonction/un job de rotation que vous implémentez ».

---

## 1.3 Stockage et accès aux données {#13-storing-and-accessing-data}

> ⏱ ~60 min · 💰 modéré — Cloud SQL `db-g1-small` constitue le coût de base dominant ; REGIONAL le double approximativement ; Filestore `BASIC_HDD` 1 TiB est significatif · ⚙️ Requiert : Base serverless (définit `create_postgres = true`)

**Pourquoi l'examen s'y intéresse** — Les questions de sélection de stockage vous fournissent des exigences relatives à la structure des données (data shape), à la cohérence et à l'échelle, et attendent le produit adéquat : OLTP relationnel → Cloud SQL/AlloyDB, documents avec synchronisation mobile → Firestore, colonnes larges / séries temporelles à l'échelle du pétaoctet → Bigtable, relationnel mondial → Spanner, objets binaires (blobs) → Cloud Storage, stockage éphémère rapide → Memorystore. Le PCD y ajoute l'angle développeur : comment le code se *connecte* à chacun d'eux (abordé en 4.1), et quelle cohérence il observe.

**Comment RAD l'implémente** — `Services_GCP` provisionne le catalogue ; les modules d'application le consomment :

| Variable (Services_GCP) | Valeur par défaut | Ce que vous obtenez |
|---|---|---|
| `create_postgres` | `false` (les profils définissent `true`) | Cloud SQL Postgres (`postgres_database_version` par défaut `POSTGRES_17`), IP privée uniquement, SSL `ENCRYPTED_ONLY`, PITR avec 7 jours de rétention des journaux, 7 sauvegardes quotidiennes |
| `postgres_database_availability_type` | `ZONAL` | définissez `REGIONAL` pour obtenir un réplica de haute disponibilité (HA) avec basculement automatique |
| `create_postgres_read_replica` | `false` | réplica(s) de lecture (`postgres_read_replica_count` par défaut `1`) pour la mise à l'échelle des lectures |
| `create_mysql` | `false` | MySQL (`MYSQL_8_4`), récupération basée sur les journaux binaires (binlog, pas de configuration PITR) |
| `enable_alloydb` | `false` | Cluster AlloyDB + instance principale ; `enable_alloydb_read_pool` ajoute un pool de lecture (réservé aux projets "bring-your-own project" ; les modules d'application ne s'y connectent pas) |
| `create_firestore` | `false` | Base de données Firestore en mode Native (édition Enterprise) — provisionnement uniquement |
| `create_redis` | `false` | Memorystore Redis ; persistance `redis_persistence_mode` par défaut `DISABLED` |
| `create_filestore_nfs` | `false` | Filestore (`filestore_tier` par défaut `BASIC_HDD`, `filestore_capacity_gb` par défaut `1024`) |
| `create_network_filesystem` | `true` | VM NFS+Redis e2-small autogérée avec disque persistant et instantanés quotidiens |

Le stockage d'objets réside dans les modules d'application : `storage_buckets` (une liste de définitions de buckets gérée par la couche de stockage d'objets de la plateforme) crée des buckets GCS dotés du versioning, de règles de cycle de vie (âge, décompte des versions plus récentes, transitions de classes de stockage), de CORS, d'un paramètre `public_access_prevention` par bucket, et d'une gestion IAM du moindre privilège (`roles/storage.objectAdmin` accordée par bucket au compte de service de l'application). `gcs_volumes` monte les buckets dans le conteneur via GCS Fuse (gen2 requis), de sorte que le code peut utiliser des appels de système de fichiers standard.

Points de cohérence à retenir : Cloud SQL est fortement cohérent (strongly consistent) sur l'instance principale ; les réplicas de lecture accusent un décalage asynchrone. L'instance Postgres de RAD active PITR (restauration à un instant dans le passé) *en plus* des sauvegardes quotidiennes — ce sont des réponses d'examen distinctes. Le niveau Redis `BASIC` n'a pas de réplication et perd les données en cas de redémarrage, sauf si la persistance RDB/AOF est activée ; le module impose même au moment du plan qu'une instance STANDARD_HA de production ne doit pas comporter de persistance `DISABLED`.

**Essayez par vous-même**

1. Inspectez la base de données créée par le profil de base (baseline) :

   ```bash
   gcloud sql instances describe <instance-name> \
     --format="yaml(settings.availabilityType, settings.backupConfiguration, ipAddresses)"
   ```

   Confirmez `availabilityType: ZONAL`, `pointInTimeRecoveryEnabled: true`, et l'absence d'adresse IP publique.
2. Définissez `postgres_database_availability_type = "REGIONAL"` dans le portail et réappliquez la configuration ; la sortie de la commande describe indique désormais une zone secondaire. (Cette opération redémarre l'instance — effectuez-la dans le cadre d'un lab.)
3. Ajoutez un bucket via `storage_buckets` avec une règle de cycle de vie, puis vérifiez :

   ```bash
   gcloud storage buckets describe gs://<bucket-name> \
     --format="yaml(lifecycle_config, versioning, public_access_prevention)"
   ```

4. Vous savez que cela a fonctionné lorsque le bucket affiche votre règle de cycle de vie et `versioning: enabled`, et que l'instance SQL indique le statut REGIONAL avec une zone de réplica de basculement.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Une application doit survivre à une panne de zone sans aucune perte de données sur son stockage relationnel. Les sauvegardes quotidiennes sont déjà activées. Quelle modification est requise et pourquoi les sauvegardes ne suffisent-elles pas ?</summary>

A : Définissez `postgres_database_availability_type = "REGIONAL"` — la réplication synchrone vers un réplica de secours dans une autre zone assure un basculement automatique sans perte de données. Les sauvegardes (et même PITR) sont des mécanismes de récupération comportant un temps de restauration et une perte potentielle de données remontant aux derniers journaux de transactions ; elles n'assurent pas la haute disponibilité.
</details>

<details>
<summary>Q2 : Un catalogue de produits présente un ratio de lecture/écriture de 50:1 et l'instance principale Cloud SQL sature au niveau du processeur. Classez par ordre de préférence les options RAD.</summary>

A : Ajoutez d'abord la mise en cache Memorystore (`create_redis = true` + `enable_redis` côté application) — cela élimine entièrement les lectures répétées et constitue la solution la moins coûteuse. En second lieu, utilisez `create_postgres_read_replica = true` pour décharger les lectures restantes (le code doit acheminer les lectures vers le réplica et tolérer le décalage de réplication). La mise à l'échelle verticale (`postgres_tier`) constitue la solution de repli car elle a une limite supérieure et voit son coût croître de manière linéaire.
</details>

<details>
<summary>Q3 : Pourquoi un développeur pourrait-il choisir `gcs_volumes` (GCS Fuse) plutôt que la bibliothèque cliente Cloud Storage ?</summary>

A : Fuse permet à du code non modifié d'utiliser des sémantiques de système de fichiers (ce qui est pratique pour les applications existantes / legacy, les fichiers de modèles de Machine Learning, les actifs statiques au démarrage) au détriment des caractéristiques de performance du stockage d'objets et des cas limites POSIX. La bibliothèque cliente est la bonne réponse pour les E/S d'objets à haut débit, les URL signées et les opérations sur les métadonnées. Fuse nécessite `execution_environment = "gen2"` sur Cloud Run — ce point est validé au moment du plan.
</details>

**Au-delà des modules** — Spanner (tables entrelacées, prévention des points chauds sur les clés primaires, cohérence externe forte), Bigtable (conception des clés de lignes, modèle à index unique, cohérence à terme (eventual consistency) entre clusters répliqués), la conception de schémas AlloyDB et la cohérence des pools de lecture, la forte cohérence en lecture après écriture (strong read-after-write consistency) de Cloud Storage, les chemins d'écriture BigQuery pour les charges de travail d'analytique et d'IA/ML (Storage Write API vs streaming vs charges par lots), ainsi que la génération d'URL signées (`blob.generate_signed_url`, nécessite `roles/iam.serviceAccountTokenCreator` ou une clé) sont tous absents des modules et font l'objet de questions à l'examen. La base de données Firestore peut être créée ici (`create_firestore = true`), mais l'utilisation du kit de développement logiciel (SDK) — documents, index composites, écouteurs en temps réel, transactions — doit être pratiquée à l'aide des bibliothèques clientes ou de l'émulateur.

**⚠️ Piège d'examen** — Les sauvegardes ne remplacent pas PITR. Les sauvegardes quotidiennes restaurent un instantané à un moment précis ; PITR réapplique les journaux de transactions jusqu'à un horodatage arbitraire. L'instance Postgres de RAD dispose des deux ; l'instance MySQL de RAD s'appuie sur la journalisation binaire et ne possède aucune configuration PITR — une distinction que l'examen adore.
