---
title: "Grafana on Google Cloud Run"
description: "Référence de configuration pour le déploiement de Grafana sur Google Cloud Run avec le module RAD : variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Grafana_CloudRun.md @ 3ab7d334 sha256:9d525676d593 -->

# Grafana on Google Cloud Run {#grafana-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Grafana_CloudRun.png" alt="Grafana on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Grafana est la première plateforme open-source d'observabilité et d'analyse au monde, utilisée par plus de 10 millions d'utilisateurs au sein d'organisations telles que la NASA, le CERN et Goldman Sachs. Elle fournit des tableaux de bord unifiés, des alertes et de la visualisation pour les métriques, les journaux et les traces provenant de plus de 100 sources de données. Ce module déploie Grafana sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Grafana et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité du service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — veuillez vous reporter au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Grafana sur RAD, et comment cela se compare {#what-grafana-costs-on-rad-and-how-that-compares}

**L'exécution de Grafana sur Cloud Run dans votre propre projet Google Cloud coûte environ 70,19 $/mois en frais Google Cloud**, en plus d'un frais de module RAD unique de 75 crédits facturé une fois au moment du déploiement. Grafana est inhabituel dans cette liste car il possède son propre SaaS hébergé officiel, géré par Grafana Labs elle-même, ce qui permet une comparaison directe plutôt qu'une comparaison générique. Dans un projet géré par RAD, les frais de module tombent à 67,5 crédits (10 % de moins) et le coût d'exécution est mesuré à l'heure en crédits au lieu d'être facturé directement par Google — voir [Mettez-le en pause gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous pour le seul avantage géré par RAD qu'un VPS auto-hébergé ne peut égaler — ou voir le [guide GKE](Grafana_GKE.md) si vous préférez l'exécuter sur Kubernetes.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (une seule fois) | 75 crédits | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût d'exécution Google Cloud | 70,19 $/mois, facturé par Google au prix catalogue | ~61 crédits/jour, mesuré au prix catalogue plus la marge de RAD |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant des frais : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 2 Gio (scaleToZero) | 13,16 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| **Total** | **70,19 $** |

### Comment cela se compare {#how-it-compares}

- **Le niveau gratuit de Grafana Cloud est de 0 $/mois** (limité en utilisation, rétention de 14 jours), et son niveau payant le plus bas, **Pro, commence à 19 $/mois en tant que frais de plateforme** plus des frais basés sur l'utilisation (par exemple, les métriques facturées à partir de 6,50 $ par 1 000 séries au-delà de l'allocation incluse) — vérifié sur la page de tarification de Grafana, le 8 octobre 2026.
- Le coût d'exécution du projet propre de RAD ici comprend les tableaux de bord plus une base de données Postgres dédiée pour l'état propre de Grafana, que les niveaux hébergés de Grafana Cloud intègrent dans leur tarification d'utilisation au lieu de la facturer comme une instance Cloud SQL distincte.
- Une alternative VPS autogérée, dimensionnée à ce module : Hetzner CPX22 (2 vCPU/4 Go) coûte environ 24 $/mois, un Droplet DigitalOcean 2 vCPU/4 Go coûte le même prix de 24 $/mois, et un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) coûte environ 49 $/mois — moins cher que le niveau Pro de Grafana Cloud ou la pile gérée de RAD en prix affiché, mais sans sauvegardes gérées ni correctifs inclus.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage phare d'un projet géré par RAD, et cela ne coûte rien tant qu'il est en pause.
Supprimer un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer
purement et simplement le projet — via la suppression logique récupérable de 30 jours propre à Google. Contrairement à la suppression d'un seul module, cela ne détruit **pas** Cloud SQL, une quelconque machine virtuelle ou la ressource de calcul une par une : l'ensemble du projet s'arrête tout simplement, et rien n'est facturé pendant qu'il est en attente, car la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres backups.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir pris des backups appropriés des données et de la configuration de l'application et de les avoir stockés en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de recours consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces backups.

La restauration, dans les délais de 30 jours et effectuée uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter Update sur chaque déploiement pour confirmer que tout est bien revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cet Update retrouve les mêmes ressources déjà en place — il s'agit d'une vérification, et non d'une reconstruction, et un Update ne facture plus jamais les frais de module. Les updates sont inclus dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela implique : vous devez être propriétaire du projet (et non un projet pour lequel RAD gère uniquement la facturation), vous devez le restaurer vous-même dans un délai de 30 jours — passé ce délai, Google le supprime définitivement — et la restauration est traitée de la même manière que la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil minimal du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études et démos conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Une véritable lacune : les backups nocturnes sont écrits dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous avez supprimé le projet — même si le projet lui-même peut être récupéré pendant 30 jours. Si vous avez personnalisé Grafana et que vous souhaitez conserver ce travail, copiez un backup à l'extérieur (sur Google Drive ou dans un bucket hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que 30 jours se sont écoulés sur un projet géré par RAD, il n'y a pas de pause gratuite —
la suppression supprime les ressources définitivement, et ramener Grafana signifie redéployer à partir de
zéro. Cela coûte 75 crédits (les frais de module ; les builds sont inclus).

La suppression ne permet d'économiser de l'argent que si Grafana reste inutilisé assez longtemps pour compenser ce
coût de redéploiement par rapport à son propre coût d'exécution — pour Grafana, c'est environ 4 jours ou
plus. La majeure partie de ce coût d'exécution est généralement la base de données (et, lorsque ce module en utilise une, la VM de serveur de fichiers partagé ou le cluster GKE) — ceux-ci ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, donc la suppression de cette application pendant que quelque chose d'autre partage le projet n'économise que sa propre part de calcul.

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui,
donc copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.

Environnements gérés, pour les sociétés de conseil : un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres de RAD et les estimations de crédits quotidiens ; [documentation de Google sur la suppression/restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations de pause/restauration ; [https://grafana.com/pricing/](https://grafana.com/pricing/) pour les chiffres de Grafana Cloud cités ci-dessus, vérifiés le 8 octobre 2026.

## 1. Vue d'ensemble {#1-overview}

Grafana s'exécute en tant que conteneur Go sur Cloud Run v2. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service Go, 1 vCPU / 2 GiB par défaut, mise à l'échelle automatique basée sur les requêtes |
| Base de données | Cloud SQL for PostgreSQL 15 | Obligatoire — Grafana nécessite une base de données relationnelle ; SQLite n'est pas sûr pour les déploiements multi-réplicas |
| Stockage objet | Cloud Storage | Un bucket `grafana-data` provisionné automatiquement |
| Stockage partagé optionnel | Filestore (NFS) | Désactivé par défaut ; à activer pour partager des dashboards ou des plugins entre les instances |
| Cache optionnel | Redis | Désactivé par défaut ; peut être activé pour le stockage des sessions |
| Secrets | Secret Manager | Mot de passe de la base de données géré par le socle ; identifiants administrateur injectés via une variable d'environnement |
| Ingress | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut, équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître dès le départ :**

- **PostgreSQL 15 est obligatoire.** Grafana conserve ses dashboards, utilisateurs, alertes et l'état de ses plugins dans une base de données relationnelle. SQLite utilise un verrouillage de fichiers qui échoue en cas d'écritures simultanées sur plusieurs instances ; le module impose PostgreSQL.
- **`GF_DATABASE_TYPE=postgres` est injecté automatiquement.** Sans cela, Grafana se replie sur SQLite même lorsque toutes les autres variables `GF_DATABASE_*` sont présentes.
- **Aucun job d'initialisation de base de données n'est nécessaire.** Grafana migre automatiquement son schéma au premier démarrage lorsqu'il se connecte à l'instance PostgreSQL provisionnée.
- **Le mot de passe administrateur est généré** et conservé dans Secret Manager ; l'utilisateur est `admin`.
- **Le NFS est désactivé par défaut** (`enable_nfs = false`). Ne l'activez que lorsque plusieurs instances ont besoin de partager des plugins ou des modèles de dashboard personnalisés sur un système de fichiers partagé ; nécessite `execution_environment = "gen2"`.
- **Redis est désactivé par défaut** (`enable_redis = false`). Non requis pour les fonctionnalités principales de Grafana.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont
rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Grafana {#a-cloud-run--the-grafana-service}

Grafana s'exécute en tant que service Cloud Run v2 qui s'adapte automatiquement en fonction de la charge des requêtes entre le
nombre minimal et maximal d'instances. Chaque déploiement crée une révision immuable ;
le trafic peut être réparti entre les révisions pour des déploiements sûrs.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les logs et
  les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement
d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Grafana stocke toutes les données applicatives (tableaux de bord, utilisateurs, organisations, règles d'alerte, état des plugins) dans une instance Cloud SQL pour PostgreSQL 15 gérée. Le service se connecte en privé via le **Cloud SQL Auth Proxy** sur un socket Unix. Grafana migre automatiquement son schéma au démarrage — aucun job d'initialisation distinct n'est requis.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags), les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour en savoir plus sur le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage {#c-cloud-storage}

Un bucket **Cloud Storage** `grafana-data` dédié est provisionné automatiquement par
Grafana_Common. Des buckets GCS supplémentaires peuvent être déclarés via `storage_buckets`, et
des volumes GCS Fuse peuvent être montés dans le service via `gcs_volumes` (nécessite un
environnement d'exécution Gen2).

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<grafana-data-bucket>/    # bucket name is in the Outputs
  ```

Voir [App_CloudRun](App_CloudRun.md) pour GCS Fuse, CMEK et les politiques de cycle de vie.

### D. Filestore (NFS) — optionnel {#d-filestore-nfs--optional}

Lorsque `enable_nfs = true`, un partage NFS **Filestore** est provisionné et monté dans
le service. C'est utile lorsque plusieurs instances ont besoin de partager des plugins Grafana ou
des modèles de tableaux de bord personnalisés. NFS est désactivé par défaut car l'état persistant
de Grafana réside dans PostgreSQL. Nécessite l'environnement d'exécution Gen2.

- **Console :** Filestore → Instances.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  ```

### E. Secret Manager {#e-secret-manager}

Le mot de passe de la base de données est stocké dans Secret Manager et injecté dans le service au
moment de l'exécution. Il en va de même pour le premier mot de passe administrateur de Grafana, généré par le module.

- **Console :** Sécurité (Security) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour plus de détails sur l'injection et la rotation.

### F. Réseau et ingress {#f-networking--ingress}

Le service est accessible par son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peuvent être superposés.
`ingress_settings` et `vpc_egress_setting` contrôlent quelles sources de trafic atteignent le
service et comment le trafic sortant est acheminé.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les logs des conteneurs sont envoyés à Cloud Logging ; les métriques Cloud Run et Cloud SQL sont envoyées à Cloud
Monitoring. Grafana expose `/api/health` comme point de terminaison de santé, ciblé par les sondes de démarrage et de vivacité, et par un test de disponibilité optionnel.

- **Console :** Logging → Explorateur de logs ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Grafana {#3-grafana-application-behaviour}

- **Migration de schématicisme au démarrage.** Grafana se connecte à PostgreSQL et applique toutes les
  migrations de schéma en attente lors du premier démarrage. Aucun Cloud Run Job séparé n'est requis.
  La sonde de démarrage autorise une tolérance totale d'environ 150 secondes (`initial_delay_seconds=30`,
  `failure_threshold=12`, `period_seconds=10`).
- **Identifiant administrateur.** Le module génère le mot de passe de l'utilisateur `admin`, le conserve dans Secret Manager et le
  transmet à Grafana, qui ne l'utilise que lors de la première création de l'utilisateur. Une nouvelle version du secret ne modifie pas le
  mot de passe d'un site existant : modifiez-le dans Grafana. Pour lire le premier mot de passe :
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~admin-password"
  gcloud secrets versions access latest --secret=<name from the list> --project "$PROJECT"
  ```
- **La clé des mots de passe enregistrés dans les sources de données.** Grafana les chiffre dans sa base de données.
  - **Un nouveau site** utilise sa propre clé. Le module la génère et la conserve dans le secret nommé par la sortie
    `data_key_secrets`. Elle ne figure pas dans une sauvegarde. Conservez sa valeur là où vous conservez des copies de vos sauvegardes, et transmettez-la
    à un site que vous restaurez lors de son premier déploiement : `restore_data_keys = { GRAFANA_OWN_KEY = "..." }`. Avec une autre
    clé, Grafana ne démarre pas et son journal indique quelle clé est manquante.
  - **Un site créé avant cette version** conserve la clé intégrée à l'image publique de Grafana, identique sur chaque
    installation, car ses mots de passe y étaient stockés. Quiconque peut lire sa base de données ou une sauvegarde de celle-ci peut y accéder.
    Limitez donc l'accès en lecture à la base de données, au bucket de sauvegardes et à chaque copie de sauvegarde, et attribuez à chaque source de données
    un compte disposant uniquement des droits en lecture. La sauvegarde d'un tel site peut être restaurée sur n'importe quel site.
  - Le journal du conteneur indique à chaque démarrage laquelle des deux est utilisée (`[grafana-key]`). Le choix est
    inscrit dans la base de données une seule fois (table `rad_grafana_key`) : ne le modifiez pas manuellement.
  - À partir de la version 12.4, Grafana dispose d'une seconde clé, pour les jetons tels que ceux de Git Sync, également dotée d'une valeur intégrée à
    l'image publique. Un site disposant de sa propre clé utilise également celle-ci ici, sauf si quelque chose était déjà stocké sous la clé intégrée ;
    le journal l'indique alors. Un site ayant conservé la clé intégrée la conserve également ici : ne stockez pas de jeton Git Sync sur un tel site.
  - Ne définissez pas `GF_SECURITY_SECRET_KEY` sur un site possédant déjà des sources de données : leurs mots de passe ne pourront alors plus être lus
    et la page n'en indique pas la raison. Supprimer à nouveau ce paramètre rétablit la situation, **sauf** si quelqu'un a exécuté
    `grafana cli admin secrets-migration re-encrypt` ou `re-encrypt-data-keys` entre-temps. Ces commandes n'utilisent pas
    l'ancienne clé, les mots de passe sont alors perdus et doivent être saisis à nouveau.
- **`GF_DATABASE_TYPE` est injecté automatiquement.** Le module force
  `GF_DATABASE_TYPE=postgres` dans l'environnement. Ne surchargez pas cela dans
  `environment_variables`.
- **Point de terminaison de santé.** Les sondes de démarrage et de vivacité ciblent toutes deux `/api/health`, qui
  renvoie le code HTTP 200 lorsque Grafana et sa connexion à la base de données sont opérationnels. Un
  test de disponibilité sur ce chemin est activé par défaut.
- **Aucun job planifié requis.** Grafana n'a pas de CronJob obligatoire. Des jobs optionnels déclenchés par Cloud Scheduler (par ex. exportation d'instantanés, nettoyage) peuvent être ajoutés via
  `cron_jobs`.
- **Accès aux données GCS Fuse.** Le bucket `grafana-data` est provisionné automatiquement ;
  il peut être monté en tant que volume GCS Fuse pour un accès direct au système de fichiers via
  `gcs_volumes`. Inspectez les jobs planifiés :
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Grafana sont listés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail autorisées à accéder au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `grafana` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `Grafana Dashboards` | Nom convivial affiché dans la console. |
| `description` | `Grafana - Open-source observability and analytics platform` | Description du service. |
| `application_version` | `13.4.1` | Tag de version de l'image Grafana. Le premier démarrage d'une version plus récente migre la base de données (le passage de 11.4.0 à 13.4.1 est testé) ; le retour en arrière s'effectue via une sauvegarde réalisée au préalable. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par instance. |
| `memory_limit` | `2Gi` | Mémoire par instance ; Grafana charge les tableaux de bord en mémoire. |
| `min_instance_count` | `0` | Instances minimales. Mise à l'échelle à zéro par défaut — le cœur de Grafana est requête/réponse, donc il ne coûte rien lorsqu'il est inactif au prix d'un démarrage à froid. Définir à `1` (avec `cpu_always_allocated = true`) si vous activez les alertes unifiées en cours de traitement, qui doivent évaluer les règles sans requête entrante. |
| `max_instance_count` | `5` | Instances maximales. |
| `container_port` | `3000` | Grafana écoute sur le port 3000. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages NFS et GCS Fuse. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy pour les connexions socket. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Grafana dans Artifact Registry avant le déploiement. |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes par défaut. Définir `true` uniquement si l'évaluation des règles d'alerte en cours de traitement est activée, afin qu'elle puisse s'exécuter selon un calendrier sans requête entrante. |
| `traffic_split` | `[]` | Répartir le trafic entre les révisions pour des déploiements échelonnés. |
| `max_revisions_to_retain` | `7` | Combien d'anciennes révisions conserver. |

### Groupe 5 — Accès et contrôle d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Quels réseaux peuvent atteindre le service (`all` / `internal` / `internal-and-cloud-load-balancing`). |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Comment le trafic sortant est acheminé via le connecteur VPC. |
| `enable_iap` | `false` | Exiger la connexion Google via Identity-Aware Proxy. Fortement recommandé pour les déploiements internes. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres `GF_*` supplémentaires non secrets. `GF_DATABASE_TYPE=postgres` est injecté automatiquement — ne le surchargez pas. |
| `secret_environment_variables` | `{}` | Correspondance variable d'env → nom du secret Secret Manager. Le mot de passe administrateur s'y trouve déjà. Ne définissez pas `GF_SECURITY_SECRET_KEY` sur un site qui contient des sources de données, voir la section 3. |
| `secret_propagation_delay` / `secret_rotation_period` | _(set)_ | Attente de réplication / cadence de rotation. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Expression cron des sauvegardes automatisées (UTC). |
| `backup_retention_days` | `7` | Durée de rétention ; à augmenter pour la production ou la mise en conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restaurer une sauvegarde lors du déploiement, uniquement dans une base de données vide. Remettez à `false` par la suite. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site sur lequel vous restaurez : la clé du site qui a effectué la sauvegarde, voir la section 3. |

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard Cloud Build / Cloud Deploy d'App_CloudRun — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — Scripts SQL personnalisés {#group-9--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécuter du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_CloudRun](App_CloudRun.md).

### Groupe 10 — Domaine, CDN, Cloud Armor et rétention d'images {#group-10--domain-cdn-cloud-armor--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_domains` | `[]` | Noms d'hôtes personnalisés pour l'équilibreur de charge externe. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend LB. |
| `enable_cloud_armor` / `admin_ip_ranges` | désactivé | Attacher une politique WAF / restreindre l'accès privilégié. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner les buckets GCS déclarés dans `storage_buckets`. |
| `storage_buckets` | `[]` | Buckets supplémentaires (le bucket `grafana-data` est toujours créé). |
| `enable_nfs` | `false` | Volume Filestore partagé — activer lorsque les instances doivent partager des plugins ou des modèles. Nécessite Gen2. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |
| `gcs_volumes` | `[]` | Montages de volume GCS Fuse (nécessite Gen2). |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe — ne pas modifier ; PostgreSQL est requis. |
| `db_name` | `grafana` | Nom de la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `grafana` | Utilisateur de l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off | Rotation du mot de passe de la base de données. |
| `db_host_env_var_name` / `db_name_env_var_name` / `db_user_env_var_name` / `db_port_env_var_name` / `service_url_env_var_name` | `""` | Noms de variables d'environnement supplémentaires sous lesquels les détails de connexion sont exposés. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide — Grafana migre automatiquement son schéma au démarrage. |
| `cron_jobs` | `[]` | Jobs Cloud Run récurrents optionnels déclenchés par Cloud Scheduler. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | `/api/health`, HTTP, 30s de délai, 12 échecs | Sonde de démarrage HTTP vers le point de terminaison de santé de Grafana. |
| `liveness_probe` | `/api/health`, HTTP, 60s de délai, 3 échecs | Sonde de vivacité. |
| `uptime_check_config` | désactivé, `/api/health` | Test de disponibilité Cloud Monitoring. Activer pour la surveillance de production. |
| `alert_policies` | `[]` | Politiques d'alerte métrique. |

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Activer Redis pour le stockage de session. Désactivé par défaut — non requis pour la fonction principale. |
| `redis_host` | `""` | Point de terminaison Redis. Laisser vide pour utiliser l'IP du serveur NFS lorsque NFS est activé. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis optionnel (sensible). |

### Groupe 22 — VPC Service Controls et Audit Logging {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Logs d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Renvoyées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | URLs de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du répartiteur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés (inclut le bucket `grafana-data`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | État de la surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs d'installation. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager avec le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| Admin password | généré par le module | Info | Dans Secret Manager ; lisez-le là-bas pour la première connexion, puis modifiez-le dans Grafana. |
| `GF_AUTH_ANONYMOUS_ENABLED` (via `environment_variables`) | `false` (default) | Critique | Définir sur `"true"` expose tous les tableaux de bord aux utilisateurs non authentifiés. |
| `database_type` | `POSTGRES_15` | Critique | PostgreSQL est requis ; remplacer par SQLite entraîne une perte de données à chaque nouvelle révision — le fichier SQLite se trouve sur un disque éphémère. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | Activer sans `backup_file` valide fait échouer le job d'importation. |
| `GF_SERVER_ROOT_URL` (via `environment_variables`) | laisser non défini | Moyen | Le module fournit à Grafana l'adresse du site, pour les liens dans les alertes, les invitations et la connexion via un fournisseur, et marque le cookie de session Secure sur https. Ne le définissez que lorsque les personnes accèdent au site à une autre adresse que la sortie `service_url`. Les journaux indiquent celle qui est utilisée (`[grafana-address]`). |
| `enable_iap` | `true` pour l'interne | Élevé | Sans IAP, la page de connexion Grafana est accessible publiquement sur Internet. |
| `memory_limit` | `2Gi` | Élevé | En dessous de 512Mi, Grafana subit une erreur OOM au démarrage avec de grands ensembles de tableaux de bord. |
| `min_instance_count` | `1` | Élevé | La réduction à zéro (scale-to-zero) ajoute de la latence lors des démarrages à froid et risque de rater des évaluations d'alertes pendant la fenêtre de démarrage. |
| `max_instance_count` | `1`–`3` | Moyen | Plusieurs instances partagent PostgreSQL mais pas l'état des alertes en mémoire — les alertes peuvent déclencher des doublons. |
| `enable_redis` | `false` (default) | Faible | Activer sans `redis_host` valide génère une erreur de validation lors du plan. |
| `backup_retention_days` | `7` (augmenter pour la prod) | Moyen | Trop court pour la conformité de conservation. |
| `ingress_settings` | `internal-and-cloud-load-balancing` pour le privé | Élevé | La valeur par défaut `all` autorise le trafic provenant de n'importe quelle source ; à restreindre pour les déploiements exclusivement internes. |

---

Pour le comportement du socle référencé tout au long — identité du service, mise à l'échelle et concurrence, trafic entrant (ingress) et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à Grafana partagée avec la variante GKE est décrite dans **[Grafana_Common](Grafana_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Grafana sur Cloud Run](../labs/Grafana_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Grafana sur GKE Autopilot](Grafana_GKE.md) — la même application sur Kubernetes, pour quand vous avez besoin de l'autre cible de déploiement.
- [Grafana Common — Configuration d'application partagée](Grafana_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [VictoriaMetrics sur GKE Autopilot](VictoriaMetrics_GKE.md), [Loki sur Google Cloud Run](Loki_CloudRun.md), [Uptime Kuma sur Google Cloud Run](UptimeKuma_CloudRun.md), [GlitchTip sur Google Cloud Run](GlitchTip_CloudRun.md) dans la solution **Observabilité et astreinte**.
