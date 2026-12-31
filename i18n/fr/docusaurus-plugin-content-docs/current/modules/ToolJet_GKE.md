---
title: "ToolJet sur GKE Autopilot"
description: "Référence de configuration pour déployer ToolJet sur GKE Autopilot avec le module RAD — variables, architecture, mise en réseau et opérations."
---

<!-- translated-from: docs/modules/ToolJet_GKE.md @ cd6b5825 sha256:d3721490521e -->

# ToolJet sur GKE Autopilot {#tooljet-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/ToolJet_GKE.png" alt="ToolJet on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

ToolJet est une plateforme low-code open source permettant de créer et de déployer des outils internes — tableaux de bord, panneaux d'administration, applications CRUD et flux de travail — grâce à un générateur par glisser-déposer s'appuyant sur vos propres bases de données et API. Ce module déploie ToolJet sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par ToolJet ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, entrée (ingress), mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte ToolJet sur RAD, et comment cela se compare {#what-tooljet-costs-on-rad-and-how-that-compares}

**L'exécution de ToolJet sur GKE Autopilot dans votre propre projet Google Cloud coûte environ 149,81 $/mois en frais Google Cloud** (environ 222,81 $ s'il ne s'agit pas de votre seul cluster Autopilot), en plus de frais de module RAD uniques de 300 crédits (30 $) facturés une seule fois au moment du déploiement. GKE Autopilot convient à ToolJet qui doit rester opérationnel, monter en charge sur plusieurs pods ou s'exécuter aux côtés d'autres charges de travail Kubernetes ; pour un coût minimal, consultez plutôt le [guide Cloud Run](ToolJet_CloudRun.md). Dans un projet géré par RAD, les frais de module tombent à 270 crédits (10 % de moins) et le coût d'exécution est facturé à l'heure en crédits — voir [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (une seule fois) | 300 crédits | 270 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | 149,81 $/mois, facturé par Google au tarif public | ~149 crédits/jour (environ 4 470/mois, 447 $ au prix de la recharge), facturés au tarif public majoré de la marge de RAD |

10 crédits coûtent 1 US$ pour une recharge unique, et moins pour un plan mensuel.

**Coût d'exécution par défaut dans votre propre projet**

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2x vCPU / 4 Gio | 79,35 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **149,81 $ US** |


*Les frais de gestion de cluster GKE sont exclus du total ci-dessus car ils sont partagés entre toutes les applications GKE du projet — 0 $ si c'est la seule, sinon environ 73 $/mois répartis entre le nombre d'applications que vous exécutez.*

### Comment cela se compare {#how-it-compares}

- L'offre hébergée propre à ToolJet, **ToolJet Cloud**, facture par siège de **développeur (builder)** : l'offre Basic est à 23 $/développeur/mois (facturée annuellement), Pro est à 79 $/développeur/mois, et Team — son palier le plus populaire — est à 199 $/développeur/mois, l'offre Enterprise étant sur devis — vérifié sur la page de tarification de ToolJet, le 8 octobre 2026. Le coût d'exécution de RAD sur votre propre projet s'élève ici à un forfait d'environ 150 $/mois, quel que soit l'effectif.
- Une comparaison autogérée, dimensionnée au-dessus de la catégorie micro-VPS habituelle pour les 2 vCPU / 4 Go par défaut de ToolJet : une instance GCP Compute Engine `e2-standard-4` (4 vCPU / 16 Go) coûte environ 98 $ par mois à elle seule, avant d'ajouter une instance Postgres gérée et un plan de contrôle Kubernetes — sans compter votre propre temps pour les correctifs et les sauvegardes, que la pile gérée de RAD prend en charge pour vous.
- RAD ne prétend jamais être moins cher que l'infrastructure brute en termes financiers ; l'intérêt de RAD réside dans ce qui est géré pour vous et dans la possibilité de mettre ToolJet en pause gratuitement (voir ci-dessous).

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

Une lacune réelle : les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket conserve
les objets supprimés pendant seulement 7 jours (suppression douce Cloud Storage, telle que le module la configure), ne comptez donc pas
sur lui une fois que vous supprimez le projet — même si le projet lui-même peut être récupéré pendant 30 jours. Si
vous avez personnalisé ToolJet et souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un bucket en dehors du projet) avant de la supprimer. Pour une installation par défaut sans élément irremplaçable,
cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que 30 jours se sont écoulés sur un projet
géré par RAD, il n'y a pas de pause gratuite — la suppression supprime les
ressources définitivement, et la remise en service de ToolJet signifie un
redéploiement à partir de zéro. Cela coûte environ 303-306 crédits dans votre
propre projet, ou environ 273-276 crédits dans un projet géré par RAD.

La suppression ne permet de faire des économies que si ToolJet serait resté inactif assez longtemps pour amortir ce
coût de redéploiement par rapport à son propre coût de fonctionnement — environ 6 jours ou plus dans votre propre projet
(environ 4,99 $ US par jour), ou environ 2 jours ou plus dans un projet géré par RAD
(149 crédits par jour).

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui,
donc copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.

Environnements gérés, pour les sociétés de conseil : un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing
Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les
propres frais de RAD et les estimations de crédits quotidiens ;
[documentation de Google sur la suppression/restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects)
pour les affirmations de pause/restauration ; [tarification de ToolJet](https://www.tooljet.com/pricing).

## 1. Vue d'ensemble {#1-overview}

ToolJet s'exécute en tant que charge de travail web unique NestJS + React — l'API backend et le
client compilé sont servis par le même processus (`SERVE_CLIENT = "true"`) sur le port
80. Le déploiement assemble un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods Node.js, 2 vCPU / 4 Gio par défaut, mise à l'échelle horizontale automatique |
| Base de données | Cloud SQL pour PostgreSQL 15 | Requis — **deux** bases de données sur une instance (métadonnées + base de données ToolJet) |
| ToolJet Database | PostgREST (déploiement `additional_services`) | Sert la deuxième base de données (`<service_name>_tjdb`) aux requêtes de l'application ; signée avec `PGRST_JWT_SECRET` |
| Cache et file d'attente | Redis | Activé par défaut ; prend en charge les files d'attente BullMQ de ToolJet ; la VM NFS co-héberge Redis lorsque `redis_host` est vide |
| Secrets | Secret Manager | Généré automatiquement `SECRET_KEY_BASE`, `LOCKBOX_MASTER_KEY`, `PGRST_JWT_SECRET` ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé facultatif + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est fixé par la
  couche d'application partagée ; la sélection de tout autre moteur interrompt le
  démarrage.
- **Deux bases de données sont créées.** Le job `db-init` du premier déploiement crée la base de données
  de métadonnées et la deuxième « ToolJet Database » (`<service_name>_tjdb`), et octroie
  l'attribut **`CREATEROLE`** au rôle d'application partagé.
- **Les migrations de schéma s'exécutent au démarrage.** Le point d'entrée du conteneur exécute
  `npm run db:migrate:prod` (TypeORM) **avant** de lancer le serveur.
- **`SECRET_KEY_BASE`, `LOCKBOX_MASTER_KEY` et `PGRST_JWT_SECRET` sont générés
  automatiquement** et stockés dans Secret Manager. Ces clés ne doivent jamais être pivotées
  après le premier démarrage — faire pivoter `LOCKBOX_MASTER_KEY` corrompt tous les identifiants
  de sources de données stockés, et faire pivoter `SECRET_KEY_BASE` invalide toutes les sessions.
- **L'affinité de session est définie sur `ClientIP` par défaut.** Le constructeur d'applications de ToolJet utilise
  des connexions WebSocket persistantes pour l'édition collaborative ; les requêtes d'un même
  client doivent atteindre le même pod.
- **`PORT` est défini par défaut sur 80 par le point d'entrée.** GKE n'injecte pas `PORT`, donc
  sans cette valeur par défaut, ToolJet écouterait sur le port 3000 tandis que le Service et les sondes ciblent le port 80.
- **Redis est activé par défaut** et, si `redis_host` est vide, l'adresse IP
  de la machine virtuelle du serveur NFS est injectée en tant que `REDIS_HOST` (`enable_nfs = true` provisionne cette machine virtuelle).
- **Une adresse IP externe stable + un hôte HTTPS `nip.io`** sont provisionnés par défaut
  (`reserve_static_ip = true`, `enable_custom_domain = true`).
- **L'administrateur est créé pour vous ; les inscriptions sont fermées.** Sur un nouveau site, le job `tooljet-prepare`
  crée l'administrateur à partir de `admin_email` avec un mot de passe généré, ainsi qu'un premier espace de travail,
  avant que le site ne soit public. Lisez le mot de passe dans le secret nommé dans la sortie
  `admin_password_secret` (`gcloud secrets versions access latest --secret="<admin_password_secret>"`), connectez-vous et
  modifiez-le. `DISABLE_SIGNUPS = "true"` continue de fonctionner. Un site qui compte déjà des utilisateurs n'est pas modifié.

---


**Ses propres bases de données Redis.** Sur le Redis partagé du tenant, ce site utilise son propre bloc de dix bases de données ; la plateforme attribue la première en tant que `RAD_REDIS_DATABASE`. Jusqu'au 2026-12-26, il utilisait la base de données 0, que tous les autres sites de cette application au sein du tenant utilisaient également, de sorte qu'un site pouvait lire le cache d'un autre et récupérer ses jobs en attente. Lors de la première mise à jour suivant cette date, le site bascule vers ses propres bases de données, et le contenu de l'ancienne est abandonné, une seule fois : les utilisateurs peuvent avoir à se reconnecter, et un job qui était en attente à ce moment-là ne s'exécute pas. Si `redis_host` est défini (un serveur Redis qui vous est propre), rien ne change.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail ToolJet {#a-gke-autopilot--the-tooljet-workload}

Les pods ToolJet sont planifiés sur Autopilot, qui facture le CPU et la mémoire que les pods
demandent réellement. L'autoscaling horizontal des pods (Horizontal Pod Autoscaling) dimensionne le déploiement entre le nombre
minimum et maximum de réplicas.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail ToolJet pour afficher
  les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche
  l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Cloud SQL pour PostgreSQL 15 — deux bases de données {#b-cloud-sql-for-postgresql-15--two-databases}

ToolJet stocke toutes les données applicatives — applications, configurations de sources de données, utilisateurs, espaces de travail,
sessions — dans une instance gérée Cloud SQL pour PostgreSQL 15, et utilise une **deuxième
base de données** (`<service_name>_tjdb`) sur la même instance pour la fonctionnalité intégrée ToolJet Database.
Les pods y accèdent de manière privée via le sidecar **Cloud SQL Auth Proxy** sur un
point de terminaison TCP de bouclage (loopback) (`127.0.0.1`) ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, un
job d'initialisation crée les deux bases de données, le rôle partagé `CREATEROLE`, `pgcrypto`
et un schéma `postgrest` appartenant à l'application.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les
  sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant le
mot de passe sont tous affichés dans les [Sorties](#5-outputs). Pour le modèle de connexion,
les sauvegardes automatisées et la rotation des mots de passe, voir [App_GKE](App_GKE.md).

> **`enable_cloudsql_volume` doit rester `true` sur GKE.** Le sidecar Auth Proxy
> fournit le point de terminaison PostgreSQL `127.0.0.1` dont le pod et le job `db-create`
> dépendent ; le désactiver sur GKE bloque `db-create`.

### C. Redis (file d'attente et cache) {#c-redis-queue--cache}

Redis est **activé par défaut** et prend en charge les files d'attente BullMQ de ToolJet (jobs en arrière-plan,
notifications, éditeur collaboratif). Lorsque `redis_host` est laissé vide et
que `enable_nfs = true` est vrai, l'adresse IP privée de la machine virtuelle du serveur NFS est injectée en tant que `REDIS_HOST` ; définissez
`redis_host` explicitement pour pointer vers une instance Memorystore à la place.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  # Confirm the host injected into the running pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep REDIS_HOST
  ```

### D. Secret Manager {#d-secret-manager}

Trois secrets cryptographiques sont générés automatiquement et stockés dans
Secret Manager : `SECRET_KEY_BASE` (signe les sessions), `LOCKBOX_MASTER_KEY` (chiffre tous les
identifiants de source de données stockés) et `PGRST_JWT_SECRET` (signe les JWT
PostgREST internes). Le mot de passe de la base de données est géré
séparément par la fondation.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans les [Sorties](#5-outputs). Voir
[App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI.

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, la charge de travail est exposée via une IP externe Cloud Load Balancing, avec un
hôte HTTPS `nip.io` et un certificat géré par Google. Un domaine personnalisé peut être activé,
et une adresse IP statique est réservée afin que l'adresse persiste après les redéploiements. `TOOLJET_HOST` (qui
pilote les liens générés et les URI de redirection OAuth) utilise par défaut l'URL de service calculée.

- **Console :** Services réseau → Équilibrage de charge ; Réseau VPC → Adresses IP.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### F. Cloud Storage et NFS {#f-cloud-storage--nfs}

ToolJet stocke les applications, les configurations de sources de données et les fichiers téléchargés dans PostgreSQL ; un bucket
Cloud Storage `data` est provisionné par défaut (`storage_buckets`), mais ToolJet lui-même
n'en dépend pas. NFS est activé par défaut uniquement parce que sa machine virtuelle héberge conjointement Redis lorsque
`redis_host` est vide ; les pods ToolJet eux-mêmes sont sans état (stateless).

- **Console :** Cloud Storage → Buckets ; Compute Engine → Instances de VM
  (serveur NFS).
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud compute instances list --project "$PROJECT" --filter="labels.managed-by=services-gcp"
  ```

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

## 3. Comportement de l'application ToolJet {#3-tooljet-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute `db-init.sh` en utilisant
  `postgres:15-alpine`. Il se connecte via le Cloud SQL Auth Proxy et crée de manière idempotente
  la base de données de métadonnées et la ToolJet Database, le rôle partagé `CREATEROLE`,
  accorde `cloudsqlsuperuser`, pré-crée `pgcrypto` et réinitialise le
  schéma `postgrest` comme appartenant à l'application sur les deux bases de données. Sans un schéma
  `postgrest` appartenant à l'application, la migration au démarrage de ToolJet
  échoue avec `permission denied for schema postgrest` (`reconfigurePostgrest`) et le pod entre dans une boucle de plantage (crash-loop). Le job peut
  être relancé en toute sécurité.
- **Les migrations s'exécutent avant le démarrage du serveur.** `cloud-entrypoint.sh` exécute
  `npm run db:migrate:prod` (TypeORM `migration:run`) en premier — le serveur
  `start:prod` de ToolJet est `node dist/src/main` et **ne** migre **pas**. Sans cela, la base de données de métadonnées reste
  vide et chaque action reposant sur la base de données échoue (`relation "user_sessions" does not exist`).
- **`SECRET_KEY_BASE`, `LOCKBOX_MASTER_KEY` et `PGRST_JWT_SECRET` sont immuables
  après le premier démarrage.** Modifier `LOCKBOX_MASTER_KEY` corrompt tous les identifiants de sources de données stockés ;
  modifier `SECRET_KEY_BASE` invalide toutes les sessions. Ne les modifiez que
  durant une fenêtre de maintenance planifiée.
- **Première connexion.** Ouvrez l'URL du service et connectez-vous avec `admin_email` et le mot de passe de la
  sortie `admin_password_secret`. Il n'y a pas d'assistant de configuration à terminer ; invitez d'autres personnes depuis les
  paramètres de l'espace de travail.
- **L'édition collaborative nécessite des sessions persistantes (sticky sessions).** `session_affinity = "ClientIP"`
  maintient la connexion WebSocket d'un client sur un seul pod ; sans cela, la collaboration en
  temps réel dans le constructeur est perturbée.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ont pour valeur par défaut `/` (le client servi est public et non authentifié) ; `/api/health` est également disponible comme chemin de sonde. Prévoyez plusieurs minutes lors du premier démarrage pour l'étape de migration.

**ToolJet Database renvoie l'erreur 409, "The schema must be one of the following: public".** Observé après une mise à jour vers des versions antérieures à 13.3 qui n'ont pas redémarré ToolJet, dès qu'une personne crée une nouvelle table. Les tables et leurs lignes sont toujours présentes. Redémarrez ToolJet une seule fois : `kubectl rollout restart deployment -n NAMESPACE`. Les versions plus récentes conservent les paramètres.

**ToolJet Database répond « Insufficient privilege » (Privilèges insuffisants) dans un site restauré.** Observé lorsque la sauvegarde a été restaurée dans un nouveau site à côté de l'ancien, sur le même serveur de base de données, avec des versions allant jusqu'à la 13.3. Toutes les tables et toutes les lignes sont présentes ; seuls les droits sur celles-ci sont manquants.
Mettez à jour le nouveau site vers une version plus récente : ToolJet les rétablit au démarrage. L'ancien site n'est pas modifié.

**Un site et sa copie restaurée sur un même serveur de base de données partagent un rôle de base de données.** ToolJet dérive le nom du rôle à partir de l'espace de travail (workspace), de sorte que chacun des deux sites peut lire et modifier les tables de l'autre dans ToolJet Database. Ne conservez les deux que tant qu'ils appartiennent aux mêmes personnes.
La suppression de l'ancien site ne supprime pas l'accès du nouveau.
Le job d'installation attribue à un site le rôle de l'espace de travail d'un autre site uniquement tant que `enable_backup_import` est `true`. Rétablissez-le à `false` après
la restauration. Cela sépare les sites, et non les personnes : quiconque peut déployer sur le même serveur de base de données peut également y effectuer une restauration. Lorsque différents
clients partagent un serveur, utilisez PostgreSQL 16 ou une version ultérieure (la valeur par défaut est la 17) : dans les versions antérieures, un utilisateur autorisé à créer des rôles peut également les rejoindre.

**Avant un changement de version de ToolJet**, essayez-le sur une copie du site : ToolJet réécrit sa fonction `postgrest.pre_config` à chaque
démarrage, et PostgreSQL refuse cette opération si la nouvelle version lui attribue un autre type de retour ou d'autres noms d'arguments. ToolJet ne démarre alors pas ;
son journal (log) nomme la fonction.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour ToolJet sont répertoriés ; chaque autre paramètre d'entrée est hérité de [App_GKE](App_GKE.md) avec son comportement et ses valeurs par défaut standards.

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

### Groupe 3 — Identité de l'application et de la base de données {#group-3--application--database-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `tooljet` | Nom de base pour les ressources (et racine de l'espace de noms). Ne pas modifier après le premier apply. |
| `application_display_name` | `ToolJet` | Nom lisible affiché dans la Console. |
| `application_version` | `latest` | Build de ToolJet à exécuter. Le module a été conçu pour l'image que tooljet/tooljet-ce appelle `latest` (un build de février 2025) ; aucun tag numéroté ne désigne ce build. `latest` désigne ce build testé, figé par son condensé (digest), afin qu'un site ne change pas de lui-même. Pour passer à un autre build ou à une autre version, effectuez une sauvegarde, définissez son tag exact et faites un apply. |
| `application_database_name` | `tooljet` | Nom de la base de données de métadonnées. Immuable après le premier apply. |
| `application_database_user` | `tooljet` | Utilisateur de la base de données de l'application (partagé par les deux bases de données). |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_resources` | `{ cpu_limit = "2000m", memory_limit = "4Gi" }` | Limites et requêtes CPU/mémoire par réplica (pod). |
| `min_instance_count` | `1` | Réplicas minimum ; GKE nécessite ≥ 1. |
| `max_instance_count` | `5` | Nombre maximal de réplicas. **À n'augmenter que lorsque Redis est activé** (il l'est par défaut). |
| `enable_vertical_pod_autoscaling` | `false` | VPA pour l'ajustement automatique des requêtes. |
| `timeout_seconds` | `300` | Durée maximale de la requête (0–3600 secondes). |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy — requis sur GKE. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image ToolJet dans Artifact Registry. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets. Ne pas définir `SECRET_KEY_BASE`, `LOCKBOX_MASTER_KEY`, `PGRST_JWT_SECRET` ou `PG_*` ici. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Comment le service Kubernetes est exposé. |
| `workload_type` | `null` (auto) | `Deployment` ou `StatefulSet` ; prend la valeur `Deployment` lorsqu'il n'est pas défini. |
| `session_affinity` | `ClientIP` | Routage persistant (sticky sessions) requis pour l'éditeur multijoueur WebSocket. |
| `network_tags` | `["nfsserver"]` | Tags réseau des nœuds/pods ; `nfsserver` est requis lorsque `enable_nfs = true`. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `termination_grace_period_seconds` | `60` | Secondes à attendre après SIGTERM avant SIGKILL. |
| `enable_network_segmentation` | `false` | Créer des ressources Kubernetes NetworkPolicy. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` (off) | Activer les modèles de PVC. Non recommandé — ToolJet stocke tout son état dans PostgreSQL. |
| `stateful_pvc_size` | `10Gi` | Taille de stockage du PVC par pod. |
| `stateful_pvc_mount_path` | `/data` | Chemin de montage du conteneur pour le PVC. |
| `stateful_pvc_storage_class` | `standard-rwo` | Kubernetes StorageClass pour les PVC. |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité pendant les mises à niveau de nœuds. |
| `pdb_min_available` | `1` | Nombre minimal de pods disponibles pendant les perturbations volontaires. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/`, délai initial de 60s | Sonde de démarrage avec une large tolérance (30 × 15s) pour les migrations du premier démarrage. |
| `liveness_probe` | HTTP `/`, délai initial de 60s | Sonde de vivacité. |
| `startup_probe_config` / `health_check_config` | enabled, HTTP `/` | Sondes d'infrastructure au niveau d'App_GKE. |
| `uptime_check_config` | désactivé | Test de disponibilité Cloud Monitoring facultatif. |
| `alert_policies` | `[]` | Politiques d'alerte métrique facultatives. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré. |
| `cron_jobs` | `[]` | CronJobs Kubernetes planifiés. |
| `additional_services` | `[]` | Services d'assistance supplémentaires, ajoutés au service PostgREST propre au module. |

### Groupe 12 — CI/CD et intégration GitHub {#group-12--cicd--github-integration}

Intégration standard App_GKE Cloud Build / Cloud Deploy — voir [App_GKE](App_GKE.md).
Entrées clés : `enable_cicd_trigger`, `github_repository_url`, `github_token`,
`enable_cloud_deploy`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Activé par défaut ; sa VM co-héberge Redis lorsque `redis_host` est vide. |
| `nfs_mount_path` | `/opt/tooljet/storage` | Chemin de montage à l'intérieur du conteneur. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer les buckets GCS configurés. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Buckets à provisionner — la valeur par défaut crée un bucket `data` (l'état propre de ToolJet réside dans PostgreSQL). |
| `gcs_volumes` | `[]` | Montages de volume GCS Fuse via le pilote CSI. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 15 — Cache et file d'attente Redis {#group-15--redis-cache--queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Prend en charge les files d'attente BullMQ de ToolJet. Transmis sans modification. |
| `redis_host` | `""` | Laisser vide pour utiliser l'IP du serveur NFS (nécessite `enable_nfs = true`), ou définir un point de terminaison Memorystore. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Group 16/17 — Database Backend {#group-1617--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` | `false` | Rotation du mot de passe de la base de données sans interruption de service. |
| `rotation_propagation_delay_sec` | `90` | Secondes à attendre après la rotation avant de redémarrer les pods. |

### Group 17/6 — Backup & Maintenance {#group-176--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter à 30–90 pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

> **La sauvegarde et ToolJet Database.** La sauvegarde contient également ToolJet Database, les tables créées par les utilisateurs dans ToolJet
> (une seconde base de données du site). Chaque espace de travail (workspace) ouvre ses tables avec son propre rôle de base de données, qu'aucune sauvegarde
> ne peut contenir : un site restauré recrée les rôles manquants lors de son démarrage. Les sauvegardes effectuées avant cette modification ne contiennent pas ces tables.

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `LOCKBOX_MASTER_KEY` : les identifiants des sources de données enregistrées dans ToolJet. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde consigne son empreinte, et une restauration sur un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la valeur là où vous gardez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site sur lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { LOCKBOX_MASTER_KEY = "..." }`. Une clé n'est générée que lors de la création du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_GKE, "Clés après une restauration".

### Groupe 18 — Scripts SQL personnalisés {#group-18--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécuter du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_GKE](App_GKE.md).

### Group 10/19 — Custom Domain, Static IP & Networking {#group-1019--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionne un Ingress + un certificat géré (utilise par défaut un hôte `nip.io`). |
| `application_domains` | `[]` | Noms d'hôtes supplémentaires à desservir. |
| `reserve_static_ip` | `true` | IP externe stable sur les redéploiements. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger la connexion Google devant ToolJet. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque IAP est activé (sensible). |

> Une personne autorisée à accéder à une application protégée par IAP réussit également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Group 13/21 — Cloud Armor {#group-1321--cloud-armor}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attacher une politique Cloud Armor (WAF) au backend Ingress. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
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
| `service_url` | URL pour accéder à ToolJet. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de métadonnées. |
| `database_user` | Utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via le proxy d'authentification) / port. |
| `storage_buckets` | Buckets Cloud Storage créés (le bucket `data` par défaut). |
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
| `admin_password_secret` | Secret Secret Manager avec le mot de passe généré du premier administrateur (admin_email) |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration par l'intermédiaire du moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et leurs combinaisons* lors du plan — réplica de lecture sans son primaire, IAP sans identités autorisées, runtime `gen1` avec montages NFS/GCS, `database_type` ne correspondant pas à une extension activée, ou `redis_port`/`backup_retention_days` hors limites. Une configuration invalide provoque l'échec du **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `LOCKBOX_MASTER_KEY` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | Le faire pivoter corrompt définitivement les identifiants de toutes les sources de données stockées — ils ne peuvent plus être déchiffrés. |
| `SECRET_KEY_BASE` (auto-généré) | Ne faire pivoter que pendant une fenêtre de maintenance | Critique | Le faire pivoter invalide toutes les sessions actives, forçant une reconnexion immédiate pour tout le monde. |
| `PGRST_JWT_SECRET` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | Le faire pivoter perturbe la couche de requêtes de ToolJet Database jusqu'au redémarrage de chaque réplica (pod). |
| `application_database_name` / `application_database_user` | Définir une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et détruit toutes les données. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy est requis pour la connectivité PostgreSQL sur GKE ; sa désactivation bloque `db-create`. |
| Rôle d'application `CREATEROLE` (défini par `db-init`) | Laisser tel quel | Élevé | Sans cela, la création d'espace de travail ToolJet échoue `permission denied to create role`. |
| Schéma `postgrest` géré par l'application (défini par `db-init`) | Laisser tel que provisionné | Élevé | Un schéma géré par `postgres` entraîne l'échec de `reconfigurePostgrest` et place le réplica (pod) dans une boucle de plantage (crash-loop). |
| `PORT` (valeur par défaut du point d'entrée : 80) | Laisser tel que provisionné | Élevé | Si le réplica (pod) écoute sur le port 3000 alors que le Service cible le port 80, il n'atteint jamais l'état Ready. |
| `session_affinity` | `ClientIP` | Élevé | Sans persistance des connexions, les reconnexions WebSocket sont acheminées vers d'autres réplicas (pods), perturbant l'édition multijoueur. |
| `min_instance_count` | `1` | Élevé | GKE exige un minimum ≥ 1 ; la règle de validation rejette les valeurs non valides. |
| `memory_limit` | `4Gi` | Élevé | Le serveur ToolJet et son worker peuvent subir une erreur OOM en deçà d'environ 2 GiB sous charge (PostgREST s'exécute en tant que Deployment distinct). |
| `enable_redis` | `true` | Moyen | Avec Redis désactivé, BullMQ se replie et les fonctionnalités en arrière-plan se dégradent. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont des octets et bloquent toute planification de pod dans l'espace de noms. |
| `DISABLE_SIGNUPS` (auto-injecté `"true"`) | Maintenir activé après le premier administrateur | Élevé | L'ouverture de l'inscription permet à toute personne ayant l'URL de créer un compte. |
| `enable_pod_disruption_budget` | `true` | Moyen | La désactivation permet à GKE d'expulser tous les pods simultanément pendant la maintenance. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique (autoscaling), Ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à ToolJet partagée avec la variante Cloud Run est décrite dans **[ToolJet_Common](ToolJet_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : ToolJet sur GKE Autopilot](../labs/ToolJet_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [ToolJet sur Google Cloud Run](ToolJet_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [ToolJet Common — Configuration d'application partagée](ToolJet_Common.md) — la configuration partagée par les deux cibles de déploiement.
