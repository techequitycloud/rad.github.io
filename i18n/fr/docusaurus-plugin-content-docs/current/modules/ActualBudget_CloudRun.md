---
title: "ActualBudget sur Google Cloud Run"
description: "Référence de configuration pour déployer ActualBudget sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/ActualBudget_CloudRun.md @ 2ea88681 sha256:df7609396e33 -->

# ActualBudget sur Google Cloud Run {#actualbudget-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/ActualBudget_CloudRun.png" alt="ActualBudget on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Actual Budget est une application de finances personnelles axée sur la confidentialité et le mode local-first, conçue autour de la budgétisation par enveloppe à base zéro. Le composant `actual-server` est un serveur de synchronisation Node.js léger qui stocke chaque budget sous forme de fichier SQLite et le synchronise entre l'interface web, le client de bureau et les clients mobiles. Ce module déploie le serveur Actual Budget sur **Cloud Run v2** par-dessus le module socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par ActualBudget et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant (ingress) et répartition de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, référez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte ActualBudget sur RAD et comment cela se compare {#what-actualbudget-costs-on-rad-and-how-that-compares}

**ActualBudget sur le module Cloud Run de RAD coûte environ 19 $ par mois dans un projet dont vous êtes propriétaire, sans frais de licence pour le logiciel lui-même.** RAD facture des frais de module uniques de 40 crédits (4 $ au prix de la recharge) dans un projet dont vous êtes propriétaire, et de 36 crédits (10 % de moins) dans un projet géré par RAD. Si ActualBudget doit s'exécuter en continu sur des pods ou aux côtés d'autres charges de travail Kubernetes, consultez plutôt le [guide GKE](ActualBudget_GKE.md). Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si vous n'en avez besoin que de manière occasionnelle — préparation d'une certification, démo, besoin saisonnier —, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui fait tomber ces 19 $ par mois à presque zéro. Consultez la section **Faites une pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Vous payez pour trois éléments :

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4 $ au prix de la recharge) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et rien en cas de suppression ou de build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ 19 $ par mois pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD publie **17 crédits par jour**, soit environ 510 par mois (environ 51 $ au prix de la recharge) |
| Propriété | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console, et un solde minimum de crédits achetés est maintenu en réserve |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une seule fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur un abonnement mensuel.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1 vCPU / 1 GiB (à chaud) | 13,14 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (compléments, sauvegardes) | 1 $ |
| **Total** | **environ 19 $** |

### Comment cela se compare {#how-it-compares}

- YNAB (You Need A Budget), l'application de budget payante la plus connue dans la même catégorie, facture **14,99 $/mois** (ou 109 $/an, soit environ 9,08 $/mois) par personne — et il s'agit d'un frais de licence pour le logiciel seul, sans infrastructure propre derrière.
- **RAD exécute le projet open-source lui-même, et non un environnement hébergé par un éditeur tiers.** Vous obtenez le même logiciel, exécuté sur votre propre infrastructure (ou celle de RAD), au lieu d'un abonnement par utilisateur ou lié à l'utilisation qui augmente indépendamment de votre consommation réelle.
- **Par rapport à un serveur auto-géré nu :** C'est une charge de travail plus légère qu'un VPS standard à 2 vCPU. L'exécuter vous-même sur une catégorie plus petite et moins chère qu'un CPX22 de Hetzner ou un Droplet DigitalOcean 2 vCPU / 4 Go (tous deux à environ 24 $/mois) fonctionnerait pour sensiblement moins cher. RAD n'est pas moins cher en termes purement financiers — la différence réside dans la base de données gérée, Secret Manager et la surveillance qui accompagnent le module au lieu d'être à votre charge.

### Faites une pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si ActualBudget s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une option qui va bien au-delà de la mise à l'échelle à zéro (scale-to-zero) : **supprimer l'ensemble du projet et le restaurer dans un délai de 30 jours pour presque rien.** Cela convient beaucoup mieux à un usage occasionnel — préparation d'une certification, démo, besoin saisonnier — que de faire tourner ActualBudget en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration comme moyen infaillible de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de secours consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google ne le supprime pas immédiatement : il conserve le projet, récupérable, pendant 30 jours, et comme la facturation est déjà dissociée, aucun frais n'est facturé pendant cette période d'attente. Contrairement à la suppression d'un seul module, cela ne détruit pas la base de données, les machines virtuelles ou les ressources de calcul une par une — l'ensemble du projet s'arrête simplement et rien n'est facturé entre-temps.
- **La restauration est une vérification, pas un recompilation.** Dans les 30 jours, seul le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu en ordre. Étant donné que rien n'a été détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes — c'est une vérification, pas une recompilation, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement —, et la restauration est traitée comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours respecter le plancher du palier (100 crédits pour le palier bac à sable utilisé pour la plupart des études et des démos). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes ne survivent pas.** Tout ce qu'ActualBudget écrit dans un bucket de sauvegarde à l'intérieur du projet ne doit pas être considéré comme garanti une fois que vous supprimez le projet, même si le projet lui-même est récupérable pendant 30 jours — ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, configurée par le module). Quiconque a personnalisé le déploiement et souhaite conserver ce travail doit copier une sauvegarde en dehors du projet (vers Google Drive ou un bucket externe) avant la suppression. Pour une installation par défaut sans éléments irremplaçables, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

C'est la solution de secours pour un projet dont vous êtes propriétaire, ou une fois que la fenêtre de restauration de 30 jours ci-dessus est dépassée : **supprimer le déploiement et le déployer à nouveau lorsque vous en aurez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 40 crédits (4,00 $) dans votre propre projet, ou 36 crédits dans un projet géré par RAD, car RAD reconstruit les ressources à partir de zéro. La suppression permet d'économiser de l'argent dès lors qu'ActualBudget resterait autrement inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution — environ 7 jours ou plus dans votre propre projet (0,64 $/jour) ou 3 jours ou plus dans un projet géré par RAD (17 crédits/jour).
- **Conservez vos données d'abord.** Tout ce qu'ActualBudget écrit dans un bucket de sauvegarde à l'intérieur du déploiement est supprimé avec lui — copiez la dernière sauvegarde en dehors du projet (vers Google Drive ou un bucket que vous conservez) avant la suppression si vous souhaitez la conserver.
- **RAD ne recrée pas un déploiement supprimé à votre place.** Vous devez saisir à nouveau les paramètres lors du redéploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour un groupe. Chaque participant obtient ActualBudget dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute ActualBudget pour un client à partir d'un portefeuille isolé (wallet) qu'il finance, et règle directement ses comptes avec le client. Si le solde du portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; frais de RAD et estimation des crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration ; [Tarification YNAB](https://www.ynab.com/pricing). Les prix changent ; consultez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

ActualBudget s'exécute sous la forme d'un conteneur Node.js unique sur Cloud Run v2. Comme il gère son propre stockage SQLite, le déploiement assemble un ensemble délibérément restreint de services Google Cloud :

| Capacité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Service Node.js, 1 vCPU / 1 Gio par défaut, instance unique (`min = max = 1`) |
| Base de données | Aucune | ActualBudget conserve les données de budget dans des fichiers SQLite — `database_type = "NONE"`, pas de Cloud SQL |
| Données persistantes | Cloud Storage (GCS FUSE) | Un bucket dédié `storage` monté sur `/data` contient les fichiers de budget SQLite et les fichiers utilisateur |
| Image de conteneur | Artifact Registry + Cloud Build | Build de type wrapper léger de `actualbudget/actual-server`, mis en miroir dans votre registre |
| Secrets | Secret Manager | Le mot de passe de serveur généré et un jeton API (`enable_api_key`), **activés par défaut** et obligatoires chaque fois que `ingress_settings = "all"` |
| Trafic entrant (ingress) | URL Cloud Run / Cloud Load Balancing | **Défini par défaut sur `all`** (public) — nécessaire pour accéder directement à l'interface web ; passez à `internal` pour un accès restreint au VPC |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de base de données externe.** ActualBudget conserve tout sous forme de fichiers SQLite sous `/data` ; il n'y a pas d'instance Cloud SQL, pas de job `db-init`, pas de Redis (`enable_redis = false`), ni de sidecar Cloud SQL Auth Proxy.
- **Un bucket GCS `storage` est provisionné automatiquement** par `ActualBudget_Common` et monté sur `/data` via GCS FUSE (`enable_gcs_storage_volume = true`). `ACTUAL_SERVER_FILES = /data/server-files` et `ACTUAL_USER_FILES = /data/user-files` pointent les deux sous-arbres de persistance vers ce point de montage afin qu'aucun élément ne soit stocké sur le disque éphémère du conteneur.
- **Instance unique par conception.** `min_instance_count = 1` et `max_instance_count = 1` — le serveur dessert un ensemble partagé de fichiers SQLite à partir d'un seul volume ; l'exécution de réplicas multiples risque de provoquer des conflits d'écriture.
- **Le trafic entrant (ingress) est défini par défaut sur `all` (public), associé à une clé API obligatoire.** `ingress_settings = "all"` est la valeur par défaut du module — nécessaire pour atteindre directement l'interface web — et `validation.tf` applique une condition préalable au moment du plan (`ingress_settings != "all" || enable_api_key`) qui rejette l'ingress public à moins que `enable_api_key` ne soit également `true`. Comme `enable_api_key` a également pour valeur par défaut `true`, les valeurs par défaut pures réussissent la validation et se déploient avec un accès public protégé par un jeton API déjà provisionné. Passez à `ingress_settings = "internal"` pour un accès exclusif au VPC.
- **Le mot de passe du serveur existe avant que le site ne soit accessible.** Un nouveau site démarre avec un mot de passe généré dans Secret Manager (sortie `admin_password_secret`), de sorte qu'aucun visiteur ne peut s'en emparer. Un site qui possède déjà un mot de passe le conserve ; pour lui, ce secret n'est pas utilisé.
- **Clé API active par défaut.** `enable_api_key = true` (la valeur par défaut du module) provisionne également un jeton API de 32 caractères (`ACTUAL_TOKEN`) dans Secret Manager — requis par la condition préalable d'ingress ci-dessus chaque fois que `ingress_settings = "all"`.
- **Épinglage de version (version pinning).** Le Dockerfile lit un ARG de build `ACTUALBUDGET_VERSION` spécifique à l'application ; `application_version = "latest"` épingle le build à `26.12.0`.
- **Les sondes de santé ciblent `/`** — le serveur répond sur sa racine avec un code HTTP 200 dès qu'il est à l'écoute, sans authentification requise.
- **Idéal pour un usage individuel / léger sur Cloud Run.** SQLite sur GCS FUSE ne tolère pas les écritures concurrentes lourdes ; pour un stockage de production durable, préférez la variante ActualBudget_GKE avec un PVC bloc.
- **Un seul conteneur utilise les données à la fois.** L'application conserve ses données dans un fichier que deux conteneurs ne doivent pas utiliser simultanément. Un petit conteneur supplémentaire (`rad-one-owner`) s'en charge. Lors d'une mise à jour, le nouveau conteneur attend que l'ancien se soit arrêté, de sorte que le site est brièvement inaccessible (environ 20 à 45 secondes sur les applications mesurées). Au plus un conteneur s'exécute, également avec un `max_instance_count` plus élevé. Si une mise à jour échoue, l'ancienne version continue de tourner ou récupère les données. La **première** mise à jour d'un site antérieur à cette modification est plus longue : environ 7 minutes, le site étant inaccessible pendant environ 2 minutes, en deux étapes. Ne définissez pas manuellement la mise à l'échelle à plus d'un conteneur, ne divisez pas les visiteurs entre deux versions et ne revenez pas à une version dépourvue du conteneur supplémentaire. Avec `min_instance_count = 0`, le site peut mettre jusqu'à environ 4 minutes à répondre après une sortie de veille, environ 1 fois sur 3 ; consultez le guide App_CloudRun.

---

## 2. Services Google Cloud et exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définies. Les noms des services et des ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — Le service ActualBudget {#a-cloud-run--the-actualbudget-service}

ActualBudget s'exécute en tant que service Cloud Run v2 épinglé à une instance unique. Chaque déploiement crée une révision immuable ; le trafic bascule vers la nouvelle révision saine lors d'une mise à jour.

- **Console :** Cloud Run → sélectionnez le service pour accéder aux révisions, au trafic, aux journaux et aux métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION" \
    --filter="metadata.name~actualbudget"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud Storage — Le niveau de données persistantes {#b-cloud-storage--the-persistent-data-tier}

Tout l'état d'ActualBudget — les bases de données SQLite des budgets, les fichiers serveur et les données utilisateur par fichier — réside sur un bucket **Cloud Storage** dédié monté dans le conteneur sur `/data` via **GCS FUSE** (environnement d'exécution gen2 requis). Le bucket survit aux déploiements de révisions, aux redémarrages et aux redéploiements ; c'est le seul endroit où existent les données budgétaires, traitez-le donc comme l'élément à protéger et à sauvegarder.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~actualbudget"
  gcloud storage ls -r gs://<storage-bucket>/        # bucket name is in the Outputs
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour le comportement du montage GCS Fuse et CMEK.

### C. Artifact Registry et Cloud Build — L'image de conteneur {#c-artifact-registry--cloud-build--the-container-image}

`ActualBudget_Common` fournit un Dockerfile de type wrapper léger (`FROM actualbudget/actual-server:${ACTUALBUDGET_VERSION}`) que Cloud Build compile dans le dépôt Artifact Registry de votre projet — les déploiements s'approvisionnent donc depuis votre registre et non depuis Docker Hub, et sont compatibles avec Binary Authorization.

- **Console :** Artifact Registry → Repositories ; Cloud Build → History.
- **CLI :**
  ```bash
  gcloud artifacts repositories list --project "$PROJECT" --location "$REGION"
  gcloud builds list --project "$PROJECT" --region "$REGION" --limit 5
  ```

### D. Secret Manager — Mot de passe du serveur et jeton API {#d-secret-manager--server-password-and-api-token}

Le mot de passe de serveur généré est stocké sous la forme de `secret-<prefix>-<app>-admin-password` ; la sortie `admin_password_secret` nomme le secret. Il n'est lu que tant que le serveur n'a pas de mot de passe : un mot de passe modifié ultérieurement dans Actual n'est pas réécrit, et la modification du secret ne modifie pas Actual.

`enable_api_key = true` est la valeur par défaut du module : un jeton aléatoire de 32 caractères est généré, stocké dans Secret Manager sous `secret-<prefix>-<app>-api-key`, et injecté dans le service en tant que variable d'environnement secrète `ACTUAL_TOKEN` — destiné aux automatisations et requis par `validation.tf` chaque fois que `ingress_settings = "all"` (également la valeur par défaut).

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~actualbudget"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### E. Réseau et trafic entrant (ingress) {#e-networking--ingress}

Le service utilise par défaut `ingress_settings = "all"`, de sorte que l'URL `run.app` est accessible publiquement dès le départ (nécessaire pour atteindre directement l'interface web) — associée à la valeur par défaut obligatoire `enable_api_key = true` (voir la section 2.D). Pour un accès exclusif au VPC, définissez `ingress_settings = "internal"` ; pour un domaine personnalisé, Cloud CDN, Cloud Armor et éventuellement IAP en amont, utilisez `internal-and-cloud-load-balancing`.

- **Console :** Cloud Run (URL du service) ; Network services → Load balancing.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  # Tunnel to an internal-only service from your workstation:
  gcloud run services proxy <service-name> --region "$REGION" --port 8080
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les journaux des conteneurs sont acheminés vers Cloud Logging ; les métriques Cloud Run sont acheminées vers Cloud Monitoring. Un test de disponibilité (uptime check) peut être activé via `uptime_check_config` (désactivé par défaut ; il nécessite un point de terminaison accessible publiquement — ce qui est satisfait par défaut par `ingress_settings = "all"`, mais pas si vous basculez vers `internal`).

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application ActualBudget {#3-actualbudget-application-behaviour}

> **Les dernières modifications précédant un plantage peuvent être manquantes.** La base de données en direct, avec ses budgets, réside dans un bucket Cloud Storage. De par son format de fichier, elle devrait y enregistrer chaque modification immédiatement, comme le fait Chroma, où huit copies du bucket n'ont rien manqué. Cela n'a pas été mesuré sur cette application. La sauvegarde nocturne récupère toutes les parties de la base de données telles qu'elles se présentaient à un instant donné, puis ouvre et vérifie cette copie (jusqu'à 1 Go de bases de données). Pour un travail que vous ne pouvez pas répéter, utilisez [ActualBudget_GKE](ActualBudget_GKE.md), qui conserve par défaut la base de données sur son propre disque.

- **Aucun job d'initialisation.** Il n'y a pas de base de données à amorcer (bootstrap) ; le serveur crée ses fichiers SQLite sous `/data` au premier démarrage. Des `initialization_jobs` personnalisés sont acceptés pour le chargement de données ou les tâches de migration, mais aucun n'est fourni par défaut.
- **Première connexion.** Il n'y a pas d'écran d'accueil à compléter. Actual demande uniquement le **mot de passe du serveur**, sans nom d'utilisateur : lisez-le à partir du secret nommé par la sortie `admin_password_secret`, connectez-vous, puis modifiez-le dans Actual.
- **Pas de réponse claire, pas de démarrage.** Si le conteneur ne parvient pas à déterminer si le serveur possède un mot de passe, il s'arrête et redémarre au lieu d'ouvrir le site ; les lignes de journaux commencent par `[admin-first]`.
- **Disposition des données.** `ACTUAL_SERVER_FILES = /data/server-files` (métadonnées du serveur et base de données des comptes) et `ACTUAL_USER_FILES = /data/user-files` (données de synchronisation par budget). Les deux résident sur le point de montage GCS FUSE, de sorte que les données budgétaires survivent aux redémarrages et aux redéploiements.
- **Modèle de synchronisation local-first.** Les clients (web, bureau, mobile) conservent une copie locale complète du budget et n'utilisent le serveur que pour synchroniser les modifications chiffrées entre les appareils — une indisponibilité brève du serveur ne bloque pas le travail sur un client.
- **Contrainte d'écriture unique (single-writer).** Le serveur suppose un accès exclusif à ses fichiers SQLite. Conservez `max_instance_count = 1` ; une validation au moment du plan applique `min_instance_count <= max_instance_count`.
- **Mises à jour de version.** Modifiez `application_version` et relancez l'apply — Cloud Build produit une nouvelle image et Cloud Run déploie une nouvelle révision. `latest` compile l'élément épinglé `26.12.0`.
- **Point de terminaison de santé.** Les sondes de démarrage et de vivacité émettent `GET /`, qui renvoie un code HTTP 200 sans authentification dès que le serveur HTTP est à l'écoute.
- **Vérification :**
  ```bash
  SERVICE=$(gcloud run services list --project "$PROJECT" --region "$REGION" \
    --filter="metadata.name~actualbudget" --format="value(metadata.name)" --limit=1)
  SERVICE_URL=$(gcloud run services describe "$SERVICE" \
    --project "$PROJECT" --region "$REGION" --format="value(status.url)")
  curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200 with the default ingress=all (403/404 if switched to internal)
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour ActualBudget sont répertoriés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail disposant d'un accès au projet et recevant les alertes de surveillance. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `actualbudget` | Nom de base des ressources. Ne le modifiez pas après le premier déploiement. |
| `application_version` | `latest` | Tag de version de l'image ; `latest` compile l'élément épinglé `26.12.0`. Incrémentez-le pour déclencher un nouveau build et une nouvelle révision. |
| `enable_api_key` | `true` | Génère un jeton API de 32 caractères dans Secret Manager et l'injecte sous la forme de `ACTUAL_TOKEN`. Requis chaque fois que `ingress_settings = "all"` (valeur par défaut du module) — `validation.tf` rejette l'ingress public sans lui. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 4 — Exécution et mise à l'échelle (Runtime & Scaling) {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `1000m` | actual-server est un processus Node.js léger ; 1 vCPU suffit. |
| `memory_limit` | `1Gi` | Une mémoire modeste suffit pour des fichiers de budget typiques. |
| `min_instance_count` | `1` | Maintient l'instance unique à chaud. Définissez `0` pour un scaling à zéro si un démarrage à froid lors de la première requête est acceptable. |
| `max_instance_count` | `1` | **À conserver à 1** — un volume SQLite partagé, un seul rédacteur. |
| `container_port` | `5006` | Port HTTP natif d'actual-server. |
| `execution_environment` | `gen2` | Requis pour le montage GCS FUSE `/data`. |
| `enable_cloudsql_volume` | `false` | Pas de Cloud SQL — laissez `false`. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 5 — Accès et réseau {#group-5--access--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Public par défaut (nécessaire pour atteindre directement l'interface web) ; `validation.tf` requiert `enable_api_key = true` lorsque cette option est définie sur `all`. Définissez `internal` pour un accès exclusif au VPC, ou `internal-and-cloud-load-balancing` derrière un équilibreur de charge HTTPS. |
| `enable_iap` | `false` | Ajoute une authentification d'identité Google en amont de l'interface (chemin de l'équilibreur de charge). |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Variables d'environnement textuelles supplémentaires. `ACTUAL_PORT`, `ACTUAL_SERVER_FILES` et `ACTUAL_USER_FILES` sont injectées automatiquement. |
| `secret_environment_variables` | `{}` | Références Secret Manager supplémentaires. Le secret `ACTUAL_TOKEN` est câblé automatiquement lorsque `enable_api_key = true`. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupes 7 à 10 — Sauvegarde, CI/CD, SQL personnalisé, domaine et CDN {#groups-710--backup-cicd-custom-sql-domain--cdn}

Comportement standard d'App_CloudRun — consultez [App_CloudRun](App_CloudRun.md). Notez que les entrées SQL personnalisé (groupe 9) sont inactives pour ActualBudget puisqu'il n'y a pas d'instance Cloud SQL.

### Groupe 11 — Cloud Storage et système de fichiers {#group-11--cloud-storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Le bucket de données `storage` est toujours déclaré par `ActualBudget_Common`. |
| `gcs_volumes` | `[]` | Montages GCS FUSE supplémentaires ; le montage de stockage `/data` est ajouté automatiquement. |
| `enable_nfs` | `false` | Non nécessaire — la persistance réside sur le bucket GCS. |

Sur Cloud Run, n'ajoutez pas et ne supprimez pas de bucket personnel (`gcs_volumes`) et ne modifiez pas `enable_nfs` pendant que le site est utilisé : l'ancienne et la nouvelle version pourraient alors écrire dans les données en même temps et les corrompre. En attendant une version ultérieure, faites ce choix lors de la première installation du site.

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixé à `NONE` par `ActualBudget_Common` — ActualBudget ne possède pas de base de données SQL. |

Toutes les autres entrées de ce groupe sont transmises pour des raisons de compatibilité mais ne sont pas référencées.

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Aucun job par défaut. Fournissez le vôtre uniquement pour le chargement personnalisé de données ou les migrations. |
| `cron_jobs` | `[]` | Jobs récurrents déclenchés par Cloud Scheduler. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/`, délai initial de 15 s, 55 échecs | Valide dès que le serveur Node est à l'écoute. |
| `liveness_probe` | HTTP `/`, délai initial de 30 s, période de 30 s | Chemin racine, sans authentification. |
| `uptime_check_config` | désactivé | À activer uniquement une fois que le point de terminaison est accessible publiquement (ingress `all` ou équilibreur de charge). |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 23 — VPC Service Controls et journalisation d'audit {#group-23--vpc-service-controls--audit-logging}

`enable_vpc_sc`, `vpc_cidr_ranges`, `vpc_sc_dry_run`, `organization_id`, `enable_audit_logging` — comportement standard d'App_CloudRun ; consultez [App_CloudRun](App_CloudRun.md).

---

## 5. Sorties {#5-outputs}

Renvoyées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `actualbudget_url` | L'URL `run.app` du service. Accessible publiquement par défaut (`ingress_settings = "all"`) ; restreinte au VPC lorsque `ingress_settings = "internal"`. |
| `service_location` | Région dans laquelle s'exécute le service. |
| `stage_services` | Détails du service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `storage_buckets` | Buckets Cloud Storage créés (inclut le bucket de stockage `/data`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms de tous les jobs de configuration personnalisés (vides par défaut). |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe de serveur généré. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut de la journalisation d'audit et de CMEK. |

## 6. Configuration Pitfalls & Sensible Defaults {#6-configuration-pitfalls--sensible-defaults}

Le module intègre une validation au moment du plan (plan-time validation) pour les configurations erronées les plus destructrices (par exemple `min_instance_count <= max_instance_count`), mais plusieurs paramètres méritent une attention particulière :

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `max_instance_count` | `1` | Critique | Plusieurs réplicas écrivent dans les mêmes fichiers SQLite sur un volume partagé — risque de corruption et de conflits. |
| Mot de passe serveur généré | se connecter et le modifier | Moyen | Le mot de passe reste lisible dans Secret Manager pour toute personne ayant accès aux secrets du projet jusqu'à ce qu'il soit modifié dans Actual. |
| Contenu du bucket de stockage | ne jamais supprimer manuellement | Critique | `/data` sur le bucket GCS constitue la seule copie des bases de données de budget ; supprimer le bucket efface tous les budgets. |
| `container_port` | `5006` | Critique | Port natif d'actual-server ; une non-correspondance entraîne l'échec de toutes les sondes de santé. |
| `execution_environment` | `gen2` | Élevé | Les montages de volume GCS FUSE nécessitent gen2 ; gen1 laisse `/data` non monté et les données sur le disque éphémère. |
| `ingress_settings` = `"all"` (par défaut) | à conserver uniquement si un accès public est nécessaire | Élevé | La page de connexion est accessible publiquement, et seul le mot de passe du serveur la protège. Définissez `internal` si l'accès public n'est pas nécessaire. |
| `ingress_settings = "all"` avec `enable_api_key = false` | combinaison non valide | Critique | `validation.tf` applique `ingress_settings != "all" \|\| enable_api_key` au moment du plan — cette combinaison fait échouer le plan net au lieu d'effectuer un déploiement non sécurisé. Les deux prennent par défaut des valeurs qui satisfont déjà la précondition (`all` + `true`), de sorte que les valeurs par défaut pures se déploient proprement ; seul un remplacement explicite par `enable_api_key = false` tout en laissant l'ingress sur `all` déclenche l'échec. |
| Charge d'écriture multi-utilisateur lourde | migrer vers ActualBudget_GKE (PVC en mode block) | Élevé | SQLite ne tolère pas GCS FUSE sous forte charge d'écriture concurrente ; Cloud Run convient à un usage mono-utilisateur ou léger. |
| `enable_api_key` | `true` (par défaut) | Moyen | Sans `ACTUAL_TOKEN`, l'accès programmatique par API repose uniquement sur le mot de passe du serveur. Également requis par la précondition d'ingress ci-dessus chaque fois que `ingress_settings = "all"`. |
| `min_instance_count` | `1` (ou `0` pour réduire les coûts) | Moyen | `0` ajoute un démarrage à froid (cold start) à la première requête après une inactivité ; les données restent en sécurité dans les deux cas (l'état se trouve sur GCS). |
| `uptime_check_config` | activer tant que l'ingress est public | Faible | Si `ingress_settings` passe à `internal`, la vérification ne peut pas atteindre le service et échouera systématiquement. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle et concurrence, ingress et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à ActualBudget partagée avec la variante GKE est décrite dans **[ActualBudget_Common](ActualBudget_Common.md)**.

<!-- related-guides -->

## Related guides {#related-guides}

- [Lab pratique : ActualBudget sur Cloud Run](../labs/ActualBudget_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [ActualBudget sur GKE Autopilot](ActualBudget_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [ActualBudget Common — Configuration applicative partagée](ActualBudget_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Firefly III sur Google Cloud Run](FireflyIII_CloudRun.md), [Ghostfolio sur Google Cloud Run](Ghostfolio_CloudRun.md), [Wallos sur Google Cloud Run](Wallos_CloudRun.md) dans la solution **Finance & Wealth Tracking**.
