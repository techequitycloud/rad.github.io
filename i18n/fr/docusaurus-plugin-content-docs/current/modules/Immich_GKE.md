---
title: "Immich on GKE Autopilot"
description: "Guide de configuration pour déployer Immich sur GKE Autopilot avec le module RAD — variables, architecture, mise en réseau et opérations."
---

<!-- translated-from: docs/modules/Immich_GKE.md @ 2ea88681 sha256:177632332a1e -->

# Immich on GKE Autopilot {#immich-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Immich_GKE.png" alt="Immich on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Immich est une plateforme auto-hébergée open-source de gestion de photos et vidéos sous licence AGPL-3.0 — une alternative à Google Photos avec sauvegarde automatique mobile, chronologie, albums, partage, recherche intelligente propulsée par CLIP et reconnaissance faciale. Toutes les fonctionnalités sont gratuites : la clé de produit optionnelle à 99 $ n'est qu'un badge de soutien, sans aucun bridage de fonctionnalités. Ce module déploie Immich sur **GKE Autopilot** par-dessus le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Il n'y a délibérément **pas de variante Cloud Run** pour ce module. La bibliothèque multimédia d'Immich repose sur un système de fichiers local — elle n'a pas de backend de stockage S3/GCS — et les transferts de photos et vidéos font couramment plusieurs gigaoctets, deux aspects incompatibles avec le modèle de requête de Cloud Run.

Ce guide se concentre sur les services cloud utilisés par Immich ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, entrée (ingress), mise à l'échelle automatique (autoscaling), CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du module socle App_GKE](App_GKE.md).

---

## Ce que coûte Immich sur RAD, et comment cela se compare {#what-immich-costs-on-rad-and-how-that-compares}

**Immich sur le module GKE de RAD coûte environ 150 $ US par mois dans votre propre projet, plus des frais de module de 300 crédits (30 $ US) une seule fois par déploiement — avec toutes les fonctionnalités débloquées, y compris la reconnaissance faciale et la recherche CLIP (la clé de produit optionnelle Immich à 99 $ n'étant qu'un badge de soutien).** Si vous n'en avez besoin que de temps en temps, consultez la section « Mettre en pause gratuitement » ci-dessous pour cesser de payer sans perdre votre photothèque. Immich n'est proposé sur RAD que sous forme de module GKE ; il n'existe pas de variante Cloud Run.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD |
|---|---|---|
| Frais de module, par déploiement | 300 crédits (30,00 $ US) | 270 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucuns frais de build pour la création, 5 mises à jour par mois (mois civil UTC) gratuites puis 2 crédits chacune, rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : la durée des builds continue d'y être facturée à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **149,81 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé en crédits à l'heure ; RAD publie **182 crédits par jour**, soit environ 5 460 par mois (environ 546 $ US au prix de la recharge ; estimé à partir des prix publics de Google, frais de cluster inclus) |
| Propriété | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum acheté est maintenu en réserve |

10 crédits coûtent 1 $ US lors d'une recharge ponctuelle, et moins avec un abonnement. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, si bien qu'une seconde application n'ajoute pas de seconde base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2 vCPU / 4 Go | 79,35 $ US |
| Cloud SQL for PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et mise en réseau | 5,00 $ US |
| Cloud Storage (add-ons, sauvegardes) | 1,00 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon ~73 |
| **Total** | **environ 149,81 $ US** |

### Comment cela se compare {#how-it-compares}

- Immich ne propose aucun SaaS hébergé officiel — ses mainteneurs affirment clairement que l'auto-hébergement en est l'essence même —, la comparaison honnête s'établit donc face aux services qu'il remplace. Le stockage payant de Google Photos (Google One) commence à 1,99 $/mois pour 100 Go et 2,99 $/mois pour 200 Go, mais une photothèque familiale partagée avec des vidéos s'avère vite trop étroite, et vous abandonnez le contrôle de l'étiquetage automatique ainsi que la propriété des originaux en échange.
- L'empreinte propre d'Immich (2 vCPU, 4 Go, plus une base de données et une VM NFS) s'apparente à un VPS Hetzner CPX22 ou DigitalOcean 2 vCPU / 4 Go (environ 24 $/mois) ou à une instance GCP Compute Engine e2-standard-2 (environ 49 $/mois) — financièrement moins cher, mais c'est alors à vous d'administrer PostgreSQL, le partage NFS, les sauvegardes, les correctifs de sécurité et les mises à niveau du conteneur d'apprentissage automatique.
- Ce que RAD apporte par rapport à un VPS nu : Cloud SQL géré avec sauvegardes automatisées et restauration à un moment précis dans le passé (point-in-time recovery), Secret Manager pour les identifiants, et la surveillance — soit tout ce qui transforme un projet d'auto-hébergement de week-end en une solution que l'on peut laisser tourner sans surveillance.

### Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Immich tourne dans un projet géré par RAD et que vous prévoyez d'y revenir — entre deux cours, lors d'une période creuse, ou tout simplement si vous ne savez pas encore s'il vous sera utile le mois prochain —, c'est la meilleure option, et cela ne coûte presque rien.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, restera exploitable après sa restauration ; par conséquent, la restauration ne peut constituer une méthode de récupération sur laquelle compter aveuglément pour un projet supprimé. Avant de supprimer, assurez-vous d'avoir réalisé les sauvegardes appropriées des données et de la configuration de l'application, puis de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

Supprimer un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet : il s'agit de la suppression logique (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression d'Immich en tant que module isolé, cette opération ne démonte pas un à un le pod GKE, la base de données Cloud SQL, le serveur de fichiers NFS et la mise en réseau — l'intégralité du projet s'arrête net, et aucun frais n'est engendré pendant cette attente puisque la facturation est déjà dissociée.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis vous invite à lancer une mise à jour (Update) sur chaque déploiement pour confirmer que tout est revenu en ordre. Étant donné qu'aucun élément n'a été détruit individuellement, cette mise à jour retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et une mise à jour ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela requiert : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement —, et la restauration est traitée comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le plancher du palier (100 crédits pour le palier bac à sable utilisé par la plupart). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

Une lacune réelle : les sauvegardes nocturnes sont écrites dans un compartiment (bucket) à l'intérieur du projet, et ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois le projet supprimé, même si le projet en soi reste récupérable pendant 30 jours. L'exportation nocturne propre d'Immich concernant la base de données et les métadonnées de la bibliothèque est conservée dans ce compartiment ; quant aux photos et vidéos originales, elles résident sur le stockage rattaché au pod GKE et sur le partage NFS, qui ne sont pas détruits individuellement par cette procédure, si bien que votre photothèque survit intacte aux 30 jours — c'est spécifiquement la copie de sauvegarde des métadonnées et de la base de données qui n'est pas récupérable depuis le compartiment d'un projet supprimé.

### Ne payer qu'en cas d'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois la période de 30 jours dépassée, la solution de repli consiste à supprimer Immich purement et simplement pour le redéployer plus tard.

- **Ce que coûte un redéploiement :** de nouveau les frais de module (les builds sont inclus) — les frais de module indiqués plus haut.
- **Quand cela en vaut la peine :** la suppression permet de faire des économies uniquement si Immich devait autrement rester inutilisé pendant environ 6 jours ou plus dans votre propre projet (environ 2 jours ou plus dans un projet géré par RAD). La base de données d'Immich et son serveur de fichiers NFS constituent l'essentiel du coût d'exécution ici ; par conséquent, si aucune autre ressource du projet ne les partage, supprimer Immich supprime l'intégralité de la facture ci-dessus.
- **Conservez vos données d'abord.** Les sauvegardes nocturnes sont écrites dans un compartiment situé à l'intérieur du déploiement, et ce compartiment est supprimé avec lui — copiez la dernière sauvegarde vers l'extérieur (sur Google Drive ou dans un compartiment que vous conservez) avant la suppression si vous souhaitez la garder.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant une durée comprise entre 15 minutes et 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance chaque place, soit chaque participant règle sa part. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute l'application pour le compte d'un client à partir d'un portefeuille cloisonné qu'il alimente, et règle ses comptes directement avec le client. Si le solde du portefeuille s'épuise, la facturation s'interrompt et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire cède le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits quotidiens sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Google Cloud : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de mise en pause et de restauration. Les prix sont sujets à modification ; consultez chaque source avant de vous fier à un montant.

---

## 1. Vue d'ensemble {#1-overview}

Immich s'exécute sous la forme de **deux services** : le serveur Immich (API + workers d'arrière-plan intégrés au processus, image construite sur mesure) et un conteneur d'apprentissage automatique préconstruit distinct.

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul (serveur) | GKE Autopilot | Image personnalisée par-dessus `ghcr.io/immich-app/immich-server`, port 2283, 2 vCPU / 4 Go, **exactement un réplica** |
| Calcul (ML) | GKE Autopilot | Image préconstruite `ghcr.io/immich-app/immich-machine-learning`, port 3003, interne uniquement, inférence sur CPU (pas de GPU), 2 vCPU / 4 Go |
| Base de données | Cloud SQL for PostgreSQL 15 | Requis — avec l'extension `pgvector` (`DB_VECTOR_EXTENSION=pgvector` ; Cloud SQL ne propose pas VectorChord) |
| Bibliothèque multimédia | NFS (volume de plateforme partagé) | Monté sur `/usr/src/app/upload` (`IMMICH_MEDIA_LOCATION`) — Immich ne dispose d'aucun backend de stockage objet |
| Cache et file d'attente | Redis | Requis — file d'attente de jobs et pub/sub d'Immich ; le Redis co-hébergé sur le serveur NFS est injecté par défaut |
| Build d'image | Cloud Build + Artifact Registry | Build personnalisé léger ajoutant le point d'entrée cloud |
| Secrets | Secret Manager | Mot de passe généré du premier administrateur ; mot de passe de la base de données |
| Entrée (Ingress) | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses utiles à connaître d'emblée :**

- **`enable_nfs = true` fait l'objet d'une validation, pas seulement d'une valeur par défaut.** L'intégralité de la bibliothèque de photos/vidéos réside sur `IMMICH_MEDIA_LOCATION` ; sans NFS, ce chemin correspond au disque éphémère du pod et chaque redémarrage efface la bibliothèque. Le plan échoue si vous le désactivez.
- **`enable_redis = true` fait l'objet d'une validation.** Immich refuse de démarrer sans Redis. En l'absence de `redis_host` explicite, la plateforme injecte l'IP du Redis co-hébergé sur le serveur NFS.
- **`max_instance_count = 1` fait l'objet d'une validation.** Une seule bibliothèque multimédia NFS, un seul auteur d'écriture ; les workers de tâches intégrés au processus d'Immich supposent une instance unique.
- **Le déploiement utilise la stratégie `Recreate`**, et non `RollingUpdate` — App_GKE bascule automatiquement pour les applications s'appuyant sur NFS, de sorte que les mises à jour de version entraînent une courte interruption plutôt que de bloquer deux pods sur la même bibliothèque.
- **`application_version = "latest"` résout vers la version testée `v4.0.1`.** Immich publie les tags `release` et `vX.Y.Z` mais aucun `latest` ; la couche partagée met en correspondance `latest` → `v4.0.1` via l'argument de build (ARG) spécifique à l'application `IMMICH_VERSION`, et l'image d'apprentissage automatique utilise le même tag résolu (en synchronisation stricte).
- **pgvector constitue le backend vectoriel.** Cloud SQL ne propose pas VectorChord (l'extension privilégiée d'Immich) ; Immich s'exécute sur son alternative pgvector documentée. Le job `db-init` pré-crée les extensions `vector` et `earthdistance`.
- **Les sondes pointent vers `GET /api/server/ping`** — l'point de terminaison de vivacité non authentifié d'Immich (`{"res":"pong"}`).
- **Un secret au niveau de l'application : le mot de passe du premier administrateur.** Les clés de signature JWT d'Immich résident dans la base de données ; `DB_PASSWORD` est injecté par le socle sous le nom exact attendu par Immich.
- **L'administrateur existe avant que le site ne soit accessible.** Un nouveau site démarre avec l'administrateur `admin_email` et un mot de passe généré dans Secret Manager (sortie `admin_password_secret`), afin qu'aucun visiteur ne puisse s'en emparer. Un site configuré antérieurement conserve ses comptes ; pour lui, ce secret n'est pas utilisé.

---

**Ses propres bases de données Redis.** Sur le Redis partagé du tenant, ce site utilise son propre bloc de dix bases de données ; la plateforme attribue la première en tant que `RAD_REDIS_DATABASE`. Jusqu'au 2026-12-26, il utilisait la base de données 0, que tous les autres sites de cette application au sein du tenant utilisaient également, si bien qu'un site pouvait lire le cache d'un autre et s'emparer de ses tâches en attente. Lors de la première mise à jour suivant cette date, le site bascule vers ses propres bases de données, et le contenu de l'ancienne est abandonné, une seule fois : les utilisateurs peuvent devoir se reconnecter, et une tâche en attente à ce moment-là ne s'exécute pas. Si `redis_host` est défini (un Redis qui vous appartient), rien ne change.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms (namespace) et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — le serveur Immich et les charges de travail ML {#a-gke-autopilot--the-immich-server-and-ml-workloads}

Le déploiement du serveur exécute un réplica unique ; le service d'apprentissage automatique s'exécute sous la forme d'un second déploiement dans le même espace de noms, accessible uniquement à l'intérieur du cluster.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → filtrer par l'espace de noms pour afficher à la fois les déploiements, les pods et les événements. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods -A | grep immich                       # find the namespace fast
  kubectl get pods,svc,deploy -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/"$(kubectl get deploy -n "$NAMESPACE" -o name | grep -v ml | head -1 | cut -d/ -f2)" --tail=100
  # The cloud entrypoint logs the resolved DB/Redis/media config on the first lines:
  kubectl logs -n "$NAMESPACE" <server-pod> | head -15
  # Confirm the ML URL wiring:
  kubectl exec -n "$NAMESPACE" deploy/<server-deploy> -- env | grep IMMICH_MACHINE_LEARNING_URL
  ```

### B. Cloud SQL for PostgreSQL 15 + pgvector {#b-cloud-sql-for-postgresql-15--pgvector}

Immich stocke toutes ses métadonnées (utilisateurs, albums, assets, EXIF, embeddings de recherche intelligente, données de reconnaissance faciale) dans Cloud SQL PostgreSQL 15, via le conteneur d'accompagnement (sidecar) **Cloud SQL Auth Proxy**. Le job de premier déploiement `db-init` crée la base de données et l'utilisateur, puis pré-crée les extensions `pgvector` et `earthdistance` ; Immich s'exécute avec `DB_VECTOR_EXTENSION = pgvector` car Cloud SQL ne propose pas VectorChord.

- **Console :** SQL → sélectionner l'instance.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  # Inside psql — confirm the vector extension:
  #   SELECT extname, extversion FROM pg_extension WHERE extname IN ('vector','earthdistance');
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs).

### C. NFS — the media library {#c-nfs--the-media-library}

Le volume NFS partagé de la plateforme est monté sur `/usr/src/app/upload` (`IMMICH_MEDIA_LOCATION`). Chaque original, vignette et vidéo encodée y réside ; le pod en lui-même est jetable.

- **CLI :**
  ```bash
  # The NFS server is a Compute Engine VM managed by Services_GCP:
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"
  # Verify the mount and library content from inside the pod:
  kubectl exec -n "$NAMESPACE" deploy/<server-deploy> -- df -h /usr/src/app/upload
  kubectl exec -n "$NAMESPACE" deploy/<server-deploy> -- ls /usr/src/app/upload
  ```

### D. Redis (job queue and pub/sub) {#d-redis-job-queue-and-pubsub}

Immich met en file d'attente chaque tâche d'arrière-plan (génération de vignettes, extraction de métadonnées, embedding de recherche intelligente, détection de visages) via Redis. Par défaut, la VM du serveur NFS co-héberge Redis et la plateforme injecte son IP en tant que `REDIS_HOST` ; le point d'entrée cloud la convertit pour l'assigner au paramètre `REDIS_HOSTNAME` d'Immich et **échoue immédiatement** si elle s'avère vide.

- **CLI :**
  ```bash
  kubectl exec -n "$NAMESPACE" deploy/<server-deploy> -- env | grep -E 'REDIS_HOST'
  ```

### E. Machine learning — CLIP smart search and face recognition {#e-machine-learning--clip-smart-search-and-face-recognition}

Le conteneur préconstruit `ghcr.io/immich-app/immich-machine-learning` dessert les embeddings CLIP, la reconnaissance faciale et l'OCR via HTTP sur le port 3003 (interne uniquement). Il s'agit d'une inférence sur CPU — sans GPU. Ses variables d'environnement définissent explicitement `IMMICH_PORT = "3003"` : le socle propage les variables d'environnement du serveur vers les services additionnels et l'image ML lit la même variable `IMMICH_PORT` — sans cette substitution, elle hériterait de 2283, lierait le mauvais port, et sa sonde de démarrage `:3003` ne passerait jamais. Le serveur la découvre grâce à la variable injectée `IMMICH_MACHINE_LEARNING_URL`, définie via `module_env_vars` sur le **nom DNS réel du service Kubernetes** (`http://<service>-ml:3003` — le service se nomme `<service>-ml`) ; le mécanisme de composition `output_env_var_name` du socle génère une URL à nom nu non résoluble (`http://ml:3003`), si bien que sa sortie est stockée dans la variable d'environnement inutilisée `IMMICH_ML_URL_FOUNDATION_UNUSED`. Les fichiers de modèles se téléchargent paresseusement **à la première utilisation** dans `/cache` sur le disque éphémère du pod (re-téléchargés après un replanification — comportement accepté).

- **CLI :**
  ```bash
  kubectl get pods -n "$NAMESPACE" | grep ml
  kubectl logs -n "$NAMESPACE" deploy/<ml-deploy> --tail=50    # model downloads + inference requests
  ```

### F. Cloud Build & Artifact Registry {#f-cloud-build--artifact-registry}

L'image du serveur est un build personnalisé léger (`FROM ghcr.io/immich-app/immich-server` plus le point d'entrée cloud) produit par Cloud Build et stocké dans Artifact Registry. L'argument de build `IMMICH_VERSION` transporte le tag résolu — spécifique à l'application par choix, car le socle injecte `APP_VERSION` et l'emporte lors de la fusion, et Immich ne possède aucun tag `latest`.

- **CLI :**
  ```bash
  gcloud builds list --project "$PROJECT" --limit 5
  gcloud artifacts docker images list <region>-docker.pkg.dev/"$PROJECT"/<repo> 2>/dev/null | grep immich
  ```

### G. Networking, Logging & Monitoring {#g-networking-logging--monitoring}

L'accès externe s'effectue via une IP Cloud Load Balancing (`service_type = LoadBalancer`) ; un domaine personnalisé doté d'un certificat géré et d'une IP statique réservée sont activés par défaut (`enable_custom_domain = true`, `reserve_static_ip = true`).

- **CLI :**
  ```bash
  kubectl get svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Immich {#3-immich-application-behaviour}

- **Le point d'entrée cloud fait correspondre les noms de variables d'environnement à l'exécution.** Le paramètre `cloud-entrypoint.sh` de l'image personnalisée mappe les variables injectées par le socle `DB_HOST`/`DB_IP` → `DB_HOSTNAME` (en réécrivant le chemin du répertoire de sockets Auth Proxy vers TCP `127.0.0.1`), `DB_USER` → `DB_USERNAME`, `DB_NAME` → `DB_DATABASE_NAME` et `REDIS_HOST` → `REDIS_HOSTNAME`/`REDIS_PORT` — le socle pouvant injecter `REDIS_HOST` sous la forme `host` ou `host:port`, le point d'entrée le découpe en un nom d'hôte nu suivi d'un port (valeur par défaut `6379` lorsqu'aucun n'est présent). Les références de variables d'environnement Kubernetes `$(VAR)` ne pourraient accomplir cela : K8s résout `$(VAR)` uniquement par rapport aux entrées de variables définies *auparavant* dans la liste rendue par ordre alphabétique, et `DB_DATABASE_NAME` se trie avant `DB_NAME`, de sorte que `$(DB_NAME)` resterait une chaîne littérale. `DB_PASSWORD` ne requiert aucun mappage. Le point d'entrée résout également le script de démarrage amont à travers les architectures d'images — Immich v3 a déplacé l'application vers `/usr/src/app/server` (script de démarrage sur `server/bin/start.sh`) tandis que les images plus anciennes conservent `/usr/src/app/start.sh` ; les deux sont testés et le répertoire de travail est ajusté avant `exec`. Le point d'entrée affiche la configuration résolue au sommet des logs du pod — toujours le premier endroit où jeter un œil.
- **Configuration de la base de données au premier déploiement.** Le job `db-init` (`postgres:15-alpine`) exécute `db-init.sh` de manière idempotente : utilisateur, base de données, droits d'accès, extensions `pgvector` + `earthdistance`, et un droit d'accès `cloudsqlsuperuser` afin que les migrations amont puissent gérer les extensions elles-mêmes. Immich applique ses propres migrations de schéma à chaque démarrage.
- **Auteur d'écriture unique, déploiements de type Recreate.** La bibliothèque multimédia résidant sur un unique système de fichiers NFS et les workers de tâches s'exécutant au sein du processus, un seul réplica est autorisé (validé au moment de la planification), et les mises à jour de version remplacent le pod par `Recreate` (courte interruption) plutôt qu'un déploiement progressif par vagues (rolling surge).
- **La recherche intelligente et la reconnaissance faciale sont asynchrones.** Après un transfert, le serveur met en file d'attente des tâches qui appellent le service ML ; la première requête de recherche intelligente déclenche également le téléchargement du modèle CLIP, ce qui s'avère sensiblement lent une seule fois par durée de vie du pod ML. La progression des tâches est visible dans l'interface Web sous Administration → Jobs.
- **Première connexion.** Connectez-vous avec `admin_email` et le mot de passe issu du secret désigné par la sortie `admin_password_secret`, puis modifiez le mot de passe. Un mot de passe modifié dans Immich n'est pas réécrit dans Secret Manager. Les applications iOS/Android d'Immich se connectent à la même URL de serveur pour la sauvegarde automatique mobile.
- **Vérification de l'administrateur à chaque démarrage.** Avant que le site ne s'ouvre, le point d'entrée démarre Immich sur un port privé, vérifie si un administrateur existe et en crée un s'il n' en a pas. Sans réponse claire, le conteneur s'arrête et redémarre.
- **La télémétrie est désactivée** (`IMMICH_TELEMETRY_INCLUDE = ""`) et `IMMICH_ENV =
  production` ; l'API et les workers d'arrière-plan s'exécutent dans un conteneur unique (l'amont a fusionné le conteneur de microservices dans la v1.106).

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Immich sont répertoriés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région de repli lorsque la découverte réseau ne parvient pas à la déterminer. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court rendant les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses électroniques disposant d'un accès au projet et des alertes de surveillance. |
| `resource_labels` | `{}` | Libellés appliqués à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `immich` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Version d'Immich à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `v4.0.1`, afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez. Le même tag est utilisé pour le serveur et l'image d'apprentissage automatique. Un tag évolutif tel que `release` suit chaque nouvelle version sans test préalable et n'est pas recommandé. |
| `admin_email` | `admin@example.com` | Adresse e-mail de connexion du premier administrateur. Utilisé uniquement tant que le site ne compte aucun utilisateur. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner l'infrastructure uniquement. |
| `cpu_limit` / `memory_limit` | `2000m` / `4Gi` | Ressources du conteneur serveur. |
| `container_port` | `2283` | Port natif d'Immich (`IMMICH_PORT`). |
| `min_instance_count` | `1` | À conserver à 1 pour qu'Immich soit toujours disponible. |
| `max_instance_count` | `1` | **Doit être égal à 1** — validé à la planification (auteur d'écriture NFS unique, workers intégrés au processus). |
| `ml_cpu_limit` / `ml_memory_limit` | `2000m` / `4Gi` | Ressources du conteneur d'apprentissage automatique. Les modèles CLIP et de visages nécessitent ~2–3 Go résidents ; 4 Go constitue la valeur par défaut sûre. |
| `enable_cloudsql_volume` | `true` | Conteneur d'accompagnement (sidecar) Cloud SQL Auth Proxy. |
| `enable_image_mirroring` | `true` | Mettre en miroir les images dans Artifact Registry. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires fusionnés par-dessus les valeurs par défaut d'Immich (`IMMICH_PORT`, `IMMICH_MEDIA_LOCATION`, `DB_VECTOR_EXTENSION`, `IMMICH_ENV`, télémétrie). Ne définissez pas `DB_*`/`REDIS_*` ici — le point d'entrée gère lui-même ce mappage. |
| `secret_environment_variables` | `{}` | Correspondance variable d'environnement → nom de secret Secret Manager. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | IP externe pour l'interface Web et les applications mobiles. |
| `session_affinity` | `ClientIP` | Routage persistant (réplica unique, donc largement sans objet). |
| `network_tags` | `["nfsserver"]` | Requis pour la connectivité NFS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `termination_grace_period_seconds` | `60` | Délai de grâce avant la suppression forcée (force-kill). |
| `deployment_timeout` | `1800` | Secondes pendant lesquelles Terraform patiente lors du déploiement. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/server/ping`, délai de 30 s, 30×10 s | Sonde de démarrage de l'application (groupe 14 sur la plateforme). |
| `liveness_probe` | HTTP `/api/server/ping`, délai de 30 s | Sonde de vivacité de l'application. |
| `uptime_check_config` | désactivé, chemin `/api/server/ping` | Test de disponibilité (uptime check) Cloud Monitoring optionnel. |

### Group 11 — Jobs & Additional Services {#group-11--jobs--additional-services}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour le job intégré `db-init`. Immich migre son propre schéma au démarrage. |
| `additional_services` | `[]` | Ajouté à la suite du service d'apprentissage automatique intégré. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | **Doit rester à true** — validé à la planification. L'intégralité de la bibliothèque multimédia réside sur NFS ; Immich ne possède aucun backend S3/GCS. |
| `nfs_mount_path` | `/usr/src/app/upload` | Monté exactement sur `IMMICH_MEDIA_LOCATION`. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `db_name` | `immich_db` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur sont nommés d'après le déploiement. |
| `db_user` | `immich_user` | Utilisateur de la base de données de l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur sont nommés d'après le déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Expression cron des sauvegardes automatisées de la base de données et du NFS (UTC). |
| `backup_retention_days` | `7` | À augmenter pour la production — la bibliothèque NFS constitue l'unique copie de vos photos. |

### Groupe 19 — Domaine personnalisé, adresse IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Gateway API + certificat géré. |
| `application_domains` | `[]` | Noms d'hôtes à desservir. |
| `reserve_static_ip` | `true` | IP externe stable entre les redéploiements. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

> **Avertissement :** les applications mobiles Immich s'authentifient auprès du serveur Immich et non de Google — l'utilisation d'IAP en amont de l'API perturbe la sauvegarde automatique mobile à moins que chaque appareil ne puisse mener à bien le flux de connexion Google.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Requiert un domaine personnalisé ainsi que les deux identifiants OAuth (validé). |

> Une personne autorisée à accéder à une application protégée par IAP passe également la connexion Google des autres applications protégées par IAP au sein du même projet : n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Group 21 — Redis & Cloud Armor {#group-21--redis--cloud-armor}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | **Doit rester à true** — validé à la planification ; Immich refuse de démarrer sans Redis. |
| `redis_host` | `""` | Vide = l'IP du Redis co-hébergé sur le serveur NFS est injectée. |
| `enable_cloud_armor` | `false` | Attacher une politique WAF au backend d'entrée (Ingress). |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

Entrées standard App_GKE : `enable_vpc_sc`, `vpc_cidr_ranges`, `vpc_sc_dry_run`, `organization_id`, `enable_audit_logging`. Voir [App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécutent les charges de travail. |
| `service_cluster_ip` / `stage_service_cluster_ips` | Adresses ClusterIP internes au cluster. |
| `service_external_ip` | Adresse IP externe du LoadBalancer (quand une IP statique est réservée). |
| `web_url` | URL de l'interface web d'Immich — adresse IP externe du LoadBalancer si disponible, sinon URL interne du cluster. |
| `database_instance_name` / `database_name` / `database_user` | Identifiants Cloud SQL. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Détails du réseau VPC. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut et canaux de surveillance. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration et d'import (optionnel). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` et sorties GitHub/trigger | Statut et détails CI/CD. |
| `kubernetes_ready` | Indique si toutes les ressources Kubernetes ont été déployées (false lors du premier apply d'un nouveau cluster intégré (inline)). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut de la journalisation d'audit et CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (`admin_email`). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation au moment du plan.** `Immich_GKE` intègre ses propres règles de validation en plus
> des vérifications du socle [App_GKE](App_GKE.md) : `enable_nfs = false`,
> `enable_redis = false`, `max_instance_count > 1`, Redis sans source d'hôte, et
> IAP sans identifiants OAuth entraînent tous l'échec du **plan** avec une erreur explicite avant que la moindre
> ressource ne soit créée.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_nfs` | `true` (validé) | Critique | Sans NFS, l'ensemble de la bibliothèque multimédia réside sur le disque éphémère du pod — **chaque reprogrammation de pod efface toutes les photos et vidéos**. Immich ne dispose pas d'un backend S3/GCS de repli. Bloqué au moment du plan. |
| `max_instance_count` | `1` (validé) | Critique | Plus d'un réplica signifie des écritures multiples sur une même bibliothèque NFS et des workers de jobs dupliqués au sein du processus — corruption de la bibliothèque et concurrence de jobs. Bloqué au moment du plan. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur sont nommés d'après le déploiement. |
| Premier administrateur | Se connecter en tant que `admin_email` et modifier le mot de passe généré | Moyen | Le mot de passe reste lisible dans Secret Manager pour toute personne ayant accès aux secrets du projet tant qu'il n'est pas modifié dans Immich. |
| `backup_retention_days` | À augmenter pour la production | Élevé | La bibliothèque NFS est l'unique copie des médias ; 7 jours de sauvegardes, c'est peu pour une archive photo. |
| `enable_redis` / `redis_host` | `true` / `""` (validé) | Élevé | Sans Redis, le serveur s'arrête au démarrage (l'entrypoint échoue rapidement avec une erreur claire). Avec Redis activé mais sans NFS et sans hôte explicite, `REDIS_HOST` est vide — également bloqué au moment du plan. |
| Remplacement ML `IMMICH_PORT` | Conserver le `IMMICH_PORT = "3003"` intégré sur le service ML | Élevé | Le socle propage les variables d'environnement du serveur dans des services additionnels, et l'image ML lit la **même variable `IMMICH_PORT`** que le serveur — sans ce remplacement, le conteneur ML hérite de `2283`, écoute sur le mauvais port, et sa sonde de démarrage `:3003` ne passe jamais (le déploiement ML ne devient jamais Ready). |
| `IMMICH_MACHINE_LEARNING_URL` | Ne pas modifier l'URL DNS réelle injectée | Élevé | Le mécanisme `output_env_var_name` du socle compose l'URL à partir du nom nu du service additionnel (`http://ml:3003`), mais le service qu'il crée se nomme `<service>-ml` — le nom nu ne se résout pas et la recherche intelligente / la reconnaissance faciale échouent. Le module injecte l'URL DNS réelle du service via `module_env_vars` et stocke la valeur composée par le socle dans le champ inutilisé `IMMICH_ML_URL_FOUNDATION_UNUSED`. |
| `ml_memory_limit` | `4Gi` (par défaut ; à considérer comme un minimum) | Moyen | En deçà des ~2 à 3 Gio nécessaires aux modèles CLIP et de visage en mémoire, une erreur OOM (Out Of Memory) tue le pod ML lors du chargement des modèles — **la recherche intelligente et la reconnaissance faciale échouent silencieusement tandis que l'application principale a l'air parfaitement saine** (les imports et la navigation fonctionnent toujours). Surveillez les redémarrages `OOMKilled` sur le pod ML. |
| `enable_iap` | `false` sauf si l'accès mobile est géré | Moyen | IAP intercepte l'API appelée par les applications mobiles ; la sauvegarde automatique échoue pour les appareils qui ne peuvent pas finaliser la connexion Google. |
| `application_version` | `latest` (→ `v4.0.1`) ou un `vX.Y.Z` exact | Moyen | Version d'Immich à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `v4.0.1`, garantissant qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez. Le même tag est utilisé pour le serveur et l'image d'apprentissage automatique. Un tag mobile tel que `release` suit chaque nouvelle version sans test et n'est pas recommandé. |
| Mises à jour de version | S'attendre à une brève interruption | Faible | Les applications basées sur NFS se déploient avec la stratégie `Recreate` — l'ancien pod s'arrête avant que le nouveau ne démarre. C'est intentionnel (les mises à jour par roulement (rolling updates) se bloquent mutuellement sur la bibliothèque partagée). |
| pgvector vs VectorChord | Accepter pgvector sur Cloud SQL | Faible | La construction des index de recherche intelligente et les requêtes sont plus lentes qu'avec VectorChord (préféré par Immich) — c'est attendu sur Cloud SQL, qui ne propose pas VectorChord. Fonctionnellement complet, juste plus lent sur les grandes bibliothèques. |
| Disque d'apprentissage automatique | 10 Gio (défini par le module) | Moyen | Les modèles occupent plus de 2 Go sur le propre disque du pod. Avant le 25-12-2026, la limite était de 1 Gio : GKE expulsait le pod dès la première photo, de sorte que la recherche par le sens et la reconnaissance faciale ne fonctionnaient pas pour les photos importées à ce moment-là. Après la mise à jour, ouvrez **Administration → Job Queues** et lancez **Missing** pour *Smart Search* et *Face Detection*. |
| Latence de la première requête ML | S'attendre à une première recherche lente | Faible | Les modèles CLIP/visage se téléchargent lors de la première utilisation (mise en cache sur le disque éphémère, re-téléchargement après une reprogrammation du pod ML) — la première requête de recherche intelligente après un déploiement est lente. |
| Chemin de la sonde de vivacité | `/api/server/ping` | Faible | Tout point de terminaison authentifié renvoie 401/403 à la sonde kubelet non authentifiée et bloque le déploiement ; conservez la valeur par défaut. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity,
mise à l'échelle automatique (autoscaling), ingress et certificats, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez
**[App_GKE](App_GKE.md)**. La couche applicative partagée spécifique à Immich (image,
entrypoint, initialisation de la base de données, sondes) est décrite dans
**[Immich_Common](Immich_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Immich sur GKE Autopilot](../labs/Immich_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Immich Common — Configuration applicative partagée](Immich_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Nextcloud sur Google Cloud Run](Nextcloud_CloudRun.md), [Filebrowser sur GKE Autopilot](Filebrowser_GKE.md), [Vaultwarden sur Google Cloud Run](Vaultwarden_CloudRun.md), [Kopia sur GKE Autopilot](Kopia_GKE.md) dans la solution **Cloud personnel**.
