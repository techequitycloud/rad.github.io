---
title: "Loki on GKE Autopilot"
description: "Configuration reference for deploying Loki on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Loki_GKE.md @ 2ea88681 sha256:024f22d0ef29 -->

# Loki on GKE Autopilot {#loki-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Loki_GKE.png" alt="Loki on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Grafana Loki est un système d'agrégation de logs hautement disponible et horizontalement évolutif, souvent décrit comme le « Prometheus des logs ». Contrairement aux indexeurs de logs textuels, Loki n'indexe qu'un petit ensemble de labels par flux de logs plutôt que le texte intégral de chaque ligne, ce qui maintient les coûts de stockage et d'exploitation à un niveau bas. Il est généralement interrogé via **LogQL** par l'intermédiaire de **Grafana** (en tant que source de données) ou de l'outil **LogCLI**, avec un agent tel que **Promtail** ou **Grafana Alloy** qui y achemine les logs. Ce module déploie **Loki lui-même, et non Grafana**, sur **GKE Autopilot** par-dessus le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Loki et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toute application GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, référez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Loki sur RAD, et comment cela se compare {#what-loki-costs-on-rad-and-how-that-compares}

**Loki sur le module GKE Autopilot de RAD coûte environ 40 $ par mois dans votre propre projet.** RAD facture 40 crédits par déploiement dans votre propre projet (36 crédits, soit 10 % de moins, dans un projet géré par RAD). Les builds sont inclus dans le prix. La même application se déploie également sur Cloud Run pour environ 16 $ par mois — consultez le [guide Cloud Run](Loki_CloudRun.md) pour l'option la moins coûteuse. Si vous n'en avez besoin que de temps en temps, un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, ce qui ramène ce chiffre mensuel à quelques dollars — voir **Le suspendre gratuitement**, ci-dessous.


### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, par déploiement | 40 crédits (4,00 $ au prix de la recharge) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (calendrier UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés pour le temps de build à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **40 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé par heure en crédits ; RAD publie **70 crédits par jour**, soit environ 2 100 par mois (environ 210 $ au prix de la recharge ; estimé à partir des prix publics de Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez l'accès à la console et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre du projet propre. Il est estimé à partir des prix publics de Google, car il n'y a pas encore assez d'historique GKE géré par RAD pour le mesurer, de sorte que la confirmation du déploiement ne l'indique pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première qui réussit ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 0,5 Go | 34 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (add-ons, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 $ |
| **Total** | **environ 40 $** |

### Comment cela se compare {#how-it-compares}

- **La formule Pro de Grafana Cloud** facture des **frais de plateforme de 19 $ par mois** plus l'utilisation — 0,050 $/Go traité, 0,400 $/Go écrit et 0,100 $/Go conservé, avec 30 jours de rétention inclus.
- Le module Loki de RAD coûte environ 40 $ par mois dans votre propre projet — plus que les frais de base de Grafana Cloud pour un très faible volume de logs, mais il n'est **pas facturé au volume d'ingestion** : les logs restent dans votre propre projet et bucket plutôt que sur une plateforme mutualisée multi-tenant, et il n'y a pas de frais d'écriture/rétention par Go à budgétiser.
- Comparaison autogérée : à 1 vCPU / 0,5 Go, Loki s'intègre confortablement sur un droplet Hetzner CPX22 ou DigitalOcean 2 vCPU/4 Go (tous deux à ~24 $/mois) — mais vous gérez alors vous-même le câblage du stockage objet, les sauvegardes et les mises à niveau.


### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Loki s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'ensemble du projet et le restaurer dans les 30 jours pour presque rien.** Cela convient beaucoup mieux à un Loki dont vous n'avez besoin qu'occasionnellement — évaluation, environnement de démo, charge de travail saisonnière ou intermittente — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas immédiatement le projet : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, rien n'est facturé pendant cette attente. Contrairement à la suppression d'un seul module, cela ne détruit pas la base de données, les machines virtuelles ou les ressources de calcul une par une — tout le projet et tout ce qu'il contient s'arrêtent simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été détruit individuellement, cette mise à jour (Update) trouve les mêmes ressources déjà présentes — c'est une vérification, pas un rebuild, et un Update ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 210 $ par mois nécessaires pour le maintenir en marche.** Déployez Loki, utilisez-le pendant un certain temps, supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et pour le temps où il a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — après quoi Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours atteindre le seuil plancher du palier (100 crédits pour le palier bac à sable (sandbox) auquel correspondent la plupart des évaluations). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes et autres fichiers générés sont écrits dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous avez supprimé le projet — même si le projet lui-même est récupérable pendant 30 jours. Si vous avez personnalisé Loki et souhaitez conserver ce travail, copiez une sauvegarde (sur Google Drive ou dans un bucket en dehors du projet) avant de supprimer. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.


### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'option ci-dessus ne s'applique qu'aux projets gérés par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la façon d'arrêter de payer est de supprimer le déploiement et de le déployer à nouveau lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) — 40 crédits (4,00 $) au total. La suppression permet d'économiser de l'argent uniquement si Loki devait sinon rester inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût de fonctionnement — **environ 4 jours ou plus**, à la fois dans votre propre projet (environ 1,34 $ par jour) et dans un projet géré par RAD (70 crédits par jour).
- **La majeure partie du coût de fonctionnement est généralement partagée.** Pour Loki, il s'agit de la base de données. Elles ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, de sorte que la suppression de cette application alors qu'une autre partage le projet ne permet d'économiser que la partie calcul propre à cette application.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant la suppression si vous souhaitez la conserver.


### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés reviennent au formateur.
- **Environnements gérés (Managed Environments), pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation s'arrête et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire remet le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.


**Sources (8 octobre 2026) :** Prix publics de Google Cloud provenant de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits quotidiens sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration et ce qu'il advient des objets Cloud Storage sans suppression logique (soft delete) ; [Grafana Cloud](https://grafana.com/pricing/). Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.


## 1. Vue d'ensemble {#1-overview}

Loki s'exécute sous la forme d'un pod binaire Go unique, en **mode monolithique** (`-target=all`, le mode par défaut de Loki, qui exécute tous les composants internes — distributeur, ingester, querier, compactor — dans un seul processus). Le déploiement connecte un ensemble restreint de services Google Cloud centrés sur GCS :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pod binaire Go, 1 vCPU / 512 Mo par défaut, type de workload `Deployment` |
| Stockage objet | Cloud Storage | Un seul bucket `storage` — le véritable backend de stockage objet de Loki pour les chunks et l'index TSDB expédié, et non un stockage de fichiers accessoire |
| Secrets | Secret Manager | Aucun généré — `Loki_Common` déclare `secret_ids = {}` |
| Ingress | Cloud Load Balancing | `service_type = "LoadBalancer"` par défaut ; domaine personnalisé optionnel + IP statique |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de base de données, pas de Redis.** L'état durable de Loki (chunks, index TSDB) réside entièrement dans un bucket GCS. `database_type = "NONE"` et `enable_redis` n'ont aucun effet sur la configuration propre de Loki.
- **`max_instance_count` est effectivement épinglé à `1`.** `Loki_Common` l'emporte sur `max_instance_count = 1` dans la configuration transmise à `App_GKE`, quelle que soit la valeur passée en paramètre. Le compacteur de Loki (rétention/suppression) est un véritable singleton et la configuration compilée utilise un **anneau en mémoire** (`common.ring.kvstore.store: inmemory`) avec `replication_factor: 1`, qui ne peut pas se coordonner sur plusieurs réplicas.
- **Monotocat, sans authentification.** La configuration compilée définit `auth_enabled: false`. Il n'y a aucune isolation par client (tenant) et aucune authentification intégrée — l'API HTTP de Loki est accessible à quiconque peut atteindre l'IP du LoadBalancer, sous réserve de la configuration `service_type`/ingress.
- **`workload_type = "Deployment"`, et non `"StatefulSet"`.** L'état durable de Loki est GCS, et non un disque local, de sorte qu'un PVC de bloc par pod n'est pas requis pour le bon fonctionnement (une option `StatefulSet` existe via `stateful_pvc_enabled` pour la durabilité du cache d'index local, mais ce n'est pas la valeur par défaut).
- **`service_type = "LoadBalancer"`** attribue une adresse interne à Loki par défaut, de sorte que les clients acheminant des logs en dehors du cluster mais dans le même VPC peuvent l'atteindre. Internet ne le peut pas. Loki n'ayant pas d'authentification, un LoadBalancer public est refusé au moment du plan (plan-time) ; pour un accès depuis l'extérieur, utilisez une passerelle (Gateway) avec IAP.
- **Piloté par fichier de configuration, et non par variables d'environnement.** Les paramètres de stockage et de schéma de Loki résident entièrement dans un fichier de configuration intégré à l'image ; seul le nom du bucket GCS est inséré par substitution au démarrage du pod via la variable d'environnement `LOKI_GCS_BUCKET`.
- **Pas de job d'initialisation.** `initialization_jobs` prend par défaut la valeur `[]` — Loki n'a rien à amorcer (bootstrap).
- **Image personnalisée basée sur distroless.** Voir [§4](#4-loki-application-behaviour) et [§7](#7-configuration-pitfalls--sensible-defaults) pour comprendre pourquoi le Dockerfile de ce module semble inhabituel.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définies. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#6-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Loki {#a-gke-autopilot--the-loki-workload}

Loki s'exécute sous la forme d'un pod unique sur Autopilot, déployé par défaut en tant que `Deployment`. Étant donné que `max_instance_count` est effectivement épinglé à `1`, ce workload ne se déploie pas horizontalement — son « autoscaling » concerne en réalité le dimensionnement des ressources (`cpu_limit`, `memory_limit`), et non le nombre de réplicas.

- **Console :** Kubernetes Engine → Workloads → sélectionnez le workload Loki pour les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, l'autoscaling et le type de workload (Deployment vs StatefulSet) sont gérés.

### B. Cloud Storage — Loki's object storage backend {#b-cloud-storage--lokis-object-storage-backend}

Un bucket GCS `storage` dédié constitue le véritable backend de stockage de Loki, et non un supplément optionnel. Loki écrit directement les chunks de logs compressés et les fragments d'index TSDB qu'il expédie via son client de stockage `gcs` natif (Application Default Credentials — le compte de service Workload Identity de GKE se voit accorder les droits `roles/storage.objectAdmin` sur le bucket).

- **Console :** Cloud Storage → Buckets → sélectionnez le bucket `storage`.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
  gcloud storage ls gs://<storage-bucket>/                 # top-level layout
  gcloud storage ls gs://<storage-bucket>/index_*/          # TSDB index shards (schema prefix "index_")
  gcloud storage du -s gs://<storage-bucket>/                # total bytes stored
  ```
  Les objets chunk et les fragments d'index s'accumulent respectivement sous la racine du bucket et les préfixes `index_*`, conformément au fichier `schema_config` intégré dans l'image (`schema:
  v13`, `index.prefix: index_`, `index.period: 24h`).

Consultez [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse (non utilisés par le chemin de stockage propre de Loki, qui repose sur un accès API GCS natif et non sur un système de fichiers monté).

### C. Secret Manager {#c-secret-manager}

Aucun secret n'est généré pour Loki — `Loki_Common` déclare `secret_ids = {}` et `secret_values = {}`. Tous les secrets que vous ajoutez via `secret_environment_variables` sont vos propres valeurs fournies par l'opérateur (par exemple, si vous placez un proxy inverse d'authentification devant Loki).

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  ```

### D. Réseau et ingress {#d-networking--ingress}

Par défaut, le workload est exposé via une IP de Service `LoadBalancer` externe (`service_type = "LoadBalancer"`), de sorte que les clients acheminant des logs en dehors du cluster peuvent y pousser des flux. Un domaine personnalisé avec un certificat géré par Google peut être activé, et `reserve_static_ip = true` (valeur par défaut) maintient l'adresse stable lors des redéploiements.

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails sur les IP statiques.

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

La sortie standard (stdout/stderr) des pods (les logs du processus de Loki lui-même, et non les logs qu'il *ingère*) est acheminée vers Cloud Logging ; les métriques GKE vont vers Cloud Monitoring.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Querying Loki {#3-querying-loki}

Ce module déploie Loki **sans interface web intégrée** — Loki est une tête de réseau pour les logs, que l'on interroge via LogQL. Deux méthodes courantes pour l'interroger une fois déployé :

- **`logcli`** (la CLI officielle de Grafana), pointant vers l'adresse de service externe :
  ```bash
  export LOKI_ADDR="http://<external-ip>:3100"
  logcli labels                                             # discover available labels
  logcli query '{job="myapp"}' --limit=50                   # LogQL query
  ```
- **HTTP direct** vers l'API de requête :
  ```bash
  curl -s "http://<external-ip>:3100/loki/api/v1/query?query=%7Bjob%3D%22myapp%22%7D" | jq .
  ```
- **En tant que source de données Grafana** — ajoutez une source de données Loki dans Grafana pointant vers l'adresse externe du LoadBalancer ; c'est le schéma de production normal pour explorer et créer des tableaux de bord sur les logs ingérés.

---

## 4. Comportement de l'application Loki {#4-loki-application-behaviour}

- **Mise en modèle de la configuration au démarrage du pod, et non via des migrations de base de données.** `Loki_Common` intègre un modèle de configuration dans l'image avec un unique espace réservé, `__LOKI_GCS_BUCKET__`. Le point d'entrée du conteneur remplace le nom réel du bucket (injecté en tant que variable d'environnement `LOKI_GCS_BUCKET`) par `sed` et écrit le résultat dans `/etc/loki/local-config.yaml` avant le démarrage de Loki — il n'y a pas d'étape de schéma au premier démarrage à attendre.
- **Aucun job d'initialisation nécessaire.** Loki n'a pas de base de données à amorcer, de sorte que `initialization_jobs` est vide par défaut et ce module n'en injecte jamais.
- **Le chemin de santé est `/ready`.** Les sondes de démarrage et de vivacité ciblent toutes deux l'endpoint de disponibilité intégré et non authentifié de Loki, qui renvoie un code HTTP 200 dès que le serveur écoute — généralement en quelques secondes.
- **Mode monolithique.** `-target=all` exécute chaque composant de Loki dans un processus unique — la forme idéale pour un déploiement mono-tenant de taille petite ou moyenne.
- **Contrainte de mise à l'échelle à instance unique.** L'anneau en mémoire et le compacteur singleton signifient que Loki n'est pas conçu ici pour exécuter plusieurs instances simultanément. `Loki_Common` applique cette règle en fixant `max_instance_count = 1` dans la configuration transmise au socle, quelle que soit la valeur définie dans les entrées de la plateforme.
- **`workload_type` et durabilité.** `Deployment` est la valeur par défaut et suffit — l'état durable de Loki est GCS, et non un disque local. Une option `StatefulSet` avec `stateful_pvc_enabled = true` (monté sur `/var/cache/loki`) existe pour assurer la durabilité locale du cache d'index et de la zone de travail (scratch) du compacteur entre les redémarrages de pods, mais n'est pas requise pour le bon fonctionnement.
- **Rétention.** La configuration compilée définit `limits_config.retention_period: 720h` (30 jours), le compacteur se chargeant de la suppression (`retention_enabled: true`, `delete_request_store: gcs`).
- **Inspecter l'environnement du pod en cours d'exécution (par exemple, pour confirmer que le bucket a bien été injecté) :**
  ```bash
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep LOKI_GCS_BUCKET
  ```

---

## 5. Configuration Variables {#5-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Loki sont répertoriés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le workload et les ressources régionales. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `loki` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | `"latest"` résout vers l'argument de build (build ARG) épinglé `LOKI_VERSION` (`3.6.12`) — **et non** le paramètre générique `APP_VERSION`, que le socle forcerait autrement vers un tag Loki `latest` inexistant. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `min_instance_count` / `max_instance_count` | `1` / `1` | `max_instance_count` est **remplacé par `1` par `Loki_Common` quelle que soit cette valeur** — voir [§1](#1-overview). |
| `container_port` | `3100` | Port d'écoute HTTP de Loki — fixé par la configuration compilée (`server.http_listen_port`). Modifier ce port sans modifier également le modèle de configuration rompra le déploiement. |
| `container_resources` | `{ cpu_limit="1000m", memory_limit="512Mi" }` | Augmentez la mémoire pour les ensembles de labels à haute cardinalité ou une charge de requêtes importante. |
| `enable_cloudsql_volume` | `false` | Désactivé — Loki n'a pas de base de données. |

### Groupe 6 — Cluster GKE {#group-6--gke-cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Interne au VPC avec la valeur par défaut `service_annotations`. Nécessaire pour les clients acheminant des logs en dehors du cluster. |
| `workload_type` | `Deployment` | Suffisant puisque l'état durable de Loki est GCS, et non un disque local. |
| `session_affinity` | `None` | Aucune affinité de pod requise à l'échelle par défaut d'un réplica unique. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` (désactivé) | Optionnel : basculer vers un PVC de bloc par pod (monté sur `/var/cache/loki`) pour assurer la durabilité locale du cache d'index entre les redémarrages. Non requis — l'état durable de Loki est GCS. |

### Groupe 11 — Automatisation des charges de travail {#group-11--workload-automation}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Loki n'a pas besoin de job d'initialisation. |

### Groupe 14 — Cloud Storage {#group-14--cloud-storage}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `storage_buckets` | `[]` | Buckets supplémentaires au-delà du bucket `storage` provisionné automatiquement que Loki utilise réellement pour les chunks et l'index. |

### Groupe 15 — Cache Redis {#group-15--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Loki n'a pas d'utilisation intégrée de Redis ; ceci n'est présent que pour des raisons d'exhaustivité et de mise en miroir du socle. |

### Groupe 16 — Configuration de la base de données {#group-16--database-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixé — le stockage durable de Loki est le bucket GCS, et non Cloud SQL. Toutes les autres variables de base de données du Groupe 16 sont inactives. |

### Groupe 19 — Domaine personnalisé et réseau {#group-19--custom-domain--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `reserve_static_ip` | `false` | Réserve une adresse IP **externe** statique. Elle ne peut pas être utilisée pour l'adresse interne par défaut. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

---

## 6. Sorties {#6-outputs}

Renvoyées en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms (namespace) dans lequel s'exécute le workload. |
| `service_external_ip` | IP du LoadBalancer externe (lorsqu'une IP statique est réservée). |
| `api_url` | URL pour accéder à Loki. |
| `storage_buckets` | Buckets de stockage créés — inclut le bucket `storage` que Loki utilise pour les chunks et l'index TSDB. |
| `database_instance_name` / `database_name` / `database_user` / `database_password_secret` | Toujours vide — `database_type = "NONE"`. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de surveillance et canaux. |
| `initialization_jobs` | Toujours vide — Loki n'a pas besoin de job d'initialisation. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `kubernetes_ready` | Indique si le cluster/workload est prêt. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |

---

## 7. Pièges de configuration et valeurs par défaut judicieuses {#7-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan. Une configuration invalide provoque l'échec du **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou à l'exécution.

> **Remarque pour les opérateurs/mainteneurs : pourquoi le Dockerfile de ce module semble inhabituel.** L'image officielle `grafana/loki` est **véritablement distroless** — l'inspection de son système de fichiers ne révèle que `/usr/bin/loki`, sans aucun shell, aucun coreutils et aucun éditeur de liens dynamique (dynamic linker). Un modèle de Dockerfile standard (`RUN chmod +x
> /entrypoint.sh`) échoue net au moment du build (`exec: /bin/sh: no such file or
> directory`) parce que `RUN` nécessite un shell. Une première tentative de correction — greffer un binaire busybox provenant du tag `busybox:stable` par défaut via un build multi-stage `COPY` — a *également* échoué, avec l'erreur plus déroutante `exec /bin/busybox: no such file or
> directory`, car le binaire de `busybox:stable` est **lié dynamiquement** (dynamically linked) et la cible distroless ne dispose d'aucun éditeur de liens dynamique pour le satisfaire. La solution a consisté à passer à `busybox:musl`, vérifié via `file` comme étant véritableriement **lié statiquement** (statically linked, aucun interpréteur nécessaire) : `FROM busybox:musl AS busybox` dans une étape dédiée au build, `COPY
> --from=busybox /bin/busybox /bin/busybox` vers l'image finale basée sur distroless, et `ENTRYPOINT ["/bin/busybox", "sh", "/entrypoint.sh"]` (busybox invoqué directement par son chemin absolu — aucun lien symbolique d'applet n'existe, si bien que le script de point d'entrée lui-même appelle `/bin/busybox sed ...` plutôt qu'un simple `sed`). Si vous touchez un jour à ce Dockerfile, ou si vous le clonez pour une autre application basée sur distroless sur GKE, rappelez-vous : **vérifiez qu'un tag busybox greffé est véritablement statique** (`file
> <binary>` ne doit montrer aucun `interpreter` / lié dynamiquement) avant de supposer qu'il s'exécutera à l'intérieur d'une cible distroless.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `max_instance_count` | Conserver la valeur par défaut (effectivement épinglé à `1`) | Critique | Bien que `Loki_Common` remplace cette valeur par `1` dans la configuration transmise au socle, ne comptez pas sur une mise à l'échelle horizontale de Loki dans cette forme de déploiement — l'anneau en mémoire et le compacteur singleton ne sont pas conçus pour des réplicas concurrents. |
| `container_port` | `3100` (interne ; ne pas modifier sans modifier également le modèle de configuration) | Élevé | Le paramètre `server.http_listen_port` de Loki est intégré dans le fichier de configuration, et non lu depuis `container_port` à l'exécution — une discordance rompt le routage entre le Service Kubernetes et le pod. |
| `service_type` | `LoadBalancer` (interne) pour l'acheminement de logs depuis l'extérieur du cluster | Élevé | Définir `ClusterIP` rend Loki accessible uniquement depuis l'intérieur du cluster, bloquant les agents Promtail/Alloy s'exécutant ailleurs. |
| Contrôle d'accès | Aucun par défaut (`auth_enabled: false`) | Élevé | L'API HTTP de Loki (push et requête) n'a aucune authentification intégrée. Quiconque dans le VPC peut atteindre l'adresse interne pour envoyer ou interroger des logs. Pour un accès depuis l'extérieur, utilisez une passerelle avec IAP. |
| `application_version` | Épingler un tag explicite (par exemple `3.6.12`) pour la production | Moyen | `"latest"` résout silencieusement vers le tag actuellement épinglé par le Dockerfile de `Loki_Common`, qui ne change que lorsque la source du module change. |
| `container_resources.memory_limit` | Augmenter au-delà de `512Mi` pour des labels à haute cardinalité ou une charge de requêtes importante | Moyen | Le moteur de requêtes de Loki et le cache d'index en mémoire peuvent subir une erreur OOM sous forte charge avec la valeur par défaut conservatrice. |
| `database_type` | Conserver à `NONE` | Faible | Définir autre chose n'a aucun effet — `Loki_Common` ne connecte jamais une base de données à la configuration de Loki, quelle qu'elle soit. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, autoscaling, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à Loki partagée avec la variante Cloud Run est décrite dans **[Loki_Common](Loki_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Loki sur GKE Autopilot](../labs/Loki_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Loki sur Google Cloud Run](Loki_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Loki Common — Configuration d'application partagée](Loki_Common.md) — la configuration partagée par les deux cibles de déploiement.
