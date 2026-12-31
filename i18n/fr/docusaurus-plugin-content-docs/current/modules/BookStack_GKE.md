---
title: "BookStack sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de BookStack sur GKE Autopilot avec le module RAD — variables, architecture, réseau et exploitation."
---

<!-- translated-from: docs/modules/BookStack_GKE.md @ 3ab7d334 sha256:8285765b19c0 -->

# BookStack sur GKE Autopilot {#bookstack-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/BookStack_GKE.png" alt="BookStack sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

BookStack est une plateforme de wiki et de documentation gratuite, open source et sous licence MIT,
basée sur Laravel (PHP). Elle organise le contenu sous forme de Étagères → Livres → Chapitres → Pages,
avec un éditeur WYSIWYG et Markdown, une recherche textuelle complète, des révisions de pages et des
permissions granulaires. Ce module déploie BookStack sur **GKE Autopilot**, par-dessus
le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google
Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par BookStack et sur la manière de les explorer
et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes
communs à toutes les applications GKE — Workload Identity, Ingress, mise à l'échelle automatique,
CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie
du déploiement — reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte BookStack sur RAD, et comment cela se compare {#what-bookstack-costs-on-rad-and-how-that-compares}

**Le module GKE Autopilot de BookStack sur RAD coûte environ 110 $ US par mois
dans votre propre projet Google Cloud, sans frais de licence supplémentaires**
— BookStack est open source. Dans un projet géré par RAD pour vous, le même
déploiement est facturé à **129 crédits par jour** (environ 3 870 par mois,
environ 387 $ US au prix de la recharge). Ou consultez le
[guide Cloud Run](BookStack_CloudRun.md) pour l'option à moindre coût. Si vous
n'avez besoin de BookStack qu'occasionnellement — pour des études, une démo, un
projet de courte durée — un projet géré par RAD peut être supprimé et restauré
dans les 30 jours sans frais supplémentaires, de sorte que ce chiffre mensuel
devient quelques dollars. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

BookStack est open source, il n'y a donc pas de frais de licence. Vous payez
pour trois choses :

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11 $ US au prix de la recharge) | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites, puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **110 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **129 crédits par jour**, environ 3 870 par mois (environ 387 $ US au prix de la recharge ; estimé à partir des prix catalogue de Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD inclut les
frais de gestion du cluster GKE (environ 73 $ US par mois) et la fondation
partagée du projet. Dans votre propre projet, le niveau gratuit de Google couvre
les frais de gestion d'un cluster par compte de facturation, ce que le chiffre
du projet propre suppose. Il est estimé à partir des prix catalogue de Google,
car il n'y a pas encore suffisamment d'historique GKE géré par RAD pour le
mesurer, de sorte que la confirmation de déploiement ne le cite pas. Une
deuxième application GKE dans le même projet géré par RAD partage le cluster et
n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que
soit le montant des frais : une fois par compte, pour un module que vous
déployez et payez vous-même (dans une solution, les frais d'une application : la
première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge unique, et moins pour un plan
mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers
et le réseau sont partagés par toutes les applications du projet, de sorte
qu'une deuxième application n'ajoute pas de deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix
catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 2 Gio | 39,68 $ US |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total (hors frais de cluster GKE partagé)** | **environ 110 $ US** |

Les prix des pods Cloud SQL et Cloud Run/GKE sont les mêmes en africa-south1
(Johannesburg) ; la petite VM coûte environ 10 % de plus là-bas.

- **GKE Autopilot ne se met pas à l'échelle à zéro.** Au moins un pod est
  toujours en cours d'exécution, de sorte que le coût ci-dessus s'applique que
  quelqu'un utilise ou non l'application ; des pods supplémentaires ne sont
  ajoutés qu'en cas de charge.

### Comment cela se compare, pour le wiki d'une petite équipe {#how-it-compares-for-a-small-teams-wiki}

Le propre projet de BookStack ne vend pas d'hébergement ; une poignée de
fournisseurs tiers listent l'hébergement BookStack sur la page des sponsors de
bookstackapp.com, mais RAD n'a pas obtenu de prix actuel de leur part, donc
aucun n'est cité ici. La comparaison qui peut être vérifiée est un serveur nu :

- Un Hetzner CPX22 ou une droplet DigitalOcean (2 vCPU/4 Go, environ 24 $/mois)
  ou un GCP e2-standard-2 (2 vCPU/8 Go, environ 49 $/mois) exécuterait BookStack
  et sa base de données MySQL.
- Sur un VPS nu, vous exécutez MySQL, les sauvegardes, les correctifs de sécurité
  et les mises à niveau vous-même. Le module de RAD vous offre Cloud SQL géré,
  Secret Manager et Cloud Monitoring pour les frais de module plus l'utilisation
  de Google Cloud ci-dessus.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si BookStack s'exécute dans **un projet géré pour vous par RAD**, la suppression de l'ensemble du projet — plutôt que celle de ce seul module — dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google le conserve de manière récupérable pendant 30 jours et, comme la facture a déjà été dissociée, aucun frais n'est engendré pendant cette attente. Contrairement à la suppression d'un module unique, cela ne supprime pas un par un Cloud SQL, une machine virtuelle ou la ressource de calcul : l'ensemble du projet s'arrête tout simplement.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions d'utilisation de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera utilisable après sa restauration ; par conséquent, on ne peut pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de procéder à la suppression, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **La restauration est une vérification, pas un re-build.** Dans les 30 jours, le propriétaire du projet peut demander à Google de réactiver le projet et de rattaché son compte de facturation, puis d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cet Update retrouve les mêmes ressources déjà en place, et un Update ne facture plus jamais les frais de module. Les mises à jour (Updates) sont comprises dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet pour lequel RAD gère uniquement la facturation), le restaurer vous-même dans un délai de 30 jours (passé ce délai, Google le supprime définitivement) et respecter à nouveau le seuil d'admission du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études ou des démonstrations). Selon Google, la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Une réelle lacune : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket situé à l'intérieur du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression douce Cloud Storage, telle que configurée par le module) ; ne comptez donc pas dessus une fois le projet supprimé — même si le projet lui-même reste récupérable pendant 30 jours. Copiez une sauvegarde en dehors (vers Google Drive ou un bucket situé hors du projet) avant la suppression s'il s'y trouve des éléments précieux à conserver ; pour une installation par défaut sans rien d'irremplaçable, cela n'a aucune importance.

Source : [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects).

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que la fenêtre de restauration de 30 jours
ci-dessus est passée, la façon d'arrêter de payer est de supprimer le
déploiement et de le redéployer lorsque vous en avez besoin.

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds
  sont inclus) : 110 crédits (11,00 $ US) au prix de la recharge. La suppression
  ne permet d'économiser de l'argent que si BookStack reste inutilisé pendant
  environ **2 jours ou plus** — dans votre propre projet, cela représente
  environ 3,67 $ US par jour, et dans un projet géré par RAD, c'est 129 crédits
  par jour.
- La majeure partie du coût d'exécution ici est généralement la base de données
  et/ou la VM ou le cluster de fichiers/cache partagé. Ils ne s'arrêtent que
  lorsque rien d'autre dans le projet ne les utilise, de sorte que la
  suppression de BookStack alors qu'une autre application partage le projet
  n'économise que la partie calcul de BookStack.
- **Conservez d'abord les données.** Les sauvegardes nocturnes vont dans un
  bucket à l'intérieur du déploiement et sont supprimées avec celui-ci, alors
  copiez la dernière sauvegarde avant de la supprimer si vous voulez la
  conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour
  une classe. Chaque participant obtient l'application dans son propre projet
  Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation
  définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit
  chaque participant paie la sienne. Tout est supprimé à la fin de la session et
  les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute
  l'application pour un client à partir d'un portefeuille cloisonné qu'il
  finance, et règle directement avec le client. Si le portefeuille est faible,
  la facturation est interrompue et les données sont conservées, de sorte que
  personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le
  projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF,
NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud
Billing Catalog ; frais RAD et estimation des crédits quotidiens de
[radmodules.dev/pricing](https://radmodules.dev/pricing) ;
[Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects)
pour la fenêtre de pause/restauration et la mise en garde concernant le bucket
de sauvegarde ; les prix changent, vérifiez chaque source avant de vous fier à
un chiffre.

## 1. Vue d'ensemble {#1-overview}

BookStack s'exécute en tant que charge de travail web PHP sur GKE Autopilot. Le déploiement connecte
un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods PHP (LinuxServer), 1 vCPU / 2 GiB par défaut, réplica unique (avec support NFS) |
| Base de données | Cloud SQL pour MySQL 8.0 | Obligatoire — BookStack ne prend pas en charge PostgreSQL ou d'autres moteurs |
| Stockage d'objets | Cloud Storage | Un bucket `data` dédié (`gcs-bookstack<tenant>-data`) provisionné automatiquement |
| Fichiers persistants | Filestore / NFS | Images et pièces jointes importées persistées sur `/config/www` |
| Cache & sessions | Redis (optionnel) | Désactivé par défaut ; BookStack utilise le gestionnaire local de cache et de sessions |
| Secrets | Secret Manager | Clé Laravel `APP_KEY` générée automatiquement ; mot de passe de base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé + certificat géré + IP statique par défaut |

**Valeurs par défaut judicieuses à connaître dès le départ :**

- **MySQL 8.0 est obligatoire.** Le moteur de base de données est figé par la couche applicative partagée
  (`database_type = "MYSQL_8_0"`) ; PostgreSQL n'est pas pris en charge et la sélection
  d'un autre moteur provoque un échec au démarrage.
- **L'image pré-assemblée `linuxserver/bookstack` est utilisée directement.** Il n'y a pas de
  Cloud Build personnalisé ; l'image officielle LinuxServer.io est mise en miroir dans Artifact Registry
  (`enable_image_mirroring = true`) et déployée telle quelle.
- **Le conteneur écoute sur le port 80** (`container_port = 80`, `container_protocol = "http1"`).
- **La persistance NFS des imports est active par défaut.** `enable_nfs = true` monte le NFS sur
  `/config/www` afin que les images et pièces jointes importées survivent aux redémarrages,
  redéploiements et replanifications de pods. Comme BookStack utilise le NFS, le Deployment utilise la
  stratégie de mise à jour `Recreate` (un seul pod face au volume partagé).
- **Un réplica unique est maintenu** (`min_instance_count = 1`, `max_instance_count = 1` ;
  GKE ne dispose pas de la mise à l'échelle à zéro). Ne procédez pas à une mise à l'échelle au-delà d'un pod sans coordination externe des sessions/du cache — plusieurs pods sur le même volume NFS et la même base de données entraînent des interblocages.
- **`APP_KEY` est immuable après le premier démarrage.** La clé d'application Laravel est générée une seule fois
  et stockée dans Secret Manager ; sa rotation rend toutes les valeurs chiffrées de la base de données illisibles.
- **L'image exécute `php artisan migrate --force` automatiquement au démarrage**, de sorte que
  le schéma est créé au premier démarrage après que `db-init` a provisionné la base de données et l'utilisateur —
  il n'y a pas de job de migration séparé.
- **Premier administrateur.** L'administrateur est `admin@admin.com`. Chaque déploiement remplace le mot de passe connu
  publiquement `password` par un mot de passe généré, conservé dans le secret désigné par la sortie
  `admin_password_secret`. Un mot de passe que vous avez choisi vous-même n'est jamais modifié.
- **GKE se connecte à Cloud SQL via le sidecar Auth Proxy** sur `127.0.0.1:3306`
  (`enable_cloudsql_volume = true`), et la configuration de GKE surcharge `DB_HOST = "127.0.0.1"`.
- **Un domaine personnalisé, un certificat géré et une IP statique réservée sont activés par
  défaut** (`enable_custom_domain = true`, `reserve_static_ip = true`), avec
  `session_affinity = "ClientIP"` pour la persistance des sessions de l'interface utilisateur.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les
autres identifiants sont signalés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail BookStack {#a-gke-autopilot--the-bookstack-workload}

Les pods BookStack sont planifiés sur Autopilot, qui facture le CPU/la mémoire
réellement demandés par les pods. Étant donné que l'application est sauvegardée
par NFS, la charge de travail s'exécute en tant que déploiement à réplica unique
utilisant la stratégie `Recreate`.

- **Console :** Kubernetes Engine → Charges de travail → sélectionnez la charge
  de travail BookStack pour voir les pods, les révisions et les événements.
  Kubernetes Engine → Services et Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe deploy/<service-name> -n "$NAMESPACE"    # strategy, events
  ```

Voir [App_GKE](App_GKE.md) pour la gestion d'Autopilot, de la mise à l'échelle
et du type de charge de travail (Déploiement vs StatefulSet).

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

BookStack stocke toutes les données de l'application (livres, pages, utilisateurs, révisions, autorisations)
dans une instance Cloud SQL pour MySQL 8.0 gérée. Les pods y accèdent de manière privée via
le sidecar **Cloud SQL Auth Proxy** sur `127.0.0.1:3306` (`enable_cloudsql_volume = true`) ;
aucune IP publique n'est exposée. Lors du premier déploiement, un job d'initialisation crée
la base de données et l'utilisateur de l'application.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et
  les métriques.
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

### C. Cloud Storage {#c-cloud-storage}

Un bucket **Cloud Storage** dédié (`storage_buckets` par défaut : `name_suffix = "data"`,
résultant en `gcs-bookstack<tenant>-data`) est provisionné automatiquement. Le compte de
service de la charge de travail se voit accorder l'accès. Des buckets
supplémentaires peuvent être déclarés via `storage_buckets`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<uploads-bucket>/        # bucket name is in the Outputs
  ```

Voir [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### D. Redis (cache et sessions facultatifs) {#d-redis-optional-cache--sessions}

Redis est **désactivé par défaut** (`enable_redis = false`) ; BookStack utilise ses pilotes de cache et de session locaux. Lorsque `enable_redis = true` est défini, la couche partagée injecte `REDIS_HOST` et `REDIS_PORT`. Lorsque `redis_host` est laissé vide et que `enable_nfs` est vrai (true), l'IP du Redis co-hébergé de la VM du serveur NFS est utilisée.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  # Confirm the DB wiring injected into the running pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -E 'DB_|REDIS_'
  ```

### E. Secret Manager {#e-secret-manager}

Un secret cryptographique est généré automatiquement et stocké dans Secret
Manager : la **clé d'application Laravel `APP_KEY`** (`base64:<44-char base64>`), utilisée
pour chiffrer toutes les données d'application que BookStack stocke chiffrées.
Le mot de passe de la base de données est géré séparément par la fondation.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans les
[Sorties](#5-outputs). Voir [App_GKE](App_GKE.md) pour l'intégration et la
rotation de Secret Store CSI.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une IP Cloud Load Balancing externe avec un domaine personnalisé et un certificat géré par Google (`enable_custom_domain = true`), et une adresse IP statique est réservée (`reserve_static_ip = true`) afin que l'adresse persiste lors des redéploiements.

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour plus de détails sur les domaines personnalisés, Cloud CDN et les adresses IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les flux stdout/stderr des pods vers Cloud Logging ; les métriques GKE et Cloud
SQL vers Cloud Monitoring. Des tests de disponibilité et des politiques
d'alerte facultatifs sont disponibles.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de
  bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application BookStack {#3-bookstack-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute `db-init.sh` à l'aide de `mysql:8.0-debian`. Il détecte le socket Cloud SQL ou le point de terminaison TCP, attend que MySQL soit joignable, crée la base de données et l'utilisateur de l'application, accorde les privilèges, vérifie que l'utilisateur de l'app peut se connecter, et arrête proprement le sidecar Cloud SQL Auth Proxy. Le job est idempotent et peut être relancé en toute sécurité (`max_retries = 3`).
- **Migration automatique du schéma au démarrage.** L'image LinuxServer de BookStack exécute `php artisan migrate --force` automatiquement à chaque démarrage de conteneur, de sorte que le schéma est créé au premier démarrage et mis à niveau lors des démarrages ultérieurs — il n'y a **pas de job de migration séparé**.
- **`APP_KEY` est immuable après le premier démarrage.** La clé de l'application Laravel est générée une seule fois et écrite dans Secret Manager. La faire pivoter rend toutes les valeurs chiffrées de la base de données (secrets de double authentification, certains paramètres) définitivement indéchiffrables. Ne procédez à une rotation qu'au cours d'une fenêtre de maintenance planifiée avec un plan de rechiffrement.
- **Administrateur au premier lancement.** Connectez-vous en tant que `admin@admin.com` avec le mot de passe provenant du secret nommé par la sortie `admin_password_secret`, puis remplacez l'adresse e-mail par la vôtre.
- **Les fichiers importés résident sur NFS.** Les images, pièces jointes et autres fichiers importés sont stockés sur le système de fichiers sous `/config/www`, qui utilise par défaut un stockage NFS. Le déploiement (Deployment) utilise par conséquent la stratégie `Recreate` afin qu'un seul pod n'écrive jamais simultanément sur le volume partagé — ne pas mettre à l'échelle sur plusieurs réplicas (replicas) sans coordination externe.
- **Chemin de santé.** La sonde de vivacité cible par défaut `/status` — le point de terminaison de santé JSON non authentifié de BookStack qui indique l'état de l'application, de la base de données, du cache et de la session. La sonde de démarrage est un test TCP. Prévoyez une large fenêtre pour le premier démarrage (délai initial de 300 secondes) pour les migrations automatiques.
- **Inspecter l'exécution du job :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<job-name>
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la
plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour
BookStack sont listés ; toutes les autres entrées sont héritées de
[App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut
standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(obligatoire)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails auxquels sont accordés l'accès au projet et les alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources pour le suivi des coûts/propriété. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `bookstack` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `BookStack` | Nom lisible par l'homme affiché dans la console. |
| `application_description` | `BookStack wiki on GKE Autopilot` | Description de la charge de travail. |
| `application_version` | `latest` | Tag d'image `linuxserver/bookstack` ; épingler (par exemple `version-v24.10`) en production. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` sur true pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `prebuilt` | Déploie l'image LinuxServer mise en miroir directement — sans build personnalisé. |
| `container_image` | `""` | Remplace la référence de l'image ; laissez vide pour utiliser la valeur par défaut mise en miroir. |
| `enable_image_mirroring` | `true` | Met en miroir l'image LinuxServer dans Artifact Registry avant le déploiement. |
| `min_instance_count` | `1` | Réplicas minimum ; maintenir à 1 (un seul pod adossé à NFS). |
| `max_instance_count` | `1` | Réplicas maximum. Ne pas augmenter sans coordination externe de session/cache. |
| `container_port` | `80` | BookStack écoute sur le port 80. |
| `container_protocol` | `http1` | HTTP/1.1. |
| `cpu_limit` | `1000m` | CPU par pod ; 1 vCPU par défaut. |
| `memory_limit` | `2Gi` | Mémoire par pod. |
| `timeout_seconds` | `300` | Durée maximale des requêtes (0 à 3 600 secondes). |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy (`127.0.0.1:3306`) ; requis sur GKE. |

> **Les limites PHP sont définies ici.** `php_memory_limit`, `upload_max_filesize` et `post_max_size` sont écrits dans
> `/config/php/php-local.ini` à chaque démarrage. Les limites que vous avez écrites manuellement dans ce fichier sont remplacées : saisissez-les plutôt dans ces paramètres.

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires (par exemple `APP_URL`, configuration de messagerie). Ne pas définir `APP_KEY` ou `DB_*` ici. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Comment le service Kubernetes est exposé. |
| `workload_type` | `null` | Résout en `Deployment` (par défaut) sauf si un StatefulSet est demandé. |
| `session_affinity` | `ClientIP` | Le routage persistant maintient la session d'interface utilisateur d'un client sur un seul pod. |
| `enable_network_segmentation` | `false` | Créer des ressources Kubernetes NetworkPolicy. |
| `termination_grace_period_seconds` | `30` | Secondes à attendre après SIGTERM avant SIGKILL. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Laisser désactivé — BookStack utilise NFS, pas des PVC par pod. |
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
| `startup_probe` | TCP, chemin `/status`, 30s | Sonde de démarrage (vérification d'écoute de port). |
| `liveness_probe` | HTTP `/status`, délai de 300s | Sonde de vivacité contre le point de terminaison de santé non authentifié de BookStack. |
| `startup_probe_config` / `health_check_config` | Sondes de niveau App_GKE | Sondes de niveau infrastructure. |
| `uptime_check_config` | désactivé | Test de disponibilité Cloud Monitoring facultatif. |
| `alert_policies` | `[]` | Politiques d'alerte métrique facultatives. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré. |
| `cron_jobs` | `[]` | CronJobs Kubernetes planifiés. |
| `additional_services` | `[]` | Services sidecar ou auxiliaires déployés avec BookStack. |

### Groupe 12 — CI/CD et Binary Authorization {#group-12--cicd--binary-authorization}

Intégration Cloud Build / Cloud Deploy standard pour App_GKE — voir [App_GKE](App_GKE.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses buckets et ses fichiers, et démarre vide : le contenu actuel du site reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Persister les images et pièces jointes importées sur NFS. La désactivation entraîne la perte des imports lors d'un nouveau déploiement. |
| `nfs_mount_path` | `/config/www` | Chemin de montage où BookStack stocke les imports. |
| `nfs_volume_name` | `nfs-data-volume` | Nom du volume Kubernetes pour le montage NFS. |
| `nfs_instance_name` / `nfs_instance_base_name` | `""` / `app-nfs` | Découverte / nommage du serveur NFS. Parmi ceux-ci, `nfs_instance_base_name` n'a aucun effet et n'est pas affiché dans le formulaire. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer le bucket `data` par défaut et tous ceux de `storage_buckets`. |
| `storage_buckets` | `[{ name_suffix="data" }]` | Buckets GCS à provisionner. |
| `gcs_volumes` | `[]` | Montages de volume GCS Fuse via le pilote CSI. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `max_images_to_retain` | `7` | Nombre maximal d'images récentes d'Artifact Registry à conserver. |
| `delete_untagged_images` | `true` | Supprimer automatiquement les images non taguées. |
| `image_retention_days` | `30` | Jours après lesquels les images sont éligibles à la suppression. |

### Groupe 15 — Cache et sessions Redis {#group-15--redis-cache--sessions}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Injecter `REDIS_HOST`/`REDIS_PORT` afin que BookStack puisse utiliser Redis pour le cache/les sessions. |
| `redis_host` | `""` | Point de terminaison Redis. Laisser vide pour utiliser l'IP du serveur NFS (nécessite `enable_nfs = true`). |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | Fixe — BookStack nécessite MySQL 8.0. |
| `application_database_name` | `bookstack` | Nom de la base de données MySQL (préfixé par le locataire). Immuable après le premier déploiement. |
| `application_database_user` | `bookstack` | Utilisateur de la base de données de l'application (préfixé par le locataire). Immuable après le premier déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré. |
| `enable_auto_password_rotation` | `false` | Rotation du mot de passe de la base de données sans interruption de service. |
| `rotation_propagation_delay_sec` | `90` | Secondes à attendre après la rotation avant de redémarrer les pods en continu. |

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmentez à 30–90 pour la production ou la conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restauration à partir d'une sauvegarde lors du déploiement. **Ne restaure que dans une base de données vide**, effectuez donc la restauration sur un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les logs du job indique l'autorisation unique qui remplace intentionnellement les données. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site sur lequel vous restaurez : les clés du site qui a généré la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie des données de cette application est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` l'indique) — `APP_KEY` : les secrets de double authentification (2FA) des utilisateurs et les autres valeurs chiffrées par BookStack. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde enregistre son empreinte, et une restauration sur un site doté d'une autre clé s'arrête avant toute modification en indiquant la marche à suivre. Conservez la valeur là où vous stockez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site sur lequel vous effectuez la restauration lors de son premier déploiement : `restore_data_keys = { APP_KEY = "..." }`. Une clé n'est prise en compte que lors de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_GKE, section « Clés après une restauration ».

### Groupe 18 — Scripts SQL personnalisés {#group-18--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécuter du SQL à partir d'un bucket GCS après le
provisionnement. Voir [App_GKE](App_GKE.md).

### Groupe 19 — Domaine personnalisé, adresse IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionne un Ingress pour les noms d'hôtes personnalisés et un certificat géré. |
| `application_domains` | `[]` | Noms d'hôtes à desservir. |
| `reserve_static_ip` | `true` | IP externe stable entre les redéploiements. |
| `network_tags` | `["nfsserver"]` | Tags réseau des nœuds/pods ; `nfsserver` est requis lorsque `enable_nfs = true`. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

> **Warning:** L'activation d'IAP nécessite une authentification d'identité Google pour **toutes**
> les requêtes entrantes, bloquant les lecteurs anonymes du wiki. N'activez IAP que lorsque
> la documentation ne doit pas être accessible publiquement.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger une connexion Google en amont de BookStack. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Personnes autorisées à accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque IAP est activé (sensible). |

> Une personne autorisée à accéder à une application protégée par IAP passe également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cloud Armor {#group-21--cloud-armor}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attacher une politique Cloud Armor (WAF) au backend Ingress. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
| `cloud_armor_policy_name` | `default-waf-policy` | Nom de la politique. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend Ingress GKE. |

### Groupe 22 — Contrôles de service VPC et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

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
| `service_cluster_ip` | ClusterIP au sein du cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques à chaque environnement (stage). |
| `service_external_ip` | IP externe du LoadBalancer (quand une IP statique est réservée). |
| `service_url` | URL pour accéder à BookStack. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de la surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration et (optionnel) d'import. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails du CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails CI/CD GitHub. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de admin@admin.com. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan (plan) : réplica de lecture sans instance principale, IAP sans identités autorisées, runtime `gen1` avec des montages NFS/GCS, `database_type` non compatible avec le moteur requis par BookStack, `redis_port`/`backup_retention_days` hors limites. Une configuration invalide provoque l'échec du **plan** avec une erreur claire et explicite avant la création de la moindre ressource. La plupart des erreurs ci-dessous sont donc détectées en amont plutôt qu'au moment de l'apply ou à l'exécution.

| Paramètre | Valeur par défaut judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `APP_KEY` (généré automatiquement) | Ne jamais pivoter après le premier démarrage | Critique | Une rotation rend toutes les valeurs chiffrées de la base de données (secrets d'authentification à deux facteurs, certains paramètres) définitivement illisibles. |
| `application_database_name` / `application_database_user` | Définir une seule fois | Critique | Immuable après le premier déploiement ; renommer recrée la base de données / l'utilisateur et détruit toutes les données. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | Activer cette option sans `backup_file` valide fait échouer le job d'import. **Restauration uniquement dans une base de données vide**, effectuez donc la restauration sur un nouveau site. Sur un site contenant déjà des données, l'import s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les journaux du job indique l'autorisation ponctuelle permettant de remplacer les données intentionnellement. |
| `database_type` | `MYSQL_8_0` | Critique | BookStack nécessite MySQL ; tout autre moteur empêche le démarrage. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Des nombres entiers bruts sont interprétés comme des octets et bloquent la planification de tous les pods dans l'espace de noms. |
| `APP_URL` | Laisser le module gérer (résolu vers l'URL du répartiteur de charge au déploiement) ; surcharger via `environment_variables` uniquement pour un domaine personnalisé | Élevé | Une mauvaise URL de base perturbe le chargement des ressources, les liens et les redirections de connexion — BookStack s'affiche sans style. |
| `enable_nfs` | `true` | Élevé | La désactivation entraîne la perte de toutes les images et pièces jointes téléchargées lors d'un redéploiement ou d'un replanification de pod. |
| `memory_limit` | `2Gi` | Élevé | Des valeurs plus faibles risquent de provoquer des arrêts dus à un dépassement de mémoire (OOM kills) lors d'éditions simultanées et d'indexations en texte intégral. |
| `enable_cloudsql_volume` | `true` | Élevé | Le conteneur secondaire (sidecar) Auth Proxy est requis pour la connectivité MySQL sur GKE ; le désactiver rompt la connectivité à la base de données (ce point n'est pas bloqué au moment du plan). |
| `min_instance_count` | `1` | Élevé | GKE exige un minimum ≥ 1 ; conserver 1 est correct pour le déploiement à pod unique reposant sur NFS. |
| `max_instance_count` | `1` | Élevé | Plusieurs pods pointant vers le même volume NFS et la même base de données provoquent un interblocage (deadlock) ; ne pas effectuer de mise à l'échelle horizontale (scale out) sans coordination externe. |
| `session_affinity` | `ClientIP` | Élevé | Sans affinité de session (stickiness), les sessions de l'interface utilisateur basculent d'un pod à l'autre (uniquement pertinent si le nombre de réplicas dépasse 1). |
| `liveness_probe` path | `/status` (par défaut) | Moyen | Pointer la sonde vers un autre chemin ne renvoie jamais un état sain pour BookStack — `/status` est son point de terminaison de santé JSON non authentifié. |
| `enable_iap` | uniquement lorsque les lecteurs doivent s'authentifier | Élevé | L'IAP bloque tout accès anonyme, y compris celui des lecteurs de documentation publique. |
| `backup_retention_days` | `7` (à augmenter pour la production) | Moyen | Trop court pour la conservation exigée par la conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration applicative propre à BookStack partagée avec la variante Cloud Run est décrite dans **[BookStack_Common](BookStack_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : BookStack sur GKE](../labs/BookStack_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [BookStack sur Google Cloud Run](BookStack_CloudRun.md) — la même application sur Cloud Run, pour lorsque vous avez besoin de l'autre cible de déploiement.
- [BookStack Common — Configuration d'application partagée](BookStack_Common.md) — la configuration partagée par les deux cibles de déploiement.
