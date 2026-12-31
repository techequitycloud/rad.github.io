---
title: "AdGuard Home on Google Cloud Run"
description: "Référence de configuration pour déployer AdGuard Home sur Google Cloud Run avec le module RAD — variables, architecture, mise en réseau et exploitation."
---

<!-- translated-from: docs/modules/AdGuardHome_CloudRun.md @ 3ab7d334 sha256:f5ceb12e6f85 -->

# AdGuard Home on Google Cloud Run {#adguard-home-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/AdGuardHome_CloudRun.png" alt="AdGuard Home sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

> ⚠️ **CRITIQUE — à lire avant le déploiement.** La valeur fondamentale d'AdGuard
> Home est le blocage des publicités et des traqueurs à l'échelle du réseau via
> le DNS, ce qui nécessite que les clients l'interrogent via le protocole DNS
> sur le port 53 (TCP+UDP). **Cloud Run n'accepte que le trafic d'entrée HTTP(S)
> et ne peut en aucun cas exposer le port 53 brut, quelle que soit la
> configuration.** Ce module déploie **uniquement la console d'administration
> Web** d'AdGuard Home (port 3000) pour la gestion des listes de filtres, des
> règles personnalisées et des paramètres clients. **L'instance déployée n'est
> PAS accessible en tant que résolveur DNS public sur Cloud Run.** Si vous avez
> besoin qu'AdGuard Home résolve réellement des requêtes DNS pour de vrais
> clients, ce module (dans son périmètre actuel) ne le permet pas — consultez
> la section [§6 Pièges de configuration](#6-configuration-pitfalls--sensible-defaults)
> pour l'explication complète et la solution de contournement (hors périmètre)
> que ce module n'implémente pas.

AdGuard Home est un serveur DNS open-source sous licence GPL-3.0 qui bloque les
publicités et les traqueurs au niveau DNS et intègre des contrôles parentaux.
Il s'agit d'un binaire statique Go sans base de données externe : toute la
configuration réside dans un fichier YAML plat créé lors du premier démarrage.
Ce module déploie la console d'administration Web d'AdGuard Home sur **Cloud
Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et
gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par AdGuard Home et sur la
façon de les explorer et de les exploiter depuis la console Google Cloud et la
ligne de commande. Pour les mécanismes communs à toute application Cloud Run —
identité du service, trafic d'entrée et répartition de charge, mise à l'échelle
et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service
Controls et cycle de vie du déploiement —, reportez-vous au [guide du socle
App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte AdGuard Home sur RAD, et comment cela se compare {#what-adguard-home-costs-on-rad-and-how-that-compares}

**AdGuard Home sur le module Cloud Run de RAD coûte environ 17 US$ par mois dans un projet que vous possédez, sans frais de licence pour le logiciel lui-même.** RAD facture des frais de module uniques de 40 crédits (4 US$ au prix de la recharge) dans un projet que vous possédez, et 36 crédits (10 % de moins) dans un projet géré par RAD. Si AdGuard Home doit fonctionner en continu sur plusieurs pods ou à côté d'autres charges de travail Kubernetes, consultez plutôt le [guide GKE](AdGuardHome_GKE.md). Les chiffres sont valables au 8 octobre 2026 ; les sources sont listées à la fin de cette section.

Si vous n'en avez besoin qu'occasionnellement — pour étudier en vue d'une certification, une démo, un besoin saisonnier — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que les quelque 17 US$ par mois deviennent presque rien. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Vous payez pour trois choses :

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4 US$ au prix de la recharge) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ 17 US$ par mois pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **16 crédits par jour**, environ 480 par mois (environ 48 US$ au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est maintenu en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant des frais : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 US$ pour une recharge unique, et moins pour un plan mensuel.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 0,5 Gio (scaleToZero) | 10,78 US$ |
| Cloud NAT et réseau | 5 US$ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 US$ |
| **Total** | **environ 17 US$** |

### Comment cela se compare {#how-it-compares}

- Le plan Pro de NextDNS — requêtes et appareils illimités, résolvant réellement le DNS pour votre réseau, ce que le déploiement de la console web uniquement de ce module ne fait pas — coûte **1,79 £/mois** (environ 2,30 $). Cela achète un service de résolution clé en main ; cela n'achète pas la console de listes de filtres et de paramètres clients auto-hébergée que ce module exécute.
- **RAD exécute le projet open source lui-même, pas une location hébergée par un fournisseur.** Vous obtenez le même logiciel, sur votre propre infrastructure (ou celle de RAD), au lieu d'un abonnement par siège ou par utilisation qui augmente indépendamment de ce que vous utilisez réellement.
- **Par rapport à un serveur auto-géré nu :** C'est une charge de travail plus petite qu'un VPS standard de 2 vCPU, donc l'exécuter vous-même sur une classe moins chère et plus petite qu'un Hetzner CPX22 ou un DigitalOcean 2 vCPU/4 Go Droplet (tous deux environ 24 $/mois) ferait l'affaire, pour nettement moins que cela. RAD n'est pas moins cher que cela en termes monétaires — la différence est la base de données gérée, Secret Manager et la surveillance qui viennent avec le module au lieu d'être votre propre travail.

### Pausez-le gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si AdGuard Home s'exécute dans **un projet géré pour vous par RAD**, vous disposez d'une option qui va bien au-delà de la mise à l'échelle à zéro : **supprimez le projet entier et restaurez-le dans les 30 jours pour un coût proche de zéro.** Cela convient bien mieux à un usage occasionnel — révision d'une certification, démo, besoin saisonnier — que de faire tourner AdGuard Home en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment ça fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google ne le supprime pas immédiatement : il conserve le projet de manière récupérable pendant 30 jours, et comme la facture est déjà dissociée, aucun frais n'est facturé pendant cette attente. Contrairement à la suppression d'un seul module, cela ne détruit pas la base de données, les machines virtuelles ou la ressource de calcul une par une — tout le projet s'arrête simplement et rien n'est facturé entre-temps.
- **La restauration est une vérification, pas un rebuild.** Dans un délai de 30 jours, seul le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattachera son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été détruit individuellement, cet Update retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'un rebuild, et un Update ne refacture jamais les frais de module. Les mises à jour (Updates) sont comprises dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez posséder le projet (et non un projet dont RAD gère seulement la facturation), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement — et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours respecter le seuil minimal du palier (100 crédits pour le palier bac à sable (sandbox) que la plupart des utilisateurs emploient pour les études et les démos). Google indique que la plupart des services refonctionnent pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes ne survivent pas.** Tout ce qu'AdGuard Home écrit dans un bucket de sauvegarde à l'intérieur du projet ne doit pas être considéré comme acquis une fois que vous supprimez le projet, même si le projet lui-même est récupérable pendant 30 jours — ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression réversible (soft delete) Cloud Storage, telle que configurée par le module). Quiconque a personnalisé le déploiement et souhaite conserver ce travail doit copier une sauvegarde en dehors (sur Google Drive ou dans un bucket hors du projet) avant la suppression. Pour une installation par défaut sans éléments irremplaçables, cela n'a aucune importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

C'est la solution de repli pour un projet que vous possédez, ou une fois que la fenêtre de restauration de 30 jours ci-dessus est passée : **supprimez le déploiement, et redéployez-le lorsque vous en aurez à nouveau besoin.**

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) : 40 crédits (4,00 US$) dans votre propre projet, ou 36 crédits dans un projet géré par RAD, car RAD reconstruit les ressources à partir de zéro. La suppression permet d'économiser de l'argent une fois qu'AdGuard Home resterait inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution — environ 8 jours ou plus dans votre propre projet (0,56 US$/jour) ou 3 jours ou plus dans un projet géré par RAD (16 crédits/jour).
- **Conservez vos données d'abord.** Tout ce qu'AdGuard Home écrit dans un bucket de sauvegarde à l'intérieur du déploiement est supprimé avec lui — copiez la dernière sauvegarde (vers Google Drive, ou un bucket que vous conservez) avant de supprimer si vous voulez la conserver.
- **RAD ne recrée pas un déploiement supprimé pour vous.** Vous saisissez à nouveau les paramètres lorsque vous redéployez.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose d'AdGuard Home dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute AdGuard Home pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais de RAD et estimation des crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration ; [Tarification NextDNS](https://nextdns.io/pricing). Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

AdGuard Home s'exécute sous forme de conteneur binaire statique Go unique sur Cloud Run v2. Le
déploiement interconnecte un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Binaire Go unique, 1 vCPU / 512 Mo par défaut, autoscaling sans serveur (serverless) ; scale-to-zero par défaut |
| Base de données | Aucune | AdGuard Home n'a pas de base de données externe — la configuration repose sur un fichier YAML plat |
| Stockage d'objets | Cloud Storage (×2, GCS Fuse) | Bucket `conf` (config) et bucket `work` (journal des requêtes/statistiques), tous deux montés en tant que volumes de système de fichiers |
| Secrets | Secret Manager | Un secret généré : le mot de passe de l'administrateur `admin` (sortie `admin_password_secret`) |
| Trafic entrant (Ingress) | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut (console d'administration web **uniquement** — voir la remarque CRITIQUE ci-dessus) ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Ce déploiement est une console de gestion de la configuration, et non un
  résolveur DNS.** Cloud Run ne peut pas exposer de trafic DNS brut (port 53 TCP/UDP). Ne pointez pas
  de clients DNS réels vers l'URL ou l'IP de ce déploiement.
- **Aucune base de données externe.** `database_type = "NONE"` et ne doit pas être modifié.
- **Deux volumes GCS Fuse sont préconfigurés et provisionnés automatiquement** —
  `conf` sur `/opt/adguardhome/conf` et `work` sur `/opt/adguardhome/work` —
  afin que la configuration et les journaux de requêtes/statistiques persistent entre les redémarrages et les
  démarrages à froid (cold starts). Vous n'avez pas besoin de définir vous-même `gcs_volumes`.
- **`container_port = 3000`** — le module définit le port web d'AdGuard Home sur
  3000 au premier démarrage et le stocke dans `AdGuardHome.yaml`. Conservez le
  port web à 3000 dans ce fichier, sous peine de voir la
  sonde de santé (health probe) de la plateforme et l'URL publique cesser de correspondre au port sur lequel
  écoute le conteneur.
- **Scale-to-zero par défaut** (`cpu_always_allocated = false`,
  `min_instance_count = 0`). Il s'agit d'une console d'administration simple de type requête/réponse
  dans cette configuration de déploiement, de sorte que le coût à l'inactivité est minimal.
- **L'administrateur est créé pour vous.** Le module génère un mot de passe
  et le stocke dans Secret Manager (sortie `admin_password_secret`). Un nouveau
  site est configuré avant d'être accessible, de sorte que personne ne voit d'assistant de configuration.
  Connectez-vous en tant qu'`admin` avec le mot de passe généré.

---


**Un seul conteneur utilise les données à la fois.** Lors d'une mise à jour, Cloud Run démarre la nouvelle version pendant
que l'ancienne s'exécute encore, et toutes deux écriraient dans les mêmes fichiers du bucket. Les enregistrements
écrits pendant ce laps de temps ont été perdus lors d'un test. Un petit conteneur supplémentaire (`rad-one-owner`) évite
cela : le nouveau conteneur attend que l'ancien se soit arrêté, de sorte que le site n'est pas accessible pendant un court
moment lors d'une mise à jour (environ 30 à 90 secondes mesurées). Au plus un conteneur s'exécute, également avec un
`max_instance_count` supérieur. La **première** mise à jour d'un site antérieur à cette modification prend plus
de temps (environ 3 minutes mesurées). Ne définissez pas manuellement la mise à l'échelle à plus d'un conteneur et ne répartissez pas
le trafic des visiteurs entre deux versions ; consultez le guide App_CloudRun.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — la console d'administration web d'AdGuard Home {#a-cloud-run--the-adguard-home-web-admin-console}

AdGuard Home s'exécute en tant que service Cloud Run v2 qui s'adapte automatiquement en fonction de la charge de requêtes entre le nombre minimal et maximal d'instances.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud Storage (GCS Fuse) — configuration et journal de requêtes/statistiques {#b-cloud-storage-gcs-fuse--config-and-query-logstats}

AdGuard Home stocke l'intégralité de sa configuration dans un fichier YAML plat (`AdGuardHome.yaml`) et sa base de données de journal de requêtes/statistiques dans un répertoire séparé. Les deux sont sauvegardés par des buckets Cloud Storage dédiés montés comme volumes de système de fichiers GCS Fuse — `conf` et `work` — provisionnés automatiquement.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~adguardhome"
  gcloud storage ls gs://<conf-bucket>/          # bucket names are in the Outputs
  gcloud storage cat gs://<conf-bucket>/AdGuardHome.yaml   # inspect the live config
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK.

### C. Réseau et entrée {#c-networking--ingress}

Le service est accessible à son URL `run.app` par défaut. **Ceci est l'URL de la console d'administration web uniquement — ce n'est pas une adresse de serveur DNS.** Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peuvent être ajoutés pour la console d'administration.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  ```

Voir [App_CloudRun](App_CloudRun.md).

### D. Cloud Logging et Monitoring {#d-cloud-logging--monitoring}

Les journaux de conteneurs sont envoyés à Cloud Logging ; les métriques Cloud Run sont envoyées à Cloud Monitoring, avec des tests de disponibilité et des politiques d'alerte facultatifs.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

Le point d'entrée enregistre une bannière de rappel de la portée DNS à chaque démarrage — visible dans les premières lignes du journal d'une nouvelle révision.

---

## 3. Comportement de l'application AdGuard Home {#3-adguard-home-application-behaviour}

> **Des statistiques récentes peuvent manquer après un crash et dans une sauvegarde.** AdGuard Home conserve ses fichiers dans des buckets Cloud
> Storage, et un bucket ne reçoit un fichier que lorsque l'application se ferme ou l'enregistre. Les paramètres sont
> écrits sous forme d'un fichier unique, de sorte qu'une modification doit se trouver dans le bucket immédiatement. Les sessions de connexion, les
> statistiques et le journal des requêtes sont des bases de données qui restent ouvertes ; le délai d'acheminement de leurs modifications n'est pas connu. Ceci
> relève de la lecture, et non d'une mesure. Chaque sauvegarde nocturne copie les buckets, ce qui s'applique donc également à celle-ci.

- **Pas de bootstrap de base de données.** AdGuard Home ne possède pas de base de données externe, il n'y a donc
  pas de `initialization_jobs` par défaut — la liste est disponible
  uniquement pour les jobs personnalisés fournis par l'opérateur.
- **Premier démarrage.** Lorsqu'un nouveau site démarre pour la première fois (avant
  que `AdGuardHome.yaml` n'existe), le script de démarrage finalise la
  configuration d'AdGuard Home sur l'adresse interne du conteneur, avant que le site ne soit
  accessible : nom d'administrateur `admin`, mot de passe généré, port web
  3000, port DNS 53. Un site qui possède déjà un `AdGuardHome.yaml` n'est
  jamais modifié. Si le dossier de configuration ne peut pas être lu, ou si le site est nouveau
  et qu'aucun mot de passe n'est disponible, le site ne démarre pas.
- **Connexion.** Connectez-vous en tant que `admin`. Lisez le mot de passe généré depuis
  Secret Manager :

  ```bash
  SECRET=$(gcloud secrets list --project "$PROJECT" \
    --filter="name~adguardhome-admin-password" --format="value(name.basename())")
  gcloud secrets versions access latest --secret="$SECRET" --project "$PROJECT"
  ```
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/` — il n'y a pas
  d'endpoint de santé dédié ; la racine renvoie `200` à la fois avant et après
  la configuration initiale.
- **La résolution DNS n'est pas joignable.** L'écouteur DNS interne du conteneur peut démarrer, mais rien en dehors de la révision ne peut atteindre le port 53 sur
  Cloud Run. Seule la console d'administration web (le port HTTP exposé du conteneur) est
  joignable.
- **Inspecter l'exécution du job** (si des jobs d'init personnalisés ont été ajoutés) :
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour AdGuard Home sont listés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(obligatoire)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `adguardhome` | Nom de base des ressources. Ne le modifiez pas après le premier déploiement. |
| `application_display_name` | `AdGuard Home` | Nom lisible affiché dans la console. |
| `application_version` | `latest` | Tag de suivi du déploiement. Correspond au ARG de build `ADGUARDHOME_VERSION` spécifique à l'application dans le Dockerfile (et non au ARG générique `APP_VERSION`). `latest` crée des builds v1.0.3 ; les paramètres de 0.107 sont conservés. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner l'infrastructure uniquement. |
| `cpu_limit` | `1000m` | CPU par réplica (instance). |
| `memory_limit` | `512Mi` | Mémoire par réplica (instance). |
| `min_instance_count` | `0` | Passage à zéro par défaut. |
| `max_instance_count` | `1` | Instance unique — AdGuard Home n'a pas de problématique de coordination multi-instance pour sa propre console d'administration, mais ne montez pas à plus de 1 à moins de maîtriser votre modèle d'écriture GCS Fuse. |
| `container_port` | `3000` | Le port de la console d'administration Web, défini au premier démarrage. **Il ne s'agit pas du port DNS 53.** |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes — une application de console d'administration simple n'a pas besoin de CPU en arrière-plan. |
| `enable_cloudsql_volume` | `false` | Non utilisé — pas de base de données. |

### Groupe 5 — Contrôle d'accès et d'entrée {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Public par défaut ; la console d'administration a sa propre connexion. |
| `enable_iap` | `false` | Recommandé d'activer — place l'authentification d'identité Google devant la console de stratégie de filtrage DNS. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Rarement nécessaire — AdGuard Home lit sa configuration à partir de son propre fichier YAML. |
| `secret_environment_variables` | `{}` | Pour vos propres secrets supplémentaires. Le module ajoute lui-même le mot de passe administrateur généré. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Crée les buckets toujours provisionnés `conf`/`work` ainsi que ceux de `storage_buckets`. |
| `gcs_volumes` | `[]` | Laisser vide pour utiliser les propres montages `conf`/`work` du module. |
| `enable_nfs` | `false` | Non utilisé — la persistance se fait via GCS Fuse. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixe — ne doit pas être modifié. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Pas de job par défaut — AdGuard Home n'a pas besoin de bootstrap de base de données. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | HTTP `/` | Pas de point de terminaison de santé dédié ; la racine renvoie 200 avant et après la configuration. |
| `uptime_check_config` | désactivé | Test de disponibilité Cloud Monitoring facultatif. |

### Groupe 16 — Cache Redis {#group-16--redis-cache}

Non applicable — AdGuard Home n'utilise pas Redis. `enable_redis` par défaut `false`.

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |

---

## 5. Sorties {#5-outputs}

Renvoyées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut de la console d'administration web (**et non** une adresse de résolveur DNS). |
| `service_location` | Région où s'exécute le service. |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du balanceur de charge HTTPS externe (lorsqu'il est activé). |
| `storage_buckets` | Buckets Cloud Storage créés (`conf`, `work`). |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré de l'administrateur `admin`. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration via le moteur socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs et les combinaisons au moment du plan. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée.

| Paramètre | Valeur par défaut judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| Attendre une vraie résolution DNS de ce déploiement | Ne pas s'y fier | **Critique** | Cloud Run ne peut pas exposer le port brut 53 TCP/UDP sous quelque configuration que ce soit — les clients pointant vers l'IP/le nom d'hôte de ce déploiement pour le DNS n'obtiendront aucune réponse. Ce module est conçu uniquement comme une console de gestion de configuration. |
| `container_port` modifié, ou port web modifié dans `AdGuardHome.yaml` | Conserver les deux à `3000` | Critique | Le port de l'interface d'administration web d'AdGuard Home provient de `AdGuardHome.yaml` (défini à 3000 au premier démarrage) — s'il diverge de `container_port`, la sonde de santé de la plateforme et l'URL publique ne correspondent plus à ce sur quoi le conteneur écoute réellement, et la révision ne devient jamais Ready après le premier redémarrage. |
| `database_type` | `NONE` (ne pas modifier) | Critique | AdGuard Home n'a pas d'intégration de base de données ; définir un véritable moteur ici n'a aucun effet mais signale une incompréhension du module. |
| `gcs_volumes` | Laisser vide (valeur par défaut du module) | Critique | Le surcharger sans monter également `conf`/`work` fait perdre la configuration et l'historique des requêtes d'AdGuard Home à chaque démarrage à froid / redémarrage. |
| Console d'administration laissée sans IAP / équivalent d'inscription ouverte | Activer `enable_iap` ou restreindre `ingress_settings` | Élevé | La console d'administration contrôle la politique de filtrage DNS ; une console ouverte et non authentifiée permet à n'quiconque de reconfigurer le filtrage ou de lire les journaux de requêtes. |
| `min_instance_count = 0` (passage à zéro) | Valeur par défaut acceptable | Faible | Les démarrages à froid ajoutent quelques secondes de latence à la première requête après une inactivité — acceptable pour une console d'administration, contrairement à un résolveur DNS en temps réel. |
| `memory_limit` inférieur à `512Mi` | Conserver à `512Mi` (seuil gen2) | Moyen | L'environnement d'exécution gen2 de Cloud Run rejette purement et simplement `memory_limit < 512Mi` au moment du plan. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à AdGuard Home partagée avec la variante GKE est décrite dans **[AdGuardHome_Common](AdGuardHome_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : AdGuardHome sur Cloud Run](../labs/AdGuardHome_CloudRun.md) — déployez-le étape par étape, avec les écrans de console et les commandes à chaque étape.
- [AdGuard Home sur GKE Autopilot](AdGuardHome_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [AdGuardHome Common — Configuration d'application partagée](AdGuardHome_Common.md) — la configuration partagée par les deux cibles de déploiement.
