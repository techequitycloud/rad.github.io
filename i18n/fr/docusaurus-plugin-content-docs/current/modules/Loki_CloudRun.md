---
title: "Loki sur Google Cloud Run"
description: "Référence de configuration pour déployer Loki sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Loki_CloudRun.md @ 2ea88681 sha256:16d906810f1a -->

# Loki sur Google Cloud Run {#loki-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Loki_CloudRun.png" alt="Loki sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Grafana Loki est un système d'agrégation de logs hautement disponible et horizontalement évolutif — souvent décrit comme le « Prometheus des logs ». Contrairement aux indexeurs de logs en texte intégral, Loki n'indexe qu'un petit ensemble de labels par flux de logs plutôt que le texte intégral de chaque ligne, ce qui maintient les coûts de stockage et d'exploitation à un niveau bas. Il est généralement interrogé avec **LogQL** via **Grafana** (en tant que source de données) ou l'outil **LogCLI**, avec un agent tel que **Promtail** ou **Grafana Alloy** qui y achemine les logs. Ce module déploie **Loki lui-même, et non Grafana**, sur **Cloud Run v2** au-dessus du module socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Loki et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité du service, trafic entrant (ingress) et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Loki sur RAD et comparaison {#what-loki-costs-on-rad-and-how-that-compares}

**Loki sur le module Cloud Run de RAD coûte environ 16 $ par mois dans votre propre projet.** RAD facture 40 crédits une seule fois par déploiement dans votre propre projet (36 crédits, soit 10 % de moins, dans un projet géré par RAD). Les builds sont inclus dans le prix. Loki se déploie également sur GKE Autopilot pour environ 40 $ par mois — consultez le [guide GKE](Loki_GKE.md) si vous avez besoin qu'il s'exécute sur cet environnement à la place. Si vous n'en avez besoin que de temps en temps, un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, ce montant mensuel se réduisant alors à quelques dollars — voir **Mettre en pause gratuitement**, ci-dessous.


### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4,00 $ au prix de la recharge) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et rien en cas de suppression ou d'échec de build (jusqu'à 10 échecs de build par jour UTC). Les sessions de lab et les projets clients font exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **16 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD publie **16 crédits par jour**, soit environ 480 par mois (environ 48 $ au prix de la recharge) |
| Propriété | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum acheté est maintenu en réserve |

Votre premier déploiement réussi sur RAD est exempt des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans le cadre d'une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1 vCPU / 0,5 GiB (chaud) | 10 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (extensions, sauvegardes) | 1 $ |
| **Total** | **environ 16 $** |

### Comment se situe cette offre {#how-it-compares}

- **La formule Pro de Grafana Cloud** facture des **frais de plateforme de 19 $ par mois** plus l'utilisation — 0,050 $/Go traité, 0,400 $/Go écrit et 0,100 $/Go conservé, avec 30 jours de rétention inclus.
- Le module Loki de RAD coûte environ 16 $ par mois dans votre propre projet — plus cher que les frais de base de Grafana Cloud pour un très faible volume de logs, mais il n'est **pas facturé au volume ingéré** : les logs restent dans votre propre projet et bucket plutôt que sur une plateforme mutualisée multi-tenant, et il n'y a pas de frais d'écriture/conservation par Go à budgétiser.
- Comparaison avec une solution autogérée : avec 1 vCPU / 0,5 GiB, Loki s'exécute confortablement sur une instance Hetzner CPX22 ou un droplet DigitalOcean 2 vCPU / 4 Go (tous deux à environ 24 $/mois) — mais c'est à vous de gérer le câblage du stockage objet, les sauvegardes et les mises à niveau.


### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Loki s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'ensemble du projet et le restaurer dans les 30 jours pour un coût quasi nul.** Cette solution convient beaucoup mieux à un usage occasionnel de Loki — évaluation, environnement de démo, charge de travail saisonnière ou intermittente — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; il ne faut donc pas compter sur la restauration comme méthode infaillible pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est facturé pendant cette période d'attente. Contrairement à la suppression d'un seul module, cela ne détruit pas la base de données, une machine virtuelle ou la ressource de calcul une par une — tout le projet et tout ce qu'il contient s'arrêtent simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'un rebuild, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, et non les 48 $ par mois nécessaires pour le maintenir en fonctionnement.** Déployez Loki, utilisez-le pendant un certain temps, supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous payez uniquement les frais de module une seule fois et le temps pendant lequel il a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet pour lequel RAD gère uniquement la facturation) et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours respecter le plancher du palier (100 crédits pour le palier bac à sable auquel correspondent la plupart des évaluations). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes et autres fichiers générés sont écrits dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage / soft delete, telle que configurée par le module) ; ne comptez donc pas dessus une fois le projet supprimé — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Loki et souhaitez conserver ce travail, extrayez une sauvegarde (vers Google Drive ou un bucket en dehors du projet) avant de procéder à la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.


### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'option ci-dessus s'applique uniquement à un projet géré par RAD ; **dans votre propre projet, ou une fois le délai de 30 jours écoulé, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) — 40 crédits (4,00 $) au total. La suppression ne fait réaliser des économies que si Loki était resté inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution — soit environ **9 jours ou plus**, à la fois dans votre propre projet (environ 0,53 $ par jour) et dans un projet géré par RAD (16 crédits par jour).
- **Rien ici n'est partagé.** Loki ne dépend pas d'une base de données, d'une machine virtuelle ou d'un cluster qui lui soit propre ; sa suppression permet donc d'économiser immédiatement l'intégralité de son coût d'exécution.
- **Conservez vos données au préalable.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui ; pensez donc à copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.


### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement ses comptes avec le client. Si le portefeuille s'épuise, la facturation s'interrompt et les données sont conservées, de sorte que personne ne reçoit de facture imprévue. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou paiement mobile.


**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/rest restauration et les informations concernant les objets Cloud Storage sans suppression logique (soft delete) ; [Grafana Cloud](https://grafana.com/pricing/). Les prix sont susceptibles d'être modifiés ; vérifiez chaque source avant de vous fier à un montant.


## 1. Vue d'ensemble {#1-overview}

Loki s'exécute sous la forme d'un conteneur binaire Go unique sur Cloud Run v2, en **mode monolithique** (`-target=all`, le mode par défaut de Loki, qui exécute chaque composant interne — distributeur, ingesteur, querier, compacteur — dans un seul processus). Le déploiement assemble un ensemble restreint de services Google Cloud centré sur GCS :

| Capacité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Service binaire Go, 1 vCPU / 512Mi par défaut, facturation basée sur les requêtes |
| Stockage objet | Cloud Storage | Un unique bucket `storage` — le véritable backend de stockage objet de Loki pour les chunks et l'index TSDB acheminé, et non un stockage de fichiers accessoire |
| Secrets | Secret Manager | Aucun généré — `Loki_Common` déclare `secret_ids = {}` |
| Trafic entrant (Ingress) | URL Cloud Run | URL `run.app`, accessible uniquement depuis l'intérieur du VPC |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de base de données, pas de Redis.** L'état durable de Loki (chunks, index TSDB) réside entièrement dans un bucket GCS. `database_type = "NONE"` et `enable_redis` n'ont aucun effet sur la configuration propre de Loki.
- **`max_instance_count` est effectivement épinglé à `1`.** `Loki_Common` remplace `max_instance_count = 1` dans la configuration transmise à `App_CloudRun`, quelle que soit la valeur fournie. Le compacteur de Loki (rétention/suppression) est un véritable singleton et la configuration intégrée utilise un **anneau en mémoire** (`common.ring.kvstore.store: inmemory`) avec `replication_factor: 1`, qui ne peut pas se coordonner sur plusieurs instances.
- **Mono-tenant, sans authentification.** La configuration intégrée définit `auth_enabled: false`. Il n'y a pas d'isolation par locataire ni d'authentification intégrée — l'API HTTP de Loki est accessible à quiconque peut atteindre l'URL du service, sous réserve de `ingress_settings`.
- **Facturation basée sur les requêtes par défaut (`cpu_always_allocated = false`).** L'ingestion, les requêtes et le cycle de compaction interne de Loki s'exécutent tous en réponse directe à des requêtes HTTP, sans travail de fond persistant nécessitant du processeur en période d'inactivité.
- **Piloté par fichier de configuration, non par variables d'environnement.** Les paramètres de stockage et de schéma de Loki résident entièrement dans un fichier de configuration intégré à l'image ; seule the nom du bucket GCS est injecté au démarrage du conteneur via la variable d'environnement `LOKI_GCS_BUCKET`.
- **Pas de jobs d'initialisation.** `initialization_jobs` prend par défaut la valeur `[]` — Loki n'a rien à amorcer.
- **Image personnalisée basée sur distroless.** Voir la section [§4](#4-loki-application-behaviour) et la section [§7](#7-configuration-pitfalls--sensible-defaults) pour comprendre pourquoi le Dockerfile de ce module semble inhabituel.

---


**Les lignes de logs les plus récentes se trouvent dans le conteneur avant d'être dans le bucket.** Loki conserve les lignes reçues en mémoire et les écrit dans le bucket lorsqu'un flux est resté silencieux pendant 2 minutes, ou au plus tard après 10 minutes, ainsi que lorsque le conteneur est invité à s'arrêter. Avant le 26-12-2026, il les conservait de 30 minutes à 2 heures et ne les écrivait pas à la fin, si bien que chaque remplacement du conteneur (une mise à jour, ou un remplacement effectué par Cloud Run lui-même) les perdait : 150 lignes confirmées sur 150 perdues. Avec cette modification, le même test retrouve 150 lignes sur 150. Deux éléments à retenir : après une mise à jour, les lignes que l'ancien conteneur détenait encore ne peuvent pas être interrogées tant que ce conteneur ne s'est pas arrêté (environ 4 minutes mesurées), et un conteneur arrêté brutalement sans requête d'arrêt peut tout de même perdre jusqu'à environ 10 minutes de lignes.

**Ne réalisez pas la sauvegarde juste après une mise à jour.** Loki écrit les lignes et l'index permettant de les retrouver en deux étapes. Une sauvegarde réalisée environ deux minutes après une mise à jour contenait les lignes mais pas encore leur index : la restauration s'est bien passée, mais le nouveau site n'a pas trouvé ces lignes. L'index est parvenu dans le bucket une fois le conteneur remplacé arrêté. Pour un déplacement planifié, attendez environ 15 minutes après la dernière mise à jour et les dernières lignes importantes, puis effectuez la sauvegarde.

## 2. Services Google Cloud et exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont indiqués dans la section [Sorties](#6-outputs) du déploiement.

### A. Cloud Run — Le service Loki {#a-cloud-run--the-loki-service}

Loki s'exécute en tant que service Cloud Run v2 unique qui adapte automatiquement sa capacité (autoscaling) en fonction de la charge des requêtes. Étant donné que `max_instance_count` est effectivement épinglé à `1`, l'« autoscaling » désigne ici en réalité la mise à l'échelle à zéro et retour, plutôt qu'une distribution horizontale (fan-out).

- **Console :** Cloud Run → sélectionnez le service pour accéder aux révisions, au trafic, aux logs et aux métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud Storage — Le backend de stockage objet de Loki {#b-cloud-storage--lokis-object-storage-backend}

Un bucket GCS `storage` dédié constitue le véritable backend de stockage de Loki, et non un supplément optionnel. Loki y écrit directement ses chunks de logs compressés et ses fragments d'index TSDB expédiés via son client de stockage natif `gcs` (Application Default Credentials — le compte de service d'exécution de Cloud Run se voit accorder `roles/storage.objectAdmin` sur le bucket).

- **Console :** Cloud Storage → Buckets → sélectionnez le bucket `storage`.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
  gcloud storage ls gs://<storage-bucket>/                 # top-level layout
  gcloud storage ls gs://<storage-bucket>/index_*/          # TSDB index shards (schema prefix "index_")
  gcloud storage du -s gs://<storage-bucket>/                # total bytes stored
  ```
  Les objets chunk et les fragments d'index s'accumulent respectivement sous la racine du bucket et les préfixes `index_*`, conformément à la configuration `schema_config` intégrée dans l'image (`schema:
  v13`, `index.prefix: index_`, `index.period: 24h`).

Consultez [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK (non utilisées par le chemin de stockage propre de Loki, qui repose sur un accès natif à l'API GCS et non sur un système de fichiers monté).

### C. Secret Manager {#c-secret-manager}

Aucun secret n'est généré pour Loki — `Loki_Common` déclare `secret_ids = {}` et `secret_values = {}`. Tous les secrets que vous ajoutez via `secret_environment_variables` sont vos propres valeurs fournies par l'opérateur (par exemple, si vous placez un proxy inverse d'authentification en amont de Loki).

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  ```

### D. Réseau et trafic entrant (Ingress) {#d-networking--ingress}

Seuls les appelants situés à l'intérieur du VPC peuvent atteindre le service (`ingress_settings = "internal"`), car Loki ne dispose pas d'une authentification propre. Les expéditeurs de logs tels que Promtail ou Alloy doivent s'exécuter dans le VPC, ou être des services Cloud Run qui acheminent leur trafic à travers celui-ci. Le plan de déploiement refuse les paramètres qui exposeraient Loki sur Internet.

- **Console :** Cloud Run (URL du service) ; Network services → Load balancing.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

Les logs du processus propre de Loki (et non les logs qu'il *ingère* — ceux-ci constituent des données applicatives à l'intérieur du service Loki, et non des entrées Cloud Logging) affluent vers Cloud Logging ; les métriques Cloud Run affluent vers Cloud Monitoring, avec des tests de disponibilité (uptime checks) et des politiques d'alerte optionnels.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Interrogation de Loki {#3-querying-loki}

Ce module déploie Loki **sans interface Web intégrée** — Loki est un point d'agrégation de logs, interrogé via LogQL. Deux méthodes courantes pour l'interroger une fois déployé :

- **`logcli`** (l'outil CLI officiel de Grafana), pointé vers l'URL du service :
  ```bash
  export LOKI_ADDR="$SERVICE_URL"
  logcli labels                                             # discover available labels
  logcli query '{job="myapp"}' --limit=50                   # LogQL query
  ```
- **HTTP direct** vers l'API de requête :
  ```bash
  curl -s "$SERVICE_URL/loki/api/v1/query?query=%7Bjob%3D%22myapp%22%7D" | jq .
  ```
- **En tant que source de données Grafana** — ajoutez une source de données Loki dans Grafana pointant vers l'URL du service ; il s'agit du modèle de production standard pour explorer et créer des tableaux de bord sur les logs ingérés.

---

## 4. Comportement de l'application Loki {#4-loki-application-behaviour}

- **Modélisation de la configuration au démarrage du conteneur, et non migrations de base de données.** `Loki_Common` intègre un modèle de configuration dans l'image avec un espace réservé unique, `__LOKI_GCS_BUCKET__`. Le point d'entrée du conteneur substitue le nom réel du bucket (injecté sous forme de variable d'environnement `LOKI_GCS_BUCKET`) à `sed` et écrit le résultat dans `/etc/loki/local-config.yaml` avant que Loki ne démarre — il n'y a pas d'étape de schéma au premier démarrage à attendre.
- **Aucun job d'initialisation requis.** Loki n'a pas de base de données à amorcer, de sorte que `initialization_jobs` est vide par défaut et ce module n'en injecte jamais.
- **Le chemin de santé est `/ready`.** Les sondes de démarrage et de vivacité ciblent toutes deux l'endpoint de disponibilité intégré et non authentifié de Loki, qui renvoie un code HTTP 200 dès que le serveur est à l'écoute — généralement en quelques secondes, puisqu'il n'y a pas de migration ni de travail lourd au premier démarrage.
- **Mode monolithique.** `-target=all` exécute chaque composant de Loki (distributeur, ingesteur, querier, query-frontend, compacteur) au sein du processus unique — le format idéal pour un déploiement mono-tenant de petite ou moyenne envergure. Loki prend également en charge un mode microservices (conteneurs séparés par composant) pour les déploiements à très grande échelle, que ce module n'implémente pas.
- **Contrainte de mise à l'échelle à une seule instance.** L'anneau en mémoire (`common.ring.kvstore.store: inmemory`) et le job de rétention du singleton compacteur signifient que Loki n'est pas conçu ici pour exécuter plus d'une instance simultanément. `Loki_Common` fait respecter cette règle en épinglant `max_instance_count = 1` dans la configuration transmise au module socle, quelle que soit la valeur définie dans les paramètres de la plateforme.
- **Rétention.** La configuration intégrée définit `limits_config.retention_period: 720h` (30 jours), le compacteur se chargeant de la suppression (`retention_enabled: true`, `delete_request_store: gcs`).
- **Inspection de l'environnement du conteneur en cours d'exécution (par exemple, pour confirmer que le bucket a bien été injecté) :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

---

## 5. Variables de configuration {#5-configuration-variables}

Les variables sont regroupées exactement de la même manière qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Loki sont listés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `loki` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | `"latest"` se résout vers l'argument de build ARG épinglé `LOKI_VERSION` (`3.6.12`) — et **non** vers le générique `APP_VERSION`, que le module socle forcerait sinon vers un tag Loki `latest` inexistant. Définissez un tag explicite (par exemple `3.6.12`) pour épingler une version spécifique. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_port` | `3100` | Port d'écoute HTTP de Loki — fixé par la configuration intégrée (`server.http_listen_port`). Modifier ce paramètre sans modifier également le modèle de configuration rompra le déploiement. |
| `max_instance_count` | `1` | **Remplacé par `1` via `Loki_Common` quelle que soit cette valeur** — voir [§1](#1-overview). |
| `cpu_limit` / `memory_limit` | `1000m` / `512Mi` | Limites de ressources par instance. Augmentez la mémoire en cas d'ensembles de labels à haute cardinalité ou de charge de requêtes importante. |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes — Loki n'a pas de tâche de fond inactive. |
| `enable_cloudsql_volume` | `false` | Désactivé — Loki n'a pas de base de données. |
| `execution_environment` | `gen2` | Gen2 recommandé. |

### Groupe 5 — Accès et réseau {#group-5--access--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `internal` | Seuls les appelants situés à l'intérieur du VPC. Les autres valeurs sont refusées au moment du plan, car Loki ne dispose pas d'authentification. |
| `enable_iap` | `false` | Activer IAP bloque les envois et requêtes de logs non authentifiés provenant d'agents externes. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Variables d'environnement en texte brut supplémentaires, fusionnées par-dessus `LOKI_GCS_BUCKET` (injectées automatiquement). Loki ne lit presque rien depuis l'environnement — sa configuration est pilotée par fichiers. |
| `secret_environment_variables` | `{}` | Aucun secret n'est requis par défaut. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `storage_buckets` | `[]` | Buckets supplémentaires au-delà du bucket provisionné automatiquement `storage` que Loki utilise réellement pour les chunks et l'index. |
| `enable_nfs` | `false` | Non requis pour le stockage propre de Loki (géré par GCS), contrairement aux applications basées sur SQLite dans ce catalogue. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixe — le stockage durable de Loki est le bucket GCS, et non Cloud SQL. Toutes les autres variables du Groupe 12 sont inactives. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Loki ne nécessite aucun job d'initialisation. Laissé vide à la fois par ce module et par `Loki_Common`. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | HTTP `/ready`, délai de 30s | Endpoint de disponibilité intégré de Loki — devient sain en quelques secondes puisqu'il n'y a pas d'étape de migration. |

### Groupe 16 — Redis {#group-16--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Loki n'a aucune utilisation intégrée de Redis ; cela n'existe que pour des raisons d'exhaustivité de la mise en miroir du module socle. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

---

## 6. Sorties {#6-outputs}

Renvoyées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `api_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle s'exécute le service. |
| `storage_buckets` | Buckets Cloud Storage créés — inclut le bucket `storage` que Loki utilise pour les chunks et l'index TSDB. |
| `database_instance_name` / `database_name` / `database_user` / `database_password_secret` | Toujours vide — `database_type = "NONE"`. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Toujours vide — Loki ne nécessite aucun job d'initialisation. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `github_repository_url` / `cicd_configuration` | Statut et détails de la CI/CD. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et statut CMEK. |

---

## 7. Pièges de configuration et valeurs par défaut judicieuses {#7-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur du socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et leurs combinaisons* au moment du plan. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée ; la plupart des erreurs ci-dessous sont ainsi détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

> **Remarque pour les opérateurs/mainteneurs : pourquoi le Dockerfile de ce module semble inhabituel.** L'image officielle `grafana/loki` est **réellement de type distroless** — l'inspection de son système de fichiers révèle uniquement `/usr/bin/loki`, sans aucun shell, sans coreutils et sans éditeur de liens dynamique. Un modèle de Dockerfile standard (`RUN chmod +x
> /entrypoint.sh`) échoue net au moment du build (`exec: /bin/sh: no such file or
> directory`) parce que `RUN` a besoin d'un shell. Une première tentative de correction — greffer un binaire busybox issu du tag par défaut `busybox:stable` via une étape multi-stage `COPY` — a *également* échoué, avec l'erreur plus confuse `exec /bin/busybox: no such file or
> directory`, car le binaire de `busybox:stable` est **lié dynamiquement** et la cible distroless ne possède pas d'éditeur de liens dynamique pour le satisfaire. La correction a consisté à basculer vers `busybox:musl`, vérifié via `file` comme étant véritablement **lié statiquement** (aucun interpréteur requis) : `FROM busybox:musl AS busybox` dans une étape réservée au build, `COPY
> --from=busybox /bin/busybox /bin/busybox` vers l'image finale basée sur distroless, et `ENTRYPOINT ["/bin/busybox", "sh", "/entrypoint.sh"]` (busybox appelé directement par son chemin absolu — aucun lien symbolique d'applet n'existe, si bien que le script de point d'entrée lui-même appelle `/bin/busybox sed ...` plutôt qu'un simple `sed`). Si vous touchez un jour à ce Dockerfile, ou si vous le clonez pour une autre application basée sur distroless, rappelez-vous : **vérifiez qu'un tag busybox greffé est véritablement statique** (`file
> <binary>` ne doit afficher aucun `interpreter` / lié dynamiquement) avant de supposer qu'il s'exécutera à l'intérieur d'une cible distroless.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `max_instance_count` | Conserver la valeur par défaut (effectivement épinglé à `1`) | Critique | Bien que `Loki_Common` remplace cette valeur par `1` dans la configuration transmise au module socle, ne comptez pas sur une mise à l'échelle horizontale de Loki dans ce format de déploiement — l'anneau en mémoire et le compacteur singleton ne sont pas conçus pour des instances concurrentes. |
| `container_port` | `3100` (ne pas modifier sans modifier également le modèle de configuration) | Critique | Le port `server.http_listen_port` de Loki est intégré dans le fichier de configuration et n'est pas lu depuis `container_port` à l'exécution — une discordance entre ces valeurs rompt le routage entre Cloud Run et le conteneur. |
| `ingress_settings` | `internal` (par défaut) | Élevé | Les agents Promtail/Alloy situés en dehors du VPC du projet ne peuvent pas pousser de logs. Exécutez-les dans le VPC. |
| `enable_iap` | `false` sauf si tous les clients d'envoi de logs peuvent s'authentifier via IAP | Élevé | IAP bloque toutes les requêtes non authentifiées, y compris l'API push utilisée par les agents d'envoi de logs. |
| Contrôle d'accès | Aucun par défaut (`auth_enabled: false`) | Élevé | L'API HTTP de Loki (push et requêtes) ne dispose pas d'authentification intégrée. Quiconque peut atteindre l'URL du service peut envoyer ou interroger des logs. Protégez-la par IAP, une politique Cloud Armor ou une couche d'authentification par proxy inverse si cela importe pour votre déploiement. |
| `application_version` | Épingler un tag explicite (par exemple `3.6.12`) pour la production | Moyen | `"latest"` se résout silencieusement vers le tag actuellement épinglé par le Dockerfile de `Loki_Common`, qui ne change que lorsque le code source du module change — il ne s'agit pas d'un tag amont dynamique `latest`, mais ce n'est pas non plus un élément que vous contrôlez par déploiement sans définir de tag explicite. |
| `memory_limit` | Augmenter au-delà de `512Mi` en cas de labels à haute cardinalité ou de charge de requêtes importante | Moyen | Le moteur de requêtes de Loki et le cache d'index en mémoire peuvent subir une erreur OOM sous forte charge avec la valeur par défaut conservatrice. |
| `database_type` | Conserver `NONE` | Faible | Définir autre chose n'a aucun effet — `Loki_Common` ne câble jamais de connexion de base de données dans la configuration de Loki, de toute façon. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle et concurrence, trafic entrant et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir d'images —, consultez le guide **[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à Loki partagée avec la variante GKE est décrite dans **[Loki_Common](Loki_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Loki sur Cloud Run](../labs/Loki_CloudRun.md) — déployez-le pas à pas, avec les écrans de la console et les commandes à chaque étape.
- [Loki sur GKE Autopilot](Loki_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Loki Common — Configuration d'application partagée](Loki_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [VictoriaMetrics sur GKE Autopilot](VictoriaMetrics_GKE.md), [Grafana sur Google Cloud Run](Grafana_CloudRun.md), [Uptime Kuma sur Google Cloud Run](UptimeKuma_CloudRun.md), [GlitchTip sur Google Cloud Run](GlitchTip_CloudRun.md) dans la solution **Observability & On-call**.
