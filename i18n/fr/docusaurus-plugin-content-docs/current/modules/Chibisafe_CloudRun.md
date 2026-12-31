---
title: "Chibisafe sur Google Cloud Run"
description: "Référence de configuration pour déployer Chibisafe sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Chibisafe_CloudRun.md @ 3ab7d334 sha256:232f547bbff1 -->

# Chibisafe sur Google Cloud Run {#chibisafe-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Chibisafe_CloudRun.png" alt="Chibisafe on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Chibisafe est un hébergeur de fichiers et d'images auto-hébergé doté d'un tableau de bord moderne, de transferts par glisser-déposer, d'albums et d'une API publique. Ce module déploie la **pile Chibisafe complète** — l'interface web sur `/`, l'API REST sous `/api`, la référence OpenAPI sur `/docs` et les fichiers importés servis par leur nom — en tant que service unique sur **Cloud Run v2**, reposant sur le socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée. En amont, Chibisafe est livré sous forme de trois conteneurs (le backend chibisafe-server, un front-end Next.js et un proxy inverse Caddy) ; ce module les combine en une seule image personnalisée.

> **Statut :** l'image full-stack n'a pas encore été buildée ni déployée, le comportement décrit ci-dessous se base donc sur le code source du module et sur la release `v6.7.0` en amont, et n'a pas été vérifié en direct.

Ce guide se concentre sur les services cloud utilisés par Chibisafe et sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité du service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Chibisafe sur RAD, et comparaison {#what-chibisafe-costs-on-rad-and-how-that-compares}

**Chibisafe sur le module Cloud Run de RAD coûte environ 33 $ US par mois dans votre propre projet Google Cloud, sans frais de licence supplémentaires** — Chibisafe est open source. Dans un projet géré par RAD pour vous, le même déploiement est facturé à **23 crédits par jour** (environ 690 par mois, soit environ 69 $ US au prix de la recharge). Ou consultez le [guide GKE](Chibisafe_GKE.md) pour une capacité toujours active sur plusieurs pods. Si vous n'avez besoin de Chibisafe qu'occasionnellement — pour des études, une démo, un projet de courte durée — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que ce chiffre mensuel devient quelques dollars à la place. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Chibisafe est open source, il n'y a donc pas de frais de licence. Vous payez pour trois choses :

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4 $ US au prix de la recharge) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **33 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **23 crédits par jour**, environ 690 par mois (environ 69 $ US au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant des frais : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge ponctuelle, et moins avec un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 1 Gio (chaud) | 13,14 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **environ 33 $ US** |

Les prix de Cloud SQL et des pods Cloud Run/GKE sont les mêmes en africa-south1 (Johannesburg) ; la petite VM coûte environ 10 % de plus là-bas.

- **Ce module est maintenu chaud par défaut** (`min_instance_count ≥ 1`), donc le chiffre Cloud Run ci-dessus suppose déjà qu'il ne se met jamais à l'échelle à zéro.

### Comparaison pour un hébergeur de fichiers personnel ou pour petite équipe {#how-it-compares-for-a-personal-or-small-team-file-host}

Chibisafe n'a pas d'offre hébergée officielle — il est livré comme une pile auto-hébergée, donc la comparaison réaliste est un serveur nu :

- Un Hetzner CPX22 ou un droplet DigitalOcean (2 vCPU/4 Go, environ 24 $/mois) ou un GCP e2-standard-2 (2 vCPU/8 Go, environ 49 $/mois) le ferait fonctionner confortablement — surdimensionné pour l'empreinte de 1 vCPU/1 Gio de Chibisafe ici, donc une classe d'instance plus petite et moins chère ferait tout aussi bien l'affaire.
- Sur un VPS nu, vous possédez le système d'exploitation, les correctifs de sécurité et votre propre discipline de sauvegarde. Le module de RAD vous offre le calcul, Secret Manager et Cloud Monitoring déjà câblés, pour les frais de module plus l'utilisation de Google Cloud ci-dessus.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Chibisafe s'exécute dans **un projet géré par RAD**, la suppression de l'ensemble du projet — plutôt que la suppression de ce seul module — dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google le conserve, récupérable, pendant 30 jours et, comme la facturation est déjà dissociée, aucun frais n'est facturé pendant cette période d'attente. Contrairement à la suppression d'un module, cette opération ne supprime pas Cloud SQL, les machines virtuelles ou la ressource de calcul un par un : l'ensemble du projet s'arrête tout simplement.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après leur restauration. Par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de procéder à la suppression, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **La restauration est une vérification, pas une reconstruction.** Dans un délai de 30 jours, le propriétaire du projet peut demander à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cet Update retrouve les mêmes ressources déjà présentes, et un Update ne facture plus jamais les frais de module. Les updates sont inclus dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte généralement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), le restaurer vous-même dans un délai de 30 jours — après quoi Google le supprime définitivement — et satisfaire de nouveau au seuil d'admission du palier (100 crédits pour le palier bac à sable utilisé pour la plupart des études ou des démonstrations suffisent). Selon Google, la plupart des services sont à nouveau totalement opérationnels dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce de Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois le projet supprimé — même si le projet lui-même est récupérable pendant 30 jours. Copiez une sauvegarde en dehors (vers Google Drive, ou un bucket extérieur au projet) avant la suppression s'il y a des éléments importants à conserver ; pour une installation par défaut sans données irremplaçables, cela n'a pas d'importance.

Source : [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects).

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que la fenêtre de restauration de 30 jours ci-dessus est passée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) : 40 crédits (4,00 $ US) au prix de la recharge. La suppression ne permet d'économiser de l'argent que si Chibisafe reste inutilisé pendant environ **3 jours ou plus** — dans votre propre projet, cela représente environ 1,09 $ US par jour, et dans un projet géré par RAD, c'est 23 crédits par jour.
- La majeure partie du coût d'exécution ici est généralement la base de données et/ou la VM ou le cluster de fichiers/cache partagé. Ils ne s'arrêtent que si rien d'autre dans le projet ne les utilise, donc la suppression de Chibisafe alors qu'une autre application partage le projet n'économise que la partie calcul de Chibisafe.
- **Conservez d'abord les données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, donc copiez la dernière sauvegarde avant de la supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de pause/restauration et la mise en garde sur le bucket de sauvegarde ; les prix changent, vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Chibisafe s'exécute sous la forme d'un conteneur unique configuré sur mesure sur Cloud Run v2 (Caddy en façade de deux processus Node.js, backend et front-end) sans base de données externe. Le déploiement associe un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Image full-stack personnalisée (Caddy sur le port 8000 → backend + front-end Next.js en loopback) ; 1 vCPU / 1 Gio par défaut ; `min=max=1` (instance unique) |
| Base de données | Aucune | Chibisafe conserve sa base de données SQLite, ses imports et ses journaux sur le volume monté ; aucune instance Cloud SQL n'est créée |
| Stockage persistant | Cloud Storage (GCS Fuse) | Un bucket `storage` est toujours provisionné et monté sur `/data` via GCS Fuse (nécessite `gen2`) ; il ne s'agit **pas** d'un périphérique bloc durable |
| Secrets | Secret Manager | `ADMIN_PASSWORD`, le premier mot de passe de `admin` (protégé par `enable_api_key`, activé par défaut) |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut, publique par défaut (`ingress_settings = "all"`) |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **SQLite est la seule « base de données ».** `database_type` est fixé à `NONE` par `Chibisafe_Common` ; les nombreuses variables `database_*`/`db_*`/`sql_instance_*` répliquées dans `variables.tf` n'existent que par cohérence avec les conventions du socle et n'ont aucun effet.
- **La persistance repose sur GCS Fuse, et non sur un périphérique bloc — et le module le précise.** Cloud Run ne propose pas d'option PVC / stockage bloc, de sorte que l'unique bucket `storage` est monté sur `/data` via GCS Fuse. Le paramètre `module_description` de ce module avertit explicitement : *« En production, envisagez Chibisafe_GKE avec un PVC bloc pour un stockage SQLite durable. »* Les sémantiques de verrouillage de fichiers POSIX de GCS Fuse sont plus faibles que celles d'un vrai système de fichiers, ce qui représente un risque réel pour une application SQLite à écriture unique soumise à une charge d'écriture soutenue.
- **Instance unique, rédacteur unique.** `min_instance_count = max_instance_count
  = 1` par défaut — ne pas scaler au-delà de 1 sans repenser le stockage.
- **Image buildée sur mesure avec un verrouillage de version spécifique à l'application.** Le Dockerfile repose sur `chibisafe/chibisafe-server` (backend à `/app`), intègre le front-end Next.js `chibisafe/chibisafe` (`/opt/chibisafe-web`) et un binaire Caddy `2.11.4` statique, et lit son propre argument de build `CHIBISAFE_VERSION` (et non le paramètre générique `APP_VERSION` injecté par le socle ; un tag unique épingle le backend et le front-end) ; `application_version = "latest"` est épinglé à `v6.7.0` au moment du build.
- **Jamais de Redis.** Le module réplique une variable `enable_redis` (valeur par défaut `true`) pour assurer la cohérence avec les conventions du socle, mais `main.tf` transmet toujours `enable_redis = false` à App_CloudRun quelle que soit sa valeur — Chibisafe n'a aucune dépendance à Redis.
- **`enable_cloudsql_volume` est inerte.** Sa valeur par défaut déclarée est déjà `false`, et `main.tf` code en outre en dur `enable_cloudsql_volume = false` dans l'appel à App_CloudRun — la valeur de la variable est ignorée dans les deux cas.
- **Trafic entrant public par défaut.** `ingress_settings = "all"` — Chibisafe est une interface publique de mise en ligne et d'hébergement de fichiers consultée directement. (Ce module a été précédemment touché par un bug global affectant toute la flotte où un modèle de « charge de travail de base de données » copié-collé configurait par défaut `ingress_settings` à `"internal"` ; le code source actuel confirme que la valeur par défaut est ici correctement `"all"`.)
- **Mot de passe administrateur.** Le compte propriétaire de Chibisafe est `admin`. Avec `enable_api_key = true` (la valeur par défaut de ce module, et requise par une règle de validation au plan si `ingress_settings = "all"`), son mot de passe est une valeur aléatoire `ADMIN_PASSWORD` provenant de Secret Manager ; sinon, il s'agit de la valeur par défaut en amont bien connue `admin`.
- **Le chemin de santé est `/api/health`.** Le `startup_probe` / `liveness_probe` de ce module cible `/api/health` via le proxy Caddy interne au conteneur : un `200 {"status":"yes"}` littéral et non authentifié qui prouve que le proxy et le backend répondent. `/` correspond à l'interface Web, dont le code d'état relève du choix du front-end plutôt que d'un signal de santé. Les variables distinctes `startup_probe_config` / `health_check_config` (qui ont désormais également pour valeur par défaut `/api/health`) sont supplantées pour ce module — voir la section §6.
- **Les uploads supérieurs à 32 Mio nécessitent une taille de segment plus petite.** Voir la section §3.
- **Tout l'état réside sous un seul point de montage.** Le point d'entrée crée des liens symboliques pour les répertoires `/app/database`, `/app/uploads` et `/app/logs` de l'image dans des sous-répertoires de l'unique volume GCS Fuse (`/data`), migrant tout contenu pré-enregistré dans l'image lors du premier démarrage.
- **Un seul conteneur utilise les données à la fois.** L'application conserve ses données dans un fichier que deux conteneurs ne doivent pas utiliser en même temps. Un petit conteneur supplémentaire (`rad-one-owner`) s'en charge. Lors d'une mise à jour, le nouveau conteneur attend que l'ancien se soit arrêté, de sorte que le site reste inaccessible pendant un bref instant (environ 20 à 45 secondes pour les applications mesurées). Au plus un conteneur s'exécute, avec également une valeur `max_instance_count` plus élevée. Si une mise à jour échoue, l'ancienne version continue de s'exécuter ou récupère les données. La **première** mise à jour d'un site antérieur à cette modification est plus longue : environ 7 minutes, le site étant injoignable pendant environ 2 minutes, en deux étapes. Ne définissez pas manuellement le scaling à plus d'un conteneur, ne répartissez pas les visiteurs entre deux versions et ne revenez pas à une version dépourvue du conteneur supplémentaire. Avec `min_instance_count = 0`, le site peut prendre jusqu'à environ 4 minutes pour répondre après une sortie de veille, environ 1 fois sur 3 ; consultez le guide App_CloudRun.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Chibisafe {#a-cloud-run--the-chibisafe-service}

Chibisafe s'exécute comme un seul service Cloud Run v2. Chaque déploiement crée une révision immuable ; avec `min=max=1`, il y a normalement exactement une instance de conteneur active.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les logs et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud Storage — le volume d'état persistant {#b-cloud-storage--the-persistent-state-volume}

Chibisafe n'a pas de service de base de données à inspecter — son état entier (base de données SQLite, fichiers téléchargés et logs) réside sur le seul bucket Cloud Storage monté via GCS Fuse à `/data` (nécessite `execution_environment = "gen2"`). Chibisafe_Common provisionne toujours ce bucket `storage` ; des buckets supplémentaires peuvent être déclarés via `storage_buckets`, et des montages GCS Fuse supplémentaires via `gcs_volumes`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~chibisafe"
  gcloud storage ls gs://<data-bucket>/database gs://<data-bucket>/uploads gs://<data-bucket>/logs
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les mécanismes de montage GCS Fuse et les options CMEK.

### C. Secret Manager {#c-secret-manager}

Chibisafe possède un secret généré, un mot de passe administrateur aléatoire, contrôlé par `enable_api_key` (par défaut `true`) : une valeur aléatoire de 24 caractères est stockée dans Secret Manager (suffixe de nom `api-key`) et injectée en tant que variable d'environnement `ADMIN_PASSWORD` via le chemin de référence standard Secret Manager de Cloud Run — le backend de Chibisafe l'utilise pour le compte propriétaire `admin` au lieu de la valeur par défaut amont bien connue.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~chibisafe"
  gcloud secrets versions access latest --secret=<api-key-secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour plus de détails sur l'injection et la rotation. Notez que (contrairement à la variante GKE), le `outputs.tf` de ce module n'expose **pas** le nom du secret généré en tant que sortie — localisez-le avec le filtre `gcloud secrets
list` ci-dessus.

### D. Réseau et ingress {#d-networking--ingress}

Le service est accessible à son URL `run.app` par défaut (`ingress_settings = "all"`), ce qui est approprié pour une interface utilisateur publique de téléchargement/hébergement de fichiers. Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peut être ajouté via `enable_cloud_armor`.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

Les logs des conteneurs sont envoyés à Cloud Logging ; les métriques Cloud Run sont envoyées à Cloud Monitoring. Les tests de disponibilité et les règles d'alerte optionnels sont désactivés par défaut (`uptime_check_config.enabled = false`).

- **Console :** Logging → Explorateur de logs ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Chibisafe {#3-chibisafe-application-behaviour}

- **Pas de job d'initialisation ni de migration.** Chibisafe gère son propre stockage SQLite ;
  `Chibisafe_Common` n'injecte aucun job `db-init`/de migration (`database_type =
  NONE`). La variable `initialization_jobs` est transmise au socle
  mais n'est utile que pour les tâches de chargement de données personnalisées.
- **Relocalisation de l'état au premier démarrage.** L'image conserve son état modutable dans trois
  répertoires frères de son WORKDIR — `/app/database` (SQLite), `/app/uploads`
  (fichiers/miniatures) et `/app/logs`. Le point d'entrée (`entrypoint.sh`)
  crée un lien symbolique de chacun d'eux vers un sous-répertoire du volume GCS Fuse unique
  (`/data`), migrant tout contenu pré-intégré dans l'image vers le volume vide lors
  du premier démarrage. Cette opération est idempotente d'un redémarrage à l'autre — les répertoires
  déjà reliés par un lien symbolique ne sont pas modifiés. Le même script de point d'entrée est partagé avec la
  variante GKE, qui monte quant à elle un PVC bloc au même chemin.
- **Compte administrateur.** Au premier démarrage, le backend crée le compte propriétaire
  `admin`. Avec `enable_api_key = true` (valeur par défaut), son mot de passe est le
  valeur générée `ADMIN_PASSWORD` ; avec `false`, il s'agit de la
  valeur par défaut amont bien connue (`admin`), modifiez-le donc
  immédiatement. Sur un site existant, le mot de passe
  est remplacé au démarrage du conteneur uniquement tant que `admin` fonctionne toujours ;
  un mot de passe que vous avez choisi n'est jamais modifié.
  `ADMIN_PASSWORD` est transmis uniquement au processus backend — le point d'entrée
  le retire des environnements du front-end et de Caddy.
- **Pas d'aliasing de variable d'environnement de base de données.** `database_type = NONE` — il n'y a aucune
  injection ou aliasing de `DB_HOST`/`DB_USER` à gérer ; SQLite réside
  entièrement sur le volume GCS Fuse `/data`.
- **Processus et ports.** `tini` est le PID 1 ; le point d'entrée (après la
  relocalisation d'état ci-dessus) démarre trois processus :

  | Processus | Écoute sur | Sert |
  |---|---|---|
  | Caddy | `0.0.0.0:$PORT` (= `container_port`, par défaut `8000`) | Le seul écouteur vers lequel Cloud Run route le trafic |
  | Backend chibisafe-server | `127.0.0.1:18000` (boucle locale uniquement) | `/api/*`, `/docs*` |
  | Front-end Next.js | `127.0.0.1:18001` (boucle locale uniquement) | L'interface utilisateur Web |

  Ils sont supervisés en mode **échec rapide** (fail-fast) : si l'un d'eux s'arrête, les autres sont stoppés
  et le conteneur s'arrête avec le code de sortie 1, ce qui pousse Cloud Run à le redémarrer (cette approche a été préférée à supervisord, qui aurait maintenu un conteneur faussement sain avec un front-end mort).
- **Routage** (Caddyfile amont `v6.7.0`, dans le même ordre) : tout chemin désignant un
  fichier sous `/data/uploads` est servi directement par Caddy (le backend ne
  sert pas les fichiers téléversés en production) ; `/api/*` → backend (l'API REST — voir la
  sortie `api_url`) ; `/docs*` → backend (la référence OpenAPI Scalar) ;
  tout le reste → front-end (l'interface Web sur `/`, p. ex. `/dashboard`, `/login`).
  Deux écarts par rapport à l'amont : l'en-tête `Host` est préservé, de sorte que les
  liens vers les fichiers construits par le backend sont corrects sans avoir à définir « Serve uploads from » ;
  et `X-Forwarded-For`/`X-Real-IP` sont définis sur l'adresse IP client que Caddy résout
  lui-même (plages Google front-end approuvées, sélection stricte à l'extrême droite), afin qu'un
  client ne puisse pas les usurper.
- **Front-end → backend.** Le rendu côté serveur du front-end appelle le
  backend directement sur `BASE_API_URL=http://127.0.0.1:18000`, défini par le
  point d'entrée — rien ne repose sur l'interpolation de `$(VAR)` par Cloud Run,
  ce qu'il ne fait pas. Le navigateur appelle l'origine commune `/api`.
- **Environnement du conteneur.** `NODE_ENV=production` est la seule valeur par défaut
  globale au conteneur ; les variables `HOST`/`HOSTNAME`/`PORT` pour les deux processus Node sont définies par
  processus par le point d'entrée. `PORT` est délibérément **non** injectée par
  `Chibisafe_Common` car Cloud Run réserve ce nom de variable d'environnement et
  l'associe automatiquement depuis `container_port` — l'injecter explicitement ferait échouer l'appel
  de création du service avec une erreur 400. Caddy écoute sur ce `PORT`.
- **`container_port` est actif ici (contrairement à la variante GKE).** `chibisafe.tf`
  fusionne `container_port = var.container_port` dans la configuration du module
  que le socle lit, de sorte que la modification de cette variable modifie réellement le port
  vers lequel Cloud Run route le trafic et la valeur `PORT` sur laquelle Caddy écoute. Elle ne doit pas être
  `18000` ou `18001` (les ports internes) ; le conteneur refuse de démarrer.
- **Fichiers téléversés de plus de 32 Mo.** Cloud Run limite la taille du corps d'une requête HTTP/1 à 32 Mo,
  et la taille de morceau (chunk) par défaut de Chibisafe est d'environ 81 Mo. Par conséquent, les transferts de
  fichiers supérieurs à 32 Mo échouent sur Cloud Run tant qu'un administrateur ne réduit pas **Chunk
  Size** dans les paramètres du tableau de bord (p. ex. entre 25 et 30 Mo). Cette information est déduite du code
  source amont et de la limite documentée de Cloud Run, et non mesurée en direct.
  `Chibisafe_GKE` derrière un LoadBalancer ne connaît pas cette limite.
- **Mémoire.** La variable par défaut `1Gi` héberge désormais deux processus Node ainsi que Caddy ; cela
  n'a pas encore été mesuré en conditions réelles — augmentez `memory_limit` si les révisions subissent
  des arrêts dus à des dépassements de mémoire (OOM-killed).
- **Mise à jour d'un déploiement existant.** Une mise à jour (UPDATE) d'un déploiement effectué avec
  l'ancienne version backend seul reconstruit l'image automatiquement (le condensé (hash) du contenu du répertoire scripts change),
  conserve le port `8000`, supprime la variable d'environnement globale au conteneur `HOST=0.0.0.0` (désormais définie par processus)
  et laisse les données sur `/data` intactes. `/` passe d'une réponse JSON 404 à l'interface Web.
- **Chemin de santé.** Les sondes de démarrage et de vivacité sont toutes deux de type **HTTP** `GET
  /api/health` (variables `startup_probe`/`liveness_probe` de ce module,
  par défaut `initial_delay_seconds = 15` / `30`), acheminées via Caddy vers le
  backend, qui renvoie un code 200 littéral une fois opérationnel, sans aucune authentification
  requise. Reportez-vous à la section §6 pour comprendre pourquoi les variables distinctes `startup_probe_config` /
  `health_check_config` n'ont pas d'incidence réelle ici.
- **Inspecter la configuration en cours d'exécution :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --project "$PROJECT" \
    --format='value(status.url)'
  gcloud run revisions describe <revision-name> --region "$REGION" --project "$PROJECT" \
    --format='value(spec.containers[0].env)'
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Chibisafe sont listés ; toute autre entrée est héritée de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Court suffixe qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails autorisés à accéder au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Par défaut | Description |
|---|---|---|
| `application_name` | `chibisafe` | Nom de base des ressources. Ne le modifiez pas après le premier déploiement. |
| `application_display_name` | `Chibisafe` | Nom lisible affiché dans la console. |
| `description` | _(set)_ | Description du service. |
| `application_version` | `latest` | Tag d'image `chibisafe/chibisafe-server` ; `latest` est épinglé à `v6.7.0` au moment du build via l'argument de build `CHIBISAFE_VERSION` spécifique à l'application. |
| `enable_api_key` | `true` | Génère une valeur aléatoire de 24 caractères dans Secret Manager, injectée sous la forme `ADMIN_PASSWORD`, le premier mot de passe de `admin` au lieu de la valeur par défaut en amont. Sur un site existant, cela remplace le mot de passe uniquement tant que la valeur par défaut en amont fonctionne encore. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | 1 vCPU par défaut. |
| `memory_limit` | `1Gi` | 1 GiB par défaut. Le texte de description mentionne des « index vectoriels » / « collections » (un artefact de copier-coller provenant d'un module de base de données vectorielle) ; ignorez la formulation, la valeur par défaut convient. |
| `min_instance_count` / `max_instance_count` | `1` / `1` | Conserver à 1 — Chibisafe est une application SQLite à écriture unique sur un seul point de montage GCS Fuse. |
| `cpu_always_allocated` | `false` | Conserver le processeur entre les requêtes (facturation basée sur les instances). Nécessaire pour les tâches effectuées par l'application sans requête : planificateurs, workers de file d'attente, jobs planifiés. `false` par défaut : processeur uniquement lorsqu'une requête est traitée, ce qui coûte moins cher. |
| `container_port` | `8000` | Le port du proxy Caddy. En direct (voir §3) — modifie à la fois la route Cloud Run et la variable d'environnement injectée `PORT`. Ne doit pas être `18000`/`18001`. |
| `execution_environment` | `gen2` | Requis pour le point de montage GCS Fuse `/data`. |
| `timeout_seconds` | `300` | Durée maximale des requêtes (0 à 3 600 secondes). |
| `enable_cloudsql_volume` | `false` | **Inerte** — `main.tf` impose en dur `false` dans le socle, quelle que soit la valeur de cette variable. Chibisafe ne possède pas de base de données Cloud SQL. |
| `container_protocol` | `http1` | La description mentionne « requis pour le gRPC de Chibisafe », un autre artefact de copier-coller ; Chibisafe ne possède pas d'interface gRPC. Laisser à `http1`. |
| `service_annotations` / `service_labels` | `{}` | Annotations et labels personnalisés du service Cloud Run. |
| `enable_image_mirroring` | `true` | Mettre l'image construite en miroir dans Artifact Registry. |
| `traffic_split` | `[]` | Répartir le trafic entre les révisions pour les déploiements progressifs. |
| `max_revisions_to_retain` | `7` | Déclaré par convention ; non transmis par le `main.tf` de ce module. |
| `container_image_source` / `container_image` / `container_build_config` / `container_resources` | `custom` / `""` / `{enabled=true}` / `{1000m,512Mi}` | Espaces réservés inertes reflétés par le socle : le build réel (Dockerfile, argument de build `CHIBISAFE_VERSION`) provient de la configuration fixe de `Chibisafe_Common`, et non de ces variables. |

### Groupe 5 — Accès et réseau {#group-5--access--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Public par défaut — Chibisafe est une interface utilisateur de téléchargement de fichiers directement consultée. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via VPC. |
| `enable_iap` | `false` | Exiger la connexion Google. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets. `NODE_ENV=production` et `HOST=0.0.0.0` sont définis automatiquement. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 7 — Sauvegarde et maintenance {#group-7--backup--maintenance}

| Variable | Par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (en UTC). Comme il n'y a pas de base de données Cloud SQL, le job `SERVICE-files-export` archive le dossier `/data` sur le disque partagé (avec une copie vérifiée de chaque fichier SQLite) et copie le bucket. |
| `backup_retention_days` | `7` | Rétention ; à augmenter pour la production ou la conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restauration à partir d'une archive de fichiers lors du déploiement, vers un nouveau site uniquement et depuis le bucket de sauvegardes uniquement — voir [App_CloudRun](App_CloudRun.md). |

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard Cloud Build / Cloud Deploy d'App_CloudRun — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape dispose de sa propre base de données, de ses buckets et de ses fichiers, et démarre vide : le contenu actuel du site reste là où il est et n'est pas copié.

### Groupe 9 — Scripts SQL personnalisés {#group-9--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`, `custom_sql_scripts_use_root` sont transmis au socle mais sont des opérations nulles — Chibisafe n'a pas de base de données SQL (`database_type =
NONE`).

### Groupe 10 — Équilibreur de charge, CDN et rétention d'images {#group-10--load-balancer-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner un équilibreur de charge HTTPS global + Cloud Armor WAF. |
| `admin_ip_ranges` | `[]` | Plages CIDR exemptées des règles WAF. |
| `application_domains` | `[]` | Noms de domaine personnalisés pour l'équilibreur de charge HTTPS. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'équilibreur de charge HTTPS. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Stockage, système de fichiers et Redis (inerte) {#group-11--storage-filesystem--redis-inert}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionne le bucket `storage` toujours présent. |
| `storage_buckets` | `[]` | Buckets GCS supplémentaires au-delà du bucket de données auto-provisionné. |
| `enable_nfs` | `true` | Doit rester `true` sur Cloud Run : la base de données SQLite, les téléchargements et les logs de Chibisafe résident sous `/data`, et GCS FUSE ne peut pas héberger une base de données SQLite. |
| `nfs_mount_path` | `/data` | Chemin de montage à l'intérieur du conteneur (pertinent uniquement si `enable_nfs` est défini). |
| `gcs_volumes` | `[]` | Montages de volume GCS Fuse supplémentaires. Le bucket Chibisafe `storage` est automatiquement ajouté à `/data`. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `enable_redis` | `true` (reflété, **inerte**) | Déclaré uniquement pour la parité de convention de la Fondation — `main.tf` transmet toujours `enable_redis = false` à App_CloudRun quelle que soit cette valeur. Chibisafe n'a pas de dépendance Redis. |

### Groupe 12 — Backend de base de données (non applicable) {#group-12--database-backend-not-applicable}

`database_type` est fixé à `NONE` par `Chibisafe_Common`. Toutes les autres variables du Groupe 12 — `sql_instance_name`, `sql_instance_base_name`, `database_password_length`, `application_database_name`, `application_database_user`, `db_password_env_var_name`, `db_host_env_var_name`, `db_user_env_var_name`, `db_name_env_var_name`, `db_port_env_var_name`, `service_url_env_var_name`, `enable_mysql_plugins`/`mysql_plugins`, `enable_postgres_extensions`/`postgres_extensions`, `enable_auto_password_rotation`/`rotation_propagation_delay_sec` — sont déclarées uniquement pour la mise en miroir de la convention de la Fondation et n'ont aucun effet sur ce module.

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Aucun job par défaut n'est injecté ; à utiliser uniquement pour des tâches de chargement de données personnalisées. |
| `cron_jobs` | `[]` | Jobs Cloud Run planifiés récurrents ; aucun par défaut. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/health`, délai initial de 15s | La sonde de démarrage effective et active (voir §3). |
| `liveness_probe` | HTTP `/api/health`, délai initial de 30s | La sonde de vivacité effective et active. |
| `startup_probe_config` | HTTP `/api/health`, activée | **Inerte pour ce module** — le socle d'App_CloudRun préfère toujours la sonde `startup_probe` spécifique à l'application fournie via `application_config` à cette variable autonome, donc la modifier n'a aucun effet sur la sonde déployée. |
| `health_check_config` | HTTP `/api/health`, activée | Même inertie que `startup_probe_config` — `liveness_probe` (Groupe 14, ci-dessus) est ce qui est réellement déployé. |
| `uptime_check_config` | `{ enabled=false, path="/api/health" }` | Test de disponibilité Cloud Monitoring ; désactivé par défaut. |
| `alert_policies` | `[]` | Règles d'alerte métrique. |

### Groupe 23 — VPC Service Controls et Audit Logging {#group-23--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `organization_id` | `""` | Remplacement pour les projets imbriqués dans des dossiers. |
| `enable_audit_logging` | `false` | Logs d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Renvoyées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_url` | URL de l'interface web de Chibisafe (servie sur `/`). La même origine sert l'API REST sous `/api`, la référence OpenAPI sur `/docs` et les fichiers importés par leur nom. |
| `api_url` | URL de base de l'API REST (`<service_url>/api`), pour les clients d'upload et les scripts ; `GET <api_url>/health` renvoie `200 {"status":"yes"}`. |
| `service_name` | Nom du service Cloud Run. |
| `chibisafe_url` | Alias de `service_url` (l'interface web) ; accessible uniquement depuis le même VPC lorsque `ingress_settings` est `internal`. |
| `service_location` | Région où s'exécute le service. |
| `stage_services` | URLs du service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du répartiteur de charge HTTPS externe (lorsque `enable_cloud_armor` est activé). |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `initialization_jobs` | Noms d'éventuels jobs d'initialisation personnalisés. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation des audits et statut CMEK. |

Notez l'absence de sortie pour le secret du mot de passe administrateur — contrairement à `Chibisafe_GKE` (qui expose `chibisafe_api_key_secret_id`), ce module ne fait pas remonter le nom du secret généré ; vous le trouverez via `gcloud secrets list
--filter="name~chibisafe"`.

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment de la planification.** Ce module transmet sa configuration au moteur de base [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment de la planification — un `container_port`/`timeout_seconds`/`backup_retention_days` hors de portée, un runtime `gen1` combiné à `gcs_volumes`, un `traffic_split` invalide. Une configuration invalide fait échouer le **plan** avec une erreur claire et nommée avant la création de toute ressource, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'à l'apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| Modèle de persistance | GCS Fuse `/data` (seule option de ce module) | Critique | SQLite sur les sémantiques de verrouillage de fichiers POSIX de GCS Fuse n'est pas entièrement sûr en cas d'écritures soutenues/concurrentes. Les métadonnées du module recommandent explicitement `Chibisafe_GKE` (PVC de bloc) pour un stockage de production durable ; utilisez cette variante Cloud Run uniquement pour les téléchargeurs légers/à faible trafic. |
| `max_instance_count` | `1` | Critique | Chibisafe est une application SQLite à un seul rédacteur ; la mise à l'échelle au-delà d'une instance risque de corrompre la base de données SQLite sur le montage GCS Fuse partagé par des rédacteurs concurrents. |
| `startup_probe` / `liveness_probe` `path` | `/api/health` | Moyen | `/api/health` est un 200 littéral via le proxy vers le backend. `/` est l'interface web, dont le code d'état est le choix du front-end, donc une sonde à cet endroit n'est pas un signal de santé fiable. |
| `container_port` | `8000` | Moyen | `18000`/`18001` entrent en collision avec les ports internes du backend/front-end et le conteneur refuse de démarrer. |
| Taille du bloc de téléchargement | réduire à 25–30 Mo dans les paramètres du tableau de bord | Moyen | La limite de 32 Mio du corps de requête HTTP/1 de Cloud Run rejette les blocs par défaut de ~81 Mo de Chibisafe, de sorte que les téléchargements de fichiers de plus de 32 Mio échouent (dérivé de la source en amont, non mesuré en direct). |
| `enable_api_key` | `true` pour tout déploiement en dehors d'un réseau de confiance | Élevé | Avec `ingress_settings = all` (la valeur par défaut) et `enable_api_key = false`, la garde-fou au moment de la planification rejette la configuration ; sans cela, le compte `admin` conserverait le mot de passe bien connu en amont `admin` jusqu'à ce que quelqu'un le change. |
| `ingress_settings` | `all` | Moyen | Confirmez que votre copie de travail de ce module n'a pas régressé à `internal` — un bug historique de copier-coller à l'échelle de la flotte a fait que plusieurs `ingress_settings` de modules par défaut étaient `internal`, ce qui rendrait ce téléchargeur de fichiers public complètement inaccessible malgré la réussite des tests de santé. |
| `startup_probe_config` / `health_check_config` | laisser tel quel ; comprendre qu'ils sont inertes | Faible | La fondation d'App_CloudRun préfère toujours les `startup_probe`/`liveness_probe` spécifiques à l'application fournis via `application_config` à ces variables autonomes lorsque les deux sont présentes, donc la modification de ces deux n'a aucun effet sur la sonde déployée. |
| `enable_cloudsql_volume` | `false` (seule valeur qui compte) | Faible | `main.tf` code en dur `false` à la Fondation, quelle que soit la valeur de cette variable ; Chibisafe n'a pas de base de données Cloud SQL. |
| `enable_redis` | toute valeur (inerte) | Faible | `main.tf` transmet toujours `enable_redis = false` — la modification de cette variable n'a aucun effet ; ne vous y fiez pas pour ajouter la connectivité Redis. |
| `memory_limit` / `min_instance_count` / `container_protocol` descriptions | ignorer le libellé | Faible | Le texte de description de ces variables fait référence à des "index vectoriels", des "collections", du "chargement d'index" et du "gRPC" — un copier-coller résiduel d'un modèle de module de base de données vectorielle. Chibisafe est un téléchargeur de fichiers qui n'a rien de tout cela ; les valeurs par défaut numériques/chaînes elles-mêmes (`1Gi`, `1`, `http1`) sont correctes et non affectées. |
| `database_type` / `db_*` / `sql_instance_*` variables | `NONE` / inertes | Faible | Chibisafe n'a pas de base de données SQL ; celles-ci n'existent que pour la mise en miroir des variables de la Fondation et sont ignorées silencieusement. |
| `enable_api_key` découvrabilité du secret | utiliser `gcloud secrets list --filter="name~chibisafe"` | Faible | Le `outputs.tf` de ce module n'expose pas le nom du secret généré comme sortie (contrairement au `chibisafe_api_key_secret_id` de `Chibisafe_GKE`). |

---

Pour le comportement de la fondation référencé partout — identité de service,
mise à l'échelle et concurrence, ingress et équilibrage de charge, CI/CD, Cloud Armor, IAP,
Autorisation binaire, VPC-SC, sauvegardes et mise en miroir d'images — voir
**[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à Chibisafe
partagée avec la variante GKE se trouve dans le module `Chibisafe_Common`
(`modules/Chibisafe_Common/README.md`) ; la variante GKE elle-même est
documentée dans **[Chibisafe_GKE](Chibisafe_GKE.md)**.

## Guides associés {#related-guides}

- [Lab pratique : Chibisafe sur Cloud Run](../labs/Chibisafe_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Chibisafe sur GKE Autopilot](Chibisafe_GKE.md) — la même application sur Kubernetes, pour quand vous avez besoin de l'autre cible de déploiement.
- [Chibisafe Common — Configuration d'application partagée](Chibisafe_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Gokapi sur Google Cloud Run](Gokapi_CloudRun.md), [Cloudreve sur Google Cloud Run](Cloudreve_CloudRun.md) dans la solution **Partage et transfert de fichiers**.
