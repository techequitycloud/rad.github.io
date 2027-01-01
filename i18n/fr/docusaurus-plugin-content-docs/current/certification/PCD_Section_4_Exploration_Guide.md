---
title: "Préparation PCD Section 4 : Intégration des services Google Cloud"
description: "Préparez-vous à la section 4 de l'examen PCD — intégration d'applications avec les services Google Cloud — grâce à des labs de déploiement RAD pratiques sur Google Cloud."
---

<!-- translated-from: docs/certification/PCD_Section_4_Exploration_Guide.md @ ab01ef0f sha256:24d6a10766aa -->

# Guide de préparation à la certification PCD : Section 4 — Intégration d'applications avec les services Google Cloud (~21 % de l'examen) {#pcd-certification-preparation-guide-section-4--integrating-applications-with-google-cloud-services-21-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/pcd_section4.png" alt="PCD Certification Preparation Guide: Section 4 — Integrating applications with Google Cloud services (~21% of the exam)" style={{maxWidth: "100%", borderRadius: "8px"}} />

> 📚 **Guide d'examen officiel :** [Certification Professional Cloud Developer](https://cloud.google.com/learn/certification/cloud-developer) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Cette section utilise les surfaces d'intégration que les modules socles (Foundation) configurent pour vous : la connectivité aux bases de données et la configuration d'exécution (le service Cloud Run d'App_CloudRun et le sidecar proxy GKE), l'identité (la configuration des comptes de service GKE, Workload Identity Federation dans `Services_GCP` et la couche IAM de la plateforme), ainsi que la surveillance (les couches de surveillance et de tableaux de bord de la plateforme). Déployez le profil **Serverless baseline** ; ajoutez le profil **Kubernetes lab** pour les exercices Workload Identity (consultez la [carte des labs](PCD_Certification_Guide.md)).

---

## 4.1 Intégration d'applications avec les services de données et de stockage {#41-integrating-applications-with-data-and-storage-services}

> ⏱ ~60 min · 💰 aucun coût supplémentaire par rapport au profil déployé · ⚙️ Prérequis : Serverless baseline (Postgres + volume Cloud SQL activés par défaut)

**Pourquoi l'examen aborde ce sujet** — Les questions d'intégration sont concrètes : quelle chaîne de connexion le code utilise-t-il, d'où vient le mot de passe, quel rôle IAM le compte de service nécessite-t-il et que se passe-t-il à l'échelle (limites de connexions, comportement du proxy). Le modèle Cloud SQL Auth Proxy — authentifié par IAM, chiffré par TLS, sans liste d'autorisation d'IP — est la réponse canonique, et vous devez en connaître à la fois la forme Cloud Run (volume de socket géré) et la forme GKE (conteneur sidecar).

**Comment RAD l'implémente** —

*Connectivité aux bases de données.* Sur Cloud Run, `enable_cloudsql_volume` (par défaut `true`) attache le volume Cloud SQL géré monté à `cloudsql_volume_mount_path` (par défaut `/cloudsql`) ; l'application se connecte via le socket Unix `/cloudsql/<project>:<region>:<instance>`. Sur GKE, le même indicateur injecte un sidecar `cloud-sql-proxy` (image mise en miroir dans Artifact Registry, démarré avec `--private-ip`, pré-arrêt graceful via `/quitquitquit`) et l'application se connecte à localhost. Désactivez l'indicateur pour vous connecter directement via une IP privée — le module définit alors `DB_HOST` sur l'adresse privée de l'instance.

*Injection de configuration d'exécution.* App_CloudRun assemble les variables d'environnement visibles par le conteneur sans qu'aucun code n'ait à connaître Terraform : `APP_NAME`, `APP_VERSION`, `DB_NAME`, `DB_USER`, `DB_PORT`, `DB_HOST` (chemin du socket ou IP privée), `CLOUDRUN_SERVICE_URL`, ainsi que `NFS_SERVER_IP` lorsque NFS est activé et `REDIS_HOST`/`REDIS_PORT`/`REDIS_URL` lorsque `enable_redis` est actif. Le mot de passe n'apparaît jamais en clair : `DB_PASSWORD` arrive sous forme de référence Secret Manager. Tous les *noms* de variables d'environnement peuvent être remplacés (`db_password_env_var_name`, `db_host_env_var_name`, etc.) afin que les images d'application existantes ne nécessitent aucune modification.

*Cycle de vie du schéma et des données.* `initialization_jobs` (par défaut : un job `db-init` exécutant un script d'initialisation de base de données sur `postgres:15-alpine` avec `execute_on_apply = true`) gère les migrations et l'alimentation initiale (seeding) avec l'ordre `depends_on_jobs`. `enable_backup_import` restaure un dump depuis GCS ou Google Drive (`backup_source`, `backup_file`, `backup_format`) ; `enable_postgres_extensions`/`enable_mysql_plugins` installent des extensions de base de données ; `enable_custom_sql_scripts` exécute du SQL arbitraire provenant d'un bucket. `Services_GCP` propose en outre `enable_cloudsql_iam_auth` (par défaut `false`), qui active l'indicateur de base de données d'authentification IAM (`cloudsql.iam_authentication` sur PostgreSQL, `cloudsql_iam_authentication` sur MySQL) et accorde `roles/cloudsql.instanceUser` — l'authentification de base de données IAM sans mot de passe mentionnée à l'examen.

*Intégration de fichiers et d'objets.* `gcs_volumes` monte des buckets via GCS Fuse (sémantique de système de fichiers ; gen2 uniquement), `enable_nfs` (par défaut `true`) monte l'export NFS partagé à `/mnt/nfs` pour les écritures partagées multi-instances, et `storage_buckets` provisionne des buckets avec un paramètre `roles/storage.objectAdmin` par bucket pour le compte de service de l'application — le chemin de la bibliothèque cliente.

**Essayez par vous-même**

1. Visualisez exactement ce que votre code voit :

   ```bash
   gcloud run services describe <service-name> --region=us-central1 \
     --format="yaml(spec.template.spec.containers[0].env, spec.template.spec.containers[0].volumeMounts)"
   ```

   Identifiez `DB_HOST` (un chemin `/cloudsql/...`), la référence secrète `DB_PASSWORD` et les montages de volumes.
2. Vérifiez l'IAM qui fait fonctionner le proxy — le compte de service a besoin de `roles/cloudsql.client` :

   ```bash
   gcloud projects get-iam-policy <project-id> \
     --flatten="bindings[].members" \
     --filter="bindings.members~cloudrun-sa" \
     --format="table(bindings.role)"
   ```

3. Observez l'exécution du job d'initialisation par défaut et lisez ses logs :

   ```bash
   gcloud run jobs executions list --job=<db-init-job-name> --region=us-central1
   gcloud logging read 'resource.type="cloud_run_job"' --limit=20
   ```

4. Sur le profil GKE, confirmez la présence du sidecar : `kubectl -n <namespace> get pod <pod> -o jsonpath='{.spec.containers[*].name}'` doit lister votre application et `cloud-sql-proxy`.
5. Vous savez que cela a fonctionné lorsque le conteneur de l'application résout `DB_HOST` vers le chemin du socket, que l'exécution de l'initialisation de la base de données indique `Succeeded` et que le pod GKE exécute deux conteneurs.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Cloud Run a mis à l'échelle jusqu'à 50 instances et Postgres a commencé à rejeter les connexions. L'instance utilise les indicateurs par défaut du module. Que s'est-il passé et quelles sont les solutions ?</summary>

A : Chaque instance détient son propre pool ; 50 instances multipliées par ne serait-ce qu'un petit pool dépassent l'indicateur `max_connections=200` défini par défaut sur l'instance Postgres RAD. Solutions dans l'ordre de l'examen : plafonner `max_instance_count`, réduire le pool par instance, augmenter `max_connections` (consomme de la mémoire) ou introduire un pooling côté serveur. L'Auth Proxy authentifie et chiffre — il ne fait pas de pooling pour vous.
</details>

<details>
<summary>Q2 : Pourquoi la plateforme exécute-t-elle les migrations de schéma sous forme de *job* Cloud Run plutôt qu'au démarrage du service ?</summary>

A : Un service peut monter à N instances simultanées — exécuter des migrations dans le point d'entrée provoque des conditions de concurrence (race conditions) entre N copies et ralentit les démarrages à froid. Un job (`initialization_jobs` avec `execute_on_apply`) exécute exactement `task_count` tâches une seule fois, peut être ordonnancé avec `depends_on_jobs`, relancé indépendamment (`max_retries`) et maintient le chemin de service rapide. Cette séparation entre l'exécution unique (« run-once ») et le service (« serve ») est une réponse de conception PCD standard.
</details>

<details>
<summary>Q3 : Une application a besoin d'un stockage partagé accessible en écriture sur toutes les instances Cloud Run. Comparez les deux options RAD.</summary>

A : `enable_nfs` monte un véritable système de fichiers POSIX (Filestore ou la machine virtuelle NFS de la plateforme) — correct pour les applications nécessitant un verrouillage de fichiers ou une sémantique de renommage, mais il s'agit d'un point unique de capacité et de débit. `gcs_volumes` (GCS Fuse) adosse le montage à un stockage d'objets — pratiquement illimité et moins cher, mais les écritures sont des transferts d'objets (pas d'écritures partielles ni de verrouillage). Les deux nécessitent `execution_environment = "gen2"`.
</details>

**Au-delà des modules** — Les modules ne créent aucun chemin de code pour la messagerie d'application ou les magasins de documents : entraînez-vous à écrire des applications qui publient et consomment avec les bibliothèques clientes **Pub/Sub** (publication avec attributs et paramètres de traitement par lots, abonnements de type pull vs push, délais d'accusé de réception, clés de mise en ordre, topics de lettres mortes, consommateurs idempotents), l'utilisation du SDK **Firestore** (documents, requêtes nécessitant des index composites, écouteurs en temps réel, transactions) et les modèles de bibliothèques clientes **Cloud Storage**, y compris les URL signées pour le téléchargement direct (upload/download) via le navigateur. Le seul élément Pub/Sub présent dans la plateforme est interne (topics de rotation des secrets et de Security Command Center) — utile à inspecter (`gcloud pubsub topics list`) mais ne constituant pas un modèle d'application.

**⚠️ Piège d'examen** — Le Cloud SQL Auth Proxy remplace la liste d'autorisation *réseau* et la gestion des certificats TLS, mais pas l'authentification à la base de données : le code présente toujours un utilisateur et un mot de passe de base de données (sauf si l'authentification de base de données IAM est activée). « Nous avons ajouté le proxy, pourquoi avons-nous encore besoin du mot de passe ? » permet de distinguer `roles/cloudsql.client` (connexion) de `roles/cloudsql.instanceUser` + authentification IAM (authentification/login).

---

## 4.2 Consommation des API Google Cloud {#42-consuming-google-cloud-apis}

> ⏱ ~60 min · 💰 aucun coût · ⚙️ Prérequis : Serverless baseline ; profil de lab Kubernetes pour Workload Identity ; `enable_workload_identity_federation = true` dans Services_GCP pour les étapes WIF

**Pourquoi l'examen aborde ce sujet** — Le guide actuel liste trois compétences pour la section 4.2 : activer des services Google Cloud, effectuer des appels d'API avec les options prises en charge (bibliothèques clientes Cloud, REST, gRPC, API Explorer) tout en regroupant les requêtes par lots (batching), restreindre les données renvoyées, paginer, mettre en cache les résultats, gérer les erreurs avec un backoff exponentiel et utiliser des comptes de service pour effectuer des appels d'API Cloud. La plupart des scénarios concernant l'appel d'API Google se résument à l'identité : le code doit utiliser les informations d'identification par défaut de l'application (Application Default Credentials - ADC) adossées au compte de service de l'exécution — jamais de fichiers de clés JSON. Vous devez savoir comment l'ADC se résout sur Cloud Run (serveur de métadonnées), sur GKE (Workload Identity), sur les machines de développeur (`gcloud auth application-default login`) et entièrement en dehors de Google Cloud (Workload Identity Federation). Le deuxième axe est l'autorisation : des rôles de moindre privilège sur la *ressource* (un secret spécifique, un bucket spécifique), et non sur le projet.

**Comment RAD l'implémente** —

*Comptes de service dédiés.* `Services_GCP` crée `cloudrun-sa-{prefix}`, `cloudbuild-sa-{prefix}`, `clouddeploy-sa-{prefix}`, `gke-sa-{prefix}` et `nfs-sa-{prefix}` — rien ne s'exécute sous le compte de service de calcul par défaut (default compute SA). La couche IAM de la plateforme applique le moindre privilège au niveau de la ressource : `roles/secretmanager.secretAccessor` accordé *par secret*, `roles/storage.objectAdmin` *par bucket* et `roles/iam.serviceAccountUser` pour les chaînes d'emprunt d'identité nécessaires au déployeur. Lorsque votre application a besoin de plus (par exemple Firestore), `additional_cloudrun_sa_roles` étend de manière déclarative la liste des rôles du compte de service Cloud Run.

*Workload Identity sur GKE.* App_GKE crée un compte de service Kubernetes (KSA) par espace de noms annoté `iam.gke.io/gcp-service-account: <gsa-email>` et lie `roles/iam.workloadIdentityUser` à `serviceAccount:{project}.svc.id.goog[<namespace>/<ksa>]`. Les pods utilisant ce KSA obtiennent des jetons sauvegardés par le GSA (compte de service Google) auprès du serveur de métadonnées — l'ADC fonctionne sans aucun fichier de clé, de manière identique au code sur Cloud Run.

*Workload Identity Federation (WIF).* `Services_GCP` (`enable_workload_identity_federation`, par défaut `false`) crée le pool `wif-pool` avec un fournisseur choisi par `wif_provider_type` (par défaut `"github"` → fournisseur `github-actions` ; également `gitlab` → `gitlab-ci`, ou `generic` pour tout émetteur OIDC). Toutes les identités du pool (`principalSet://.../*`) peuvent emprunter l'identité des comptes de service Cloud Build, Cloud Deploy et Cloud Run via `roles/iam.workloadIdentityUser` — une intégration continue (CI) sans clé depuis des systèmes externes, ce qui constitue le remplacement recommandé par l'examen pour les clés exportées.

*Autorisation de service à service.* L'accès à Cloud Run repose sur l'IAM sur `roles/run.invoker` : les services publics obtiennent une liaison `allUsers` ; les services protégés par IAP accordent quant à eu les droits d'appel (invoker) à l'agent de service IAP et `roles/iap.httpsResourceAccessor` à vos principaux. Appeler un service non public depuis un autre service implique de générer un *jeton d'identité (ID token)* pour le compte de service de l'appelant — les modules établissent la structure IAM ; le code de récupération du jeton est à votre charge.

**Essayez par vous-même**

1. Prouvez l'identité d'exécution depuis l'intérieur du service déployé (aucun SDK requis — c'est ce que fait l'ADC en arrière-plan) :

   ```bash
   # from your workstation, against the metadata-backed identity:
   gcloud run services describe <service-name> --region=us-central1 \
     --format="value(spec.template.spec.serviceAccountName)"
   ```

2. Sur GKE, inspectez la configuration de Workload Identity :

   ```bash
   kubectl -n <namespace> get sa -o yaml | grep -B2 "iam.gke.io/gcp-service-account"
   gcloud iam service-accounts get-iam-policy <gsa-email> \
     --format="table(bindings.role, bindings.members)"
   ```

   Vous devriez voir la liaison `roles/iam.workloadIdentityUser` pour `serviceAccount:<project>.svc.id.goog[<ns>/<ksa>]`.
3. Inspectez le pool WIF et le fournisseur, puis testez l'application des restrictions sur les appelants (invoker) :

   ```bash
   gcloud iam workload-identity-pools providers list \
     --workload-identity-pool=wif-pool --location=global
   gcloud run services get-iam-policy <service-name> --region=us-central1
   curl -s -o /dev/null -w "%{http_code}\n" \
     -H "Authorization: Bearer $(gcloud auth print-identity-token)" https://<service-url>/
   ```

4. Vous savez que cela a fonctionné lorsque l'annotation du KSA correspond au GSA dont la politique contient la liaison workloadIdentityUser, et que la commande curl authentifiée renvoie 200 là où une requête anonyme est rejetée (sur un service non public).

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Le service A sur Cloud Run doit appeler le service privé B. Quel rôle, sur quoi, pour qui — et quel type de jeton A envoie-t-il ?</summary>

A : Accordez au compte de service de A le rôle `roles/run.invoker` *sur le service B* (au niveau de la ressource, pas du projet). A récupère un **jeton d'identité (ID token)** avec pour audience l'URL de B (auprès du serveur de métadonnées, par exemple via la bibliothèque cliente ou `fetch_id_token`) et l'envoie dans un en-tête Bearer. Un jeton d'**accès (access token)** OAuth est la mauvaise réponse — la vérification IAM de Cloud Run valide les jetons d'identité.
</details>

<details>
<summary>Q2 : GitHub Actions doit pousser des images et créer des versions (releases) Cloud Deploy sans clé téléchargée. Quelle configuration RAD constitue la configuration idéale (« textbook ») ?</summary>

A : `enable_workload_identity_federation = true` avec `wif_provider_type = "github"`. Le workflow échange son jeton OIDC GitHub via le pool `wif-pool` / le fournisseur `github-actions` et emprunte l'identité de `cloudbuild-sa-*`/`clouddeploy-sa-*` (le module lie `roles/iam.workloadIdentityUser` pour le pool). Aucune information d'identification à longue durée de vie n'existe nulle part ; notez que le caractère générique `principalSet` du module est délibérément large — les réponses en production doivent restreindre la portée à `attribute.repository`.
</details>

<details>
<summary>Q3 : Les appels d'API Google d'un pod s'exécutent sous l'identité du nœud au lieu du GSA de l'application. Qu'est-ce qui manque ?</summary>

A : L'un des trois volets de Workload Identity : le pool de charges de travail du cluster, l'annotation KSA `iam.gke.io/gcp-service-account`, ou la liaison `roles/iam.workloadIdentityUser` sur le GSA pour `{project}.svc.id.goog[ns/ksa]` — ou bien la spécification du pod n'utilise pas le KSA annoté (`serviceAccountName`). Le module RAD configure les trois ; à l'examen, la liaison IAM manquante est le coupable le plus fréquent.
</details>

**Au-delà des modules** — Exercez-vous à la mécanique des bibliothèques clientes que les modules ne peuvent pas montrer : les nouvelles tentatives automatiques avec backoff exponentiel (intégrées dans les bibliothèques pour les erreurs 429/503), les itérateurs de pagination et les jetons de page, la restriction des données renvoyées à l'aide de masques de champs (`fields=` / `$fields`) et de réponses partielles, les requêtes par lots (par exemple, l'endpoint batch de l'API JSON Cloud Storage, le traitement par lots pour l'éditeur Pub/Sub), la mise en cache des résultats que vous relisez (ETags, un cache Memorystore), le choix entre les transports gRPC et REST, et l'essai d'appels dans **API Explorer** avant de les coder. Étudiez également l'activation des services (`gcloud services enable <api>.googleapis.com`), les échecs d'activation d'API (erreurs 403 `SERVICE_DISABLED` — la plateforme pré-active ses API, ce qui n'est pas le cas d'un projet vierge) et les erreurs de quota (erreurs 429 `RESOURCE_EXHAUSTED` → backoff ou augmentation de quota, et non des tempêtes de nouvelles tentatives).

**⚠️ Piège d'examen** — Jetons d'accès (Access tokens) vs jetons d'identité (ID tokens) : `gcloud auth print-access-token` autorise les appels aux *API* Google ; `gcloud auth print-identity-token` vous authentifie *auprès d'un service* (appelant Cloud Run, IAP). Les inverser génère des erreurs 401 qui ressemblent à un problème IAM manquant alors que ce n'en est pas un.

---

## 4.3 Dépannage et observabilité {#43-troubleshooting-and-observability}

> ⏱ ~60 min · 💰 faible — les alertes et les tableaux de bord sont gratuits à cette échelle ; le stockage des journaux augmente si vous activez les journaux d'audit DATA_READ · ⚙️ Prérequis : n'importe quel profil déployé ; définissez `support_users` pour recevoir des notifications

**Pourquoi l'examen aborde ce sujet** — Les questions de dépannage PCD vous présentent un symptôme (pic d'erreurs 5xx, régression de latence, boucle de redémarrage) et attendent de vous que vous choisissiez le bon outil dans le bon ordre : Explorateur de journaux (Logs Explorer) avec des filtres par type de ressource, métriques et alertes, tableaux de bord, puis outils au niveau du code (Trace, Error Reporting). Le guide actuel mentionne l'instrumentation du code avec des métriques, des journaux et des traces dans Google Cloud Observability, la gestion des incidents avec Error Reporting, l'utilisation d'ID de trace pour corréler les segments (spans) entre les services, et l'observabilité assistée par IA. La journalisation structurée et l'instrumentation sont des responsabilités de développeur directement testées à l'examen.

**How RAD implements it** — Les conteneurs écrivent leurs journaux sur stdout/stderr et Cloud Run/GKE les transfèrent automatiquement vers Cloud Logging — rien à configurer. Les modules ajoutent la couche d'alerte via la couche de surveillance de la plateforme :

- `support_users` crée des canaux de notification par e-mail ; les ressources de surveillance ne sont créées que lorsque `support_users`, `alert_policies`, ou une configuration de test de disponibilité active est définie.
- Alertes intégrées : utilisation du processeur (CPU) > 0,9 et utilisation de la mémoire > 0,9 (alignées sur le P99 sur 60 s), filtrées pour cibler votre service spécifique (`resource.labels.service_name` sur Cloud Run ; le module GKE applique des filtres axés sur Kubernetes).
- `alert_policies` ajoute des règles personnalisées de manière déclarative : chaque entrée correspond à `{ name, metric_type, comparison, threshold_value, duration_seconds, aggregation_period }` et le module restreint la portée du filtre au service déployé — par exemple `run.googleapis.com/request_latencies` avec `COMPARISON_GT` et `threshold_value = 1000`.
- La plateforme provisionne un tableau de bord Cloud Monitoring par déploiement (dispositions distinctes pour Cloud Run et GKE).
- `uptime_check_config` (par défaut `{ enabled = false, path = "/" }` — définissez `enabled = true` pour en provisionner un ; `check_interval` par défaut `"60s"`, `timeout` par défaut `"10s"`) provisionne un véritable test de disponibilité (uptime check) Cloud Monitoring nommé `<service>-uptime-check` (requête HTTP GET depuis plusieurs régions mondiales) ainsi qu'une règle `<service>-uptime-check-alert` sur `monitoring.googleapis.com/uptime_check/check_passed` (se déclenche après 300 s d'échec et notifie les canaux `support_users`). La création est conditionnée au moment du plan à l'accessibilité publique — Cloud Run sonde la première entrée `application_domains`, sinon l'hôte de l'équilibreur de charge nip.io, ou l'URL run.app lorsque `ingress_settings = "all"` est utilisé ; GKE sonde le domaine personnalisé via la passerelle Gateway (HTTPS:443) ou l'IP d'entrée (ingress) du service LoadBalancer via HTTP sur `service_port`. Les déploiements internes uniquement ne disposent d'aucun test, et `uptime_check_names` restitue en sortie le nom du test créé.

**Essayez par vous-même**

1. Générez du trafic et lisez les journaux à la manière d'un développeur :

   ```bash
   gcloud logging read \
     'resource.type="cloud_run_revision" AND resource.labels.service_name="<service-name>" AND severity>=WARNING' \
     --limit=20 --format="value(timestamp, severity, textPayload)"
   ```

   Dans **Console > Logging > Logs Explorer**, répétez l'opération avec le générateur de requêtes et remarquez que les lignes de journaux JSON deviennent des champs `jsonPayload.*` filtrables — émettez des journaux structurés depuis votre application pour en bénéficier gratuitement.
2. Ajoutez une alerte de latence via le portail : `alert_policies = [{ name = "p-latency", metric_type = "run.googleapis.com/request_latencies", comparison = "COMPARISON_GT", threshold_value = 1000, duration_seconds = 300 }]`, appliquez, puis vérifiez :

   ```bash
   gcloud alpha monitoring policies list --format="table(displayName, enabled)"
   gcloud monitoring dashboards list --format="value(displayName)"
   ```

3. Inspectez le test de disponibilité créé par le module (uniquement pour les déploiements accessibles publiquement) et confirmez que l'hôte sondé correspond à votre domaine ou à votre équilibreur de charge :

   ```bash
   gcloud monitoring uptime list-configs --format="table(displayName, httpCheck.path, period)"
   gcloud monitoring uptime describe <service-name>-uptime-check
   ```

4. Forcez une erreur (par exemple, en pointant temporairement `health_check_config.path` vers un chemin inexistant) et observez les redémarrages de vivacité dans **Cloud Run > service > Logs** ainsi que les graphiques de CPU/mémoire sur le tableau de bord créé par le module.
5. Vous savez que cela a fonctionné lorsque la règle d'alerte apparaît avec votre canal de messagerie attaché, et que le test de disponibilité créé par le module s'affiche en vert depuis plusieurs régions dans **Monitoring > Uptime checks**.

**Lab optionnel** — Dans [Bank of Anthos on GKE](https://docs.radmodules.dev/docs/labs/Bank_GKE), connectez-vous et effectuez un virement, puis ouvrez **Trace** et recherchez la requête. Suivez-la depuis `frontend` jusqu'aux services sous-jacents et nommez le span le plus lent.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Des utilisateurs signalent des erreurs 503 intermittentes, mais les journaux de votre application n'affichent rien à ces horodatages. Où devez-vous regarder ensuite sur Cloud Run ?</summary>

A : Les journaux de *requêtes* (request logs) et les métriques de la plateforme, et non les journaux de l'application : filtrez sur `resource.type="cloud_run_revision" AND httpRequest.status=503` — des erreurs 503 sans journal d'application signifient généralement que la requête n'a jamais atteint votre code (échecs de démarrage d'instance, dépassement de `max_instance_count` sous charge, ou expiration du délai de la requête / échecs de sonde). Corrélez avec `container/instance_count` et les échecs de la sonde de démarrage (startup probe) ; augmenter `max_instance_count` ou corriger la sonde de démarrage constitue la solution habituelle.
</details>

<details>
<summary>Q2 : Une alerte doit se déclencher lorsque le taux d'erreur dépasse 5 % pendant 5 minutes, en notifiant la liste d'astreinte. Associez ceci aux variables RAD.</summary>

A : Placez les adresses d'astreinte dans `support_users` (cela crée les canaux de notification) et ajoutez une entrée `alert_policies` sur `run.googleapis.com/request_count` filtrée sur les erreurs 5xx — bien que pour un *ratio*, honnêtement, les règles de seuil à métrique unique du module ne puissent pas l'exprimer ; vous devriez construire une condition basée sur un ratio (MQL/PromQL) directement dans Cloud Monitoring. Savoir à quel moment les seuils déclaratifs simples ne suffisent plus est en soi pertinent pour l'examen.
</details>

<details>
<summary>Q3 : Le traitement du paiement prend 4 s ; l'équipe de base de données jure que ses requêtes sont rapides. Quel outil permet de prouver où le temps est passé entre vos deux services Cloud Run ?</summary>

A : Cloud Trace avec propagation du contexte de trace distribuée — instrumentez les deux services avec OpenTelemetry (exportateur Cloud Trace), propagez l'en-tête `traceparent` lors de l'appel de service à service, et lisez la cascade (waterfall) pour voir quel segment (gestionnaire, appel aval, requête de base de données) est responsable de la latence. Les journaux et les métriques agrègent les données ; seule la traçabilité (tracing) montre la répartition par requête.
</details>

**Au-delà des modules** — Rien dans les modules n'instrumente le code applicatif : étudiez la configuration d'OpenTelemetry et la propagation des traces (Cloud Trace), l'écriture de l'ID de trace dans des entrées de journaux structurées (`logging.googleapis.com/trace`) afin que l'Explorateur de journaux corrèle les lignes de journaux avec les segments (spans) à travers les services, le regroupement automatique des stack traces par Error Reporting (fonctionne à partir des journaux stdout pour les runtimes majeurs) et la gestion de ses incidents (acquitter, résoudre, masquer, notifications), les métriques basées sur les journaux pour alerter sur des motifs de journaux, ainsi que l'observabilité assistée par IA — avec Gemini Cloud Assist expliquant les entrées de journaux et aidant à enquêter sur un incident depuis la console. Profiler (`google-cloud-profiler`) n'est plus nommé dans le guide mais reste un outil utile. Essayez également la surveillance SLO intégrée de Cloud Run (**Cloud Run > service > SLOs**) — rien de tout cela n'est provisionné par la plateforme.

**⚠️ Piège d'examen** — Ne présumez pas qu'une variable d'entrée implique qu'une ressource est provisionnée — vérifiez toujours dans le code source (les versions précédentes de la plateforme acceptaient `uptime_check_config` sans créer aucun test ; aujourd'hui, elle en provisionne un, mais uniquement pour les points de terminaison accessibles publiquement). À l'examen, le piège analogue consiste à supposer que Cloud Run « intègre » le tracing/profilage parce que l'agent *pourrait* s'exécuter — Trace obtient des segments automatiques pour les requêtes entrantes, mais la propagation inter-services et les segments personnalisés exigent que vous instrumentiez le code.
