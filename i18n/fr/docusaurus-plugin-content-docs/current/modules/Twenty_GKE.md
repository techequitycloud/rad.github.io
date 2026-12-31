---
title: "Twenty CRM on GKE Autopilot"
description: "Configuration reference for deploying Twenty CRM on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Twenty_GKE.md @ cd6b5825 sha256:cb902a3c75af -->

# Twenty CRM on GKE Autopilot {#twenty-crm-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Twenty_GKE.png" alt="Twenty CRM on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Twenty est un CRM open-source totalisant plus de 25 000 étoiles sur GitHub, conçu comme une alternative moderne et adaptée aux développeurs à Salesforce et HubSpot. Ce module déploie Twenty sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Twenty, ainsi que sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Twenty sur RAD, et comment cela se compare {#what-twenty-costs-on-rad-and-how-that-compares}

**Exécuter Twenty sur GKE Autopilot dans votre propre projet Google Cloud coûte environ 106,53 $/mois en frais Google Cloud** (environ 179,53 $ s'il ne s'agit pas de votre seul cluster Autopilot), en plus d'une redevance de module RAD unique de 175 crédits (17,50 $) — plus élevée que celle du module Cloud Run car cette variante exécute également son propre volume NFS partagé sur GKE. GKE Autopilot convient à Twenty si vous devez assurer une haute disponibilité, mettre à l'échelle sur plusieurs pods ou exécuter l'application aux côtés d'autres charges de travail Kubernetes ; pour un coût minimal, consultez plutôt le [guide Cloud Run](Twenty_CloudRun.md). Dans un projet géré par RAD, la redevance de module descend à 157,5 crédits (10 % de moins) — voir [Suspendez-le gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (unique) | 175 crédits | 157,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | 106,53 $/mois, facturé par Google au tarif public | ~122 crédits/jour (environ 3 660/mois, 366 $ au prix de la recharge), facturé au tarif public majoré de la marge de RAD |

10 crédits coûtent 1 US$ pour une recharge unique, et moins pour un plan mensuel.

**Coût d'exécution par défaut dans votre propre projet**

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 1 Go | 36,08 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **106,53 $** |


*Les frais de gestion de cluster GKE sont exclus du total ci-dessus car ils sont partagés entre toutes les applications GKE du projet — 0 $ si c'est la seule, sinon environ 73 $/mois répartis entre le nombre d'applications que vous exécutez.*

### Comment cela se compare {#how-it-compares}

- Les frais de cloud hébergé propres à Twenty par utilisateur : Pro à 9 $/utilisateur/mois et Organization à 19 $/utilisateur/mois (facturés annuellement) — vérifiés sur la page de tarification de Twenty le 8 octobre 2026. Le coût d'exécution dans votre propre projet avec RAD s'élève à un montant fixe d'environ 107 $/mois, quel que soit l'effectif.
- Salesforce et HubSpot, les mastodontes que Twenty est conçu pour remplacer, positionnent leurs formules CRM payantes bien au-dessus de 25 à 50 $/utilisateur/mois.
- Une comparaison avec un VPS autogéré, dimensionné selon les valeurs par défaut de Twenty (1 vCPU / 1 Go) : un droplet Hetzner CPX22 ou DigitalOcean 2 vCPU / 4 Go coûte environ 24 $/mois — auxquels s'ajoutent votre propre temps pour les sauvegardes et les correctifs que la pile gérée de RAD prend en charge, ainsi qu'un plan de contrôle Kubernetes que cette comparaison n'a pas à exécuter.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage principal d'un projet géré par RAD, et il ne coûte rien pendant la pause.
La suppression d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google de supprimer
le projet purement et simplement — la suppression logicielle récupérable de 30 jours de Google. Contrairement à la suppression d'un module,
cela ne détruit **pas** Cloud SQL, aucune VM, ni la ressource de calcul une par une : l'ensemble
du projet s'arrête simplement, et rien n'est facturé pendant qu'il attend, car la facturation est déjà
déliée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans les 30 jours et uniquement par le propriétaire du projet, demande à Google de récupérer le
projet et de rattacher son compte de facturation, puis vous demande d'exécuter une mise à jour sur chaque déploiement pour
confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve
les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture
jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.

Ce dont cela a besoin : vous devez être propriétaire du projet (et non d'un projet dont RAD gère seulement la facturation), vous devez
le restaurer vous-même dans les 30 jours — après quoi Google le supprime définitivement —, et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours couvrir le plancher du palier (100 crédits pour le palier bac à sable utilisé par la plupart des études/démos conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Une lacune réelle : les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression différée Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Twenty et que vous souhaitez conserver ce travail, extrayez une sauvegarde (vers Google Drive ou un bucket hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois passés 30 jours sur un projet géré par RAD, il n'y a pas de pause gratuite — une suppression efface définitivement les ressources, et ramener Twenty implique de tout redéployer à partir de zéro. Cela coûte environ 178 à 181 crédits dans votre propre projet, ou environ 160,5 à 163,5 crédits dans un projet géré par RAD.

La suppression ne permet de faire des économies que si Twenty devait par ailleurs rester inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution — environ 5 jours ou plus dans votre propre projet (environ 3,55 $ par jour), ou environ 2 jours ou plus dans un projet géré par RAD (122 crédits par jour).

Données d'abord : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, pensez donc à extraire la dernière sauvegarde avant la suppression si vous souhaitez la conserver. Les fichiers importés se trouvent dans le bucket `gcs-<application_name><prefix>-storage`, qui est également supprimé avec le déploiement. Extrayez-les également si vous souhaitez les conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.

Environnements gérés, pour les sociétés de conseil : un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres à RAD et les estimations de crédits quotidiens ; [documentation de Google sur la suppression/restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations de pause/restauration ; [tarification de Twenty](https://twenty.com/pricing).

## 1. Vue d'ensemble {#1-overview}

Twenty s'exécute en tant que charge de travail Node.js. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods Node.js, 1 vCPU / 1 Go par défaut, mise à l'échelle horizontale automatique |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — Twenty ne prend pas en charge MySQL |
| Stockage objet | Cloud Storage | Un bucket de stockage dédié, toujours créé et monté par défaut pour les fichiers importés |
| Jobs en arrière-plan | Redis (optionnel) | bull-mq lorsqu'activé ; pg-boss (basé sur PostgreSQL) par défaut sans infrastructure supplémentaire |
| Secrets | Secret Manager | Secret d'application généré automatiquement (`APP_SECRET` / `ENCRYPTION_KEY`), mot de passe du premier administrateur et mot de passe de la base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé facultatif + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est figé ; sélectionner MySQL ou `NONE` provoque une erreur au démarrage.
- **Redis est activé par défaut.** Twenty v0.4+ code en dur Redis pour le stockage de session et de cache — sans une connexion Redis valide, Twenty ne démarre pas. Lorsque `redis_host` est laissé vide, l'IP de la VM NFS de la plateforme est utilisée (nécessite `enable_nfs = true` ou un `redis_host` explicite).
- **pg-boss est la file d'attente de jobs lorsque Redis est désactivé.** Il ne nécessite aucune infrastructure supplémentaire et utilise directement la base de données PostgreSQL.
- **Les fichiers importés sont conservés dans un bucket Cloud Storage.** Le bucket `gcs-<application_name><prefix>-storage` est monté sur `/app/packages/twenty-server/.local-storage` par défaut, de sorte que les photos de profil et les pièces jointes survivent à un redémarrage.
- **Quatre jobs d'initialisation s'exécutent avant le démarrage du serveur.** `db-init` crée la base de données et l'utilisateur ; `twenty-migrate` exécute les migrations de schéma TypeORM ; `twenty-verify` est un job de sécurité qui fait échouer l'apply si le schéma `core` ne contient aucune table, détectant ainsi bruyamment une migration concurrente ou échouée au lieu de livrer un pod sain face à une base de données vide ; `create-admin` crée le premier administrateur. Les migrations de base de données sont désactivées dans le conteneur principal (`DISABLE_DB_MIGRATIONS=true`) afin de garantir des démarrages à froid rapides après le premier amorçage.
- **`SERVER_URL` et `FRONT_BASE_URL` doivent être définis manuellement.** Sans eux, les liens d'API, CORS et les invitations par e-mail sont rompus.
- Le **APP_SECRET / ENCRYPTION_KEY** est généré automatiquement et stocké dans Secret Manager ; vous ne le définissez jamais en texte clair.
- **Mot de passe administrateur généré.** Le job de configuration `create-admin` crée le compte avant que le site ne soit créé ou mis à jour. La sortie `admin_password_secret` indique le secret Secret Manager qui contient le mot de passe de `admin@example.com`.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — La charge de travail Twenty {#a-gke-autopilot--the-twenty-workload}

Les pods Twenty sont planifiés sur Autopilot, qui facture le processeur et la mémoire réellement demandés par les pods. L'autoscaling horizontal des pods (HPA) dimensionne le déploiement entre le nombre minimal et maximal de réplicas.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Twenty pour afficher les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Twenty stocke toutes les données applicatives (contacts, tunnels de vente, objets personnalisés) dans une instance gérée Cloud SQL pour PostgreSQL 15. Les pods y accèdent de manière privée via le sidecar **Cloud SQL Auth Proxy** sur un socket Unix, de sorte qu'aucune adresse IP publique n'est exposée. Lors du premier déploiement, quatre jobs d'initialisation s'exécutent en séquence : `db-init` crée la base de données et l'utilisateur, `twenty-migrate` exécute les migrations de schéma à l'aide du point d'entrée propre à Twenty, `twenty-verify` protège contre un schéma vide en faisant échouer l'apply si les migrations n'ont créé aucune table en réalité, et `create-admin` crée le premier administrateur.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant le
mot de passe sont tous affichés dans les [Sorties](#5-outputs). Pour le modèle de connexion,
les sauvegardes automatisées et la rotation des mots de passe, voir [App_GKE](App_GKE.md).

### C. Cloud Storage (stockage de fichiers) {#c-cloud-storage-file-storage}

Le bucket **Cloud Storage** `gcs-<application_name><prefix>-storage` est toujours créé. Par défaut, il est monté dans le pod à l'emplacement `/app/packages/twenty-server/.local-storage` avec GCS Fuse. Twenty conserve `STORAGE_TYPE=local` et écrit les fichiers importés (photos de profil, pièces jointes) dans ce chemin, afin qu'ils soient stockés dans le bucket et survivent à un redémarrage. Testé sur un site réel le 25 décembre 2026 : avec l'ancien code, un fichier importé disparaissait après un redémarrage (HTTP 404) ; avec le montage, il était toujours présent, identique, après un redémarrage et après un nouvel apply.

Vos propres `gcs_volumes` sont ajoutés au montage par défaut. Le montage par défaut est omis uniquement dans les cas suivants :

- `enable_gcs_storage = true`. Twenty utilise alors l'API compatible S3 de GCS (`STORAGE_TYPE=s3`) sur le même bucket. Cela nécessite des clés HMAC (voir la remarque ci-dessous).
- L'une de vos entrées `gcs_volumes` possède le même `mount_path`.
- Le disque partagé : `enable_nfs = true` avec `nfs_mount_path` à cet emplacement.
- Un disque persistant : `stateful_pvc_enabled = true` avec `stateful_pvc_mount_path` à ce chemin.

Dans les trois derniers cas, les fichiers importés résident sur ce montage à la place. Ces règles ont été vérifiées dans le cadre d'un plan, et non sur un site en cours d'exécution.

Avec `create_cloud_storage = false`, le module ne crée aucun bucket mais monte tout de même `gcs-<application_name><prefix>-storage`. Créez d'abord un bucket portant ce nom, faute de quoi le site ne démarrera pas (constaté dans le code, non testé).

**Mise à jour d'un déploiement existant :** les fichiers importés avant la mise à jour se trouvent à l'intérieur du pod, et non dans le bucket. La mise à jour remplace le pod et ces fichiers sont perdus. Rien ne les copie. Téléchargez-les depuis Twenty avant d'appliquer la mise à jour.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/       # bucket name is in the Outputs
  ```

Note : lorsque `enable_gcs_storage = true`, vous devez fournir les clés HMAC GCS via
`secret_environment_variables` (`STORAGE_S3_ACCESS_KEY_ID` et
`STORAGE_S3_SECRET_ACCESS_KEY`). Générez-les dans la Console sous Cloud Storage →
Paramètres → Interopérabilité.

### D. Redis (jobs en arrière-plan) {#d-redis-background-jobs}

Redis prend en charge le stockage de session et de cache de Twenty dans la v0.4+ et, lorsqu'il est activé, bascule le traitement en arrière-plan vers **bull-mq**. Sans Redis, Twenty utilise **pg-boss** (une file d'attente de jobs basée sur PostgreSQL) sans infrastructure supplémentaire. Lorsque `redis_host` est vide et `enable_nfs = true`, l'IP de la VM NFS est utilisée comme hôte Redis.

Le worker d'arrière-plan s'exécute aux côtés du serveur dans le même conteneur et consomme la file d'attente bull-mq ;
aucun service supplémentaire n'est nécessaire.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager {#e-secret-manager}

Le secret de l'application Twenty (`APP_SECRET` / `ENCRYPTION_KEY`), le mot de passe du premier administrateur (utilisé uniquement par le job `create-admin`) et le mot de passe de la base de données sont stockés en tant que secrets Secret Manager et injectés dans les pods à l'exécution via Workload Identity ; aucune valeur en clair n'apparaît dans la configuration.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans les [Sorties](#5-outputs). Voir
[App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe de Cloud Load Balancing. Un domaine personnalisé avec un certificat géré par Google peut être activé, et une adresse IP statique peut être réservée afin que l'adresse survive aux redéploiements.

- **Console :** Services réseau → Équilibrage de charge ; Réseau VPC → Adresses IP.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et
les détails de l'IP statique.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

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

## 3. Comportement de l'application Twenty {#3-twenty-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Quatre jobs d'initialisation s'exécutent de manière séquentielle avant le démarrage de l'application :
  1. `db-init` — se connecte à Cloud SQL via le socket Unix du proxy d'authentification, crée la base de données et l'utilisateur PostgreSQL, accorde les privilèges et installe l'extension `uuid-ossp`. Il est idempotent et peut être réexécuté en toute sécurité.
  2. `twenty-migrate` — exécute le point d'entrée de Twenty (`twenty-entrypoint.sh`) avec `DISABLE_DB_MIGRATIONS=false`, en exécutant les migrations de schéma TypeORM. `max_retries = 3` car l'instance Cloud SQL d'un nouveau tenant peut encore être en cours de stabilisation lorsque ce job s'exécute en concurrence.
  3. `twenty-verify` — dépend de la fin de `twenty-migrate` et **provoque l'échec de l'apply** si le schéma `core` ne comporte aucune table. Cette sécurité existe car l'échec d'un job d'initialisation ne provoque PAS en soi l'échec de l'apply du module — sans cette protection, un job `twenty-migrate` exécuté en concurrence ou en échec pourrait laisser silencieusement l'application tourner avec une base de données VIDE (toutes les requêtes backend échouent alors avec `relation "core.keyValuePair" does not
     exist"`, et l'interface affiche « Unable to Reach Back-end »). C'est également l'un des deux modules (avec `CalDiy_GKE`) qui a mis en évidence un correctif d'ordonnancement à 3 niveaux `depends_on_jobs` dans `App_GKE` — un job dépendant d'un autre job dépendant (et non d'un simple job de premier niveau comme `db-init`) pouvait auparavant entrer en concurrence et se terminer avant son prérequis.
  4. `create-admin` — s'exécute après `twenty-verify`. Si Twenty n'a aucun utilisateur, il crée
     `admin@example.com` et un espace de noms nommé "Twenty", que vous pouvez renommer.
     L'espace de noms n'est finalisé que lorsque ce propriétaire se connecte pour la première fois et
     confirme son nom. Jusqu'alors, chaque appel d'enregistrement de l'API répond par l'erreur 500
     "No data sources found", connectez-vous donc une fois avant de connecter quoi que ce soit à l'API.
  Inspectez-les après le déploiement :
  ```bash
  kubectl get jobs -n "$NAMESPACE" --sort-by=.metadata.creationTimestamp
  kubectl logs -n "$NAMESPACE" job/<service-name>-db-init
  kubectl logs -n "$NAMESPACE" job/<service-name>-twenty-migrate
  kubectl logs -n "$NAMESPACE" job/<service-name>-twenty-verify
  ```
- **Premier administrateur.** Connectez-vous en tant que `admin@example.com` avec le mot de passe lu par `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`. Le job de configuration `create-admin` crée le compte avant que le site ne soit créé ou mis à jour. Un site qui contient déjà des utilisateurs n'est pas modifié : sur un site existant, vérifiez la liste des utilisateurs pour repérer les comptes que vous ne connaissez pas.
- **Migrations désactivées au démarrage normal.** Le conteneur principal s'exécute avec
  `DISABLE_DB_MIGRATIONS=true` afin que les migrations ne s'exécutent que via le job `twenty-migrate`.
  Cela réduit le temps de démarrage à froid de plusieurs minutes à quelques secondes lors des démarrages ultérieurs.
- **Jobs d'arrière-plan.** Lorsque Redis est désactivé (mode pg-boss), les jobs d'arrière-plan — envoi d'e-mails, livraison de webhooks, synchronisation de données — sont traités par le service principal Twenty. Le worker d'arrière-plan s'exécute aux côtés du serveur dans le même conteneur et est redémarré s'il s'arrête.
  Vérifiez le traitement des jobs :
  ```bash
  kubectl get pods -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/"$SERVICE" | grep -iE "worker|ERROR"
  ```
- **Chemin de santé.** La sonde de démarrage interroge `/healthz` avec un délai initial de 120 secondes et jusqu'à 40 échecs (10 minutes au total) pour accommoder les migrations du premier démarrage. La sonde de vivacité interroge `/healthz` avec un délai initial de 30 secondes.
- **`SERVER_URL` est requis.** Sans cela, Twenty génère des liens d'API brisés, des erreurs CORS se produisent sur tous les appels d'API et les invitations par e-mail échouent. Définissez-le via `environment_variables` :
  ```bash
  environment_variables = {
    SERVER_URL     = "https://crm.example.com"
    FRONT_BASE_URL = "https://crm.example.com"
  }
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Twenty sont listés ; tous les autres inputs sont hérités de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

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
| `application_name` | `twenty` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Twenty CRM` | Nom convivial affiché dans la Console. |
| `application_description` | _(défini)_ | Annotation de description de la charge de travail. |
| `application_version` | `latest` | Tag de version de l'image Twenty. **Épinglez à une version spécifique pour la production** (par exemple, `0.50.0`). |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | `custom` (Cloud Build) ou `prebuilt` (URI d'image existant). |
| `container_image` | `""` | Remplacer l'URI de l'image. Laisser vide pour que Cloud Build gère. |
| `container_resources` | `{ cpu_limit="1000m", memory_limit="2Gi" }` | Limites de CPU/mémoire des pods et requêtes facultatives. `2Gi` laisse de la marge pour le serveur et le worker. |
| `min_instance_count` | `1` | Réplicas minimaux. Conservez ≥ 1 pour éviter le démarrage à froid sur les charges de travail de webhooks/jobs. |
| `max_instance_count` | `3` | Réplicas maximum (plafond de l'autoscaler). |
| `container_port` | `3000` | Twenty écoute sur le port 3000. Ne pas modifier sauf si vous utilisez une image personnalisée. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy pour les connexions de socket Unix. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Twenty dans Artifact Registry. |
| `enable_vertical_pod_autoscaling` | `false` | Laisser Autopilot ajuster automatiquement les requêtes de ressources. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres en texte clair. **Définissez `SERVER_URL` et `FRONT_BASE_URL` ici.** |
| `secret_environment_variables` | `{}` | Mappage de var d'env → nom de secret Secret Manager. Utilisez pour `STORAGE_S3_ACCESS_KEY_ID` et `STORAGE_S3_SECRET_ACCESS_KEY` lorsque le stockage GCS est activé. |
| `enable_auto_password_rotation` | `false` | Rotation du mot de passe de la base de données sans interruption de service. |
| `rotation_propagation_delay_sec` | `90` | Secondes à attendre après la rotation avant de redémarrer les pods. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Comment le service est exposé. |
| `workload_type` | `null` | Se résout automatiquement en `StatefulSet` lorsque `stateful_pvc_enabled = true`. |
| `session_affinity` | `None` | `None` (round-robin) ou `ClientIP` (sticky). Twenty utilise JWT (sans état) — les sessions persistantes (sticky) ne sont pas requises. |
| `gke_cluster_name` | `""` | Cluster cible. Découvert automatiquement s'il est vide. |
| `prereq_gke_subnet_cidr` | `10.201.0.0/24` | CIDR pour le sous-réseau GKE intégré. Doit être unique par déploiement partageant le même VPC. |
| `namespace_name` | `""` | Espace de noms Kubernetes. Généré automatiquement s'il est vide. |
| `network_tags` | `[]` | Tags de nœud/pod pour le ciblage des règles de pare-feu. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |
| `additional_services` | `[]` | Deployments Kubernetes supplémentaires. Non nécessaires pour les jobs d'arrière-plan. |

### Group 7 — Pod Disruption & Topology {#group-7--pod-disruption--topology}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `false` | Protéger la disponibilité lors des mises à niveau de nœuds. Activer lorsque `max_instance_count > 1`. |
| `pdb_min_available` | `1` | Augmenter `min_instance_count` au-dessus de 1 si vous avez besoin d'une marge d'éviction. |
| `enable_topology_spread` | `false` | Répartir les pods entre les zones. Recommandé pour la production. |

### Groupe 8 — Quota de ressources {#group-8--resource-quota}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Plafonner les comptes de CPU/mémoire/objets de l'espace de noms. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Doit utiliser des unités binaires (`4Gi`, `8192Mi`)** — les entiers nus sont lus comme des octets et bloquent la planification. |

### Groupe 11 — Cloud Storage et Artifact Registry {#group-11--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_gcs_storage` | `false` | Bascule Twenty vers l'API compatible S3 (`STORAGE_TYPE=s3`) sur le bucket de stockage. Nécessite des clés HMAC. Le point de montage des uploads par défaut n'est alors pas ajouté. |
| `create_cloud_storage` | `true` | Provisionner des entrées `storage_buckets` supplémentaires. |
| `storage_buckets` | `[]` | Buckets GCS supplémentaires au-delà du bucket de stockage provisionné automatiquement. |
| `gcs_volumes` | `[]` | Montages GCS Fuse. Vos propres entrées sont ajoutées au montage des téléversements par défaut. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — CI/CD et intégration GitHub {#group-12--cicd--github-integration}

Intégration standard App_GKE Cloud Build / Cloud Deploy — voir
[App_GKE](App_GKE.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 13 — NFS {#group-13--nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Volume NFS (Filestore). Non requis pour Twenty ; activer uniquement si l'IP NFS est utilisée comme hôte Redis. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser les jobs intégrés `db-init`, `twenty-migrate`, `twenty-verify` et `create-admin`. Les jobs que vous ajoutez s'exécutent en parallèle ; un job portant le même nom remplace le job intégré. |
| `cron_jobs` | `[]` | CronJobs Kubernetes récurrents supplémentaires. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe_config` | HTTP `/healthz`, délai de 120s, 40 échecs | Sonde `/healthz` ; permet jusqu'à environ 10 minutes pour les migrations du premier démarrage. |
| `health_check_config` | HTTP `/healthz`, délai de 30s | Sonde de vivacité. |
| `uptime_check_config` | désactivé, chemin `/healthz` | Vérification de disponibilité Cloud Monitoring. |
| `alert_policies` | `[]` | Politiques d'alerte métrique facultatives. |

### Groupe 15 — Backend de base de données {#group-15--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe — ne pas modifier. Options : `POSTGRES_15`, `POSTGRES_14`, `POSTGRES_13`. |
| `application_database_name` | `twenty` | Nom de la base de données. Immuable après le premier déploiement. |
| `application_database_user` | `twenty` | Utilisateur de l'application. Immuable après le premier déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_postgres_extensions` | `false` | Installer des extensions PostgreSQL supplémentaires pendant `db-init`. |
| `postgres_extensions` | `[]` | Liste des extensions à installer (par ex. `['pgvector', 'pg_trgm']`). |

### Groupe 16 — Charge de travail avec état (PVC) {#group-16--stateful-workload-pvc}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `false` | Crée un PVC et sélectionne automatiquement StatefulSet. Définir `workload_type = "Deployment"` en même temps provoque un échec au moment du plan. |
| `stateful_pvc_size` | `10Gi` | Taille du PVC. |
| `stateful_pvc_mount_path` | `/data` | Chemin du conteneur où le PVC est monté. |

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter à 30–90 pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `ENCRYPTION_KEY` : les identifiants des comptes connectés à Twenty (e-mail et calendrier) et d'autres valeurs qu'il maintient chiffrées. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde note une empreinte de celle-ci, et une restauration dans un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique comment procéder. Conservez la valeur là où vous gardez des copies de vos sauvegardes (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { ENCRYPTION_KEY = "..." }`. Une clé n'est créée que lors de la génération du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_GKE, « Keys after a restore ».

### Groupe 18 — Scripts SQL personnalisés {#group-18--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécuter du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_GKE](App_GKE.md).

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner Ingress pour les noms d'hôtes personnalisés + certificat géré. |
| `application_domains` | `[]` | Noms d'hôtes à desservir. Doit correspondre à `SERVER_URL`. |
| `reserve_static_ip` | `true` | IP externe stable sur les redéploiements. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger la connexion Google devant Twenty. Utile pour un accès CRM interne. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque IAP est activé (sensible). |
| `iap_support_email` | `""` | Affiché sur l'écran de consentement OAuth. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

> Une personne autorisée à accéder à une application protégée par IAP réussit également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Redis et Cloud Armor {#group-21--redis--cloud-armor}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Activer Redis. Requis pour Twenty v0.4+ ; la désactivation force pg-boss. |
| `redis_host` | `""` | Point de terminaison Redis. Lorsqu'il est vide, l'IP de la VM NFS est utilisée (nécessite `enable_nfs = true`). |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |
| `enable_cloud_armor` | `false` | Attacher une politique Cloud Armor (WAF) au backend Ingress. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
| `cloud_armor_policy_name` | _(défini)_ | Nom de la politique. |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id` explicite). |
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
| `stage_service_cluster_ips` | Mappage des ClusterIP pour les services spécifiques à l'étape (Cloud Deploy). |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à Twenty. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de `admin@example.com`. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via le proxy d'authentification) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État et canaux de surveillance. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration et d'importation (facultatif). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails du dépôt CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `SERVER_URL` / `FRONT_BASE_URL` (dans `environment_variables`) | URL publique du déploiement | Critique | Les liens d'API sont rompus, les erreurs CORS bloquent toutes les requêtes, les invitations par e-mail échouent. Définir avant la première utilisation. |
| `database_type` | `POSTGRES_15` | Critique | Twenty nécessite PostgreSQL ; MySQL ou `NONE` interrompt les migrations de schéma et le démarrage. |
| `application_database_name` / `_user` | définir une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et détruit les données. |
| `enable_cloudsql_volume` | `true` | Critique | Twenty se connecte via le socket Unix du proxy d'authentification ; la désactivation supprime le socket et interrompt toutes les connexions à la base de données. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activation sans `backup_file` valide fait échouer le job d'importation. Ne restaure que dans une base de données vide. Sur un site en cours d'exécution, l'importation s'arrête, rien n'est modifié et la mise à jour échoue. |
| `quota_memory_requests` / `_limits` | unités binaires | Critique | Les entiers bruts sont des octets et bloquent toute planification. |
| `APP_SECRET` / `ENCRYPTION_KEY` (auto-généré) | ne pas faire pivoter manuellement | Critique | La rotation du secret invalide toutes les sessions JWT actives, déconnectant immédiatement chaque utilisateur. |
| `enable_redis` | `true` (requis dans v0.4+) | Élevé | Sans Redis, Twenty v0.4+ ne démarre pas ; le stockage de session et de cache est codé en dur pour Redis. |
| `redis_host` | hôte explicite ou `enable_nfs = true` | Élevé | Lorsque `enable_redis = true` et `redis_host` est vide sans VM NFS, l'URL Redis est vide et Twenty ne parvient pas à se connecter. |
| `create_cloud_storage` | `true` | Critique | Avec `false`, le module ne crée aucun bucket mais monte tout de même `gcs-<application_name><prefix>-storage` pour les fichiers importés. Sans bucket portant ce nom, le site ne démarre pas (d'après le code, non testé). |
| `STORAGE_S3_ACCESS_KEY_ID` / `SECRET_ACCESS_KEY` | via `secret_environment_variables` | Élevé | Lorsque le stockage GCS est activé, les clés HMAC ne sont pas auto-générées ; toutes les opérations de fichiers échouent sans elles. |
| `container_resources.memory_limit` | `2Gi` | Élevé | Le serveur et le worker d'arrière-plan partagent cette limite ; en deçà, ils sont tués par OOM (OOM-killed) sous charge. |
| `application_version` | version épinglée (par exemple, `0.50.0`) | Élevé | `latest` se résout en une image différente à chaque exécution de Cloud Build, rendant les retours arrière imprévisibles. |
| `prereq_gke_subnet_cidr` | unique par déploiement | Élevé | Des CIDR qui se chevauchent avec un sous-réseau existant font échouer le provisionnement du pool de nœuds GKE. |
| `min_instance_count` | `1` | Moyen | `0` arrête les jobs en arrière-plan lorsque personne n'utilise le site. |
| `enable_iap` / `enable_cloud_armor` | activer pour les déploiements non publics | Moyen | L'interface CRM est autrement accessible publiquement. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |
| `pdb_min_available` vs `min_instance_count` | laisser de la marge | Moyen | `1`/`1` peut bloquer les mises à niveau de nœuds (un seul pod ne peut pas être évincé). |
| `organization_id` | défini explicitement pour VPC-SC | Moyen | Le périmètre VPC-SC n'est pas activé sans cela — `enable_vpc_sc = true` n'a aucun effet. |

---

Pour le comportement du socle mentionné tout au long de ce guide — IAM et Workload Identity, mise à l'échelle automatique, trafic entrant et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration de l'application Twenty spécifique à ce module et partagée avec la variante Cloud Run est décrite dans **[Twenty_Common](Twenty_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Twenty sur GKE Autopilot](../labs/Twenty_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Twenty CRM sur Google Cloud Run](Twenty_CloudRun.md) — la même application sur Cloud Run, si vous avez besoin de l'autre cible de déploiement.
- [Twenty Common — Configuration d'application partagée](Twenty_Common.md) — la configuration partagée par les deux cibles de déploiement.
