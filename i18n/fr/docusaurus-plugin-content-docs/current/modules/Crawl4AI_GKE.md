---
title: "Crawl4AI sur GKE Autopilot"
description: "Référence de configuration pour déployer Crawl4AI sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Crawl4AI_GKE.md @ 3ab7d334 sha256:9b74adf87769 -->

# Crawl4AI sur GKE Autopilot {#crawl4ai-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Crawl4AI_GKE.png" alt="Crawl4AI on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Crawl4AI est un crawler et scraper web open-source optimisé pour les LLM. Ce module
déploie Crawl4AI sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md),
qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Crawl4AI et sur la manière
de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de
commande. Pour les mécanismes communs à toute application GKE — Workload Identity,
ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service
Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au
[guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Crawl4AI sur RAD, et comparaison {#what-crawl4ai-costs-on-rad-and-how-that-compares}

**Le module GKE Autopilot de Crawl4AI sur RAD coûte environ 164,69 $ US par mois dans un projet Google Cloud que vous possédez, plus des frais de module uniques de 175 crédits (17,50 $ US).** Crawl4AI est un crawler et scraper web open source, compatible LLM, pour les pipelines d'ingestion RAG. Pour le coût le plus bas, le [guide Cloud Run](Crawl4AI_CloudRun.md) exécute le même Crawl4AI pour environ 22,33 $ US par mois ; choisissez GKE ici seulement si Crawl4AI doit rester actif en continu, s'adapter à travers plusieurs pods, ou fonctionner aux côtés d'autres charges de travail Kubernetes.

Si Crawl4AI n'est nécessaire qu'occasionnellement — une démo, un essai, une charge de travail saisonnière ou d'étude — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que les 164,69 $ US deviennent quelques dollars par mois à la place. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 175 crédits (17,50 $ US au prix de la recharge) | 157,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **164,69 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **125 crédits par jour**, environ 3 750 par mois (environ 375 $ US au prix de la recharge ; estimé à partir des prix catalogue Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

10 crédits coûtent 1 $ US pour une recharge ponctuelle, moins sur un plan. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par chaque application du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 4x vCPU / 8 Gio | 158,69 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| Frais de gestion de cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 |
| **Total** | **environ 164,69 $ US** |

### Comparaison {#how-it-compares}

- Si vous l'exécutez vous-même, un VPS exécutant le conteneur de Crawl4AI coûte moins cher en espèces : dimensionné à environ 4 vCPU/8 Gio, un VPS comparable (Hetzner ou DigitalOcean) coûte environ 24 à 48 $ par mois, ou une VM GCP de classe `e2-standard-2` environ 49 $ — plus votre propre temps pour les sauvegardes, les correctifs de sécurité et les mises à niveau, que Cloud SQL géré, Secret Manager et la surveillance de RAD couvrent pour vous.
- RAD ne prétend jamais être moins cher que l'infrastructure nue en termes d'argent — ce n'est généralement pas le cas. La différence est ce que RAD gère pour vous : les correctifs, les sauvegardes, les secrets et la surveillance, ainsi que la possibilité de mettre Crawl4AI en pause gratuitement plutôt que de payer pour une capacité inactive (voir ci-dessous).

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Crawl4AI s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'ensemble du projet et le restaurer dans un délai de 30 jours pour un coût quasi nul.** Cette solution convient beaucoup mieux à Crawl4AI dont vous n'avez besoin que de temps en temps, plutôt qu'à un fonctionnement en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme un moyen infaillible de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est facturé pendant cette période d'attente. Contrairement à la suppression d'un seul module, cette opération ne détruit pas les ressources GKE Autopilot une par une : l'ensemble du projet et tout ce qu'il contient s'arrêtent tout simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattachche son compte de facturation, puis vous demande d'exécuter un **Update** (mise à jour) sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été individuellement détruit, cette mise à jour retrouve les mêmes ressources déjà présentes : il s'agit d'une vérification, non d'une reconstruction, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, au lieu des 375 $ par mois nécessaires pour le maintenir en marche.** Déployez Crawl4AI, utilisez-le, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et les heures où il a effectivement été actif.
- **Ce dont vous avez besoin.** Vous devez être propriétaire du projet (et non d'un projet apporté par vos soins pour lequel RAD ne gère que la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours couvrir le plancher du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études et des démos). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Il n'y a pas de sauvegarde.** Un site par défaut ne conserve aucune base de aucun dossier partagé ou bucket propre, de sorte qu'aucun job de sauvegarde n'est créé. Enregistrez les résultats que vous souhaitez conserver là où vous les utilisez, et notez vos paramètres avant de supprimer.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE Autopilot maintient au moins un pod en cours d'exécution, de sorte qu'il ne passe jamais seul à zéro. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la solution pour cesser de payer consiste à supprimer le déploiement et à le déployer à nouveau lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 175 crédits (17,50 $) dans votre propre projet. La suppression ne permet de réaliser des économies que si Crawl4AI devait par ailleurs rester inutilisé pendant environ 4 jours ou plus dans votre propre projet (5,49 $ par jour), ou environ 2 jours ou plus dans un projet géré par RAD (125 crédits par jour).
- **Conservez vos données au préalable.** Cette application ne dispose pas de sauvegarde nocturne : enregistrez les résultats que vous souhaitez conserver avant de supprimer.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits non utilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais propres à RAD et estimations de crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'il dit sur les objets Cloud Storage sans suppression logicielle. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Crawl4AI s'exécute en tant que service Python/ASGI géré par supervisord. Le déploiement
associe un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods Python, 4 vCPU / 8 GiB par défaut, un seul pod par défaut |
| File d'attente de tâches | Redis intégré (dans le pod) | Supervisord démarre Redis à l'intérieur du conteneur ; éphémère par pod |
| Serveur ASGI | Gunicorn intégré (dans le pod) | Port 11235, géré par supervisord en même temps que Redis |
| Stockage d'objets | Cloud Storage | Buckets optionnels pour la mise en cache des résultats de crawl (aucun par défaut) |
| Secrets | Secret Manager | Clés d'API et secret JWT injectés au moment de l'exécution |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de base de données externe.** `database_type` est fixé à `NONE` — Cloud SQL
  n'est pas provisionné. Tout l'état des tâches réside dans l'instance Redis du pod et est
  perdu lorsque le pod redémarre.
- **Gen2 ne pose pas de problème sur GKE.** Contrairement à Cloud Run, GKE fournit un véritable
  arbre de processus Linux permettant à supervisord de s'exécuter sans contrainte. Chromium obtient un
  véritable volume emptyDir `/dev/shm` — le
  contournement Cloud Run `--disable-dev-shm-usage` n'est pas nécessaire.
- **Redis s'exécute à l'intérieur du pod.** Ne définissez pas `REDIS_HOST` ou `REDIS_PORT` comme
  variables d'environnement — elles doivent rester à `localhost:6379` pour atteindre
  l'instance intégrée.
- **L'affinité de session est `None`.** Les identifiants de tâches émis par un pod ne sont pas visibles par
  les autres pods ; les clients qui interrogent l'état des tâches doivent acheminer les requêtes vers le pod d'origine
  ou utiliser des appels de crawl synchrones (`POST /crawl/sync`).
- **La sécurité est désactivée par défaut.** L'authentification JWT nécessite de fournir un
  `SECRET_KEY` via `secret_environment_variables` et un `config.yml` personnalisé
  avec `security.jwt_enabled=true`.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Crawl4AI {#a-gke-autopilot--the-crawl4ai-workload}

Les pods Crawl4AI s'exécutent sur Autopilot, qui facture le CPU et la mémoire
réellement demandés par les pods. Le Horizontal Pod Autoscaler maintient le
déploiement entre le nombre minimal et maximal de réplicas, qui sont tous deux de
1 par défaut. La file d'attente des jobs (Redis) réside dans chaque conteneur,
de sorte qu'avec plus d'un pod, un job démarré sur l'un ne peut pas être trouvé
sur un autre ; n'augmentez `max_instance_count` que si vous acceptez cela.
Chaque pod exécute sa propre arborescence supervisord : Redis (priorité 10)
démarre en premier, puis Gunicorn (priorité 20).

- **Console :** Kubernetes Engine → Workloads → sélectionnez la charge de travail
  Crawl4AI pour afficher les pods, les révisions et les événements.
  Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  # Confirm supervisord is managing both processes:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- supervisorctl status
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à
l'échelle et le type de charge de travail (Deployment ou StatefulSet) sont
gérés.

### B. Redis intégré et file d'attente de tâches {#b-embedded-redis-and-task-queue}

Redis s'exécute à l'intérieur de chaque pod en tant que processus géré par supervisord sur
`localhost:6379`. Il stocke les résultats des tâches avec un TTL configurable
(`redis_task_ttl_seconds`, par défaut 3600 s). Les résultats des tâches sont perdus lorsque le pod
redémarre — c'est attendu pour une API de crawl éphémère. Il n'y a pas d'instance Memorystore ;
le Redis intégré n'apparaît pas dans la Console.

- **CLI (depuis l'intérieur d'un pod) :**
  ```bash
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- redis-cli ping
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- redis-cli info keyspace
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- redis-cli dbsize
  ```

### C. Cloud Storage (facultatif) {#c-cloud-storage-optional}

Crawl4AI n'a pas de bucket GCS par défaut — il est sans état. Des buckets optionnels peuvent être
provisionnés via `storage_buckets` pour stocker les résultats de crawl ou des fichiers
`config.yml` personnalisés.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<results-bucket>/
  ```

Voir [App_GKE](App_GKE.md) pour les montages GCS Fuse et les options CMEK.

### D. Secret Manager {#d-secret-manager}

Les clés API LLM et le secret de signature JWT sont stockés en tant que secrets Secret Manager
et injectés dans les pods à l'exécution ; le texte en clair n'apparaît jamais dans la configuration.
Crawl4AI n'a pas de secrets auto-générés — tous les secrets doivent être fournis via
`secret_environment_variables`.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Noms de secrets reconnus (passez le nom du secret Secret Manager, pas la valeur) :
`SECRET_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `DEEPSEEK_API_KEY`,
`GROQ_API_KEY`, `GEMINI_API_KEY`, `LLM_API_KEY`.

Voir [App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI.

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe Cloud Load Balancing.
Un domaine personnalisé avec un certificat géré par Google peut être activé, et une adresse IP statique peut être réservée pour que l'adresse persiste lors des redéploiements.

- **Console:** Network services → Load balancing ; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour plus de détails sur les domaines personnalisés, Cloud CDN et les adresses IP statiques.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les sorties stdout/stderr des pods (logs Python via `PYTHONUNBUFFERED=1`) sont acheminées vers Cloud Logging.
Les métriques GKE sont acheminées vers Cloud Monitoring. Des tests de disponibilité et des stratégies d'alerte optionnels
sont disponibles.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Crawl4AI {#3-crawl4ai-application-behaviour}

- **Séquence de démarrage Supervisord.** À chaque démarrage de pod, supervisord (PID 1)
  démarre d'abord Redis (priorité 10), puis Gunicorn (priorité 20). L'endpoint `/health`
  ne répond qu'une fois les deux processus prêts — prévoyez au moins 40
  secondes de délai initial avant le début des sondes de santé.
- **Endpoints de l'API REST.** Crawl4AI expose :

  | Endpoint | Méthode | Objectif |
  |---|---|---|
  | `/crawl` | POST | Soumettre un job de crawl asynchrone ; renvoie un `task_id` |
  | `/task/{id}` | GET | Interroger le statut et récupérer les résultats d'une tâche |
  | `/crawl/sync` | POST | Crawl synchrone (bloque jusqu'à l'achèvement) |
  | `/health` | GET | Sonde de santé — renvoie `{"status":"ok"}` lorsque l'application est prête |
  | `/playground` | GET | Interface utilisateur interactive de crawl basée sur un navigateur. La page s'ouvre sans connexion ; les crawls qu'elle lance nécessitent le jeton d'API |

- **Cycle de vie des résultats de tâche.** Les résultats des crawls asynchrones sont stockés dans le
  Redis intégré avec un TTL de `redis_task_ttl_seconds` (par défaut 1 heure). Une fois le TTL
  expiré, le résultat disparaît. Il n'y a pas de stockage de résultats durable.
- **Aucune migration de base de données ni aucun job d'initialisation.** Crawl4AI est entièrement
  sans état — `Crawl4AI_Common` ne fournit aucun job d'initialisation. Aucune
  configuration de base de données n'est requise.
- **Extraction basée sur les LLM.** Fournissez les clés d'API LLM via `secret_environment_variables`
  et définissez `LLM_PROVIDER` (ou des clés spécifiques au fournisseur telles que `OPENAI_API_KEY`)
  via `environment_variables` pour activer l'extraction de contenu pilotée par l'IA.
- **Authentification JWT (facultatif).** La sécurité est désactivée par défaut.
  Pour l'activer, fournissez `SECRET_KEY` via `secret_environment_variables` et fournissez
  un `config.yml` personnalisé avec `security.jwt_enabled=true`. L'endpoint `/token`
  délivre des JWT à courte durée de vie lorsque l'authentification est activée.
- **Avertissement `CRAWL4AI_HOOKS_ENABLED`.** Définir cette variable sur `"true"`
  permet l'exécution de code Python arbitraire via des webhooks. À n'activer que dans
  un environnement entièrement de confiance.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Crawl4AI sont listés ; toute autre entrée est héritée de [App_GKE](App_GKE.md) avec son comportement standard et ses valeurs par défaut.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(obligatoire)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources pour le suivi des coûts/propriétés. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `crawl4ai` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Crawl4AI Web Crawler` | Nom convivial affiché dans la Console. |
| `application_description` | _(défini)_ | Annotation de description de la charge de travail. |
| `application_version` | `0.7.8` | Tag de version de l'image Crawl4AI ; épingler à un tag spécifique pour la production. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définit `false` pour provisionner IAM sans déployer la charge de travail. |
| `workload_type` | `null` | `"Deployment"` (par défaut, sans état) ou `"StatefulSet"` pour la mise en cache sur PVC. |
| `container_resources` | `{ cpu_limit="4", memory_limit="8Gi", cpu_request="2", mem_request="4Gi" }` | CPU et mémoire du conteneur. Minimum 4 Gio de mémoire pour un fonctionnement stable de Chromium. |
| `min_instance_count` | `1` | Réplicas minimum. Maintenez à ≥ 1 pour qu'un pool Chromium chaud soit toujours disponible. |
| `max_instance_count` | `1` | Réplicas maximum (plafond de l'autoscaler). Par défaut 1 : la file d'attente des jobs (Redis) réside à l'intérieur de chaque conteneur, donc avec plus d'un réplica, un job démarré sur l'un ne peut pas être trouvé sur un autre. |
| `timeout_seconds` | `1800` | Période de grâce de terminaison du Pod ; définissez à ≥ 1800 pour permettre le drainage des crawls par lots de longue durée. |
| `termination_grace_period_seconds` | `60` | Secondes d'attente par Kubernetes après SIGTERM avant un arrêt forcé (force-killing). |
| `service_type` | `LoadBalancer` | Mode d'exposition du Service. Utilisez `ClusterIP` et `enable_custom_domain = false` pour un accès strictement interne au cluster. |
| `session_affinity` | `None` | Pas de routage persistant (sticky routing) — les ID de tâche sont locaux au pod ; utilisez `/crawl/sync` pour la fiabilité inter-pod. |
| `container_image_source` | `prebuilt` | `"prebuilt"` utilise `unclecode/crawl4ai` directement ; `"custom"` effectue le build via Cloud Build. |
| `container_image` | `unclecode/crawl4ai` | URI de l'image lorsque `container_image_source = "prebuilt"`. |
| `enable_image_mirroring` | `true` | Met en miroir l'image dans Artifact Registry pour éviter les limites de taux de Docker Hub. |
| `enable_vertical_pod_autoscaling` | `false` | Permet à Autopilot d'ajuster automatiquement les demandes de ressources. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets. `PYTHONUNBUFFERED` et `REDIS_TASK_TTL` sont définis automatiquement. **Ne définissez pas `REDIS_HOST` ou `REDIS_PORT`**. Surcharges reconnues : `LLM_PROVIDER`, `LLM_BASE_URL`, `LLM_TEMPERATURE`, `CRAWL4AI_HOOKS_ENABLED`. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. Utilisez pour `SECRET_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, etc. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `gke_cluster_name` | `""` | Nom du cluster cible. Laissez vide pour une découverte automatique. |
| `gke_cluster_selection_mode` | `primary` | Stratégie de sélection du cluster. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; la plateforme trouve le cluster par elle-même. |
| `namespace_name` | `""` | Espace de noms Kubernetes. Généré à partir du préfixe de ressource s'il est vide. |
| `enable_multi_cluster_service` | `false` | Activer le ServiceExport Multi-Cluster Services. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `reserve_static_ip` | `true` | Réserver une IP externe statique pour l'équilibreur de charge afin que l'adresse persiste lors des redéploiements (valeur par défaut à l'échelle de la flotte selon la campagne GKE — une IP éphémère risquant sinon de laisser une configuration `GKE_SERVICE_URL` / auto-référencée pointant vers un DNS interne inaccessible). |
| `static_ip_name` | `""` | Nom d'une IP statique existante à utiliser. Laissez vide pour une création automatique. |

### Groupe 7 — Sauvegarde et maintenance {#group-7--backup--maintenance}

Non applicable pour Crawl4AI — le service est sans état et ne comporte aucune base de données.
`backup_schedule` et `backup_retention_days` sont présents pour la compatibilité
de l'interface mais n'ont aucun effet : un site sans base de données, disque ou bucket ne déclenche
aucun job de sauvegarde. `enable_backup_import = true` est refusé lors du plan, car
il n'y a aucune cible vers laquelle restaurer.

### Groupe 8 — Quota de ressources {#group-8--resource-quota}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Plafonner les comptes CPU/mémoire/objets de l'espace de noms. |
| `quota_cpu_requests` | `8` | Total des requêtes CPU autorisées sur tous les pods. |
| `quota_cpu_limits` | `16` | Total des limites CPU autorisées. |
| `quota_memory_requests` | `32Gi` | **Doit utiliser des unités binaires (`32Gi`, `8192Mi`)** — les entiers nus sont lus comme des octets et bloquent la planification. |
| `quota_memory_limits` | `64Gi` | **Doit utiliser des unités binaires** — même contrainte que `quota_memory_requests`. |
| `quota_max_pods` | `20` | Nombre maximal de pods dans l'espace de noms. |

### Groupe 9 — CI/CD et intégration GitHub {#group-9--cicd--github-integration}

Intégration Cloud Build / Cloud Deploy standard d'App_GKE — voir
[App_GKE](App_GKE.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et fichiers, et démarre vide : le contenu du site accumulé jusqu'ici reste en place et n'est pas copié.

### Groupe 10 — Jobs et tâches planifiées {#group-10--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Crawl4AI_Common ne fournit pas de job d'initialisation par défaut — laissez vide sauf si une étape de configuration personnalisée est nécessaire. |
| `cron_jobs` | `[]` | CronJobs Kubernetes optionnels (par exemple, des crawls périodiques de préchauffage du cache). |

### Groupe 11 — Cloud Storage et Artifact Registry {#group-11--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner tous les buckets listés dans `storage_buckets`. |
| `storage_buckets` | `[]` | Aucun bucket par défaut — Crawl4AI est sans état. Ajoutez des entrées pour provisionner des buckets de résultats de crawl. |
| `gcs_volumes` | `[]` | Montages GCS Fuse. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixe — aucune instance Cloud SQL n'est provisionnée pour Crawl4AI. |

Toutes les autres variables de base de données (`enable_cloudsql_volume`, `sql_instance_name`,
etc.) sont présentes pour la compatibilité de l'interface et n'ont aucun effet.

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe_config` / `startup_probe` | HTTP `/health`, délai initial de 40 s | Laisser le temps à supervisord de démarrer Redis puis Gunicorn avant le déclenchement de la première sonde. |
| `health_check_config` / `liveness_probe` | HTTP `/health`, délai initial de 60 s | Sonde de vivacité après le démarrage. |
| `uptime_check_config` | désactivé | Test de disponibilité Cloud Monitoring optionnel. |
| `alert_policies` | `[]` | Stratégies d'alerte métrique optionnelles. |

### Group 16 — Advanced GKE Features {#group-16--advanced-gke-features}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité lors des mises à niveau des nœuds. Ignoré automatiquement lorsque `max_instance_count ≤ 1`, ce qui est la valeur par défaut. |
| `pdb_min_available` | `1` | Augmenter `min_instance_count` au-dessus de 1 si vous avez besoin d'une marge d'éviction. |
| `enable_topology_spread` | `false` | Répartir les pods entre les zones. |
| `enable_network_segmentation` | `false` | Appliquer des NetworkPolicies Kubernetes pour isoler l'espace de noms. |

### Groupe 17 — StatefulSet {#group-17--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Activer les modèles PVC si la persistance du cache local est requise. |
| `stateful_pvc_size` | `20Gi` | Taille du PVC par pod. |
| `stateful_pvc_mount_path` | `/mnt/data` | Chemin du conteneur pour le PVC. |
| `stateful_pvc_storage_class` | `standard-rwo` | StorageClass Kubernetes. |

### Groupe 19 — Paramètres de l'application Crawl4AI {#group-19--crawl4ai-application-settings}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `redis_task_ttl_seconds` | `3600` | TTL en secondes pour les résultats de tâche dans Redis intégré. Plage valide : 300–86400. Trop court, les résultats expirent avant que les clients ne les interrogent ; trop long, cela entraîne une croissance illimitée de la mémoire. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide
de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP intra-cluster. |
| `stage_service_cluster_ips` | Mappage des ClusterIP pour les services spécifiques à l'étape (Cloud Deploy). |
| `service_external_ip` | IP externe de l'équilibreur de charge (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour atteindre Crawl4AI. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut et canaux de surveillance. |
| `initialization_jobs` | Noms des jobs de configuration. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster/la charge de travail est prêt. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `memory_limit` (dans `container_resources`) | `8Gi` | Critique | En deçà de 4 GiB, les processus Chromium subissent une suppression par le mécanisme OOM (OOM-killed) en cours de crawl, renvoyant des résultats partiels ; en deçà de 2 GiB, le conteneur ne démarre pas. |
| `quota_memory_requests` / `quota_memory_limits` | unités binaires (`32Gi`) | Critique | Les nombres entiers bruts sont interprétés comme des octets par Kubernetes et bloquent la planification de tous les pods. |
| `REDIS_HOST` / `REDIS_PORT` (var. d'env.) | ne pas définir | Critique | Leur redéfinition rompt la connexion Redis intégrée ; tous les jobs de crawl asynchrones échouent immédiatement. |
| `database_type` | `NONE` | Critique | Crawl4AI n'a pas de base de données ; modifier ce paramètre entraîne un provisionnement Cloud SQL inutile et un échec au démarrage. |
| `min_instance_count` | `1` | Élevé | La mise à l'échelle à zéro (`0`) provoque des démarrages à froid de 30 à 60 s (supervisord doit lancer Redis puis Gunicorn) ; la première requête expire généralement. |
| `cpu_limit` (dans `container_resources`) | `4` | Élevé | En deçà de 2 vCPU, le rendu JavaScript par Chromium déclenche des expirations (timeouts) internes sur les pages complexes, réduisant significativement le débit de crawl. |
| `enable_iap` / `enable_cloud_armor` | activer pour la production | Élevé | L'IP du LoadBalancer est accessible publiquement. Les crawls nécessitent le jeton d'API généré, mais la sonde de santé et la page du playground sont ouvertes à tous. |
| `LLM_API_KEY` / clés API du fournisseur | via `secret_environment_variables` | Élevé | Des clés manquantes ou expirées provoquent l'échec silencieux de l'extraction par LLM (`extracted_content` vide). À injecter en tant que secrets, et non via des variables d'environnement en clair. |
| `redis_task_ttl_seconds` | `3600` | Moyen | Une valeur trop courte (< 300 s) fait expirer les résultats avant l'interrogation par les clients asynchrones ; une valeur trop longue entraîne une croissance non limitée de la mémoire Redis. |
| `session_affinity` | `None` | Moyen | Définir sur `ClientIP` épingle les clients à un seul pod et rompt la distribution de charge sans faciliter le routage des tâches (les identifiants de tâche sont déjà locaux au pod). |
| `application_version` | tag épinglé | Moyen | Une version spécifique, 0.9.0 ou ultérieure. `"latest"` est refusé : cela pourrait introduire un changement incompatible (breaking change), et les versions antérieures à 0.9.0 ignorent la clé d'accès. |
| `enable_image_mirroring` | `true` | Faible | Les images Crawl4AI sont volumineuses ; sans mise en miroir, chaque démarrage de pod effectue une extraction (pull) depuis Docker Hub avec un risque d'échec lié aux limites de taux (rate limits). |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity,
mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC et mise en miroir des images —, consultez
**[App_GKE](App_GKE.md)**. La configuration applicative partagée spécifique à
Crawl4AI est décrite dans **[Crawl4AI_Common](Crawl4AI_Common.md)**.

<!-- related-guides -->

## Guides connexes {#related-guides}

- [Lab pratique : Crawl4AI sur GKE Autopilot](../labs/Crawl4AI_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Crawl4AI sur Google Cloud Run](Crawl4AI_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Crawl4AI Common — Configuration d'application partagée](Crawl4AI_Common.md) — la configuration partagée par les deux cibles de déploiement.
