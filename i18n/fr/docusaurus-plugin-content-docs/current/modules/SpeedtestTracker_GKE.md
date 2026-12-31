---
title: "Speedtest Tracker sur GKE Autopilot"
description: "Référence de configuration pour déployer Speedtest Tracker sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/SpeedtestTracker_GKE.md @ cd6b5825 sha256:544657581e25 -->

# Speedtest Tracker sur GKE Autopilot {#speedtest-tracker-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/SpeedtestTracker_GKE.png" alt="Speedtest Tracker on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Speedtest Tracker est un outil de surveillance de test de débit Internet gratuit,
open-source et auto-hébergé, développé sur Laravel (PHP). Il exécute des tests de débit Ookla selon un
calendrier récurrent, stocke les résultats dans une base de données et les présente sous forme de graphiques
historiques via un tableau de bord web et une API REST. Ce module déploie Speedtest Tracker sur
**GKE Autopilot** par-dessus le socle [App_GKE](App_GKE.md), qui provisionne
et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Speedtest Tracker et sur la manière de les explorer
et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les
mécanismes communs à toutes les applications GKE — Workload Identity, entrée (ingress),
autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls,
sauvegardes et cycle de vie du déploiement —, reportez-vous au
[guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Speedtest Tracker sur RAD, et comparaison {#what-speedtest-tracker-costs-on-rad-and-how-that-compares}

**Exécuter Speedtest Tracker dans votre propre projet GCP coûte environ 93,10 $/mois en frais Google Cloud ; les frais de module RAD s'élèvent à un montant unique de 75 crédits (ou 67,5 crédits dans un projet géré par RAD), couvrant la configuration et le support — et non la facture Cloud courante, que Google vous facture directement dans votre propre projet ou que RAD facture horaire en crédits dans un projet géré par RAD.**
Ou consultez le guide Cloud Run pour connaître l'autre cible de déploiement ; dans tous les cas, si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement lorsque vous ne l'utilisez pas — voir [Mettre en pause gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 75 crédits, une fois | 67,5 crédits, une fois (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | ~93,10 $/mois, facturé sur votre propre compte de facturation au tarif public de Google | ~117 crédits/jour, mesurés heure par heure par RAD au tarif public majoré d'une marge |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ US par mois) et la fondation partagée du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que le chiffre du projet propre suppose. Il est estimé à partir des prix catalogue de Google, car il n'y a pas encore suffisamment d'historique GKE géré par RAD pour le mesurer, de sorte que la confirmation de déploiement ne le cite pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 1 GiB | 36,08 $ |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **93,10 $** |

### Comment cela se compare {#how-it-compares}

- L'empreinte propre de Speedtest Tracker ici (1x vCPU / 1 GiB) est plus petite
  que cette classe de référence, donc un niveau de VPS encore moins cher ferait
  tout aussi bien, mais dimensionné à la plus petite classe couramment citée
  pour comparaison : Hetzner CPX22 (2 vCPU/4 Go) coûte environ **24 $/mois**, un
  Droplet DigitalOcean 2 vCPU/4 Go est également à **24 $/mois**, et un GCP
  Compute Engine e2-standard-2 (2 vCPU/8 Go) est à environ **49 $/mois** — plus
  le temps de l'administrateur pour les sauvegardes, les correctifs de sécurité
  et les mises à niveau, que Cloud SQL géré, Secret Manager et la surveillance
  de RAD couvrent pour vous — mais le prix de RAD n'est jamais destiné à battre
  un VPS, seulement à remplacer le temps d'administration qu'un VPS nécessite
  encore.
- Speedtest Tracker exécute des tests planifiés sur une minuterie plutôt que de
  servir un trafic continu, il faut donc noter que ce module nécessite `alwaysOn`
  pour maintenir le calendrier actif sur Cloud Run, c'est pourquoi il est le
  plus coûteux des deux cibles ici malgré la faible charge de travail.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

**C'est le titre pour un projet géré par RAD.** La suppression d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — la suppression logicielle récupérable de 30 jours de Google. Contrairement à la suppression d'un module, cela ne démantèle pas Cloud SQL, aucune VM ou la ressource de calcul une par une : l'ensemble du projet s'arrête simplement, et rien n'est facturé pendant qu'il attend, car la facturation est déjà déliée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans les 30 jours et uniquement par le propriétaire du projet,
demande à Google de récupérer le projet et de rattacher son compte de
facturation, puis vous demande d'exécuter une mise à jour sur chaque
déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit
individuellement, cette mise à jour trouve les mêmes ressources déjà présentes
— c'est une vérification, pas une reconstruction, et une mise à jour ne facture
jamais les frais de module à nouveau. Les mises à jour sont incluses dans le
prix (5 par mois pour chaque déploiement), donc une restauration ne coûte
normalement aucun crédit.

Ce qu'il faut : vous devez être propriétaire du projet (pas un projet dont RAD
gère uniquement la facturation), vous devez le restaurer vous-même dans les 30
jours — après cela, Google le supprime définitivement — et la restauration est
admise comme la création d'un nouveau projet, donc votre solde de crédits
achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier
sandbox qui convient à la plupart des utilisations d'étude/démo). Google
affirme que la plupart des services sont à nouveau pleinement fonctionnels dans
les 36 heures suivant une restauration.

**Une lacune réelle :** les sauvegardes nocturnes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé l'application et souhaitez conserver ce travail, copiez une sauvegarde vers l'extérieur (sur Google Drive ou dans un seau hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet (ou une fois que vous avez dépassé la fenêtre de
restauration de 30 jours ci-dessus), l'alternative est de supprimer
complètement Speedtest Tracker et de le redéployer plus tard. Un redéploiement
coûte à nouveau les frais de module (les builds sont inclus) — 75 crédits.

La suppression ne permet de faire des économies que si Speedtest Tracker serait resté inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son coût d'exécution journalier — par rapport au total avec votre propre projet ci-dessus, cela représente environ 3 jours ou plus. La majeure partie du coût d'exécution ici provient généralement de la base de données ; elle ne s'arrête que lorsque rien d'autre dans le projet ne l'utilise, de sorte que supprimer cette application alors qu'une autre partage le projet n'économise que la partie calcul propre à cette application.

**Conserver les données d'abord :** les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, donc copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les propres frais de RAD et les estimations de crédits quotidiens ; https://cloud.google.com/resource-manager/docs/delete-restore-projects pour les mécanismes de pause/restauration.

## 1. Vue d'ensemble {#1-overview}

Speedtest Tracker s'exécute en tant que charge de travail web PHP sur GKE Autopilot. Le déploiement associe un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pod PHP (LinuxServer), 1 vCPU / 1 Gio par défaut, un seul réplica |
| Base de données | Cloud SQL pour MySQL 8.0 | Requis — ce module fixe MySQL ; le comportement par défaut de SQLite de l'image amont est contourné |
| Cache et sessions | Redis (facultatif) | Désactivé par défaut ; Speedtest Tracker utilise le pilote de cache local fichier/synchronisation |
| Secrets | Secret Manager | `APP_KEY` Laravel auto-généré ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé + certificat géré + IP statique par défaut |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **MySQL 8.0 est obligatoire.** Le moteur de base de données est fixé par la couche applicative partagée (`database_type` résout vers `MYSQL_8_0`) ; PostgreSQL n'est pas pris en charge.
- **L'image préconstruite `linuxserver/speedtest-tracker` est utilisée directement.** Il n'y a pas de Cloud Build personnalisé ; l'image officielle LinuxServer.io est mise en miroir dans Artifact Registry (`enable_image_mirroring = true`) et déployée telle quelle. Solution de repli : `ghcr.io/alexjustesen/speedtest-tracker` (basée sur Alpine) si un runtime spécifique s'avérait incompatible avec l'image s6-overlay de LinuxServer.
- **Le conteneur écoute sur le port 80** (`container_port = 80`, `container_protocol = "http1"`).
- **Un seul réplica est maintenu** (`min_instance_count = 1`, `max_instance_count = 1` ; GKE ne propose pas de mise à l'échelle à zéro). C'est un point critique, pas seulement une valeur par défaut liée au coût — le planificateur `SPEEDTEST_SCHEDULE` de Laravel ne disposant pas de verrouillage inter-pod, un nombre supérieur à un réplica risquerait de déclencher des tests de vitesse planifiés en double.
- **`APP_KEY` est immuable après le premier démarrage.** La clé d'application
  Laravel est générée une fois et stockée dans Secret Manager ; la faire
  tourner rend toutes les valeurs de base de données chiffrées indéchiffrables.
- **L'image exécute `php artisan migrate --force` automatiquement au démarrage**, de sorte que le schéma est créé dès le premier démarrage après que `db-init` a provisionné la base de données et l'utilisateur — il n'y a pas de job de migration séparé.
- **Aucun stockage par défaut.** Speedtest Tracker stocke tous les résultats et la configuration dans Cloud SQL — `create_cloud_storage` et `enable_nfs` sont désactivés par défaut.
- **GKE se connecte à Cloud SQL via le sidecar Auth Proxy** sur `127.0.0.1:3306`
  (`enable_cloudsql_volume = true`), et la configuration de GKE surcharge `DB_HOST = "127.0.0.1"`.
- **Un domaine personnalisé, un certificat géré et une adresse IP statique réservée sont activés par défaut** (`enable_custom_domain = true`, `reserve_static_ip = true`), avec `session_affinity = "ClientIP"`.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Speedtest Tracker {#a-gke-autopilot--the-speedtest-tracker-workload}

Le pod de Speedtest Tracker est planifié sur Autopilot, qui facture le CPU et la mémoire réellement demandés par le pod. La charge de travail s'exécute sous forme d'un déploiement à réplica unique afin que le planificateur cron intégré ne s'exécute jamais simultanément sur plusieurs pods.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Speedtest Tracker pour afficher les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe deploy/<service-name> -n "$NAMESPACE"    # strategy, events
  ```

Voir [App_GKE](App_GKE.md) pour la gestion d'Autopilot, de la mise à l'échelle et du type de charge de travail
(Deployment vs StatefulSet).

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

Speedtest Tracker stocke tous les résultats de tests de vitesse et la configuration de l'application dans une instance Cloud SQL pour MySQL 8.0 gérée. Les pods y accèdent de manière privée via le conteneur secondaire (sidecar) **Cloud SQL Auth Proxy** sur `127.0.0.1:3306` (`enable_cloudsql_volume = true`) ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, un job d'initialisation crée la base de données et l'utilisateur de l'application.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les
  sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant
le mot de passe sont tous exposés dans les [Sorties](#5-outputs). Pour le modèle de connexion,
les sauvegardes automatisées et la rotation des mots de passe, consultez
[App_GKE](App_GKE.md).

### C. Redis (cache et sessions facultatifs) {#c-redis-optional-cache--sessions}

Redis est **désactivé par défaut** (`enable_redis = false`) ; Speedtest Tracker utilise ses pilotes locaux de cache de fichiers/synchronisation et de session, ce qui convient parfaitement pour un déploiement à réplica unique. Lorsque `enable_redis = true` est défini, la couche partagée injecte `REDIS_HOST` et `REDIS_PORT`.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  # Confirm the DB/schedule wiring injected into the running pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -E 'DB_|REDIS_|SPEEDTEST_'
  ```

### D. Secret Manager {#d-secret-manager}

Un secret cryptographique est généré automatiquement et stocké dans Secret
Manager : la **`APP_KEY`** Laravel (`base64:<44-char base64>`), utilisée pour
chiffrer toutes les données d'application que Speedtest Tracker stocke de
manière chiffrée. Le mot de passe de la base de données est géré séparément par
le socle.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans les [Sorties](#5-outputs). Voir
[App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI.

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, la charge de travail est exposée via une IP Cloud Load Balancing externe avec un domaine personnalisé et un certificat géré par Google (`enable_custom_domain = true`), et une adresse IP statique est réservée (`reserve_static_ip = true`) afin que l'adresse persiste lors des redéploiements.

- **Console :** Services réseau → Équilibrage de charge ; Réseau VPC → Adresses IP.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et
les détails de l'IP statique.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les flux stdout/stderr des pods vers Cloud Logging ; les métriques GKE et Cloud
SQL vers Cloud Monitoring. Des tests de disponibilité et des politiques
d'alerte facultatifs sont disponibles.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Speedtest Tracker {#3-speedtest-tracker-application-behaviour}

- **Configuration initiale de la base de données au premier déploiement.** Un job d'initialisation exécute `db-init.sh` à l'aide de `mysql:8.0-debian`. Il détecte la socket ou l'adresse TCP Cloud SQL, attend que MySQL soit accessible, crée la base de données et l'utilisateur de l'application, accorde les privilèges, vérifie que l'utilisateur de l'app peut se connecter, puis arrête proprement le conteneur secondaire (sidecar) Cloud SQL Auth Proxy. Le job est idempotent et peut être relancé en toute sécurité (`max_retries = 3`).
- **Auto-migration du schéma au démarrage.** L'image LinuxServer Speedtest
  Tracker exécute `php artisan migrate --force` automatiquement à chaque démarrage du
  conteneur, de sorte que le schéma est créé au premier démarrage et mis à jour
  lors des démarrages ultérieurs — il n'y a **pas de job de migration séparé**.
- **`APP_KEY` est immuable après le premier démarrage.** La clé d'application
  Laravel est générée une fois et écrite dans Secret Manager. La faire tourner
  rend toutes les valeurs de base de données chiffrées définitivement
  indéchiffrables. Ne la faites tourner que pendant une fenêtre de maintenance
  planifiée avec un plan de rechiffrement.
- **Planificateur cron intégré.** `SPEEDTEST_SCHEDULE` (par défaut `"0 * * * *"`, horaire) pilote le propre planificateur Laravel de Speedtest Tracker pour exécuter des tests de vitesse automatisés. Contrairement à Cloud Run, les pods GKE s'exécutent en continu (pas de problème de mise à l'échelle à zéro), de sorte que cela se déclenche de manière fiable tant que le réplica unique est en cours d'exécution.
- **Élagage des résultats.** `PRUNE_RESULTS_OLDER_THAN` (par défaut `"0"`,
  désactivé) supprime automatiquement les résultats des tests de vitesse plus
  anciens que le nombre de jours configuré.
- **Chemin de santé.** La sonde de vivacité cible `/api/healthcheck` par défaut — l'endpoint de santé JSON non authentifié de Speedtest Tracker. La sonde de démarrage est un test TCP. Prévoyez une large marge pour le premier démarrage (délai initial de 30 secondes, seuil d'échec élevé) pour les migrations automatiques.
- **Premier administrateur.** Speedtest Tracker crée un administrateur, `admin@example.com`. Le
  déploiement remplace son mot de passe public connu `password` par un mot de passe généré, conservé dans le
  secret nommé par la sortie `admin_password_secret`. Un mot de passe choisi par vos soins n'est
  jamais modifié.
- **Inspecter l'exécution du job :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<job-name>
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Speedtest Tracker sont répertoriés ; chaque autre entrée est héritée de [App_GKE](App_GKE.md) avec son comportement et ses valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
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
| `application_name` | `speedtesttracker` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Speedtest Tracker` | Nom lisible par l'homme affiché dans la console. |
| `application_description` | `Speedtest Tracker — automated internet speed test monitoring and history on GKE Autopilot` | Description de la charge de travail. |
| `application_version` | `latest` | Tag d'image `linuxserver/speedtest-tracker` ; épingler (par exemple `version-v1.6.3`) en production. |
| `speedtest_schedule` | `0 * * * *` | Expression cron pour le calendrier des tests de vitesse automatisés. |
| `prune_results_older_than` | `0` | Jours après lesquels les anciens résultats sont élagués ; `0` désactive l'élagage. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `prebuilt` | Déployer directement l'image LinuxServer mise en miroir — pas de build personnalisé. |
| `container_image` | `""` | Remplacer la référence de l'image ; laisser vide pour utiliser la valeur par défaut mise en miroir. |
| `enable_image_mirroring` | `true` | Met en miroir l'image LinuxServer dans Artifact Registry avant le déploiement. |
| `min_instance_count` | `1` | Nombre minimal de réplicas ; maintenir à 1. |
| `max_instance_count` | `1` | Nombre maximal de réplicas. Ne pas augmenter tant que `speedtest_schedule` est défini — risque de tests de vitesse planifiés en double. |
| `container_port` | `80` | Speedtest Tracker écoute sur le port 80. |
| `container_protocol` | `http1` | HTTP/1.1. |
| `cpu_limit` | `1000m` | CPU par pod ; 1 vCPU par défaut. |
| `memory_limit` | `1Gi` | Mémoire par pod. |
| `timeout_seconds` | `300` | Durée maximale de la requête (0–3600 secondes). |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy (`127.0.0.1:3306`) ; requis sur GKE. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires (par exemple `DISPLAY_TIMEZONE`, `SPEEDTEST_SERVERS`). Ne pas définir `APP_KEY` ou `DB_*` ici. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Comment le service Kubernetes est exposé. |
| `workload_type` | `null` | Résout vers `Deployment` (par défaut). |
| `session_affinity` | `ClientIP` | Le routage persistant maintient la session d'interface utilisateur d'un client sur un seul pod. |
| `enable_network_segmentation` | `false` | Créer des ressources Kubernetes NetworkPolicy. |
| `termination_grace_period_seconds` | `30` | Secondes à attendre après SIGTERM avant SIGKILL. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Inutile — Speedtest Tracker n'a pas d'exigence de stockage par blocs par pod. |
| `stateful_pvc_size` | `10Gi` | Taille de stockage PVC par pod (si activé). |
| `stateful_pvc_mount_path` | `/data` | Chemin de montage du conteneur pour le PVC. |
| `stateful_pvc_storage_class` | `standard-rwo` | Kubernetes StorageClass pour les PVC. |

### Groupe 8 — Quota de ressources {#group-8--resource-quota}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Appliquer un ResourceQuota d'espace de noms. |
| `quota_cpu_requests` / `quota_cpu_limits` | `""` | Quota de CPU. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | Quota de mémoire — utiliser des unités binaires (`4Gi`, `8192Mi`). |
| `quota_max_pods` / `quota_max_services` / `quota_max_pvcs` | `""` | Quotas de nombre d'objets. |

### Groupe 9 — Fiabilité {#group-9--reliability}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `false` | Protéger la disponibilité pendant les mises à niveau de nœuds. |
| `pdb_min_available` | `1` | Nombre minimal de pods disponibles pendant les perturbations volontaires. |
| `enable_topology_spread` / `topology_spread_strict` | `false` | Répartir les pods sur plusieurs zones. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | TCP, chemin `/api/healthcheck`, 30s | Sonde de démarrage (vérification d'écoute sur le port). |
| `liveness_probe` | HTTP `/api/healthcheck`, délai de 300s | Sonde de vivacité ciblant l'endpoint de santé non authentifié de Speedtest Tracker. |
| `startup_probe_config` / `health_check_config` | Sondes de niveau App_GKE | Sondes de niveau infrastructure. |
| `uptime_check_config` | désactivé | Test de disponibilité Cloud Monitoring facultatif. |
| `alert_policies` | `[]` | Politiques d'alerte métrique facultatives. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré. |
| `cron_jobs` | `[]` | Pour les tâches de maintenance non liées — le propre calendrier de tests de vitesse de Speedtest Tracker s'exécute en interne via `SPEEDTEST_SCHEDULE`. |
| `additional_services` | `[]` | Conteneurs secondaires (sidecars) ou services d'assistance déployés aux côtés de Speedtest Tracker. |

### Groupe 12 — CI/CD et autorisation binaire {#group-12--cicd--binary-authorization}

Intégration standard App_GKE Cloud Build / Cloud Deploy — voir
[App_GKE](App_GKE.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

Cette application possède un nom long, et un nom d'utilisateur MySQL comporte au maximum 32 caractères. L'étape `staging` est par conséquent refusée lors du plan : attribuez des noms plus courts à `cloud_deploy_stages`, tels que `dev`, `test` et `prod`, ou utilisez moins de lettres si le nom de votre client (tenant) en comporte plus de quatre.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Non requis par défaut — tout l'état réside dans Cloud SQL. |
| `nfs_mount_path` | `/config` | Chemin de montage si NFS est activé (par exemple pour les certificats personnalisés). |
| `nfs_volume_name` | `nfs-data-volume` | Nom du volume Kubernetes pour le montage NFS. |
| `nfs_instance_name` / `nfs_instance_base_name` | `""` / `app-nfs` | Découverte / nommage du serveur NFS. Parmi ceux-ci, `nfs_instance_base_name` n'a aucun effet et n'est pas affiché dans le formulaire. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer tous les buckets déclarés dans `storage_buckets` (vide par défaut). |
| `storage_buckets` | `[]` | Buckets GCS à provisionner. Non nécessaire par défaut. |
| `gcs_volumes` | `[]` | Montages de volume GCS Fuse via le pilote CSI. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `max_images_to_retain` | `7` | Nombre maximal d'images récentes d'Artifact Registry à conserver. |
| `delete_untagged_images` | `true` | Supprimer automatiquement les images non taguées. |
| `image_retention_days` | `30` | Jours après lesquels les images sont éligibles à la suppression. |

### Groupe 15 — Cache et sessions Redis {#group-15--redis-cache--sessions}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Injecter `REDIS_HOST`/`REDIS_PORT` afin que Speedtest Tracker puisse utiliser Redis pour le cache/les sessions. Non requis par défaut. |
| `redis_host` | `""` | Point de terminaison Redis. Laisser vide pour utiliser l'IP du serveur NFS (nécessite `enable_nfs = true`). |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `null` → `MYSQL_8_0` | Fixe — Speedtest Tracker nécessite MySQL 8.0 dans ce module. |
| `application_database_name` | `speedtesttracker` | Nom de la base de données MySQL (préfixé par le locataire). Immuable après le premier déploiement. |
| `application_database_user` | `speedtesttracker` | Utilisateur de la base de données de l'application (préfixé par le locataire). Immuable après le premier déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré. |
| `enable_auto_password_rotation` | `false` | Rotation du mot de passe de la base de données sans interruption de service. |
| `rotation_propagation_delay_sec` | `90` | Secondes à attendre après la rotation avant de redémarrer les pods. |

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter à 30–90 pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restauration à partir d'une sauvegarde lors du déploiement. **Ne restaure que dans une base de données vide**, veillez donc à restaurer dans un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les logs du job indique l'autorisation unique requise pour remplacer intentionnellement les données. |

### Groupe 18 — Scripts SQL personnalisés {#group-18--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécuter du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_GKE](App_GKE.md).

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner Ingress pour les noms d'hôtes personnalisés + certificat géré. |
| `application_domains` | `[]` | Noms d'hôtes à servir. |
| `reserve_static_ip` | `true` | IP externe stable sur les redéploiements. |
| `network_tags` | `["nfsserver"]` | Tags réseau des nœuds/pods (pertinent uniquement si `enable_nfs = true`). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger une connexion Google devant Speedtest Tracker. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque IAP est activé (sensible). |

> Une personne autorisée à accéder à une application protégée par IAP réussit également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cloud Armor {#group-21--cloud-armor}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attacher une politique Cloud Armor (WAF) au backend Ingress. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
| `cloud_armor_policy_name` | `default-waf-policy` | Nom de la politique. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend Ingress GKE. |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP intra-cluster. |
| `stage_service_cluster_ips` | Mappage des ClusterIP pour les services spécifiques à l'étape. |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à Speedtest Tracker. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via le proxy d'authentification) / port. |
| `storage_buckets` | Buckets Cloud Storage créés (vides par défaut). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État et canaux de surveillance. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration et d'importation (facultatif). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de admin@example.com. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — un réplica de lecture sans son instance principale, l'IAP sans identités autorisées, un runtime `gen1` avec des montages NFS/GCS, un `database_type` qui ne correspond pas au moteur requis par Speedtest Tracker, un `redis_port`/`backup_retention_days` hors limites. Ce module valide en outre que `max_instance_count <= 1` chaque fois que `speedtest_schedule` est défini. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `APP_KEY` (auto-généré) | Ne jamais faire tourner après le premier démarrage | Critique | La faire tourner rend toutes les valeurs de base de données chiffrées définitivement indéchiffrables. |
| `application_database_name` / `application_database_user` | Définir une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et détruit toutes les données. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activer sans un `backup_file` valide fait échouer le job d'importation. **Restauration uniquement dans une base de données vide**, restaurez donc dans un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les journaux du job nomme l'autorisation ponctuelle qui remplace intentionnellement les données. |
| `database_type` | `MYSQL_8_0` | Critique | Speedtest Tracker nécessite MySQL dans ce module ; tout autre moteur interrompt le démarrage. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont des octets et bloquent toute planification de pod dans l'espace de noms. |
| `max_instance_count` | `1` | Élevé | Un passage à l'échelle supérieur à 1 avec un `speedtest_schedule` actif risque de déclencher des tests de vitesse en double sur le même déclenchement du planificateur — le planificateur Laravel ne dispose pas de verrouillage inter-pod. |
| `memory_limit` | `1Gi` | Élevé | Des valeurs inférieures risquent des arrêts OOM pendant les migrations ou l'utilisation concurrente du tableau de bord. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy est requis pour la connectivité MySQL sur GKE ; sa désactivation est bloquée par une règle de validation au moment du plan. |
| `min_instance_count` | `1` | Élevé | GKE exige min ≥ 1 ; maintenir 1 permet également de garder le planificateur cron en cours d'exécution de manière continue. |
| chemin `liveness_probe` | `/api/healthcheck` (par défaut) | Moyen | Pointer la sonde vers tout autre chemin ne renvoie jamais un état sain — `/api/healthcheck` est l'endpoint de santé JSON non authentifié de Speedtest Tracker. |
| `enable_iap` | uniquement lorsque les lecteurs doivent s'authentifier | Élevé | IAP bloque tout accès anonyme. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, passage à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à Speedtest Tracker partagée avec la variante Cloud Run est décrite dans **[SpeedtestTracker_Common](SpeedtestTracker_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Speedtest Tracker sur GKE Autopilot](../labs/SpeedtestTracker_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Speedtest Tracker sur Google Cloud Run](SpeedtestTracker_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Speedtest Tracker Common — Configuration d'application partagée](SpeedtestTracker_Common.md) — la configuration partagée par les deux cibles de déploiement.
