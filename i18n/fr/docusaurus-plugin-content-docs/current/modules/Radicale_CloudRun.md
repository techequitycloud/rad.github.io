---
title: "Radicale sur Google Cloud Run"
description: "Référence de configuration pour déployer Radicale sur Google Cloud Run avec le module RAD — variables, architecture, mise en réseau et exploitation."
---

<!-- translated-from: docs/modules/Radicale_CloudRun.md @ 2ea88681 sha256:e33560d99604 -->

# Radicale sur Google Cloud Run {#radicale-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Radicale_CloudRun.png" alt="Radicale sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Radicale est un **serveur CalDAV/CardDAV** open-source et auto-hébergé pour
la synchronisation de calendriers et de contacts. C'est une application WSGI
légère, en pur Python, sans framework ni base de données. Elle stocke chaque
calendrier et carnet d'adresses sous forme de simples fichiers iCalendar/vCard
sur disque. Ce module déploie Radicale sur **Cloud Run v2**, par-dessus la base
[App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure
Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Radicale, ainsi que
sur la manière de les explorer et de les exploiter depuis la console Google
Cloud et la ligne de commande. Pour les mécanismes communs à toutes les
applications Cloud Run — identité de service, trafic entrant (ingress) et
répartition de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP,
Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du
déploiement —, consultez le [guide du socle App_CloudRun](App_CloudRun.md) plutôt
que de les répéter ici.

---

## Ce que coûte Radicale sur RAD, et comment cela se compare {#what-radicale-costs-on-rad-and-how-that-compares}

**Exécuter Radicale dans votre propre projet Google Cloud coûte environ 17,58 $/mois en infrastructure, plus des frais de module uniques de 40 crédits RAD** (dimensionné à 1 vCPU / 1 Go sur une instance Cloud Run à mise à l'échelle à zéro). RAD facture les frais de module une seule fois, au moment du déploiement, et plus jamais lors d'une mise à jour (Update). Les builds sont inclus dans le prix ; l'utilisation de Google Cloud proprement dite est facturée sur votre propre compte de facturation au tarif public de Google. Sur un projet **géré par RAD**, les mêmes ressources sont mesurées en crédits à l'heure au tarif public majoré de la marge de RAD — soit environ 16 crédits/jour — et les frais de module sont réduits de 10 %, à 36 crédits. Consultez la section « Mettre en pause gratuitement » ci-dessous pour découvrir comment un déploiement de Radicale géré par RAD peut être arrêté sans coût d'exécution jusqu'à ce que vous en ayez à nouveau besoin (ou consultez le [guide GKE](Radicale_GKE.md) si vous avez besoin de Kubernetes).

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| Élément | Propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 40 crédits (une seule fois) | 36 crédits (une seule fois) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois civil UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué (jusqu'à 10 builds échoués par jour UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût d'exécution Google Cloud | ~17,58 $/mois, facturé sur votre propre compte de facturation au tarif public de Google | ~16 crédits/jour, mesurés à l'heure au tarif public + marge de RAD |

Votre premier déploiement réussi sur RAD est exempt des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | $ US/mois (tarif public Google, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 1 Go (scaleToZero) | 11,58 |
| Cloud NAT et mise en réseau | 5 |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 |
| **Total** | **17,58 $** |

### Comment cela se compare {#how-it-compares}

- Nous n'avons pas pu vérifier de prix SaaS commercial actuel et directement comparable pour ce projet open-source exact, la comparaison honnête est donc un serveur nu auto-géré : Hetzner CPX22 (2 vCPU/4 Go, ~24 $/mois), un Droplet DigitalOcean 2 vCPU/4 Go (~24 $/mois), ou une instance GCP Compute Engine e2-standard-2 (2 vCPU/8 Go, ~49 $/mois). L'empreinte de cette application (1 vCPU ou moins, 1 Go ou moins) est inférieure à n'importe laquelle de ces catégories, une machine nue auto-gérée dimensionnée en conséquence coûterait donc moins cher que les chiffres ci-dessus — mais vous auriez toujours à votre charge chaque correctif, sauvegarde et mise à jour de sécurité.
- RAD **ne** prétend pas battre un VPS nu sur le prix affiché — ce n'est généralement pas le cas. Ce que RAD ajoute pour un montant similaire ou comparable, c'est une base de données gérée, des identifiants stockés dans Secret Manager, de la surveillance et une mise à jour (Update) en un clic, ce qu'aucun VPS nu ne vous offre gratuitement.
- Sur un VPS nu, c'est vous qui appliquez les correctifs de sécurité du système d'exploitation et de la base de données, qui effectuez et testez les sauvegardes, et qui renouvelez les certificats ; Cloud SQL géré, Secret Manager et la surveillance de RAD gèrent ces trois aspects pour vous.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'option phare sur un projet **géré par RAD**, et elle est gratuite pendant la pause. Supprimer un projet géré par RAD commence par dissocier sa facturation, puis demande à Google de supprimer le projet lui-même — via la suppression différée (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression d'un module unique, cela ne supprime pas la base de données, une machine virtuelle ou la ressource de calcul une par une : l'ensemble du projet s'arrête simplement et, la facturation étant déjà dissociée, rien n'est facturé pendant qu'il est en attente.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration — dans un délai de 30 jours, et uniquement par le propriétaire du projet — demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à lancer une mise à jour (Update) sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été individuellement détruit, cette mise à jour trouve les mêmes ressources déjà présentes : il s'agit d'une vérification, non d'une reconstruction, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), une restauration ne coûte donc normalement aucun crédit. Ce que cela nécessite : vous devez être propriétaire du projet (et pas seulement confier sa facturation à RAD), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement — et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil plancher du palier (100 crédits pour le palier bac à sable [sandbox] utilisé par la plupart pour l'étude et la démo conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

**Une lacune réelle :** les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression différée Cloud Storage, telle que configurée par le module), ne comptez donc pas sur le bucket de sauvegarde une fois que vous supprimez le projet — même si le projet lui-même est récupérable pendant 30 jours. Si vous avez personnalisé ce déploiement et souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (vers Google Drive ou un bucket hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Ne payer que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'autre levier, pour un **propre projet** (ou un projet géré par RAD dont la fenêtre de restauration de 30 jours est expirée), est de supprimer Radicale purement et simplement et de le redéployer plus tard. Un redéployement facture à nouveau les frais de module (les builds sont inclus) — **40 crédits** au total pour ce module.

La suppression ne fait économiser de l'argent que si Radicale devait autrement rester inutilisé assez longtemps pour compenser ce coût de redéployment par rapport à son propre coût d'exécution — pour ce module, cela représente environ 8 jours ou plus d'inactivité, sur la base de son propre coût d'exécution de 17,58 $/mois mentionné ci-dessus. La plus grande partie de ce coût d'exécution provient généralement de la base de données et de toute machine virtuelle de fichiers/cache partagée, et elles ne s'arrêtent que lorsque plus rien dans le projet ne les utilise ; supprimer cette application seule ne fait donc économiser que sa propre part de calcul si quelque chose d'autre partage le projet.

**Conservez d'abord les données :** les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, copiez donc la dernière sauvegarde à l'extérieur avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur lance une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour lui-même. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation s'interrompt et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** prix publics de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres de RAD et les estimations de crédits journaliers ; [Resource Manager : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration.

## 1. Vue d'ensemble {#1-overview}

Radicale s'exécute sous la forme d'un conteneur WSGI Python unique sur Cloud Run v2. Le
déploiement relie un ensemble restreint et ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Processus Python unique, 1 vCPU / 1 Go par défaut, mise à l'échelle à zéro (scale-to-zero) |
| Base de données | aucun | Radicale stocke chaque collection sous forme de simples fichiers — aucune instance Cloud SQL n'est créée |
| Stockage d'objets | Cloud Storage | Un bucket `storage` est monté sur `/var/lib/radicale` via GCS FUSE — source de vérité unique pour toutes les données |
| Cache et file d'attente | aucun | Radicale n'a aucune dépendance envers Redis ou une file d'attente |
| Secrets | Secret Manager | Un vrai `ADMIN_PASSWORD` généré — Radicale ne fournit aucun compte administrateur par défaut |
| Trafic entrant (Ingress) | URL Cloud Run | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses utiles à connaître d'emblée :**

- **Aucune base de données d'aucune sorte.** `Radicale_Common` résout `database_type =
  "NONE"` — Radicale est un stockage en pur système de fichiers.
- **Build personnalisé en surcouche légère.** `Radicale_Common` superpose un point d'entrée cloud
  sur l'image officielle `ghcr.io/kozea/radicale` via Cloud Build, puis
  met en miroir le résultat dans Artifact Registry.
- **Pas de compte admin par défaut — un vrai secret généré.** Contrairement aux applications qui
  fournissent des identifiants de première connexion connus de tous, l'authentification de Radicale
  utilise par défaut `denyall` jusqu'à sa configuration. `Radicale_Common` génère et injecte un véritable
  `ADMIN_PASSWORD` à chaque déploiement (voir le
  [guide commun](Radicale_Common.md)).
- **`max_instance_count` épinglé sur `1`, `min_instance_count` par défaut sur
  `0`.** Le backend de stockage de Radicale n'est pas conçu pour un accès
  simultané multi-instance, mais il n'a pas de base de données ni d'index à réchauffer au démarrage,
  de sorte que la mise à l'échelle à zéro est sûre et rapide.
- **Un nouveau calendrier peut être créé avec `MKCALENDAR` ; `MKCOL` avec un corps (body) est bloqué à la périphérie — lire la section §3.**
  Un client de calendrier qui envoie `MKCALENDAR` peut créer des calendriers. Un nouveau
  carnet d'adresses et la propre page web de Radicale utilisent `MKCOL` avec un corps (body), ce que
  rejette le frontal Cloud Run de Google avant qu'il n'atteigne le conteneur. Un
  job d'initialisation par défaut crée un calendrier et un carnet d'adresses — voir ci-dessous.

---

## 2. Services Google Cloud et méthodes d'exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services
et des ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Radicale {#a-cloud-run--the-radicale-service}

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux
  et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence et la répartition
du trafic.

### B. Cloud Storage — la source de vérité unique {#b-cloud-storage--the-single-source-of-truth}

Le bucket `storage` est monté sur `/var/lib/radicale` via GCS FUSE. Chaque
calendrier, carnet d'adresses, élément et les fichiers htpasswd/config générés y résident —
la perte de ce bucket entraîne la perte de tout l'état de Radicale.

- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~radicale"
  gcloud storage ls "gs://<bucket-name>/collections/collection-root/"
  ```

### C. Secret Manager {#c-secret-manager}

- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~radicale"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

### D. Réseau et trafic entrant (Ingress) {#d-networking--ingress}

- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  ```

### E. Cloud Logging et surveillance (Monitoring) {#e-cloud-logging--monitoring}

- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Radicale {#3-radicale-application-behaviour}

- **Pas de configuration de base de données au premier déploiement.** Il n'y a pas de job `db-init` — Radicale
  n'a aucune base de données à amorcer.
- **`seed-default-collections` s'exécute au moment du déploiement.** Un job d'initialisation
  unique (`execute_on_apply = true`) écrit un « Calendrier par défaut »
  et un « Carnet d'adresses par défaut » directement sur le volume de stockage pour l'utilisateur
  administrateur, contournant entièrement HTTP. Ceci existe en raison d'une limitation réelle de la
  plate-forme — voir l'encadré ci-dessous.
- **Pas de compte administrateur par défaut.** L'authentification de Radicale utilise par défaut `denyall`
  jusqu'à ce qu'un fichier htpasswd existe. `Radicale_Common` génère un véritable
  `ADMIN_PASSWORD` et le point d'entrée cloud écrit à la fois la configuration INI et une
  entrée htpasswd en bcrypt **à chaque démarrage** (pas seulement au premier démarrage — il n'y a pas
  de table d'utilisateurs à vérifier pour savoir si l'initialisation a déjà eu lieu).
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/` — la redirection
  non authentifiée `302` de Radicale vers son interface web, traitée comme saine par les deux types
  de sondes.
- **Inspecter l'exécution du job :**
  ```bash
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

### ⚠ MKCOL est bloqué par le frontal de Cloud Run — la chose la plus importante à savoir sur ce module {#-mkcol-is-blocked-by-cloud-runs-frontend--the-most-important-thing-to-know-about-this-module}

La création d'une **nouvelle** collection (calendrier ou carnet d'adresses) via le protocole
standard CalDAV/CardDAV nécessite la méthode HTTP WebDAV `MKCOL`. Confirmé en conditions réelles
grâce à un débogage approfondi mené sur trois tentatives de déploiement distinctes :

- **Le frontal Cloud Run de Google (GFE) rejette `MKCOL` à la périphérie** avec une page d'erreur
  générique de Google « 400 Bad Request » — la requête n'atteint jamais le conteneur Radicale.
  Toutes les autres méthodes (GET, PUT, PROPFIND) passent sans problème ; ceci est spécifique à MKCOL.
- Les services Cloud Run n'ont **aucun accès shell/exec**, il n'y a donc pas non plus de solution de
  contournement manuelle a posteriori pour l'opérateur.
- Un client qui crée un calendrier avec `MKCOL` et un corps (body) ne le peut pas ; l'interface web
  propre à Radicale en fait partie. Un client qui envoie `MKCALENDAR` le peut (voir ci-dessous).

**La solution :** le job d'init `seed-default-collections` par défaut de `Radicale_Common`
écrit la structure de répertoires des collections directement sur le volume de stockage —
un conteneur simple avec accès au système de fichiers, sans couche HTTP/GFE impliquée. Cela s'exécute
automatiquement à chaque déploiement (`execute_on_apply = true`) et amorce (seed) un
« Calendrier par défaut » et un « Carnet d'adresses par défaut » pour l'utilisateur administrateur.
Vérifié en direct : une requête `PROPFIND` sur le principal de l'administrateur liste correctement les
deux collections, et un vrai `VEVENT` peut être `PUT` et `GET` avec succès.

**Davantage de calendriers : `MKCALENDAR` fonctionne (26-12-2026).** Jusqu'à cette date, cela échouait
également pour une autre raison : Radicale construit une nouvelle collection dans un dossier temporaire
et le renomme, et le montage du bucket refusait de renommer un dossier contenant des fichiers
(`500`, journal : « too many objects to be renamed »). Le montage dispose désormais de l'option
`rename-dir-limit=100000`. Mesuré sur un nouveau site : `MKCALENDAR` avec un corps
`201` (une deuxième fois `409`), un événement `PUT` `201` et `GET` `200`, le calendrier
dans `PROPFIND`, `DELETE` d'un calendrier `200`, aucune erreur dans le journal.

**Davantage de carnets d'adresses : toujours impossible depuis un client.** `MKCOL` avec un corps
est le seul moyen standard d'en créer un, et il se voit toujours refuser `400` par le frontal de
Google (mesuré le même jour). Fournissez soit une entrée personnalisée
`initialization_jobs` qui les écrit de la même manière que le job d'amorçage (seed), soit utilisez
`Radicale_GKE`, dont le service d'équilibrage de charge L4 simple n'a pas de restriction MKCOL.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plate-forme de déploiement. Seuls
les paramètres spécifiques ou notables pour Radicale sont listés ; toutes les autres entrées sont
héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `radicale` | Nom de base pour les ressources. |
| `application_display_name` | `Radicale` | Nom explicite affiché dans l'interface de la plate-forme et la console Cloud Run. |
| `application_version` | `latest` | Résout vers le build épinglé `RADICALE_VERSION=3.7.7` — les tags GHCR n'ont pas de préfixe `v`. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_port` | `5232` | Port par défaut natif de Radicale. |
| `min_instance_count` / `max_instance_count` | `0` / `1` | Mise à l'échelle à zéro (scale-to-zero) ; `max` est impérativement épinglé à `1`. |
| `cpu_always_allocated` | `false` | Conserver le processeur entre les requêtes (facturation basée sur les instances). Nécessaire pour les tâches que l'application effectue sans requête : planificateurs, workers de files d'attente, jobs chronométrés. Par défaut `false` : processeur uniquement pendant le traitement d'une requête, ce qui coûte moins cher. |
| `enable_image_mirroring` | `true` | Met en miroir l'image construite dans Artifact Registry (évite les limites de taux GHCR). |
| `container_protocol` | `http1` | Correct — Radicale dessert du HTTP/1.1 en clair. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `storage_buckets` | un bucket `storage` | Monté sur `/var/lib/radicale` via GCS FUSE — la source de vérité unique pour tout l'état de Radicale. |
| `gcs_volumes` | `[]` | Le montage de bucket `storage` est ajouté automatiquement ; utilisez ceci uniquement pour des volumes *supplémentaires*. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixé par `Radicale_Common` — Radicale n'a aucune base de données d'aucune sorte. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `seed-default-collections` (injecté par `Radicale_Common`) | Contourne la restriction MKCOL de Cloud Run — voir la section §3. Les jobs que vous ajoutez s'exécutent en parallèle de ceux intégrés ; un job portant le même nom remplace le job intégré. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | HTTP `/` | Redirection 302 non authentifiée de Radicale vers son interface web ; les deux types de sondes considèrent que les codes 2xx–3xx indiquent un état sain. |

---

## 5. Sorties {#5-outputs}

| Sortie | Description |
|---|---|
| `service_name` / `radicale_url` | Nom du service Cloud Run et URL interne/publique (remarque : cette sortie se nomme `radicale_url` et non `service_url`). |
| `storage_buckets` | Le bucket `storage` sauvegardant `/var/lib/radicale`. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `initialization_jobs` | Noms des jobs d'initialisation créés (inclut `seed-default-collections`). |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| Création de nouvelles collections via un client CalDAV/CardDAV | Calendriers : tout client qui envoie `MKCALENDAR`. Carnets d'adresses : le défaut amorcé (seeded), une entrée `initialization_jobs` propre, ou `Radicale_GKE` | **Élevé** | `MKCOL` avec un corps (body) est rejeté à la périphérie de Cloud Run (GFE) avant d'atteindre le conteneur, de sorte qu'un nouveau carnet d'adresses ne peut pas être créé par un client, et l'interface web propre de Radicale ne peut créer aucune collection. `MKCALENDAR` fonctionne depuis le 26-12-2026 — voir la section §3. |
| `max_instance_count` | Laisser sur `1` | **Critique** | Le backend de stockage de Radicale utilise le verrouillage de fichiers au niveau du système d'exploitation et n'est pas conçu pour un accès simultané multi-instance ; augmenter cette valeur risque de corrompre les données. |
| Identifiant administrateur | Récupérer depuis Secret Manager après le premier déploiement | **Critique** | Contrairement aux applications disposant d'un identifiant par défaut bien connu, Radicale génère un véritable secret — il est impossible de se connecter tant que vous n'avez pas récupéré `ADMIN_PASSWORD`. |
| `stateful_pvc_enabled` (non applicable sur Cloud Run) | Utiliser `Radicale_GKE` pour la production | Moyen | Le montage GCS FUSE de Cloud Run présente des sémantiques de verrouillage de fichiers plus faibles que celles attendues par le backend de stockage de Radicale ; acceptable uniquement parce que la concurrence est limitée à 1 instance. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service,
mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor,
IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir d'images —, consultez
**[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à Radicale et
partagée avec la variante GKE est décrite dans **[Radicale_Common](Radicale_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Radicale sur Cloud Run](../labs/Radicale_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Radicale sur GKE Autopilot](Radicale_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Radicale Common — Configuration d'application partagée](Radicale_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Monica sur Google Cloud Run](Monica_CloudRun.md), [Cal.diy sur Google Cloud Run](CalDiy_CloudRun.md), [ActualBudget sur Google Cloud Run](ActualBudget_CloudRun.md) dans la solution **Personal Organiser**.
