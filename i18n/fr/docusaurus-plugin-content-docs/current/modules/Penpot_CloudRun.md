---
title: "Penpot sur Google Cloud Run"
description: "Référence de configuration pour déployer Penpot sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Penpot_CloudRun.md @ 21814840 sha256:3bda1523982b -->

# Penpot sur Google Cloud Run {#penpot-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Penpot_CloudRun.png" alt="Penpot on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Ce document fournit une référence complète pour le module `modules/Penpot_CloudRun`. Il couvre l'architecture, IAM, les variables de configuration, les comportements spécifiques à Penpot et les modèles opérationnels pour déployer Penpot sur Google Cloud Run (v2).

---

## Coût de Penpot sur RAD et comparaison {#what-penpot-costs-on-rad-and-how-that-compares}

**Pour une équipe de conception de dix personnes, Penpot sur le module Cloud Run de RAD coûte environ 99 $ par mois sans licence par utilisateur.** Le forfait illimité hébergé de Penpot coûte environ 70 $ par mois pour dix éditeurs (plafonné à 175 $ quelle que soit la taille de l'équipe) ; consultez la section **Comparaison** pour voir ce que RAD concède en échange. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si vous n'en avez besoin qu'occasionnellement — pour préparer une certification, une démo, une activité saisonnière — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que ces 99 $ US deviennent quelques dollars par mois. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11 $ US au prix de la recharge) | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **67 crédits par jour**, soit environ 2 010 par mois (environ 201 $ US au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge ponctuelle, et moins pour un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 2x vCPU / 2 Gio (scaleToZero) | 28,37 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **environ 99 $ US** |

- Cloud SQL et Cloud Run coûtent le même prix en africa-south1 (Johannesburg) ; la VM coûte environ 10 % de plus.
- **La mise à l'échelle à zéro est la valeur par défaut.** La ligne Cloud Run ci-dessus reflète déjà ce coût ; le réglage `min_instance_count = 1` maintient une instance chaude et augmente cette ligne, en échange de l'absence de démarrages à froid.
- **Évitez Filestore pour un petit déploiement.** Le module utilise par défaut une petite VM NFS/cache. La plus petite instance de Filestore est de 1 Tio, ce qui coûte environ 164 $ US par mois à elle seule.

### Comment cela se compare {#how-it-compares}

- **Penpot vend sa propre formule hébergée Unlimited** : **7 $ US par éditeur et par mois**, plafonnée à **175 $ US/mois** quelle que soit la taille de l'équipe (penpot.app/pricing, 8 octobre 2026) — environ 70 $ US/mois pour dix éditeurs. Il existe également une formule Professional gratuite, plafonnée à 8 membres d'équipe pour la collaboration en temps réel.
- Le chiffre RAD relatif au projet géré par vos soins est plus élevé en termes financiers car il s'agit d'une infrastructure dédiée — une instance Cloud SQL dédiée et des services Cloud Run, ainsi que le bus d'événements Redis obligatoire pour la collaboration en temps réel — plutôt que d'une tranche du cloud multi-locataire de Penpot.
- Un VPS nu — un Hetzner CPX22 ou un Droplet DigitalOcean 2 vCPU / 4 Go, tous deux à environ 24 $ US/mois — surclasse les deux chiffres RAD, au prix d'avoir à exécuter vous-même PostgreSQL, Redis, les sauvegardes et les correctifs.
- Si Penpot doit rester actif sans passer à zéro, ou s'exécuter aux côtés d'autres charges de travail Kubernetes, consultez plutôt le [guide GKE](Penpot_GKE.md) — environ 143 $ par mois dans votre propre projet, ou 3 390 crédits (environ 271 à 339 $) par mois dans un projet géré par RAD.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Penpot s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'ensemble du projet et le restaurer dans les 30 jours pour presque rien.** Cela convient beaucoup mieux à un usage occasionnel — préparation d'une certification, environnement de démo, activité saisonnière — que l'exécution continue de Penpot.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment ça marche.** La suppression d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. Comme la facturation est déjà déliée, rien n'est facturé pendant cette attente. Contrairement à la suppression d'un module, cela ne supprime pas Cloud SQL, aucune VM ou Cloud Run un par un — l'ensemble du projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google de récupérer le projet et de rattacher son compte de facturation, puis vous demande d'exécuter **Mettre à jour** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, et non les 201 $ par mois nécessaires pour le maintenir en permanence.**
  Déployez Penpot, utilisez-le pendant un moment, puis supprimez le projet. Restaurez-le la prochaine fois que
  vous en aurez besoin, confirmez avec Update et supprimez-le à nouveau lorsque vous avez terminé. Vous payez seulement
  les frais de module une seule fois et le temps pendant lequel Penpot a réellement été en ligne.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (pas un projet que vous apportez et dont RAD ne gère que la facturation), et vous le restaurez vous-même dans les 30 jours — après cela, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier sandbox qui convient à la plupart des utilisations d'étude et de démonstration). Google indique que la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.
- **Un vrai manque : le bucket de sauvegarde ne survit pas.** Les sauvegardes de Penpot sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression différée Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez apporté des modifications à Penpot que vous souhaitez conserver, extrayez une sauvegarde (vers Google Drive ou vers un bucket hors du projet) avant de procéder à la suppression, de la même manière que pour le workflow de redéploiement ci-dessous. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Cloud Run se met déjà à l'échelle à zéro entre les requêtes. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la fenêtre de 30 jours passée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Le coût d'un nouveau déploiement.** À nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $), car RAD recrée le projet et les
  services partagés avant Penpot. La suppression ne fait réaliser des économies qu'à partir du moment où Penpot serait resté
  inutilisé pendant environ 4 jours ou plus, que ce soit dans votre propre projet (environ
  3,29 $ par jour) ou dans un projet géré par RAD (67 crédits par jour).
- **La majeure partie du coût d'exécution provient généralement de la base de données et de la machine virtuelle partagée de fichiers/cache.**
  Elles ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise.
  Par conséquent, supprimer Penpot alors qu'un autre service partage le
  projet ne permet d'économiser que la partie calcul propre à Penpot.
- **Conservez d'abord les données.** Les sauvegardes sont écrites dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, donc copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.
- **RAD ne recrée pas un déploiement supprimé pour vous** ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Tarifs publics de Google Cloud issus de l'API Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres à RAD et les estimations de crédits journaliers ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de suspension/restauration et les précisions concernant les objets Cloud Storage sans suppression différée ; [Tarifs de Penpot](https://penpot.app/pricing).

---

## 1. Vue d'ensemble du module {#1-module-overview}

Penpot est une plateforme de conception et de prototypage open-source, une alternative auto-hébergée à Figma. Elle propose l'édition de design vectoriel, le prototypage interactif, des bibliothèques de composants, des design tokens, la transmission aux développeurs avec inspection du code, ainsi qu'une collaboration multijoueur en temps réel via des WebSockets. `Penpot CloudRun` est un **module wrapper** construit par-dessus `App CloudRun`. Il utilise `App CloudRun` pour tout le provisionnement de l'infrastructure GCP et injecte la configuration d'application spécifique à Penpot, une architecture multi-service et la configuration du stockage des assets via `Penpot Common`.

**Capacités clés :**
*   **Calcul** : Cloud Run v2 (Gen2), trois services coordonnés — backend (API HTTP Clojure + serveur WebSocket), frontend (nginx servant une SPA React) et exporteur (Chromium sans interface pour l'export PDF/PNG/SVG). Le backend utilise par défaut 2 vCPU / 2 Gi.
*   **Persistance des données** : Cloud SQL **PostgreSQL 15**. Bucket de GCS pour les assets de design (polices, images, miniatures), accédé nativement via Workload Identity / ADC.
*   **Collaboration en temps réel** : Redis est **obligatoire** en tant que bus d'événements pub/sub WebSocket. Tous les réplicas du backend partagent l'état des événements via la base de données Redis 0. Sans Redis, l'édition multijoueur en temps réel s'interrompt dès qu'plus d'une instance de backend est en cours d'exécution.
*   **Sécurité** : Hérite du WAF Cloud Armor, d'IAP, de Binary Authorization et de VPC Service Controls de `App CloudRun`. Aucun secret au niveau de l'application n'est généré automatiquement par `Penpot Common`.
*   **Protocole** : `container_protocol` utilise `'http1'` par défaut ; définissez `'h2c'` (HTTP/2 en clair) pour le multiplexage WebSocket de bout en bout.
*   **CI/CD** : Pipeline d'images personnalisées Cloud Build par défaut ; livraison progressive Cloud Deploy en option.
*   **Contrôles de santé** : La sonde de démarrage (startup probe) utilise TCP sur le port 6060 (Penpot 2.x n'expose pas de point de terminaison de santé HTTP non authentifié). Le module expose également `startup_probe_config` et `health_check_config` ciblant `/api/health` pour les sondes de santé de l'équilibreur de charge.

**Identité du projet et de l'application**

| Variable | Groupe | Type | Valeur par défaut | Description |
|---|---|---|---|---|
| `project_id` | 1 | `string` | — | ID du projet GCP. **Obligatoire.** |
| `tenant_id` | 2 | `string` | `'demo'` | Suffixe court ajouté à tous les noms de ressources. |
| `support_users` | 2 | `list(string)` | `[]` | Destinataires des e-mails pour les alertes de surveillance. |
| `resource_labels` | 2 | `map(string)` | `{}` | Étiquettes appliquées à toutes les ressources provisionnées. |
| `region` | 1 | `string` | `'us-central1'` | Région GCP pour toutes les ressources. |
| `application_name` | 3 | `string` | `'penpot'` | Nom de ressource de base. Ne le modifiez pas après le déploiement initial. |
| `display_name` | 3 | `string` | `'Penpot - Open Source Design Tool'` | Nom explicite affiché dans la console GCP. |
| `description` | 3 | `string` | `'Penpot - Open-source design and prototyping tool for teams'` | Description du service Cloud Run. |
| `application_version` | 3 | `string` | `'latest'` | Tag de version de l'image Penpot appliqué aux trois services. `latest` installe la version 2.20.0, celle avec laquelle ce module a été testé. |

**Architecture du wrapper :** `Penpot CloudRun` appelle `Penpot Common` pour construire l'objet de configuration de l'application contenant les variables d'environnement spécifiques à Penpot, la configuration des sondes et les définitions multi-services pour le backend, le frontend et l'exporter. `module_storage_buckets` transporte le seau `penpot-assets` provisionné par `Penpot Common`. `scripts_dir` se résout en `abspath("${module.penpot_app.path}/scripts")` au moment de l'apply.

**Remarque sur PostgreSQL :** Penpot nécessite **PostgreSQL 15**. `database_type = "POSTGRES_15"` est la valeur par défaut et ne doit pas être changée pour MySQL ou SQL Server — le backend Clojure de Penpot ne prend en charge que PostgreSQL.

---

## 2. IAM et contrôle d'accès {#2-iam--access-control}

`Penpot_CloudRun` délègue tout le provisionnement IAM à `App_CloudRun`. Le compte de service Cloud Run, le compte de service Cloud Build, l'agent de service IAP et les ensembles de rôles de rotation des mots de passe sont identiques à ceux de `App_CloudRun`.

**Aucun secret au niveau de l'application :** `Penpot Common` ne génère pas automatiquement de secrets d'application (pas d'équivalent de `SECRET_KEY` ou `DIRECTUS_KEY`). Penpot gère ses propres clés de signature internes au moment de l'exécution. Le secret `DB_PASSWORD` est provisionné automatiquement par `App CloudRun`. Les secrets définis par l'utilisateur — y compris un mot de passe SMTP — peuvent être ajoutés via `secret_environment_variables`.

**Accès aux assets GCS :** Le backend Penpot lit et écrit les assets de design (images, polices, miniatures) dans le seau GCS `penpot-assets`. L'accès est accordé via la liaison Workload Identity du compte de service Cloud Run — aucun identifiant explicite n'est requis. `PENPOT_STORAGE_BACKEND=gcs` et `PENPOT_STORAGE_GCS_BUCKET_NAME` sont injectés automatiquement.

**Délai de propagation IAM de 120 secondes :** Hérité de `App CloudRun` — les services Penpot ne sont pas déployés tant que le délai n'est pas écoulé, ce qui évite les échecs de lecture des secrets lors du démarrage de la première révision.

Pour les tableaux de rôles complets et les détails IAP, de rotation de mot de passe et d'accès public, consultez la documentation `App_CloudRun`.

---

## 3. Configuration du service principal {#3-core-service-configuration}

### A. Calcul (Cloud Run) {#a-compute-cloud-run}

Le backend de Penpot est une application JVM Clojure. Les démarrages à froid nécessitent l'initialisation de la JVM et l'exécution des migrations de base de données par l'application, ce qui peut prendre entre 60 et 120 secondes au premier démarrage. `min_instance_count` utilise par défaut `0` (mise à l'échelle à zéro, priorité aux coûts) ; définissez-le sur `1` pour maintenir le backend chaud pour la collaboration en temps réel où les utilisateurs s'attendent à une connectivité instantanée.

**Protocole conteneur :** `container_protocol` utilise par défaut `'http1'`. Définissez `'h2c'` (HTTP/2 cleartext) pour activer le multiplexage WebSocket sur la même connexion pour l'édition collaborative en temps réel.

**Déploiement multi-service :** Le frontend (nginx, port 80) et l'exporter (Chromium sans tête) sont déployés en tant que services Cloud Run supplémentaires aux côtés du backend principal. La variable `PENPOT_PUBLIC_URI` est automatiquement définie sur l'URL du service frontend prédite. Pour les domaines personnalisés, mettez à jour `PENPOT_PUBLIC_URI` via `environment_variables` pour correspondre à l'URL réelle utilisée par les utilisateurs.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `deploy_application` | 4 | `true` | Définissez `false` pour un déploiement d'infrastructure uniquement (PostgreSQL, GCS, secrets). |
| `cpu_limit` | 4 | `'2000m'` | CPU par réplica de backend. 2 vCPU minimum pour la JVM + la gestion des WebSockets. |
| `memory_limit` | 4 | `'2Gi'` | Mémoire par réplica de backend. Augmentez à 4 Gi pour les grandes équipes ou les designs complexes. |
| `min_instance_count` | 4 | `0` | Nombre minimal de réplicas de backend. Augmentez à 1 ou plus pour la collaboration en temps réel. |
| `max_instance_count` | 4 | `1` | Nombre maximal de réplicas de backend. |
| `container_port` | 4 | `6060` | Port HTTP + WebSocket du backend Penpot. Ne pas modifier. |
| `execution_environment` | 4 | `'gen2'` | Gen2 requis pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | 4 | `3600` | Durée maximale des requêtes. Le délai d'attente long s'adapte aux opérations d'exportation de grande taille. |
| `enable_cloudsql_volume` | 4 | `true` | Se connecte à Cloud SQL via un socket Unix via le sidecar Auth Proxy. |
| `container_protocol` | 4 | `'http1'` | Définissez `'h2c'` pour un multiplexage WebSocket HTTP/2 de bout en bout. |
| `enable_image_mirroring` | 4 | `true` | Met en miroir les images Penpot dans Artifact Registry pour éviter les limites de taux de Docker Hub. |
| `traffic_split` | 4 | `[]` | Allocation de trafic canary/bleu-vert basée sur un pourcentage. |
| `service_annotations` | 4 | `{}` | Annotations Cloud Run avancées. |
| `service_labels` | 4 | `{}` | Libellés appliqués au service Cloud Run. |

**Différences par rapport aux valeurs par défaut de `App CloudRun` :**

| Variable | `App CloudRun` | `Penpot CloudRun` | Raison |
|---|---|---|---|
| `container_port` | `8080` | `6060` | Port natif du backend Penpot. |
| `memory_limit` | `'512Mi'` | `'2Gi'` | La JVM nécessite une marge mémoire plus importante que les applications Node.js/Python typiques. |
| `enable_image_mirroring` | `false` | `true` | Les images Penpot sont récupérées depuis Docker Hub ; la mise en miroir évite les limites de taux. |
| `timeout_seconds` | `300` | `3600` | Les opérations d'exportation volumineuses (PDF/PNG de designs complexes) peuvent prendre plusieurs minutes. |

### B. Penpot Feature Flags & JVM Tuning {#b-penpot-feature-flags--jvm-tuning}

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `penpot_flags` | 5 | `'disable-registration enable-login disable-demo-users'` | Feature flags Penpot séparés par des espaces. Un flag d'inscription est ignoré : `registration_open` décide. Flags clés : `enable-login-with-password`, `enable-oidc-<provider>`. |
| `admin_email` | 5 | `'admin@example.com'` | Adresse e-mail du premier compte, créé par le module sur un site sans compte ; son mot de passe se trouve dans le secret `admin_password_secret`. |
| `registration_open` | 5 | `false` | Indique si les visiteurs peuvent créer un compte par eux-mêmes. Décide de l'état d'un flag d'inscription dans `penpot_flags`. |
| `jvm_max_heap` | 5 | `'1g'` | Tas maximal de la JVM. À définir à environ la moitié de `memory_limit`. Pour un conteneur de 2 Gi, `'1g'` est approprié ; pour 4 Gi, utilisez `'2g'`. |
| `jvm_min_heap` | 5 | `'512m'` | Tas initial de la JVM. Contrôle la quantité de mémoire que la JVM réserve au démarrage. |

### C. Base de données (Cloud SQL — PostgreSQL 15) {#c-database-cloud-sql--postgresql-15}

Penpot nécessite **PostgreSQL 15**. `database_type = "POSTGRES_15"` est la valeur par défaut. Contrairement à Ghost (MySQL), toutes les fonctionnalités standard de PostgreSQL sont disponibles. Penpot exécute ses propres migrations de base de données au démarrage — aucun job `db-init` séparé n'est nécessaire ou fourni par `Penpot Common`.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `db_name` | 13 | `'penpot'` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | 13 | `'penpot'` | Utilisateur applicatif PostgreSQL. Mot de passe généré automatiquement et stocké dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_type` | 13 | `'POSTGRES_15'` | Moteur de base de données Cloud SQL. Ne pas modifier — Penpot requiert PostgreSQL. |
| `database_password_length` | 13 | `32` | Longueur du mot de passe généré automatiquement. Plage : 16–64. |
| `enable_auto_password_rotation` | 6 | `false` | Rotation automatisée des mots de passe sans interruption de service. |
| `rotation_propagation_delay_sec` | 6 | `90` | Secondes à attendre après la rotation avant de redémarrer les services. |

### D. Storage (GCS Assets Bucket) {#d-storage-gcs-assets-bucket}

`Penpot Common` provisionne automatiquement un bucket GCS `penpot-assets` pour les assets de design (polices, images importées par les utilisateurs, miniatures). Le backend accède à ce bucket via `PENPOT_STORAGE_BACKEND=gcs` et l'ADC / Workload Identity — aucun identifiant explicite n'est requis.

Le protocole NFS est également disponible (`enable_nfs = true`) pour le stockage de fichiers partagé. Lorsque `redis_host` n'est pas fourni, le module utilise par défaut l'IP du serveur NFS comme hôte Redis.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `create_cloud_storage` | 12 | `true` | Définissez `false` pour ignorer la création de bucket additionnel. Le bucket `penpot-assets` issu de `Penpot Common` est toujours provisionné. |
| `storage_buckets` | 12 | `[]` | Buckets GCS additionnels au-delà du bucket d'assets provisionné automatiquement. |
| `enable_nfs` | 12 | `true` | Provisionne un volume NFS pour le stockage partagé. Également utilisé comme hôte Redis de repli. |
| `nfs_mount_path` | 12 | `'/mnt/nfs'` | Chemin dans le conteneur où le partage NFS est monté. |
| `gcs_volumes` | 12 | `[]` | Buckets GCS à monter via GCS Fuse (nécessite `gen2`). |
| `manage_storage_kms_iam` | 12 | `false` | Crée un trousseau de clés CMEK KMS et active CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | 12 | `false` | Crée une clé KMS Artifact Registry pour le chiffrement des images au repos. |

### E. Networking {#e-networking}

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `ingress_settings` | 8 | `'all'` | `'all'` — internet public ; `'internal'` — VPC uniquement ; `'internal-and-cloud-load-balancing'` — force le trafic à travers l'équilibreur de charge HTTPS. |
| `vpc_egress_setting` | 8 | `'PRIVATE_RANGES_ONLY'` | `'PRIVATE_RANGES_ONLY'` achemine uniquement le trafic RFC 1918 via le VPC. |

### F. Initialization {#f-initialization}

Penpot exécute ses propres migrations PostgreSQL au démarrage du backend. Aucun Cloud Run Job `db-init` distinct n'est injecté par `Penpot Common` — le processus Clojure du backend applique les migrations automatiquement avant que l'application n'accepte le trafic. Prévoyez 60 à 120 secondes pour le premier démarrage.

Les jobs d'initialisation personnalisés et les cron jobs restent pris en charge via les variables `initialization_jobs` et `cron_jobs`.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `initialization_jobs` | 15 | `[]` | Cloud Run Jobs ponctuels exécutés pendant le déploiement. Laissez vide — Penpot gère ses propres migrations. |
| `cron_jobs` | 15 | `[]` | Cloud Run Jobs planifiés récurrents. Chaque entrée : `name`, `schedule`, `image`, `command`, `args`, `env_vars`, `secret_env_vars`, `cpu_limit`, `memory_limit`, `timeout_seconds`, `max_retries`, `task_count`, `parallelism`, `mount_nfs`, `mount_gcs_volumes`, `script_path`, `paused`. |

---

## 4. Sécurité avancée {#4-advanced-security}

### A. Cloud Armor WAF {#a-cloud-armor-waf}

Lorsque `enable_cloud_armor = true`, un équilibreur de charge HTTPS global avec une politique Cloud Armor WAF (OWASP Top 10, DDoS adaptatif, limitation de débit de 500 requêtes/min) est provisionné devant Cloud Run.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_cloud_armor` | 14 | `false` | Provisionne l'équilibreur de charge HTTPS global + Cloud Armor WAF. Requis pour les domaines personnalisés et la protection contre les DDoS. |
| `admin_ip_ranges` | 14 | `[]` | Plages CIDR exemptées des règles WAF (par ex. VPN de l'équipe de design, IP de sortie CI/CD). |

### B. Proxy conscient de l'identité (IAP) {#b-identity-aware-proxy-iap}

Lorsque `enable_iap = true`, l'authentification d'identité Google est requise avant que les requêtes n'atteignent Penpot. Utile pour restreindre l'accès aux équipes de design internes sans avoir à gérer de comptes utilisateurs Penpot pour chaque visiteur.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_iap` | 8 | `false` | Active IAP de manière native sur le service Cloud Run. |
| `iap_authorized_users` | 8 | `[]` | Utilisateurs / comptes de service autorisés. Format : `'user:email'` ou `'serviceAccount:sa@...'`. |
| `iap_authorized_groups` | 8 | `[]` | Google Groups autorisés. Format : `'group:name@example.com'`. |

> Les personnes que vous autorisez n'accèdent qu'à cette application. Lors d'une mise à niveau depuis la version 11 ou antérieure, mettez à jour simultanément toutes les applications Cloud Run utilisant l'IAP dans le projet, sous peine de bloquer temporairement l'accès aux autres. Plus d'informations dans [App_CloudRun](./App_CloudRun.md#group-15--identity-aware-proxy).

### C. Autorisation binaire {#c-binary-authorization}

Avec `enable_binary_authorization = true`, l'image est signée et Cloud Run vérifie les images par rapport à la politique du projet. Avec la politique par défaut (`ALWAYS_ALLOW`), cela ne bloque rien.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_binary_authorization` | 10 | `false` | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique de Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (`ALWAYS_ALLOW`) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et se définit dans `Services_GCP` (`binauthz_evaluation_mode`). |

### D. Contrôles de service VPC {#d-vpc-service-controls}

Lorsque `enable_vpc_sc = true`, tous les appels d'API GCP de ce module sont liés à un périmètre VPC-SC existant.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_vpc_sc` | 18 | `false` | Enregistre les appels d'API du module dans le périmètre VPC-SC du projet. Un périmètre doit déjà exister. |
| `vpc_cidr_ranges` | 18 | `[]` | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement si vide. |
| `vpc_sc_dry_run` | 18 | `true` | Journalise les violations VPC-SC sans bloquer. Définissez `false` pour appliquer le blocage. |
| `organization_id` | 18 | `""` | Remplacement de l'ID d'organisation GCP pour VPC-SC. Découvert automatiquement à partir du projet si vide. |
| `enable_audit_logging` | 18 | `false` | Active les journaux d'audit Cloud détaillés (DATA_READ, DATA_WRITE, ADMIN_READ). |

### E. Intégration de Secret Manager {#e-secret-manager-integration}

Les secrets Penpot sont stockés dans Secret Manager et injectés de manière native par Cloud Run au démarrage de la révision.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `secret_environment_variables` | 6 | `{}` | Table de correspondance nom de variable d'env → ID de secret Secret Manager. À utiliser pour les mots de passe SMTP, les secrets clients OIDC, etc. |
| `secret_rotation_period` | 6 | `'2592000s'` | Fréquence des notifications de rotation de Secret Manager. Valeur par défaut : 30 jours. |
| `secret_propagation_delay` | 6 | `30` | Secondes à attendre après la création du secret avant que les ressources dépendantes ne continuent. |

---

## 5. Trafic et entrée {#5-traffic--ingress}

### A. Équilibreur de charge HTTPS {#a-https-load-balancer}

Lorsque `enable_cloud_armor = true`, un équilibreur de charge HTTPS global soutenu par un NEG sans serveur est provisionné. Le trafic circule : Internet → Cloud Armor → Équilibreur de charge HTTPS global → NEG sans serveur → Cloud Run.

Définir `ingress_settings = 'internal-and-cloud-load-balancing'` force tout le trafic Penpot à travers l'équilibreur de charge, empêchant l'accès direct par URL `*.run.app`. Ceci est recommandé pour les déploiements de production où l'IP de l'équilibreur de charge est le point d'entrée canonique.

### B. Cloud CDN {#b-cloud-cdn}

Lorsque `enable_cdn = true` (nécessite `enable_cloud_armor = true`), Cloud CDN est attaché au backend de l'équilibreur de charge HTTPS.

**Considération relative à Penpot :** Penpot sert à la fois des appels d'API de design authentifiés et des assets front-end statiques (SPA React, CSS, polices). Le CDN est bien adapté aux assets statiques du front-end, mais ne doit pas mettre en cache les réponses d'API ou les connexions WebSocket. Le front-end NGINX sert les assets avec les en-têtes de cache appropriés ; l'API du backend ne doit pas être mise en cache par le CDN.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_cdn` | 14 | `false` | Active Cloud CDN sur le backend de l'équilibreur de charge HTTPS. |
| `max_images_to_retain` | 14 | `7` | Nombre maximum d'images de conteneur récentes à conserver dans Artifact Registry. |
| `delete_untagged_images` | 14 | `true` | Supprime automatiquement les images sans tag d'Artifact Registry. |
| `image_retention_days` | 14 | `30` | Nombre de jours après lesquels les images peuvent être supprimées. |

### C. Domaines personnalisés {#c-custom-domains}

Les domaines personnalisés sont rattachés à l'équilibreur de charge HTTPS global via `application_domains`. Des certificats SSL gérés par Google sont provisionnés automatiquement.

**Important pour Penpot :** après avoir ajouté un domaine personnalisé, définissez `PENPOT_PUBLIC_URI` via `environment_variables` pour qu'elle corresponde à l'URL du domaine personnalisé. Penpot utilise `PENPOT_PUBLIC_URI` pour générer les liens des e-mails d'invitation et pour acheminer les connexions WebSocket. Une valeur différente entraîne des liens d'invitation inutilisables et des échecs de connexion WebSocket.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `application_domains` | 14 | `[]` | Noms de domaine personnalisés pour l'équilibreur de charge HTTPS. (p. ex. `['design.example.com']`) |

---

## 6. CI/CD et livraison {#6-cicd--delivery}

### A. Déclencheurs Cloud Build {#a-cloud-build-triggers}

Lorsque `enable_cicd_trigger = true`, une connexion GitHub Cloud Build et un déclencheur sur push sont provisionnés.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_cicd_trigger` | 10 | `false` | Provisions a Cloud Build GitHub trigger. |
| `github_repository_url` | 10 | `""` | Full HTTPS URL of the GitHub repository. |
| `github_token` | 10 | `""` | GitHub PAT (`repo`, `admin:repo_hook` scopes). Sensitive. |
| `github_app_installation_id` | 10 | `""` | GitHub App installation ID (preferred for organisation repos). |
| `cicd_trigger_config` | 10 | `{ branch_pattern = "^main$" }` | Advanced trigger config: `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `substitutions`. |

### B. Pipeline Cloud Deploy {#b-cloud-deploy-pipeline}

Lorsque `enable_cloud_deploy = true` (nécessite `enable_cicd_trigger = true`), le pipeline CI/CD est mis à niveau vers un pipeline de livraison Cloud Deploy géré avec des étapes de promotion séquentielles.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_cloud_deploy` | 10 | `false` | Provisionne un pipeline Cloud Deploy. Chaque étape possède sa propre base de données, ses propres buckets et fichiers, et démarre vide : ce que le site contient jusqu'ici reste à sa place et n'est pas copié. |
| `cloud_deploy_stages` | 10 | `[dev, staging, prod(approval)]` | Ordered promotion stages. Each: `name`, `target_name`, `service_name`, `require_approval`, `auto_promote`. |

---

## 7. Fiabilité et planification {#7-reliability--scheduling}

### A. Mise à l'échelle et concurrence {#a-scaling--concurrency}

`min_instance_count` vaut `0` par défaut (réduction à zéro). La valeur `1` maintient en permanence au moins une instance du backend en cours d'exécution, ce qui est important pour Penpot, car :

1. Les connexions WebSocket des collaborateurs actifs sont coupées lors d'une réduction à zéro.
2. JVM cold starts take 30–60 seconds, during which new connection attempts fail.
3. Real-time collaboration requires a persistent event bus connection through Redis.

Redis assure la diffusion des messages WebSocket entre les réplicas du backend, de sorte que la mise à l'échelle horizontale est sans risque. Toutes les instances du backend publient sur le même canal Redis et y sont abonnées, et les modifications de design sont diffusées à tous les clients connectés, quelle que soit l'instance à laquelle ils sont reliés.

### B. Répartition du trafic {#b-traffic-splitting}

La répartition du trafic est prise en charge pour les déploiements canary.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `traffic_split` | 4 | `[]` | Allocation de trafic basée sur un pourcentage entre les révisions nommées. Toutes les entrées doivent totaliser 100. Vide envoie 100 % à la dernière révision. |

**À prendre en compte pour Penpot :** les déploiements canary exigent une gestion prudente des connexions WebSocket. Les sessions actives connectées à l'ancienne révision y restent jusqu'à leur reconnexion. Prévoyez que les deux révisions soient actives simultanément pendant la fenêtre canary.

### C. Health Probes {#c-health-probes}

Penpot 2.x n'expose pas de point de terminaison de santé HTTP sans authentification à la racine. Le module utilise une **sonde de démarrage TCP** sur le port 6060 (elle vérifie que le processus du backend est à l'écoute), associée à `startup_probe_config` et `health_check_config` qui ciblent `/api/health` pour les vérifications de l'état de l'équilibreur de charge.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `startup_probe` | 16 | `{ type="TCP", port=6060, initial_delay_seconds=5, period_seconds=5, failure_threshold=40 }` | TCP startup probe. Allows up to 200 seconds total startup time (5s × 40). |
| `liveness_probe` | 16 | `{ enabled=false }` | Désactivée par défaut — Cloud Run ne prend pas en charge les sondes de vivacité TCP. |
| `startup_probe_config` | 16 | `{ enabled=true, type="TCP", path="/api/health", timeout_seconds=240 }` | Alternative startup probe for load balancer health checks. |
| `health_check_config` | 16 | `{ enabled=true, type="HTTP", path="/api/health", period_seconds=10 }` | HTTP liveness probe targeting `/api/health`. |
| `uptime_check_config` | 16 | `{ enabled=false, path="/api/health" }` | Optional Cloud Monitoring uptime check. Alerts notify `support_users`. |
| `alert_policies` | 16 | `[]` | Cloud Monitoring metric alert policies. |

### D. Rotation automatique des mots de passe {#d-auto-password-rotation}

Lorsque `enable_auto_password_rotation = true`, un pipeline de rotation de mot de passe sans interruption est provisionné :

1. Secret Manager émet une notification de rotation à chaque intervalle `secret_rotation_period`.
2. Eventarc déclenche un job de rotation Cloud Run.
3. Le job génère un nouveau mot de passe, met à jour l'utilisateur Cloud SQL PostgreSQL et écrit une nouvelle version du secret.
4. Après `rotation_propagation_delay_sec` secondes, le job redémarre le backend de Penpot.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_auto_password_rotation` | 6 | `false` | Enables automated password rotation. |
| `rotation_propagation_delay_sec` | 6 | `90` | Secondes à attendre après la rotation avant de redémarrer les services. |

---

## 8. Intégrations {#8-integrations}

### A. Redis (Mandatory for Multi-Instance Deployments) {#a-redis-mandatory-for-multi-instance-deployments}

Redis est **activé par défaut** (`enable_redis = true`). Penpot utilise Redis comme bus d'événements pub/sub pour WebSocket. Lorsqu'un designer effectue une modification, le backend publie l'événement dans Redis, et toutes les autres instances du backend le reçoivent et le transmettent à leurs clients WebSocket connectés. Sans Redis, la collaboration en temps réel ne fonctionne que si tous les clients sont connectés à la même instance du backend — ce que l'équilibrage de charge de Cloud Run ne garantit pas.

Lorsque `enable_redis = true` et que `redis_host` n'est pas renseigné, le module utilise par défaut l'adresse IP du serveur NFS comme hôte Redis. Pour les déploiements en production avec plusieurs instances du backend, faites pointer `redis_host` vers une instance Google Cloud Memorystore for Redis dédiée.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_redis` | 17 | `true` | Active Redis pour le pub/sub WebSocket. Obligatoire pour la collaboration entre plusieurs instances. |
| `redis_host` | 17 | `""` | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser l'adresse IP du serveur NFS. Utilisez Memorystore en production. |
| `redis_port` | 17 | `'6379'` | Redis server TCP port (string). |
| `redis_auth` | 17 | `""` | Mot de passe AUTH de Redis. Masqué dans les plans et les journaux, mais une copie peut être stockée dans l'état Terraform. |

### B. Email (SMTP) {#b-email-smtp}

Penpot utilise SMTP pour les invitations d'équipe et les réinitialisations de mot de passe. `smtp_enabled` doit être défini sur `true` pour activer l'envoi d'e-mails. Contrairement à d'autres modules, SMTP est désactivé par défaut dans Penpot CloudRun — il doit être activé explicitement.

**Connexion sans serveur de messagerie.** Penpot demande à chaque nouveau compte de confirmer son adresse e-mail et refuse la connexion tant que cela n'est pas fait. Tant que `smtp_enabled` est `false`, ce message ne peut jamais être envoyé, le module désactive donc la confirmation (`disable-email-verification` est ajouté aux indicateurs) et un nouveau compte peut se connecter immédiatement. Pour conserver la confirmation, configurez `smtp_enabled = true` avec un serveur de messagerie opérationnel, ou ajoutez vous-même `enable-email-verification` dans `penpot_flags`. Un compte enregistré alors que la confirmation était encore demandée reste non confirmé après la mise à jour : réenregistrez-le avec une autre adresse ou confirmez-le dans la base de données.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `smtp_enabled` | 7 | `false` | Active l'envoi d'e-mails par SMTP. Doit valoir `true` pour que les invitations et les réinitialisations de mot de passe fonctionnent. |
| `smtp_from` | 7 | `""` | Default sender address. (e.g., `'noreply@example.com'`) |
| `smtp_reply_to` | 7 | `""` | Default reply-to address. |
| `smtp_host` | 7 | `""` | SMTP server hostname. |
| `smtp_port` | 7 | `587` | SMTP port. `587` for STARTTLS, `465` for SSL. |
| `smtp_username` | 7 | `""` | SMTP authentication username. |
| `smtp_use_tls` | 7 | `true` | Enable STARTTLS. |
| `smtp_use_ssl` | 7 | `false` | Enable SSL/TLS. |

For the SMTP password, use `secret_environment_variables`:

```
secret_environment_variables = {
  PENPOT_SMTP_PASSWORD = "penpot-smtp-password"
}
```

### C. Backup Import & Recovery {#c-backup-import--recovery}

Lorsque `enable_backup_import = true`, un job Cloud Run dédié restaure une sauvegarde PostgreSQL existante dans l'instance Cloud SQL provisionnée lors de l'apply.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `backup_schedule` | 9 | `'0 2 * * *'` | Expression cron (UTC) pour les sauvegardes quotidiennes automatisées. |
| `backup_retention_days` | 9 | `7` | Nombre de jours de conservation des fichiers de sauvegarde dans GCS. |
| `enable_backup_import` | 9 | `false` | Déclenche une restauration unique lors de l'apply. Définissez `false` après un import réussi. |
| `backup_source` | 9 | `'gcs'` | `'gcs'` (le bucket des sauvegardes) ou `'gdrive'` (Google Drive). |
| `backup_uri` | 9 | `""` | Non utilisé. L'import lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'ID du fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | 9 | `'sql'` | Format du fichier de sauvegarde. Options : `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que cette application conserve dépend d'une clé générée par ce module et conservée dans un secret du site (la sortie `data_key_secrets` la nomme) — `PENPOT_SECRET_KEY` : les jetons d'accès sont signés avec celle-ci, de sorte que les jetons créés auparavant cessent de fonctionner sous une autre clé. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde la nomme dans son journal. Une restauration ne s'interrompt pas pour cela : avec une autre clé, tout le reste est présent, seule cette clé diffère. Conservez la valeur là où vous conservez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { PENPOT_SECRET_KEY = "..." }`. Une clé n'est générée que lors de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_CloudRun, section « Keys after a restore ».

### D. Custom SQL Scripts {#d-custom-sql-scripts}

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_custom_sql_scripts` | 11 | `false` | Exécute des scripts SQL depuis GCS après le provisionnement. |
| `custom_sql_scripts_bucket` | 11 | `""` | Bucket GCS contenant les scripts SQL. |
| `custom_sql_scripts_path` | 11 | `""` | Préfixe de chemin au sein du bucket. |
| `custom_sql_scripts_use_root` | 11 | `false` | Exécute les scripts en tant qu'utilisateur de base de données root. |

### E. Observabilité et alertes {#e-observability--alerting}

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `uptime_check_config` | 16 | `{ enabled=false, path="/api/health" }` | Test de disponibilité (uptime check) Cloud Monitoring optionnel sur `/api/health`. |
| `alert_policies` | 16 | `[]` | Politiques d'alerte personnalisées. Chaque élément : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`. |
| `support_users` | 2 | `[]` | Adresses e-mail notifiées par les déclencheurs de test de disponibilité et de stratégie d'alerte. |

---

## 9. Exploration avec la console GCP {#9-exploring-with-the-gcp-console}

Après un déploiement réussi, les chemins suivants de la console Google Cloud sont les plus utiles pour comprendre et valider le déploiement de Penpot.

**Cloud Run Services**

Accédez à **Cloud Run** dans la console Google Cloud. Vous y verrez plusieurs services :
- Le service backend principal de Penpot (port 6060) avec son URL `*.run.app`.
- Le service frontend (nginx, port 80) dont l'URL constitue le point d'entrée pour les utilisateurs.
- Le service exporter (Chromium sans interface) pour l'export PDF/PNG/SVG.

Cliquez sur le service backend pour afficher :
- L'onglet **Revisions** (Révisions) : révision active, répartition du trafic, nombres d'instances.
- L'onglet **Logs** (Journaux) : messages de démarrage de la JVM, sortie des migrations, événements de connexion WebSocket.
- L'onglet **Metrics** (Métriques) : nombre de requêtes, percentiles de latence, nombre d'instances au fil du temps, utilisation du processeur et de la mémoire du conteneur.

**Cloud SQL**

Accédez à **SQL** dans la console Google Cloud. L'instance PostgreSQL 15 de Penpot affiche :
- Le nom de connexion (nécessaire pour `gcloud sql connect`).
- Les connexions actuelles et l'analyse des requêtes (Query Insights).
- Le calendrier des sauvegardes automatisées et l'horodatage de la dernière sauvegarde.

Cliquez sur le nom de l'instance, puis sur **Databases** (Bases de données) pour confirmer que la base `penpot` existe et sur **Users** (Utilisateurs) pour confirmer la présence de l'utilisateur `penpot`.

**Cloud Storage**

Accédez à **Cloud Storage → Buckets**. Le bucket `penpot-assets` stocke :
- `thumbnails/` — images miniatures des fichiers de conception.
- `objects/` — ressources de conception importées (images, polices).

Vérifiez que le bucket existe et que le compte de service (SA) Cloud Run dispose des autorisations `roles/storage.objectAdmin` sur celui-ci.

**Secret Manager**

Accédez à **Security → Secret Manager**. Les secrets provisionnés pour ce déploiement incluent :
- `DB_PASSWORD` (mot de passe de l'utilisateur applicatif PostgreSQL de Penpot).

Si le protocole SMTP est activé, votre secret SMTP apparaîtra également ici s'il a été ajouté via `secret_environment_variables`.

**Monitoring Uptime Checks**

Accédez à **Monitoring → Uptime checks**. Le test de disponibilité Penpot interroge `/api/health` depuis plusieurs régions mondiales de Google Cloud. Un échec de test déclenche un e-mail d'alerte vers `support_users`.

**Artifact Registry**

Accédez à **Artifact Registry**. Les images du backend, du frontend et de l'exporter de Penpot y sont stockées après leur mise en miroir depuis Docker Hub. Vérifiez que les trois images sont présentes et correctement étiquetées (taggées).

---

## 10. Exploration avec gcloud {#10-exploring-with-gcloud}

Les commandes gcloud suivantes sont utiles pour inspecter et dépanner le déploiement Cloud Run de Penpot. Remplacez `PROJECT_ID`, `REGION` et `SERVICE_NAME` par vos valeurs réelles (consultez [App_CloudRun](App_CloudRun.md#finding-your-sites-names)).

**Lister tous les services Cloud Run de Penpot dans le projet :**
```bash
gcloud run services list \
  --project=PROJECT_ID \
  --region=REGION \
  --filter="metadata.name:penpot" \
  --format="table(metadata.name,status.url,status.conditions[0].status)"
```

**Décrire le service backend de Penpot (affiche les variables d'environnement, le dimensionnement, la répartition du trafic) :**
```bash
gcloud run services describe SERVICE_NAME \
  --project=PROJECT_ID \
  --region=REGION \
  --format=yaml
```

**Vérifier la révision actuelle et le nombre d'instances :**
```bash
gcloud run revisions list \
  --project=PROJECT_ID \
  --region=REGION \
  --service=SERVICE_NAME \
  --format="table(metadata.name,status.observedGeneration,spec.containerConcurrency,status.conditions[0].status)"
```

**Afficher en continu les logs en direct du backend Penpot :**
```bash
gcloud run services logs tail SERVICE_NAME \
  --project=PROJECT_ID \
  --region=REGION
```

**Récupérer les logs récents filtrés sur les erreurs uniquement :**
```bash
gcloud logging read \
  'resource.type="cloud_run_revision" AND resource.labels.service_name="SERVICE_NAME" AND severity>=ERROR' \
  --project=PROJECT_ID \
  --limit=50 \
  --format="table(timestamp,jsonPayload.message)"
```

**Vérifier l'état de l'instance Cloud SQL :**
```bash
gcloud sql instances describe INSTANCE_NAME \
  --project=PROJECT_ID \
  --format="table(name,state,databaseVersion,settings.dataDiskSizeGb,ipAddresses[0].ipAddress)"
```

**Lister les bases de données Cloud SQL sur l'instance Penpot :**
```bash
gcloud sql databases list \
  --instance=INSTANCE_NAME \
  --project=PROJECT_ID
```

**Se connecter à la base de données PostgreSQL de Penpot (nécessite Cloud SQL Auth Proxy ou Cloud Shell) :**
```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
  --user=penpot \
  --database=penpot \
  --project=PROJECT_ID
```

**Lister le contenu du bucket GCS penpot-assets par préfixe :**
```bash
gcloud storage ls gs://gcs-SERVICE_NAME-assets/thumbnails/ --recursive
```

**Vérifier les secrets Secret Manager pour ce déploiement :**
```bash
gcloud secrets list \
  --project=PROJECT_ID \
  --filter="name:penpot" \
  --format="table(name,createTime,replication.automatic)"
```

**Récupérer le mot de passe actuel de la base de données (à des fins de diagnostic uniquement) :**
```bash
gcloud secrets versions access latest \
  --secret=DATABASE_PASSWORD_SECRET \
  --project=PROJECT_ID
```

**Vérifier les instances Memorystore Redis (en cas d'utilisation d'un Redis dédié) :**
```bash
gcloud redis instances list \
  --region=REGION \
  --project=PROJECT_ID \
  --format="table(name,host,port,state,memorySizeGb,authEnabled)"
```

**Lister les jobs Cloud Run (initialisation ou jobs cron) :**
```bash
gcloud run jobs list \
  --project=PROJECT_ID \
  --region=REGION \
  --filter="metadata.name:penpot" \
  --format="table(metadata.name,status.latestCreatedExecution.completionTimestamp,status.latestCreatedExecution.succeededCount)"
```

**Vérifier dans Artifact Registry les images Penpot mises en miroir :**
```bash
gcloud artifacts docker images list \
  REGION-docker.pkg.dev/PROJECT_ID/REPOSITORY \
  --filter="package:penpot" \
  --format="table(package,tags,createTime,updateTime)"
```

**Vérifier que le compte de service Cloud Run dispose d'un accès de stockage au bucket d'assets :**
```bash
gcloud storage buckets get-iam-policy gs://gcs-SERVICE_NAME-assets \
  --format="table(bindings.role,bindings.members)"
```

---

## 11. Comportements gérés par la plateforme {#11-platform-managed-behaviours}

Les comportements suivants sont appliqués automatiquement par `Penpot CloudRun`, quelles que soient les valeurs des variables.

| Comportement | Implémentation | Détail |
|---|---|---|
| **PostgreSQL 15 requis** | Valeur par défaut `database_type = "POSTGRES_15"` | Penpot prend uniquement en charge PostgreSQL. Ne pas remplacer par MySQL ou SQL Server. |
| **Pas de job db-init** | Penpot exécute ses propres migrations au démarrage | Contrairement à Django ou Ghost, aucun job Cloud Run `db-init` n'est injecté. Le processus Clojure de Penpot applique automatiquement les migrations au premier démarrage. |
| **http1 protocol by default** | `container_protocol = "http1"` | Définissez `"h2c"` (HTTP/2 cleartext) pour activer le multiplexage WebSocket pour la collaboration en temps réel. |
| **Scale-to-zero by default** | Défaut `min_instance_count = 0` | Valeur par défaut axée sur les coûts. Définissez `1` pour une collaboration active — les sessions WebSocket sont interrompues lors de la réduction d'échelle (scale-down). |
| **GCS assets bucket** | Bucket `penpot-assets` provisionné par `Penpot Common` | Utilisé pour le stockage des assets de design. Accessible via `PENPOT_STORAGE_BACKEND=gcs`. |
| **Image mirroring on by default** | Défaut `enable_image_mirroring = true` | Les trois images Penpot sont mises en miroir dans Artifact Registry pour éviter les limites de taux de Docker Hub. |
| **Redis for WebSocket fan-out** | Défaut `enable_redis = true` | Sans Redis, la collaboration en temps réel échoue en cas de répartition de charge (load balancing) sur plusieurs instances. |
| **Long request timeout** | Défaut `timeout_seconds = 3600` | Les exports PDF et PNG de designs complexes de plusieurs pages peuvent prendre plusieurs minutes. |
| **No auto-generated app secrets** | `module_secret_env_vars = {}` | Penpot gère ses propres clés de signature internes. Aucun équivalent `SECRET_KEY` n'est créé. |

---

## 12. Référence des variables {#12-variable-reference}

Toutes les variables configurables par l'utilisateur, triées par groupe d'UI puis par ordre.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `project_id` | 1 | — | ID du projet GCP. **Obligatoire.** |
| `region` | 1 | `'us-central1'` | Région de déploiement GCP. |
| `tenant_id` | 2 | `'demo'` | Suffixe court ajouté à tous les noms de ressources. |
| `support_users` | 2 | `[]` | Adresses e-mail pour les alertes de surveillance. |
| `resource_labels` | 2 | `{}` | Libellés appliqués à toutes les ressources provisionnées. |
| `application_name` | 3 | `'penpot'` | Nom de ressource de base. Ne pas modifier après le déploiement initial. |
| `display_name` | 3 | `'Penpot - Open Source Design Tool'` | Nom explicite. |
| `description` | 3 | `'Penpot - Open-source design and prototyping tool for teams'` | Description du service. |
| `application_version` | 3 | `'latest'` | Tag de l'image conteneur Penpot. |
| `deploy_application` | 4 | `true` | Définissez `false` pour un déploiement uniquement d'infrastructure. |
| `cpu_limit` | 4 | `'2000m'` | vCPU par instance backend. |
| `memory_limit` | 4 | `'2Gi'` | Mémoire par instance backend. |
| `min_instance_count` | 4 | `0` | Nombre minimal d'instances backend. Passez à 1 pour la collaboration en temps réel. |
| `max_instance_count` | 4 | `1` | Nombre maximal de réplicas de backend. |
| `container_port` | 4 | `6060` | Port du backend Penpot. Ne pas modifier. |
| `execution_environment` | 4 | `'gen2'` | Gen2 requis pour les montages NFS. |
| `timeout_seconds` | 4 | `3600` | Durée maximale des requêtes. |
| `enable_cloudsql_volume` | 4 | `true` | Se connecte via le socket Unix du proxy d'authentification Cloud SQL. |
| `container_protocol` | 4 | `'http1'` | Définissez `'h2c'` pour le multiplexage WebSocket HTTP/2. |
| `enable_image_mirroring` | 4 | `true` | Met les images en miroir dans Artifact Registry. |
| `traffic_split` | 4 | `[]` | Allocation de trafic Canary/bleu-vert. |
| `service_annotations` | 4 | `{}` | Annotations Cloud Run avancées. |
| `service_labels` | 4 | `{}` | Libellés appliqués au service Cloud Run. |
| `penpot_flags` | 5 | `'disable-registration enable-login disable-demo-users'` | Feature flags de Penpot. |
| `admin_email` | 5 | `'admin@example.com'` | Adresse e-mail du premier compte, créé par le module sur un site sans compte ; son mot de passe se trouve dans le secret `admin_password_secret`. |
| `registration_open` | 5 | `false` | Indique si les visiteurs peuvent créer un compte par eux-mêmes. Décide de l'état d'un flag d'inscription dans `penpot_flags`. |
| `jvm_max_heap` | 5 | `'1g'` | Heap maximal de la JVM. ~50 % de `memory_limit`. |
| `jvm_min_heap` | 5 | `'512m'` | Heap initial de la JVM. |
| `environment_variables` | 6 | `{}` | Variables d'environnement en texte clair. |
| `secret_environment_variables` | 6 | `{}` | Références Secret Manager. |
| `secret_propagation_delay` | 6 | `30` | Secondes à attendre après la création du secret. |
| `secret_rotation_period` | 6 | `'2592000s'` | Fréquence de notification de rotation de Secret Manager. |
| `enable_auto_password_rotation` | 6 | `false` | Rotation automatisée des mots de passe sans interruption de service. |
| `rotation_propagation_delay_sec` | 6 | `90` | Secondes après la rotation avant le redémarrage des services. |
| `smtp_enabled` | 7 | `false` | Active les e-mails SMTP. Requis pour les invitations et les réinitialisations de mot de passe. |
| `smtp_from` | 7 | `""` | Adresse e-mail de l'expéditeur. |
| `smtp_reply_to` | 7 | `""` | Adresse e-mail de réponse (reply-to). |
| `smtp_host` | 7 | `""` | SMTP server hostname. |
| `smtp_port` | 7 | `587` | Port SMTP. |
| `smtp_username` | 7 | `""` | SMTP authentication username. |
| `smtp_use_tls` | 7 | `true` | Enable STARTTLS. |
| `smtp_use_ssl` | 7 | `false` | Enable SSL/TLS. |
| `ingress_settings` | 8 | `'all'` | `'all'`, `'internal'` ou `'internal-and-cloud-load-balancing'`. |
| `vpc_egress_setting` | 8 | `'PRIVATE_RANGES_ONLY'` | Routage de sortie (egress) du VPC. |
| `enable_iap` | 8 | `false` | Active IAP sur le service Cloud Run. |
| `iap_authorized_users` | 8 | `[]` | Utilisateurs / comptes de service disposant de l'accès IAP. |
| `iap_authorized_groups` | 8 | `[]` | Google Groups disposant de l'accès IAP. |
| `backup_schedule` | 9 | `'0 2 * * *'` | Expression Cron pour les sauvegardes automatisées. |
| `backup_retention_days` | 9 | `7` | Nombre de jours de rétention des fichiers de sauvegarde. |
| `enable_backup_import` | 9 | `false` | Déclenche une restauration ponctuelle lors d'un apply. |
| `backup_source` | 9 | `'gcs'` | `'gcs'` ou `'gdrive'`. |
| `backup_uri` | 9 | `""` | Non utilisé. L'import lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'ID du fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | 9 | `'sql'` | Format de sauvegarde. |
| `enable_cicd_trigger` | 10 | `false` | Provisions a Cloud Build GitHub trigger. |
| `github_repository_url` | 10 | `""` | URL GitHub HTTPS complète. |
| `github_token` | 10 | `""` | PAT GitHub. Donnée sensible. |
| `github_app_installation_id` | 10 | `""` | ID d'installation de l'application GitHub. |
| `cicd_trigger_config` | 10 | `{ branch_pattern = "^main$" }` | Configuration avancée du déclencheur Cloud Build. |
| `enable_cloud_deploy` | 10 | `false` | Provisionne un pipeline de delivery progressif Cloud Deploy. |
| `cloud_deploy_stages` | 10 | `[dev, staging, prod(approval)]` | Étapes de promotion Cloud Deploy. |
| `enable_binary_authorization` | 10 | `false` | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique de Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (`ALWAYS_ALLOW`) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et se définit dans `Services_GCP` (`binauthz_evaluation_mode`). |
| `enable_custom_sql_scripts` | 11 | `false` | Exécute des scripts SQL depuis GCS. |
| `custom_sql_scripts_bucket` | 11 | `""` | Bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_path` | 11 | `""` | Préfixe de chemin au sein du bucket. |
| `custom_sql_scripts_use_root` | 11 | `false` | Exécuter les scripts en tant qu'utilisateur de base de données root. |
| `create_cloud_storage` | 12 | `true` | Définissez `false` pour ignorer la création de buckets supplémentaires. |
| `storage_buckets` | 12 | `[]` | Buckets GCS supplémentaires à provisionner. |
| `enable_nfs` | 12 | `true` | Provisionne un stockage partagé NFS. |
| `nfs_mount_path` | 12 | `'/mnt/nfs'` | Chemin de montage NFS du conteneur. |
| `nfs_instance_name` | 12 | `""` | Nom de la VM NFS existante. |
| `nfs_instance_base_name` | 12 | `'app-nfs'` | Nom de base pour la VM NFS intégrée (inline). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | 12 | `[]` | Montages de volume GCS Fuse. |
| `manage_storage_kms_iam` | 12 | `false` | Clé KMS CMEK pour les buckets de stockage. |
| `enable_artifact_registry_cmek` | 12 | `false` | CMEK pour les images Artifact Registry. |
| `database_type` | 13 | `'POSTGRES_15'` | Moteur Cloud SQL. Ne pas modifier. |
| `db_name` | 13 | `'penpot'` | Nom de la base de données PostgreSQL. Immuable. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | 13 | `'penpot'` | Utilisateur de l'application PostgreSQL. Immuable. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | 13 | `32` | Longueur du mot de passe généré automatiquement. |
| `enable_cloud_armor` | 14 | `false` | Provisionne un équilibreur de charge Global HTTPS + WAF Cloud Armor. |
| `admin_ip_ranges` | 14 | `[]` | Plages CIDR exemptées des règles WAF. |
| `application_domains` | 14 | `[]` | Domaines personnalisés avec SSL géré par Google. |
| `enable_cdn` | 14 | `false` | Active Cloud CDN sur l'équilibreur de charge HTTPS. |
| `max_images_to_retain` | 14 | `7` | Nombre maximal d'images Artifact Registry à conserver. |
| `delete_untagged_images` | 14 | `true` | Supprime les images orphelines d'Artifact Registry. |
| `image_retention_days` | 14 | `30` | Nombre de jours avant que les images ne soient éligibles à la suppression. |
| `initialization_jobs` | 15 | `[]` | Jobs Cloud Run ponctuels (one-shot). Laissez vide — Penpot gère ses propres migrations. |
| `cron_jobs` | 15 | `[]` | Jobs Cloud Run planifiés et récurrents. |
| `startup_probe` | 16 | TCP probe, port 6060, 40 retries | Sonde de démarrage TCP. |
| `liveness_probe` | 16 | `{ enabled=false }` | Désactivé — Cloud Run ne prend pas en charge la vivacité TCP. |
| `startup_probe_config` | 16 | `{ enabled=true, type="TCP", timeout_seconds=240 }` | Sonde de démarrage de l'équilibreur de charge. |
| `health_check_config` | 16 | `{ enabled=true, type="HTTP", path="/api/health" }` | Sonde de vivacité HTTP. |
| `uptime_check_config` | 16 | `{ enabled=false, path="/api/health" }` | Test de disponibilité Cloud Monitoring optionnel. |
| `alert_policies` | 16 | `[]` | Cloud Monitoring metric alert policies. |
| `enable_redis` | 17 | `true` | Redis pour la publication/l'abonnement WebSocket. Obligatoire pour le multi-instance. |
| `redis_host` | 17 | `""` | Nom d'hôte ou IP Redis. Utilise l'IP du serveur NFS par défaut. |
| `redis_port` | 17 | `'6379'` | Port TCP Redis. |
| `redis_auth` | 17 | `""` | Mot de passe d'authentification (AUTH) Redis. Sensible. |
| `enable_vpc_sc` | 18 | `false` | Application du périmètre VPC-SC. |
| `vpc_cidr_ranges` | 18 | `[]` | Plages CIDR VPC-SC. |
| `vpc_sc_dry_run` | 18 | `true` | Journalise les violations sans bloquer. |
| `organization_id` | 18 | `""` | ID d'organisation GCP pour VPC-SC. |
| `enable_audit_logging` | 18 | `false` | Journaux d'audit Cloud détaillés. |

---

## 13. Sorties {#13-outputs}

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run de l'infrastructure backend de Penpot. |
| `backend_url` | URL publique du service Cloud Run du backend. |
| `frontend_url` | URL publique du service Cloud Run du frontend (nginx) — l'URL ouverte par les utilisateurs. |
| `exporter_url` | URL publique du service Cloud Run de l'exporteur. |
| `service_location` | Région GCP du déploiement. |
| `project_id` | ID du projet GCP. |
| `deployment_id` | Suffixe de l'ID de déploiement utilisé dans les noms de ressources. |
| `database_instance_name` | Nom de l'instance Cloud SQL PostgreSQL 15. |
| `database_name` | Nom de la base de données de l'application Penpot. |
| `database_user` | Nom de l'utilisateur de la base de données de l'application Penpot. |
| `database_password_secret` | Nom du secret Secret Manager pour le mot de passe de la base de données. |
| `storage_buckets` | Buckets de stockage GCS créés (y compris `penpot-assets`). |
| `container_image` | Image de conteneur utilisée pour le déploiement du backend. |
| `cicd_enabled` | Indique si le pipeline CI/CD est activé. |
| `github_repository_url` | URL du dépôt GitHub connecté pour le CI/CD. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe du premier compte. Connectez-vous avec admin_email. |

---

## Pièges de configuration et valeurs par défaut judicieuses {#configuration-pitfalls--sensible-defaults}

> Niveaux de risque : **Critique** (perte de données, panne totale, faille de sécurité) — **Élevé** (service indisponible ou dégradation significative) — **Moyen** (fonction dégradée ou coût accru) — **Faible** (impact mineur).

| Variable | Valeur par défaut judicieuse | Risque | Conséquence d'une valeur incorrecte |
|---|---|---|---|
| `project_id` | _(obligatoire)_ | **Critique** | Pas de valeur par défaut — le déploiement échoue immédiatement. |
| `database_type` | `"POSTGRES_15"` | **Critique** | Penpot ne prend en charge que PostgreSQL. Toute autre valeur provoque une défaillance du backend au démarrage. |
| `container_protocol` | `"h2c"` pour le multijoueur (valeur par défaut du module `"http1"`) | **Critique** | En dessous de `"http1"`, le multiplexage WebSocket n'est pas disponible et la collaboration en temps réel se dégrade. Les conceptions peuvent toujours être enregistrées, mais l'édition multijoueur peut ne pas fonctionner. |
| `min_instance_count` | `1` pour la collaboration active (valeur par défaut du module `0`) | **Élevé** | En cas de mise à l'échelle à zéro (scale-to-zero), les sessions WebSocket actives sont interrompues et tous les collaborateurs sont déconnectés. Les démarrages à froid de la JVM entraînent des délais de reconnexion de 30 à 60 secondes. |
| `redis_host` | `""` (résolution automatique vers l'IP NFS) | **Élevé** | Si `enable_nfs = false` et `redis_host` sont également vides, le backend ne peut pas se connecter à Redis et ne pourra pas démarrer la collaboration multi-instance. |
| `enable_redis` | `true` | **Élevé** | La désactivation de Redis perturbe la collaboration en temps réel sous n'importe quelle configuration d'équilibrage de charge. Les déploiements à instance unique fonctionnent sans Redis, mais la mise à l'échelle devient impossible. |
| `jvm_max_heap` | `"1g"` | **Élevé** | Doit être défini en dessous de `memory_limit`. Définir `jvm_max_heap = "2g"` sur un conteneur `memory_limit = "2Gi"` ne laisse aucune marge pour la mémoire hors-tas (off-heap) de la JVM, ce qui provoque une erreur OOMKill. Un ratio sûr est de 50 % de `memory_limit`. |
| `memory_limit` | `"2Gi"` | **Élevé** | La JVM de Penpot nécessite une marge pour la mémoire hors-tas, les tampons NIO et le metaspace. Une réduction en dessous de `1Gi` provoque des erreurs OOMKill fréquentes sous des charges de travail réelles. |
| `db_name` | `"penpot"` | **Critique** | Immuable après le déploiement. Toute modification amène Terraform à recréer la base de données, détruisant ainsi toutes les conceptions, tous les fichiers et toutes les données d'équipe Penpot. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"penpot"` | **Critique** | Immuable après le déploiement. Toute modification recrée l'utilisateur Cloud SQL et rompt toutes les connexions à la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `penpot_flags` | `"disable-registration enable-login disable-demo-users"` | **Moyen** | Les personnes autorisées à créer un compte sont déterminées par `registration_open` (valeur par défaut `false`), et non par un indicateur ici ; le module crée le premier compte (`admin_email`, mot de passe dans le secret `admin_password_secret`). |
| `smtp_enabled` | `false` | **Élevé** | Lorsque le SMTP est désactivé, Penpot ne peut pas envoyer d'invitations d'équipe ni d'e-mails de réinitialisation de mot de passe. Les nouveaux membres d'équipe ne peuvent être ajoutés que par un administrateur via la création directe de compte. |
| `application_domains` | `[]` | **Critique** | Sans domaine personnalisé, le `PENPOT_PUBLIC_URI` est défini sur l'URL `*.run.app` prédite. Si les utilisateurs accèdent à Penpot via un domaine personnalisé sans mettre à jour `PENPOT_PUBLIC_URI`, les liens des e-mails d'invitation pointent vers la mauvaise URL. |
| `backup_retention_days` | `7` | **Moyen** | Insuffisant pour les équipes de conception actives. Augmentez à plus de 30 jours. Une semaine de conceptions et de fichiers peut représenter un travail de création important. |
| `enable_cloud_armor` | `false` | **Moyen** | Sans Cloud Armor, le frontend et l'API de Penpot sont exposés directement sur Internet. Les règles WAF protègent contre les attaques Web courantes sur l'API de conception. |
| `timeout_seconds` | `3600` | **Faible** | Une réduction en dessous de 300 secondes peut provoquer l'expiration du délai (timeout) des opérations d'exportation PDF/PNG volumineuses en plein milieu, renvoyant une erreur au designer. |

## Destruction des ressources {#destroying-resources}

### Problème de suppression connu : libération de l'adresse IPv4 serverless {#known-deletion-issue-serverless-ipv4-address-release}

Lors de la destruction d'un déploiement Cloud Run, vous pouvez rencontrer une erreur similaire à :

```
Error: Error waiting for Subnetwork to be deleted: The following serverless IPv4 address(es) on subnet ... are still in use.
```

**Cause :** GCP conserve les adresses IPv4 serverless sur le sous-réseau VPC de manière asynchrone après la suppression d'un service Cloud Run. Ces adresses sont libérées environ **20 à 30 minutes** après la suppression du service Cloud Run.

**Résolution :** Attendez 20 à 30 minutes après la tentative de destruction initiale, puis réexécutez la commande de destruction :

```bash
tofu destroy
```

La deuxième exécution réussira une fois que GCP aura libéré les adresses réservées.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Penpot sur Cloud Run](../labs/Penpot_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Module Penpot GKE — Guide de configuration](Penpot_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Module de configuration partagée commune pour Penpot](Penpot_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Excalidraw sur Google Cloud Run](Excalidraw_CloudRun.md) et [AFFiNE sur Google Cloud Run](Affine_CloudRun.md) dans la solution **Design & Visual Collaboration**.
