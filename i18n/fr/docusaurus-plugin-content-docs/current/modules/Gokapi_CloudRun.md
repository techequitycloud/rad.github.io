---
title: "Gokapi on Google Cloud Run"
description: "Configuration reference for deploying Gokapi on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Gokapi_CloudRun.md @ 3ab7d334 sha256:5626d221593f -->

# Gokapi sur Google Cloud Run {#gokapi-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Gokapi_CloudRun.png" alt="Gokapi sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Gokapi est un serveur de partage de fichiers léger et auto-hébergé écrit en Go — une
alternative auto-hébergée à WeTransfer. Les utilisateurs peuvent y charger des fichiers et générer
des liens de téléchargement partageables avec des dates d'expiration facultatives, des limites
de nombre de téléchargements et une protection par mot de passe, le tout reposant sur une base
de données SQLite interne (aucune base de données externe requise). Ce module déploie Gokapi sur
**Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère
l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Gokapi ainsi que sur la manière de les
explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les
mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant et
équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous
plutôt au [guide du module socle App_CloudRun](App_CloudRun.md) afin de ne pas répéter ces
informations ici.

---

## Ce que coûte Gokapi sur RAD et comparaison {#what-gokapi-costs-on-rad-and-how-that-compares}

**L'exécution de Gokapi dans votre propre projet Google Cloud coûte environ 32,57 $/mois en frais Google Cloud, en plus d'une redevance de module RAD unique de 40 crédits** (36 crédits — soit 10 % de moins — dans un projet géré par RAD). Gokapi est un serveur de partage de fichiers léger et auto-hébergé écrit en Go. Si vous le déployez dans un projet géré par RAD, vous pouvez interrompre l'ensemble gratuitement et le reprendre plus tard — voir la section "Interrompre gratuitement" ci-dessous.

*Gokapi est également disponible sur GKE — consultez le [guide GKE](Gokapi_GKE.md) si vous avez besoin d'une orchestration basée sur Kubernetes ; ce guide couvre l'option Cloud Run, plus économique.*

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | **40 crédits** (unique) | **36 crédits** (unique, 10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (calendrier mensuel UTC) gratuites puis 2 crédits chacune, aucun frais en cas de suppression ou d'échec de build (jusqu'à 10 échecs de build par jour en UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | ~32,57 $/mois, facturé sur votre propre compte de facturation Google au tarif public | ~23 crédits/jour (~2,30 $/jour), mesurés à l'heure au tarif public majoré de la marge de RAD |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une seule fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : le premier qui réussit ; jamais pour une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | $/mois (tarif public Google, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 1 Go (chaud) | 13,14 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ |
| **Total** | **32,57 $** |

### Comment cela se compare-t-il {#how-it-compares}

- Il n'existe pas de version officielle hébergée/sur le cloud de Gokapi avec laquelle comparer, la comparaison honnête se fait donc avec une infrastructure gérée par vos soins, et non avec un SaaS concurrent.
- Un VPS nu dimensionné à environ 1 vCPU / 1 Go — un Hetzner CPX22 (2 vCPU / 4 Go, ~24 $/mois), un Droplet DigitalOcean à 2 vCPU / 4 Go (24 $/mois) ou le propre e2-standard-2 de Compute Engine sur GCP (2 vCPU / 8 Go, ~49 $/mois) — est généralement inférieur au prix affiché par RAD ; un VPS d'une ou deux tailles inférieures le serait encore plus.
- Ce que ce prix inférieur n'inclut pas, c'est le temps propre de l'administrateur : application des correctifs du système d'exploitation, rotation des sauvegardes de base de données, renouvellement des certificats TLS et surveillance des pannes. Les services gérés de RAD (Cloud SQL, Secret Manager et surveillance) s'en chargent pour vous, ce qui représente le véritable compromis, bien au-delà du prix affiché.
- RAD ne prétend pas être moins cher qu'un VPS nu en termes pécuniaires — ce n'est généralement pas le cas. L'argument en faveur de RAD réside dans ce qui est géré pour vous.

### Interrompre gratuitement : supprimer un projet géré par RAD, le restaurer lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Gokapi s'exécute dans un **projet géré par RAD**, vous pouvez cesser totalement de payer pour celui-ci
sans le détruire. La suppression de ce projet dissocie d'abord sa facturation, puis demande à Google
de supprimer purement et simplement le projet — en utilisant la suppression douce (soft delete) récupérable
de 30 jours propre à Google. Contrairement à la suppression isolée du module Gokapi, cela ne supprime
pas Cloud SQL, les machines virtuelles ou la ressource de calcul une par une : tout le projet s'arrête
simplement et aucun frais n'est facturé pendant cette période d'attente, la facturation étant déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera utilisable après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de procéder à une suppression, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à
Google d'annuler la suppression du projet et de rattaché son compte de facturation, puis vous invite à lancer un
Update sur chaque déploiement pour confirmer le retour de l'ensemble. Étant donné qu'aucun élément n'a
été détruit individuellement, cet Update retrouve les mêmes ressources déjà présentes — il s'agit d'une
vérification et non d'une reconstruction, et un Update ne facture plus jamais les frais de module. Les mises
à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte
normalement aucun crédit. Les frais de module de 36 crédits ne sont pas facturés à nouveau.

Conditions requises : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la
facturation), vous devez effectuer la restauration vous-même dans un délai de 30 jours — passé ce délai, Google
le supprime définitivement —, et la restauration est assimilée à la création d'un nouveau projet, de sorte
que votre solde de crédits achetés doit toujours couvrir le plancher du palier (les 100 crédits du palier sandbox
utilisé pour la plupart des études et démos conviennent). Google indique que la plupart des services sont à
nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

Une lacune concrète : les sauvegardes nocturnes sont écrites dans un compartiment (bucket) situé à l'intérieur
du projet, et ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression douce de Cloud
Storage, telle que configurée par le module) ; ne comptez donc pas dessus une fois le projet supprimé — même si
le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Gokapi et souhaitez conserver
ce travail, copiez une sauvegarde hors du projet (vers Google Drive ou un compartiment externe) avant la
suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Ne payer que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Si Gokapi se trouve dans votre propre projet (ou si plus de 30 jours se sont écoulés sur un projet géré par
RAD), la méthode pour arrêter les frais consiste à supprimer le déploiement et à le redéployer plus tard
lorsque vous en aurez à nouveau besoin.

Un redéployement entraîne à nouveau des frais de module (les builds sont inclus) : 40 crédits (4,00 $)
dans votre propre projet, ou **36 crédits** sur un projet géré par RAD.

La suppression ne devient financièrement avantageuse que si Gokapi devait par la suite rester inutilisé
assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution :
soit **environ 5 jours ou plus** d'inactivité dans votre propre projet (au regard de sa facture Google
Cloud d'environ 32,57 $/mois), soit **environ 3 jours ou plus** d'inactivité dans un projet géré par RAD
(au regard de ses ~23 crédits/jour).

Conservez d'abord vos données : les sauvegardes nocturnes vont dans un compartiment situé à l'intérieur du déploiement et sont supprimées avec lui ; veillez donc à copier la sauvegarde la plus récente avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur lance une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans le cadre d'un crédit défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour la sienne. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour les sociétés de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement les factures avec le client. Si le solde du portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de prélèvement imprévu. À la fin, le partenaire transfère le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, dont le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** prix publics de l'API Billing Catalog de Google Cloud ; radmodules.dev/pricing pour les frais propres à RAD et les estimations de crédits journaliers ; [documentation Google sur la suppression et la restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause et de restauration.

## 1. Vue d'ensemble {#1-overview}

Gokapi s'exécute sous la forme d'un conteneur binaire Go unique sur Cloud Run v2, sans base de données externe. Le déploiement associe un ensemble restreint et ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Conteneur binaire Go sur le port `53842`, `1000m` CPU / `1Gi` mémoire par défaut ; révision unique, `min_instance_count = 1` / `max_instance_count = 1` |
| Base de données | **Aucune (SQLite, sur stockage monté)** | Pas de Cloud SQL — `database_type` est figé à `NONE` par `Gokapi_Common` ; Gokapi écrit sa propre base de données SQLite sous `GOKAPI_CONFIG_DIR` |
| Persistance des fichiers et de la base de données | Bucket Cloud Storage monté via **GCS Fuse** à `/data` | Le seul chemin de persistance disponible sur Cloud Run — il n'y a pas de concept de PVC ou de stockage par blocs ici, contrairement au PVC StatefulSet utilisé par `Gokapi_GKE` |
| Stockage d'objets | Cloud Storage | Le bucket portant le suffixe `storage` est provisionné automatiquement et, sur Cloud Run, est toujours monté (il n'est pas inactif, contrairement à la variante GKE) |
| Secrets | Secret Manager | Mot de passe généré du premier administrateur `admin`, et clé API opérateur **optionnelle** (`GOKAPI_API_KEY`) |
| Trafic entrant (Ingress) | URL Cloud Run / Cloud Load Balancing | `ingress_settings = "all"` par défaut, de sorte que le service est accessible publiquement dès sa mise en service |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de Cloud SQL, jamais.** `database_type` est strictement figé à `NONE` par `Gokapi_Common` — les variables de base de données génériques de ce module (`sql_instance_name`, `application_database_name`, `db_*_env_var_name`, etc.) sont transmises au socle uniquement pour des raisons de compatibilité de mise en miroir des variables et n'ont aucun effet.
- **SQLite + fichiers téléchargés persistent via un montage GCS Fuse, et non un véritable volume de blocs.** Cloud Run n'a pas d'équivalent PVC/StatefulSet, de sorte que `Gokapi_Common` monte le bucket auto-provisionné `storage` sur `/data` à l'aide de GCS Fuse (les valeurs par défaut de `enable_gcs_storage_volume` sont `true` à l'intérieur de `Gokapi_Common`, et cette variante Cloud Run **n'expose aucune variable pour le désactiver** — ce basculement n'existe que sur `Gokapi_GKE`, lié à `stateful_pvc_enabled`). `GOKAPI_CONFIG_DIR =
  /data/config` (configuration + base de données SQLite) et `GOKAPI_DATA_DIR = /data/data` (fichiers téléchargés) résident tous deux sur ce montage. GCS Fuse ne fournit pas de véritable verrouillage de fichiers POSIX, ce qui correspond exactement à la sémantique sur laquelle une application basée sur SQLite s'appuie — voir la [section 6](#6-configuration-pitfalls--sensible-defaults) pour les risques que cela comporte.
- **Le bucket GCS `storage` est essentiel ici, et non décoratif.** Contrairement à `Gokapi_GKE` (où le bucket reste inutilisé derrière un PVC StatefulSet par défaut), sur Cloud Run ce bucket **est** la couche de persistance pour la base de données SQLite et pour chaque fichier téléchargé.
- **Instance unique par conception.** `min_instance_count = 1`, `max_instance_count =
  1`. La base de données SQLite de Gokapi gère un seul écrivain sans mécanisme de clustering ou de réplication, il ne faut donc pas la mettre à l'échelle au-delà d'une seule instance.
- **L'administrateur existe avant que le site ne soit accessible.** Un nouveau site démarre avec l'administrateur `admin` et un mot de passe généré dans Secret Manager (sortie `admin_password_secret`), de sorte qu'aucun visiteur ne peut se l'approprier. Un site configuré antérieurement conserve ses comptes, mots de passe et paramètres ; pour celui-ci, ce secret n'est pas utilisé.
- **Clé API opérateur optionnelle, requise par défaut.** `enable_api_key` (par défaut `true` sur `Gokapi_CloudRun`) génère un jeton aléatoire de 32 caractères, le stocke dans Secret Manager et l'injecte sous forme de `GOKAPI_API_KEY` via le mécanisme `module_secret_env_vars` du module. Il s'agit uniquement d'un jeton de commodité — les clés API de téléchargement/versement de Gokapi sont normalement créées depuis l'interface d'administration. Sa valeur par défaut est `true` ici (contrairement à la valeur par défaut `false` de `Gokapi_Common`) en raison de la règle de validation au moment du plan (plan-time) ci-dessous.
- **Redis est désactivé de force.** `main.tf` force en dur `enable_redis = false` vers le socle, indépendamment de toute valeur de variable — Gokapi n'a aucune utilité de Redis.
- **Le trafic entrant public est activé par défaut, et soumis à une validation de la clé API au moment du plan.** `ingress_settings = "all"` correspond à l'objectif de Gokapi qui est de générer des liens de téléchargement partageables accessibles depuis l'extérieur du VPC — mais cela signifie également que la page de connexion est accessible publiquement. La règle de validation `validate_gokapi_configuration` de `validation.tf` provoque un échec bloquant du plan chaque fois que `ingress_settings = "all"` est associé à `enable_api_key = false`, de sorte que l'association par défaut du module (`"all"` + `enable_api_key = true`) est la seule combinaison prête à l'emploi qui se planifie proprement ; modifier `enable_api_key` en `false` nécessite également de restreindre `ingress_settings` à `"internal"` (ou `"internal-and-cloud-load-balancing"`).
- **Compilé comme une image personnalisée légère, protégée contre le piège du tag `latest`.** L'image est `FROM f0rc3/gokapi:${GOKAPI_VERSION}` plus un point d'entrée qui crée le premier administrateur ; le socle la compile dans Artifact Registry. `GOKAPI_VERSION` (un argument de build spécifique à l'application que l'injection générique `APP_VERSION` du socle ne modifie pas) se résout en un tag `v2.2.4` épinglé lorsque `application_version = "latest"`.
- **Un seul conteneur utilise les données à la fois.** L'application conserve ses données dans un fichier que deux conteneurs ne doivent pas utiliser simultanément. Un petit conteneur supplémentaire (`rad-one-owner`) s'en charge. Lors d'une mise à jour, le nouveau conteneur attend que l'ancien se soit arrêté, de sorte que le site est injoignable pendant un court instant (environ 20 à 45 secondes dans les applications mesurées). Au plus un conteneur s'exécute, également avec une valeur `max_instance_count` plus élevée. En cas d'échec d'une mise à jour, l'ancienne version continue de s'exécuter ou récupère les données. La **première** mise à jour d'un site antérieur à cette modification est plus longue : environ 7 minutes, le site étant injoignable pendant environ 2 minutes, en deux étapes. Ne définissez pas manuellement la mise à l'échelle à plus d'un conteneur, ne divisez pas les visiteurs entre deux versions et ne revenez pas à une version dépourvue du conteneur supplémentaire. Avec `min_instance_count = 0`, le site peut mettre jusqu'à environ 4 minutes à répondre après une sortie de veille, environ 1 fois sur 3 ; consultez le guide App_CloudRun.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Gokapi {#a-cloud-run--the-gokapi-service}

Gokapi s'exécute en tant que service/révision unique Cloud Run v2. `min_instance_count = 1` maintient une instance active à tout moment (évitant les démarrages à froid et préservant l'unicité de l'écrivain SQLite) ; `max_instance_count = 1` ne doit pas être augmenté.

- **Console :** Cloud Run → sélectionnez le service pour accéder aux révisions, au trafic, aux journaux et aux métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Persistent storage — the GCS Fuse mount at `/data` {#b-persistent-storage--the-gcs-fuse-mount-at-data}

Il n'y a pas d'instance Cloud SQL ni de PVC. À la place, le bucket Cloud Storage `storage` provisionné automatiquement est monté dans le conteneur en tant que volume GCS Fuse sur `/data`, et `GOKAPI_CONFIG_DIR=/data/config` (la base de données de métadonnées SQLite + la configuration de l'application) et `GOKAPI_DATA_DIR=/data/data` (les fichiers importés) résident tous deux sous ce même point de montage. Ce montage est inconditionnel dans ce module — il n'y a pas de variable ici pour le désactiver (comparez avec `Gokapi_GKE`, qui désactive le volume GCS équivalent chaque fois que son PVC StatefulSet est activé).

- **Console :** Cloud Storage → Buckets (Buckets), pour le contenu du bucket ; Cloud Run → service → Revisions (Révisions) → **Volumes**, pour confirmer le montage.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
  gcloud storage ls gs://<storage-bucket>/config gs://<storage-bucket>/data
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour connaître la sémantique du montage GCS Fuse et son avertissement de performance déclaré pour les charges de travail de type base de données, ainsi que la [Section 6](#6-configuration-pitfalls--sensible-defaults) ci-dessous pour comprendre pourquoi cela est particulièrement important pour la base de données SQLite de Gokapi.

### C. Secret Manager — administrator password and optional API key {#c-secret-manager--administrator-password-and-optional-api-key}

Le mot de passe généré de l'administrateur `admin` est stocké dans `secret-<prefix>-<app>-admin-password` ; la sortie `admin_password_secret` nomme le secret. Il n'est lu que tant que le site n'a pas d'administrateur : un mot de passe modifié ultérieurement dans Gokapi n'est pas réécrit, et la modification du secret ne modifie pas Gokapi.

Le jeton de commodité optionnel pour l'opérateur `GOKAPI_API_KEY` est contrôlé par `enable_api_key` (par défaut `true` sur ce module). Ce secret n'apparaît **pas** dans les [Sorties](#5-outputs) de ce module — recherchez-le directement par son nom.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~gokapi"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails sur l'injection et la rotation des secrets.

### D. Réseau et ingress {#d-networking--ingress}

Le service est accessible via son URL `run.app` par défaut (`ingress_settings =
"all"`), ce qui correspond à l'objectif de Gokapi qui est de générer des liens de téléchargement partagables en externe. Un équilibreur de charge HTTPS externe avec Cloud Armor, un domaine personnalisé et Cloud CDN peut être superposé via les variables du Groupe 10.

- **Console :** Cloud Run (URL du service) ; Network services (Services réseau) → Load balancing (Équilibrage de charge).
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

Les journaux des conteneurs affluent vers Cloud Logging ; les métriques Cloud Run affluent vers Cloud Monitoring, avec des tests de disponibilité et des règles d'alerte optionnels (tous deux désactivés par défaut).

- **Console :** Logging (Journaux) → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards (Tableaux de bord) / Alerting (Alertes).
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Gokapi {#3-gokapi-application-behaviour}

- **Aucun job d'initialisation ne s'exécute par défaut.** `Gokapi_Common` ne fournit aucune entrée `initialization_jobs` par défaut — Gokapi gère son propre stockage et n'a pas besoin de base de données pour démarrer. Seuls les jobs fournis par l'utilisateur (chargement de données personnalisées ou migration) apparaissent sous Cloud Run Jobs.
- **La configuration est effectuée par le conteneur.** Sur un nouveau site, le point d'entrée achève la configuration propre à Gokapi avant que le site ne soit accessible : stockage local, absence de chiffrement, un administrateur `admin`. Connectez-vous sur `/admin` avec le mot de passe provenant du secret nommé par la sortie `admin_password_secret`, puis modifiez-le. L'assistant de configuration n'est pas nécessaire. Si le conteneur ne parvient pas à déterminer si le site possède un administrateur, il s'arrête et redémarre au lieu d'ouvrir le site.
- **Où les données persistent physiquement.** `GOKAPI_CONFIG_DIR=/data/config` (la base de données de métadonnées SQLite et la configuration de l'application) et `GOKAPI_DATA_DIR=/data/data` (les fichiers importés) résident tous deux sur le montage GCS Fuse du bucket `storage` à l'emplacement `/data`. Il n'existe pas de commutateur intégré pour déplacer cela vers NFS ou un autre backend ; pour ce faire, il faudrait contourner manuellement `environment_variables` et activer `enable_nfs`.
- **Mono-écrivain, instance unique.** `min_instance_count = 1` / `max_instance_count = 1` par défaut. La base de données SQLite de Gokapi ne gère pas le clustering ou la réplication, n'augmentez donc pas `max_instance_count` au-delà de 1.
- **Les sondes de santé accèdent à la racine publique, sans authentification requise.** La sonde de démarrage (startup probe) et la sonde de vivacité (liveness probe) sont toutes deux **HTTP GET `/`** (racine publique de Gokapi, 200, non authentifiée) — démarrage : `initial_delay=15s, timeout=5s, period=10s,
  failure_threshold=55` ; vivacité : `initial_delay=30s, timeout=5s, period=30s,
  failure_threshold=3`.
- **Le port du conteneur est fonctionnellement fixé à `53842`, même si la variable est transmise.** Contrairement à `Gokapi_GKE` (où la variable équivalente `container_port` est déclarée mais jamais transmise), le paramètre `gokapi.tf` de cette variante Cloud Run fusionne `container_port = var.container_port` dans la configuration propre à l'application transmise au socle — la valeur est donc techniquement active ici. Cependant, le propre port d'écoute de Gokapi est codé en dur à `GOKAPI_PORT = "53842"` dans `environment_variables` de `Gokapi_Common`, de sorte que modifier `container_port` pour l'éloigner de `53842` routerait le trafic Cloud Run vers un port sur lequel le conteneur n'écoute pas réellement. Laissez la valeur par défaut.
- **Inspecter le service déployé et son état persistant :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --project "$PROJECT" --format='value(status.url)'
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  gcloud storage ls gs://<storage-bucket>/config gs://<storage-bucket>/data
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Gokapi sont répertoriés ; tous les autres paramètres sont hérités de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail disposant d'un accès au projet et des alertes de surveillance. |
| `resource_labels` | `{}` | Libellés appliqués à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `gokapi` | Nom de base des ressources. Ne le modifiez pas après le premier déploiement. |
| `application_display_name` | `Gokapi File Sharing` | Nom lisible par l'homme affiché dans la Console. |
| `description` | `Gokapi self-hosted file sharing` | Description du service. |
| `application_version` | `latest` | Tag de l'image Gokapi ; se résout en un `v2.2.4` épinglé lorsque `latest` via l'argument de build `GOKAPI_VERSION` spécifique à l'application. `latest` compile la v2.2.4. Un site contenant des données de la v1.9.6 est converti lors de son premier démarrage avec la version 2 ; l'ancienne base de données et `config.json` restent dans `/data/config/before-version-2`. Ne revenez pas à la version 1 avec les données converties. |
| `enable_api_key` | `true` | Génère une clé d'API d'opérateur aléatoire dans Secret Manager, injectée sous la forme `GOKAPI_API_KEY`. Un simple jeton de commodité — Gokapi génère ses propres vraies clés d'API depuis l'interface d'administration. Par défaut `true` car la règle de validation au plan de planification dans `validation.tf` rejette la valeur par défaut `ingress_settings = "all"` du module lorsque cette valeur est `false`. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | Processeur (CPU) par instance. Gokapi est un binaire Go léger et nécessite peu de ressources. |
| `memory_limit` | `1Gi` | Mémoire par instance. |
| `min_instance_count` | `1` | Maintenu à 1 pour éviter les démarrages à froid et conserver un unique écrivain SQLite chaud. |
| `max_instance_count` | `1` | **Maintenir à 1** — La base de données SQLite de Gokapi est à écrivain unique sans mode distribué. |
| `container_port` | `53842` | Transmis dans la configuration par application du module (contrairement à `Gokapi_GKE`, où il est inerte) — mais doit correspondre à `GOKAPI_PORT`, qui est codé en dur à `53842` dans `Gokapi_Common`. Ne pas modifier. |
| `execution_environment` | `gen2` | Gen2 requis pour le montage GCS Fuse. |
| `timeout_seconds` | `300` | Durée maximale des requêtes (0 à 3 600 secondes). |
| `enable_cloudsql_volume` | `false` | Doit rester `false` — Gokapi n'a pas de base de données Cloud SQL ; `main.tf` code cela en dur quelle que soit la valeur de la variable. |
| `enable_image_mirroring` | `true` | Met en miroir l'image Gokapi dans Artifact Registry. |
| `container_protocol` | `http1` | HTTP/1.1 standard ; Gokapi n'a pas d'exigence gRPC/HTTP2. |
| `traffic_split` | `[]` | Répartit le trafic entre les révisions pour les déploiements progressifs. |
| `max_revisions_to_retain` | `7` | Déclaré pour des raisons de parité de convention ; non référencé par le déploiement de ce module. |

### Groupe 5 — Accès et contrôle des entrées {#group-5--access--ingress-control}

| Variable | Par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Public par défaut, ce qui correspond à l'objectif de Gokapi qui est de générer des liens de téléchargement partageables. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via le VPC. |
| `enable_iap` | `false` | Exiger une connexion Google. Empêche les destinataires anonymes de suivre les liens de téléchargement partagés. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Personnes autorisées à accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. `GOKAPI_CONFIG_DIR`, `GOKAPI_DATA_DIR` et `GOKAPI_PORT` sont définis automatiquement — ne les remplacez pas. |
| `secret_environment_variables` | `{}` | Correspondance entre variable d'environnement et nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence des notifications de rotation Secret Manager. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

Les variables standard du job de sauvegarde/importation `App_CloudRun` (`backup_schedule`,
`backup_retention_days`, `enable_backup_import`, `backup_source`, `backup_file`,
`backup_format`) sont déclarées. Le paramètre `database_type` de Gokapi est fixé à `NONE`, il n'y a donc pas de job `SERVICE-db-export` ; à la place, le socle crée le job
`SERVICE-files-export`, démarré par `backup_schedule`. Il archive
le dossier de Gokapi situé sur le disque partagé (`/data` : configuration, base de données SQLite, fichiers
importés) vers `backups/backup-<time>.tar.gz` dans le bucket de sauvegardes, avec une
copie vérifiée de la base de données SQLite, et y copie le bucket `storage` vers `files/storage/`.
`enable_backup_import` restaure une telle archive (nommée par `backup_file`,
`backup_source = "gcs"`) dans un **nouveau** site dont le dossier ne contient aucun fichier — voir
[App_CloudRun](App_CloudRun.md). *Lu à partir du code du socle ; non exécuté sur
Gokapi.*

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard Cloud Build / Cloud Deploy d'App_CloudRun — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Group 9 — Custom SQL Scripts (inert) & NFS Instance Discovery {#group-9--custom-sql-scripts-inert--nfs-instance-discovery}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_custom_sql_scripts` / `custom_sql_scripts_bucket` / `custom_sql_scripts_path` / `custom_sql_scripts_use_root` | off / `""` | Inerte — Gokapi ne possède pas de base de données SQL sur laquelle exécuter des scripts. |
| `nfs_instance_name` | `""` | Nom d'une VM GCE NFS existante à utiliser à la place de la découverte automatique. Uniquement pertinent si vous reconfigurez manuellement le stockage de Gokapi vers NFS (voir le groupe 11). |
| `nfs_instance_base_name` | `app-nfs` | Nom de base pour une VM GCE NFS intégrée (inline), si elle est créée. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est découvert ou créé par la plateforme. |
| `nfs_volume_name` | `nfs-data-volume` | Nom du volume Cloud Run pour le montage NFS. |

### Groupe 10 — Équilibreur de charge, CDN et conservation des images {#group-10--load-balancer-cdn--image-retention}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionne un LB HTTPS global + WAF Cloud Armor. |
| `admin_ip_ranges` | `[]` | Plages CIDR exemptées des règles du WAF. |
| `application_domains` | `[]` | Noms de domaine personnalisés pour le LB HTTPS. |
| `enable_cdn` | `false` | Active Cloud CDN sur le backend du LB HTTPS. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Stockage, système de fichiers et Redis {#group-11--storage-filesystem--redis}

| Variable | Par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionne le bucket `storage` qui prend en charge `/data`. Laisser ce paramètre à `false` casserait l'unique chemin de persistance de Gokapi. |
| `storage_buckets` | `[]` | Buckets GCS supplémentaires en plus du bucket `storage` provisionné automatiquement. |
| `enable_nfs` | `true` | Doit rester `true` sur Cloud Run : la base de données SQLite de Gokapi se trouve sous `/data`, et GCS FUSE ne peut pas héberger de base de données SQLite. |
| `nfs_mount_path` | `/data` | Chemin de montage à l'intérieur du conteneur si NFS est activé — distinct de `/data`. |
| `gcs_volumes` | `[]` | montages de volumes GCS Fuse supplémentaires ; le montage `/data` du bucket `storage` est toujours ajouté en haut de cette liste. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `enable_redis` | `true` (variable default) | **Inerte** — `main.tf` force la valeur `enable_redis = false` vers le socle indépendamment de la valeur de cette variable. Gokapi n'a aucune utilité pour Redis. |
| `redis_host` / `redis_port` / `redis_auth` | — | Déclaré uniquement pour des raisons de mise en miroir des conventions ; jamais transmis au socle. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

Toutes les variables du groupe 12 (`database_type`, `sql_instance_name`,
`application_database_name`, `application_database_user`,
`db_*_env_var_name`, `enable_postgres_extensions`, `enable_mysql_plugins`, etc.)
sont déclarées uniquement pour des raisons de compatibilité avec la mise en miroir des conventions. `database_type` est
fixé à `NONE` à l'intérieur de `Gokapi_Common`, et aucune des variables de base de données apparentées n'est transmise au socle par `main.tf` — Gokapi ne possède pas de base de données SQL.

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Aucun job par défaut n'est injecté ; à n'utiliser que pour des jobs de chargement de données ou de migration personnalisés. |
| `cron_jobs` | `[]` | Jobs Cloud Run récurrents ; Gokapi ne possède aucune tâche de maintenance planifiée intégrée. |
| `backup_file` | `backup.sql` | L'archive que `enable_backup_import` restaure, par exemple `backups/backup-<time>.tar.gz` — voir le groupe 7. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/` , délai de 15s, 55 nouvelles tentatives | Sonde de démarrage (startup) — racine publique de Gokapi (son interface utilisateur), sans authentification. |
| `liveness_probe` | HTTP `/` , délai de 30s, 3 nouvelles tentatives | Sonde de vivacité (liveness). |
| `startup_probe_config` | HTTP `/` (alternative form) | Sonde structurée alternative. |
| `health_check_config` | HTTP `/` (alternative form) | Sonde de vivacité structurée alternative. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Test de disponibilité Cloud Monitoring ; désactivé par défaut. |
| `alert_policies` | `[]` | Politiques d'alerte sur les métriques. |

### Groupe 15 — Réseau {#group-15--networking}

| Variable | Par défaut | Description |
|---|---|---|
| `network_name` | `""` | Déclaré pour la mise en miroir des conventions ; non transmis par `main.tf` — le réseau VPC est toujours découvert automatiquement. |

### Groupe 23 — VPC Service Controls et journalisation d'audit {#group-23--vpc-service-controls--audit-logging}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | Plages CIDR du niveau d'accès / mode simulation (dry-run). |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Retournés lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `gokapi_url` | URL du service Cloud Run (nommée `gokapi_url`, et non l'URL générique `service_url` utilisée par d'autres modules). |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | URLs de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du répartiteurs de charge HTTPS externe (lorsqu'il est activé). |
| `storage_buckets` | Buckets Cloud Storage créés — inclut le bucket `storage` monté sur `/data`. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | État de la surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des éventuels jobs de configuration fournis par l'utilisateur (aucun par défaut). |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (`admin`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | État de la journalisation d'audit et de CMEK. |

Notez l'absence de tout output `database_*` (il n'y a pas de base de données) et d'un output d'identifiant de secret pour la clé API optionnelle — récupérez cette dernière directement avec `gcloud secrets list --filter="name~api-key"` (voir la [section 2C](#c-secret-manager--administrator-password-and-optional-api-key)).

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration par l'intermédiaire du moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — un réplica de lecture sans son maître, IAP sans identités autorisées, un runtime `gen1` avec des montages GCS Fuse, un `redis_port`/`backup_retention_days` hors plage. Toute configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant même qu'une ressource ne soit créée. La plupart des erreurs ci-dessous sont donc détectées en amont plutôt qu'au moment d'un apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| Montage GCS Fuse sur `/data` (inconditionnel, pas de bascule sur ce module) | À accepter pour un usage léger ; passer à `Gokapi_GKE` pour des charges de travail plus lourdes | Critique | GCS Fuse ne fournit pas de verrouillage de fichiers POSIX réel, sur lequel SQLite s'appuie pour un accès concurrent sécurisé. Il est impossible de basculer ce module vers un véritable volume de blocs — cette option n'existe que sur le PVC StatefulSet de `Gokapi_GKE`. |
| Premier administrateur | Se connecter en tant que `admin` et modifier le mot de passe généré | Moyen | Le mot de passe reste lisible dans Secret Manager pour toute personne ayant accès aux secrets du projet tant qu'il n'est pas modifié dans l'interface utilisateur. |
| `max_instance_count` | `1` | Critique | La base de données SQLite de Gokapi ne gère qu'un seul écritureur sans clustering ; exécuter >1 instance risque d'entraîner une corruption de la base de données et des imports incohérents. |
| `container_port` | `53842` (conserver la valeur par défaut) | Élevé | `GOKAPI_PORT` est codé en dur à `53842` dans les variables d'environnement de `Gokapi_Common` indépendamment de cette variable ; modifier `container_port` dirige le trafic Cloud Run vers un port sur lequel le conteneur n'écoute pas. |
| `create_cloud_storage` | `true` | Critique | Définir `false` supprime l'unique compartiment de persistance de Gokapi — la base de données SQLite et tous les uploads y résident. |
| `enable_api_key` (secret généré automatiquement) | Conserver la valeur par défaut `true` tant que `ingress_settings = "all"` | Élevé | Une règle de validation au moment du plan (`validate_gokapi_configuration` de `validation.tf`) fait échouer le plan si `ingress_settings = "all"` (la valeur par défaut du module) est combinée avec `enable_api_key = false` — l'accès public sans protection par clé API est rejeté d'emblée. Vous y serez confronté immédiatement si vous passez `enable_api_key` à `false` sans également restreindre `ingress_settings` à `"internal"` ou `"internal-and-cloud-load-balancing"`. Le jeton en lui-même n'est qu'un secret de commodité — les véritables clés API de téléchargement/upload de Gokapi sont générées depuis l'interface d'administration indépendamment de ce paramètre —, mais la *règle de validation* n'est pas facultative. |
| `enable_nfs` | `false` sauf si vous réorientez également `GOKAPI_CONFIG_DIR`/`GOKAPI_DATA_DIR` | Moyen | L'activation de NFS seule provisionne une machine virtuelle Filestore/NFS inutilisée — les données de Gokapi résident toujours dans `/data` sur GCS Fuse, à moins de remplacer manuellement les variables d'environnement pour utiliser le chemin de montage NFS à la place. |
| `enable_backup_import` / `backup_schedule` / etc. | Conserver les valeurs par défaut | Faible | Le paramètre par défaut `backup_schedule` exécute la sauvegarde nocturne des fichiers (Groupe 7). `enable_backup_import` restaure uniquement dans un nouveau site : sur un site dont le dossier contient déjà des fichiers, le job d'importation s'arrête avec une erreur et la mise à jour échoue. |
| `min_instance_count` | `1` (par défaut) | Faible | Maintenir 1 instance active (warm) évite les démarrages à froid sur les liens de téléchargement partagés ; cela reste économique pour un binaire Go léger. |
| `enable_cloud_armor` | Activer pour la production | Moyen | Une application de partage de fichiers accessible publiquement dotée d'une page de connexion publique bénéficie d'une protection WAF. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à Gokapi partagée avec la variante GKE (image, compartiment de stockage, clé API facultative, sondes de santé) réside dans le module `Gokapi_Common` (`modules/Gokapi_Common`), qui ne dispose pas encore de documentation de plateforme autonome — consultez ses `main.tf`/`variables.tf`/`README.md` pour découvrir le câblage sous-jacent.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Gokapi sur Cloud Run](../labs/Gokapi_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Gokapi sur GKE Autopilot](Gokapi_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Gokapi Common — Configuration applicative partagée](Gokapi_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Chibisafe sur Google Cloud Run](Chibisafe_CloudRun.md), [Cloudreve sur Google Cloud Run](Cloudreve_CloudRun.md) dans la solution **File Sharing & Transfer** (Partage et transfert de fichiers).
