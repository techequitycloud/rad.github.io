---
title: "Linkwarden sur Google Cloud Run"
description: "Référence de configuration pour déployer Linkwarden sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Linkwarden_CloudRun.md @ 2ea88681 sha256:c2a222166c26 -->

# Linkwarden sur Google Cloud Run {#linkwarden-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Linkwarden_CloudRun.png" alt="Linkwarden sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Linkwarden est un gestionnaire de favoris open-source auto-hébergé qui va au-delà de la simple sauvegarde de liens : chaque favori peut être archivé automatiquement sous forme de capture d'écran pleine page, de PDF et d'instantané « monolithe » en un seul fichier grâce à un Chrome headless intégré, afin que vos liens continuent de fonctionner même après la modification ou la disparition de la page d'origine. Ce module déploie Linkwarden sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Linkwarden et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toute application Cloud Run — identité de service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Linkwarden sur RAD et comment cela se compare {#what-linkwarden-costs-on-rad-and-how-that-compares}

**Linkwarden sur le module Cloud Run de RAD coûte environ 157 $ par mois dans un projet Google Cloud qui vous appartient, plus des frais de module uniques de 110 crédits (11,00 $).** Linkwarden lui-même est gratuit et open source (AGPL), il s'agit donc du coût d'infrastructure pour exécuter votre propre archive, sans frais par utilisateur et sans limite de liens. Si vous n'en avez besoin que occasionnellement, un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, ce qui fait tomber ces 157 $ à quelques dollars par mois. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11,00 $ au prix de la recharge) | 99,0 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien en cas de suppression ou d'échec de build (jusqu'à 10 builds échoués par jour en UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **157 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD publie **102 crédits par jour**, soit environ 3 060 par mois (environ 306 $ au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez l'accès à la console et un solde minimum acheté est maintenu en réserve |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de deuxième base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 2 vCPU / 2 GiB (alwaysOn) | 99,90 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (composants additionnels, sauvegardes) | 1,00 $ |
| **Total** | **environ 157 $** |

### Comment cela se compare {#how-it-compares}

- **Le propre projet de Linkwarden vend Linkwarden Cloud hébergé** sur [linkwarden.app/pricing](https://linkwarden.app/pricing) : une formule unique à 3 $/utilisateur/mois (2,25 $/utilisateur/mois facturé annuellement), jusqu'à 30 000 liens par utilisateur, avec un essai gratuit de 14 jours.
- **Pour une petite équipe, Linkwarden Cloud est clairement moins cher en argent que les 157 $ de RAD** — cinq utilisateurs coûtent environ 15 $/mois au mois ou 11,25 $/mois par an. L'auto-hébergement sur RAD devient rentable dès qu'une équipe est suffisamment grande, ou qu'elle attache de l'importance à conserver l'archive (et le rendu des instantanés par Chrome headless) entièrement dans son propre projet plutôt que chez un tiers, ou qu'elle ne souhaite aucune limite de liens.
- Un VPS nu (Hetzner CPX22 ou DigitalOcean 2 vCPU / 4 Go, environ 24 $/mois) est encore moins cher en argent, avec le compromis habituel d'avoir à gérer soi-même Postgres, l'archiveur Chrome headless, les sauvegardes et les correctifs.
- Consultez le [guide GKE](Linkwarden_GKE.md) si vous préférez l'exécuter aux côtés d'autres charges de travail Kubernetes.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Linkwarden s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'ensemble du projet et le restaurer dans les 30 jours pour presque rien.** Cette option convient beaucoup mieux à un Linkwarden dont vous n'avez besoin qu'occasionnellement — un projet de cours, une démo, une évaluation de courte durée — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est appliqué pendant cette attente. Contrairement à la suppression d'un seul module, cela ne démonte pas Cloud SQL ou le calcul propre de Linkwarden un par un — c'est tout le projet, et tout ce qu'il contient, qui s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à exécuter **Update** (Mettre à jour) sur chaque déploiement pour confirmer que tout est revenu. Rien n'ayant été détruit individuellement, cette mise à jour (Update) constate que les mêmes ressources sont déjà présentes — il s'agit d'une vérification et non d'un rebuild (reconstruction), et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez posséder le projet (et non un projet apporté par vos soins pour lequel RAD gère uniquement la facturation), et vous le restaurez vous-même dans les 30 jours — après quoi Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours dépasser le seuil minimal du palier (100 crédits pour le palier sandbox utilisé par la plupart des études et des démos conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 30 jours... pardon, dans les 36 heures suivant une restauration.
- **Une réelle lacune : le compartiment (bucket) de sauvegarde ne survit pas.** Les sauvegardes nocturnes de Linkwarden sont écrites dans un compartiment à l'intérieur du projet, et ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Linkwarden et souhaitez conserver ce travail, copiez une sauvegarde en dehors (sur Google Drive ou dans un compartiment extérieur au projet) avant la suppression, de la même manière que pour le flux de travail de redéploiement ci-dessous. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Ne payer que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

La configuration par défaut de ce module maintient Cloud Run en fonctionnement continu (CPU toujours alloué), de sorte qu'il ne passe pas à l'échelle à zéro de lui-même. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $), car RAD recrée le projet et les services partagés avant Linkwarden. La suppression ne fait faire des économies que si Linkwarden devait par ailleurs rester inutilisé pendant environ trois jours ou plus, à la fois dans votre propre projet (environ 5,23 $ par jour) et dans un projet géré par RAD (102 crédits par jour).
- **Supprimez tout ce que Linkwarden utilise.** La majeure partie du coût de fonctionnement provient généralement de la base de données. Elle ne s'arrête que lorsque rien d'autre dans le projet ne l'utilise, de sorte que supprimer Linkwarden alors qu'un autre élément partage le projet ne permet d'économiser que la partie calcul propre à Linkwarden.
- **Conservez vos données au préalable.** Les sauvegardes nocturnes vont dans un compartiment à l'intérieur du déploiement et sont supprimées avec lui, veillez donc à copier la dernière sauvegarde à l'extérieur avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur lance une session Linkwarden pour une classe. Chaque participant obtient Linkwarden dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota fixé par le formateur. Alternativement, le formateur construit un environnement partagé pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place à l'avance, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session, et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute Linkwarden pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de facture imprévue. À la fin de la prestation, le partenaire remet le projet, et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, dont le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; frais RAD et estimation quotidienne de 72 crédits issus de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'elle indique concernant les objets Cloud Storage sans suppression logique. [Tarification de Linkwarden Cloud](https://linkwarden.app/pricing). Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Linkwarden s'exécute sous la forme d'un conteneur Node.js/Next.js unique sur Cloud Run v2. Le serveur web et un worker d'archivage en arrière-plan s'exécutent côte à côte dans le MÊME conteneur (via `concurrently`) — il n'y a pas de service worker séparé. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Conteneur Next.js + Chrome headless, 2 vCPU / 2 Go par défaut, `min_instance_count = 1` (le worker d'arrière-plan doit continuer à tourner) |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — le schéma Prisma de Linkwarden est exclusif à Postgres |
| Stockage d'objets | Cloud Storage (volume GCS Fuse) | Monté sur `/data/data` par défaut pour les captures d'écran, PDF et monolithes archivés |
| Cache & file d'attente | Aucun | Le worker d'archivage interroge PostgreSQL directement ; pas de dépendance à Redis/BullMQ |
| Secrets | Secret Manager | Généré automatiquement `NEXTAUTH_SECRET` ; mot de passe de la base de données |
| Trafic entrant (Ingress) | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses qu'il est bon de connaître au départ :**

- **PostgreSQL 15 est obligatoire.** Le schéma Prisma de Linkwarden intègre en dur le fournisseur `postgresql` ; sélectionner tout autre moteur interrompt la migration au premier démarrage.
- **`DATABASE_URL` se connecte via l'IP privée, et non via le socket.** Le chemin du répertoire des sockets Unix de Cloud SQL contient des deux-points qui perturbent l'analyse DSN d'autorité d'URL de Prisma, de sorte que le point d'entrée cloud utilise toujours l'élément `DB_IP` injecté (la véritable IP privée Cloud SQL sur Cloud Run) avec `sslmode=require`.
- **`NEXTAUTH_URL` est dérivé automatiquement**, en ajoutant le suffixe requis `/api/v1/auth` à l'URL du service Cloud Run calculée — ne le définissez jamais manuellement avec un modèle littéral `$(VAR)` (Cloud Run le transmet sans l'étendre).
- **`min_instance_count = 1` et `cpu_always_allocated = true` par défaut.** Le worker d'archivage en arrière-plan dans le conteneur doit continuer à traiter la file d'attente entre les requêtes ; une mise à l'échelle à zéro (scale-to-zero) arrêterait l'archivage.
- **Chrome headless s'exécute au sein même du processus du serveur web.** Contrairement à Crawl4AI (un service supervisord séparé), l'archivage de captures d'écran/PDF/monolithes de Linkwarden partage le même conteneur/processus que le serveur Next.js — dimensionnez `memory_limit`/`cpu_limit` pour le pic de tout le conteneur, et pas seulement pour le serveur web. Par défaut : 2 vCPU / 2 Go ; passez la mémoire à 4 Go pour de lourdes charges d'archivage.
- **Un volume GCS est monté automatiquement sur `/data/data`.** Il s'agit du chemin absolu vers lequel le code de stockage de Linkwarden résout `STORAGE_FOLDER` (vérifié par rapport à l'image construite), de sorte que le contenu archivé persiste d'un redémarrage à l'autre sans nécessiter de NFS (`enable_nfs = false` par défaut).
- **Le premier compte est créé avant que le site ne soit public.** Sur un site sans aucun compte, le script de démarrage crée le compte administrateur `admin_username` (par défaut `siteadmin`) avec le mot de passe généré issu du secret Secret Manager se terminant par `-admin-password`. Les comptes existants ne sont jamais modifiés ; s'ils ne peuvent pas être lus, le serveur web ne démarre pas. L'inscription est fermée sur un nouveau site ; un site existant conserve son paramètre. L'entrée `registration` décide : `auto`, `open` ou `closed`. L'administrateur ajoute des personnes dans l'administration des utilisateurs.
- **`DISABLE_BROWSER` est une solution de repli documentée**, et non une valeur par défaut. Si le bac à sable (sandbox) gVisor de Cloud Run rencontre des difficultés pour lancer le Chrome headless fourni (un niveau de risque similaire à l'incompatibilité documentée Prowlarr s6-overlay/gVisor ailleurs dans ce catalogue), définissez `disable_browser = true` pour ignorer toutes les tâches d'archivage dépendant du navigateur tout en maintenant les fonctionnalités de métadonnées/tags/collections de liens. Vérifiez en conditions réelles avant de supposer que cela est nécessaire.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Linkwarden {#a-cloud-run--the-linkwarden-service}

Linkwarden s'exécute en tant que service Cloud Run v2 qui adapte automatiquement sa mise à l'échelle en fonction du trafic de requêtes entre les nombres d'instances minimal et maximal. Les deux valent 1 par défaut, de sorte qu'une seule instance s'exécute : chaque conteneur exécute le worker d'archivage de Linkwarden, et avec plus d'un, le même lien peut être archivé plusieurs fois. N'augmentez `max_instance_count` qu'à condition d'accepter ce comportement. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements en douceur.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux (logs) et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Linkwarden stocke toutes les données de l'application (favoris, collections, tags, utilisateurs, métadonnées d'archive) dans une instance gérée Cloud SQL pour PostgreSQL 15. Le point d'entrée cloud se connecte directement via l'IP privée de Cloud SQL (`DB_IP`), et non via le proxy d'authentification (Auth Proxy) par socket Unix — une exigence spécifique à Prisma, car le chemin d'un répertoire de sockets perturbe l'analyse DSN d'autorité d'URL. Lors du premier déploiement, un job d'initialisation crée la base de données et l'utilisateur de l'application ; Linkwarden exécute ensuite sa propre migration `prisma migrate deploy` à chaque démarrage de conteneur.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage (contenu archivé) {#c-cloud-storage-archived-content}

Un compartiment **Cloud Storage** dédié est provisionné automatiquement et monté via GCS Fuse sur `/data/data` par défaut — le chemin absolu vers lequel le code de stockage de Linkwarden résout `STORAGE_FOLDER` à l'exécution. Les processus web et worker se résolvent tous deux vers ce même chemin bien qu'ils s'exécutent à partir de répertoires de travail différents à l'intérieur du conteneur.

- **Console :** Cloud Storage → Compartiments (Buckets).
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/        # bucket name is in the Outputs
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour GCS Fuse et les options CMEK.

### D. Secret Manager {#d-secret-manager}

Un secret est généré automatiquement et stocké dans Secret Manager : `NEXTAUTH_SECRET` (signe les jetons JWT de session NextAuth). Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Sécurité (Security) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### E. Réseau et trafic entrant (ingress) {#e-networking--ingress}

Le service est accessible via son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peut être superposé ; les paramètres de trafic entrant et le contrôle de sortie VPC (VPC egress) régissent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau (Network services) → Équilibrage de charge (Load balancing).
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les journaux des conteneurs affluent vers Cloud Logging ; les métriques de Cloud Run et Cloud SQL affluent vers Cloud Monitoring, avec des tests de disponibilité (uptime checks) et des stratégies d'alerte optionnels.

- **Console :** Journaux (Logging) → Explorateur de journaux (Logs Explorer) ; Surveillance (Monitoring) → Tableaux de bord (Dashboards) / Alertes (Alerting).
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Linkwarden {#3-linkwarden-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute `db-init.sh` en utilisant `postgres:15-alpine`. Il se connecte via l'IP privée de Cloud SQL et crée de manière idempotente la base de données et l'utilisateur de l'application, puis accorde les privilèges. Le job peut être relancé en toute sécurité.
- **Les migrations de schéma s'exécutent à chaque démarrage.** L'image de base de Linkwarden `CMD` exécute `prisma migrate deploy` avant de démarrer les processus web et worker, de sorte que la mise à niveau de la version de l'application applique automatiquement les modifications de schéma — il n'y a pas de job de migration séparé.
- **`NEXTAUTH_SECRET` est immuable après le premier démarrage.** Généré une seule fois et écrit dans Secret Manager. Sa rotation invalide chaque session active, obligeant tous les utilisateurs à se reconnecter.
- **Worker d'archivage en arrière-plan.** Un processus distinct (`worker.ts`, exécuté via `concurrently` aux côtés du serveur web dans le même conteneur) interroge PostgreSQL directement et traite les liens mis en file d'attente par lots (`ARCHIVE_TAKE_COUNT`, par défaut `5`). Chaque lot lance des instances Chrome headless pour la capture de captures d'écran/PDF/monolithes — le processeur et la mémoire connaissent un pic brièvement lors de chaque lot.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent par défaut `/` — Linkwarden ne possède pas d'endpoint de santé dédié confirmé. La sonde de démarrage autorise une fenêtre généreuse (délai initial de 60s, seuil de 30 échecs) pour absorber le démarrage à froid de Next.js ainsi que l'initialisation de Chrome headless/Playwright.
- **Inspecter l'exécution d'un job :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Linkwarden sont répertoriés ; chaque autre entrée est héritée de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupes 1 / 2 — Projet et identité {#group-1--2--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `linkwarden` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `Linkwarden` | Nom explicite affiché dans la Console. |
| `application_version` | `latest` | Linkwarden publie un véritable tag `latest` en amont — cela épingle/suit la version amont réelle, contrairement à certains autres modules à compilation personnalisée. |

### Groupe 4 — Exécution et mise à l'échelle (Runtime) {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `2000m` | 2 vCPU — l'archivage par Chrome headless s'exécute au sein du processus du serveur web. |
| `memory_limit` | `2Gi` | Minimum pour le Chromium headless fourni ; passez à `4Gi` pour les charges lourdes de PDF/captures d'écran. |
| `cpu_always_allocated` | `true` | Permet au worker d'archivage en arrière-plan de continuer à traiter entre les requêtes. |
| `min_instance_count` | `1` | Maintient le worker d'archivage en vie ; une mise à l'échelle à zéro (scale-to-zero) arrêterait l'archivage en arrière-plan. |
| `max_instance_count` | `1` | Limite supérieure de mise à l'échelle automatique (Autoscaling). Par défaut 1 : chaque conteneur exécute le worker d'archivage de Linkwarden ; avec plus d'un, le même lien peut être archivé plusieurs fois. |
| `container_port` | `3000` | Linkwarden (Next.js) écoute sur le port 3000. |
| `execution_environment` | `gen2` | Requis pour les montages GCS Fuse. |
| `enable_cloudsql_volume` | `true` | Conservé par souci de parité ; le point d'entrée se connecte directement via `DB_IP` et non via le socket. |
| `enable_image_mirroring` | `true` | Met en miroir l'image Linkwarden dans Artifact Registry. |

### Groupe 5 — Contrôle d'accès et trafic entrant (Ingress) {#group-5--access--ingress-control}

Éléments standard `ingress_settings`, `vpc_egress_setting`, `enable_iap` — voir [App_CloudRun](App_CloudRun.md).

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `registration` | `auto` | Qui peut créer un compte. `auto` : fermé sur un nouveau site, inchangé sur un site existant. `closed` : personne ne s'inscrit. `open` : toute personne connaissant l'adresse. |
| `admin_username` | `siteadmin` | Nom du premier compte. Utilisé une seule fois, sur un site sans aucun compte. |
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. `DATABASE_URL`, `NEXTAUTH_URL`, `PORT` et `HOSTNAME` sont définis automatiquement — ne les définissez pas ici. |
| `disable_browser` | `false` | Définit `DISABLE_BROWSER` — ignore toutes les tâches d'archivage par Chrome headless. Solution de repli si le bac à sable de Cloud Run se comporte mal avec Chrome. |
| `archive_take_count` | `5` | Liens traités par lot du worker d'arrière-plan (`ARCHIVE_TAKE_COUNT`). |
| `secret_environment_variables` | `{}` | Table de correspondance de la variable d'env vers le nom du secret Secret Manager. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Désactivé par défaut — Linkwarden utilise plutôt un volume GCS par souci de simplicité. |
| `gcs_volumes` | `[]` (recourt à une valeur par défaut intégrée) | Un volume de « stockage » par défaut monté sur `/data/data` est configuré automatiquement. Vos propres `gcs_volumes` y sont ajoutés. |

### Groupe 12 — Back-end de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe — le schéma Prisma de Linkwarden est exclusif à Postgres. |
| `db_name` | `linkwarden` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `linkwarden` | Utilisateur de la base de données de l'application. Mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser le job `db-init` intégré. Linkwarden exécute ses propres migrations Prisma au démarrage — aucun job de migration séparé n'est nécessaire. |
| `cron_jobs` | `[]` | Non utilisé par défaut. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | HTTP `/` | Linkwarden n'a pas d'endpoint de santé dédié confirmé ; fenêtre de temporisation généreuse pour le démarrage à froid + initialisation de Chrome. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Test de disponibilité (uptime check) Cloud Monitoring ; désactivé par défaut. |

### Groupe 21 — Redis {#group-21--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Non utilisé par Linkwarden — son worker d'archivage interroge PostgreSQL directement. Conservé pour la parité des variables du socle (Foundation). |

---

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a fait la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que cette application conserve dépend d'une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `NEXTAUTH_SECRET` : les jetons d'API sont signés avec celle-ci, de sorte que les jetons créés avant cessent de fonctionner sous une autre clé. Elle ne se trouve pas dans une sauvegarde. Chaque sauvegarde la nomme dans son journal. Une restauration ne s'arrête pas à cause de cela : avec une autre clé, tout le reste est là, seul ceci ne l'est pas. Conservez la valeur là où vous conservez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { NEXTAUTH_SECRET = "..." }`. Une clé n'est créée que lors de la fabrication du secret du site ; sur un site existant, le paramètre ne change rien. Détails : guide App_CloudRun, « Clés après une restauration ».

## 5. Sorties (Outputs) {#5-outputs}

Renvoyées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle s'exécute le service. |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Endpoint / port de la base de données. |
| `storage_buckets` | Compartiments Cloud Storage créés. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `initialization_jobs` | Noms des jobs d'installation. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `admin_password_secret` | Secret Secret Manager avec le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin_username, siteadmin par défaut). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation inhérente au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan. La plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `NEXTAUTH_SECRET` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | Sa rotation invalide chaque session active, obligeant tous les utilisateurs à se reconnecter. Les jetons d'API cessent également de fonctionner. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_type` | `POSTGRES_15` (fixe) | Critique | Tout autre moteur interrompt complètement la migration Prisma au premier démarrage. |
| `min_instance_count` | `1` | Élevé | La mise à l'échelle à zéro (scale-to-zero) arrête le worker d'archivage en arrière-plan entre les requêtes — les liens en file d'attente ne sont jamais archivés. |
| `memory_limit` | `2Gi` minimum | Élevé | L'archivage par Chrome headless subit une erreur OOM en deçà de ce seuil ; le serveur web peut continuer à répondre tandis que l'archivage échoue silencieusement. |
| `enable_nfs` + `gcs_volumes` | Laisser `enable_nfs=false`, utiliser le volume GCS par défaut | Moyen | Activer NFS sans désactiver également la configuration par défaut du volume GCS peut laisser le contenu archivé réparti entre deux back-ends de stockage. |
| `disable_browser` | `false` sauf si Chrome échoue sur le bac à sable de Cloud Run | Moyen | Le laisser sur `true` désactive inutilement toutes les tâches d'archivage de captures d'écran/PDF/monolithes — Linkwarden devient une simple liste de liens. |
| `archive_take_count` | `5` (par défaut) | Faible | Des valeurs élevées provoquent un pic brutal du processeur et de la mémoire lors de chaque lot (instances Chrome headless concurrentes). |
| `ingress_settings` | `all` pour un usage normal | Moyen | Restreindre à `internal` bloque le flux public de connexion/inscription nécessaire pour le compte propriétaire du premier lancement. |

---

Pour le comportement du socle référencé tout au long de ce document — identité de service, mise à l'échelle et concurrence, trafic entrant et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir d'images — voir **[App_CloudRun](App_CloudRun.md)**. La configuration de l'application spécifique à Linkwarden partagée avec la variante GKE est décrite dans **[Linkwarden_Common](Linkwarden_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Linkwarden sur Cloud Run](../labs/Linkwarden_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Linkwarden sur GKE Autopilot](Linkwarden_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Linkwarden Common — Configuration d'application partagée](Linkwarden_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Memos sur Google Cloud Run](Memos_CloudRun.md), [Trilium sur Google Cloud Run](Trilium_CloudRun.md), [Wallabag sur Google Cloud Run](Wallabag_CloudRun.md), [FreshRSS sur Google Cloud Run](FreshRSS_CloudRun.md) dans la solution **Personal Knowledge & Reading** (Connaissances personnelles et lecture).
