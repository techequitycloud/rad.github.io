---
title: "Infisical on Google Cloud Run"
description: "Configuration reference for deploying Infisical on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Infisical_CloudRun.md @ 2ea88681 sha256:0ccf96ba74e8 -->

# Infisical on Google Cloud Run {#infisical-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Infisical_CloudRun.png" alt="Infisical on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Infisical est une plateforme de gestion des secrets open-source et chiffrée de bout en bout : les équipes et les pipelines de CI/CD stockent, injectent et font pivoter les secrets applicatifs depuis une plateforme unique, en utilisant des kits de développement (SDK) clients, une CLI ou l'interface web. Ce module déploie Infisical sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Infisical et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité du service, trafic entrant (ingress) et répartition de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Infisical sur RAD, et comment cela se compare {#what-infisical-costs-on-rad-and-how-that-compares}

**Infisical sur le module Cloud Run de RAD coûte environ 84 $US par mois dans votre propre projet, plus des frais de module de 110 crédits (11 $US) une seule fois par déploiement.** Si vous n'en avez besoin que pour une période limitée, consultez la section « Pause it for free » ci-dessous pour cesser de payer sans perdre vos secrets. Infisical est également proposé sous forme de module GKE, qui coûte plus cher ici (environ 143 $/mois) car son pod s'exécute avec des ressources plus importantes et le cluster ajoute ses propres frais de gestion. Cloud Run est l'option la plus économique, sauf si vous utilisez déjà GKE Autopilot pour d'autres applications.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11,00 $US) | 99 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (calendrier UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Idem |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **83,61 $US par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **67 crédits par jour**, soit environ 2 010 par mois (environ 201 $US au prix de la recharge) |
| Qui possède quoi | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console, et un solde minimum acheté est maintenu en réserve |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une seule fois par compte, pour un module que vous déployez et payez vous-même (dans le cadre d'une solution, les frais d'une seule application : la première qui réussit ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $US lors d'une recharge ponctuelle, moins sur une formule d'abonnement. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1 vCPU / 2 GiB (scaleToZero) | 13,16 $US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $US |
| Cloud NAT et réseau | 5,00 $US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $US |
| **Total** | **environ 83,61 $US** |

### Comment cela se compare {#how-it-compares}

- L'offre hébergée propre d'Infisical, **Infisical Cloud**, commence à **23 $/mois** sur la formule Pro (20 $ par identité machine/humaine par mois, facturée annuellement) et à **46 $/mois** sur la formule Advanced — un prix qui évolue en fonction du nombre d'identités qui l'utilisent, et non de l'infrastructure sous-jacente ([infisical.com/pricing](https://infisical.com/pricing), 8 octobre 2026).
- Le coût de fonctionnement sur votre propre projet avec RAD (environ 84 $/mois) est un coût d'infrastructure fixe quelle que soit la taille de l'équipe. Il dépasse donc rapidement la formule d'entrée d'Infisical Cloud, mais reste stable à mesure que d'autres services et collaborateurs commencent à y lire des secrets — c'est l'inverse d'une facture SaaS par identité.
- Un VPS nu (Hetzner CPX22 ou DigitalOcean 2 vCPU / 4 Go, environ 24 $/mois ; un e2-standard-2 de GCP Compute Engine à environ 49 $/mois) est moins cher en espèces, mais vous devez alors gérer vous-même PostgreSQL, le partage NFS, les sauvegardes, les correctifs de sécurité et les propres mises à jour d'Infisical — c'est précisément le type de coffre-fort d'identifiants où une base de données non corrigée est le pire endroit pour faire des économies.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Infisical s'exécute dans un projet géré par RAD pour vous et que vous prévoyez d'y revenir — une pause entre deux cours, un ralentissement saisonnier, ou tout simplement si vous ne savez pas encore si vous en aurez besoin le mois prochain —, c'est la meilleure option, et cela ne coûte presque rien.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme un moyen infaillible de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet : il s'agit de la suppression douce (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression d'Infisical en tant que module unique, cela ne détruit pas un par un le service Cloud Run/GKE, la base de données Cloud SQL, le serveur de fichiers NFS et le réseau — l'ensemble du projet s'arrête simplement, et rien n'est facturé pendant son attente, car la facturation est déjà dissociée.

La restauration, dans un délai de 30 jours et réalisable uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à exécuter un Update sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cet Update retrouve les mêmes ressources déjà présentes : il s'agit d'une vérification et non d'une reconstruction, et un Update ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela implique : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement — et la restauration est traitée comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours respecter le plancher du palier (100 crédits pour le palier bac à sable [sandbox] que la plupart utilisent conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Une lacune réelle : les sauvegardes nocturnes sont écrites dans un compartiment (bucket) situé à l'intérieur du projet, et ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression douce de Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours. L'exportation nocturne propre d'Infisical (secrets et configuration) est conservée dans ce compartiment. Veillez donc à la copier en amont si vous souhaitez disposer d'un instantané restaurable au-delà des 30 jours du projet.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois la période de 30 jours ci-dessus écoulée, la solution de repli consiste à supprimer purement et simplement Infisical et à le redéployer ultérieurement.

- **Ce que coûte un redéploiement :** les frais de module à nouveau (les builds sont inclus) — les frais de module indiqués ci-dessus.
- **Quand cela en vaut la peine :** la suppression ne permet de faire des économies qu'à partir du moment où Infisical serait resté inutilisé pendant environ 4 jours ou plus dans votre propre projet (environ 3 jours ou plus dans un projet géré par RAD). La base de données et le serveur de fichiers NFS représentent la majeure partie du coût de fonctionnement ici. Par conséquent, la suppression d'Infisical seul permet d'économiser l'intégralité de la facture ci-dessus, sauf si une autre application du projet les partage.
- **Conservez d'abord les données.** Les sauvegardes nocturnes sont écrites dans un compartiment situé à l'intérieur du déploiement, et ce compartiment est supprimé avec lui — copiez la dernière sauvegarde (sur Google Drive ou dans un compartiment que vous conservez) avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (pour la formation).** Un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie le sien. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés (pour les cabinets de conseil).** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits journaliers issus de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Google Cloud : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de mise en pause et de restauration ; [Tarifs d'Infisical](https://infisical.com/pricing) pour la comparaison avec l'offre hébergée Infisical Cloud. Les prix sont susceptibles d'évoluer ; vérifiez chaque source avant de vous baser sur un chiffre.

---

## 1. Vue d'ensemble {#1-overview}

Infisical s'exécute sous la forme d'un conteneur Node.js (une image personnalisée intégrant l'image officielle `infisical/infisical`) sur Cloud Run v2. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Service Node.js personnalisé, 1 vCPU / 2 Go par défaut, mise à l'échelle automatique serverless ; prise en charge du scaling-to-zero |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — Infisical ne prend pas en charge MySQL ou d'autres moteurs |
| Cache et limitation de débit (rate-limiting) | Redis (optionnel, activé par défaut) | Redis hébergé sur NFS par défaut, ou un Redis externe authentifié via `redis_auth` |
| Secrets | Secret Manager | `ENCRYPTION_KEY`, `AUTH_SECRET`, `ADMIN_PASSWORD` générés automatiquement ; mot de passe de la base de données |
| Trafic entrant (Ingress) | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître dès le départ :**

- **PostgreSQL 15 est obligatoire.** `database_type` prend par défaut la valeur `POSTGRES_15` et constitue la seule valeur prise en charge par Infisical.
- **L'image de conteneur est personnalisée, et non pas l'image amont (upstream).** `Infisical_Common` compile `FROM infisical/infisical:${INFISICAL_VERSION}` avec un wrapper `entrypoint.sh` qui assemble la chaîne de connexion à la base de données au démarrage du conteneur (la valeur `DB_PASSWORD` d'exécution de Secret Manager ne pouvant pas être encodée en URL au moment du plan Terraform). `application_version = "latest"` correspond à une version épinglée et validée (`v0.162.10`) en tant qu'argument de build (build arg), conformément à la convention de ce catalogue qui proscrit l'utilisation d'images de base portant le tag `latest`.
- **Redis est activé par défaut, et son câblage est mutuellement exclusif par construction.** Lorsque `redis_auth` est vide (valeur par défaut), l'injection en clair de l'environnement (« plain-env ») du serveur NFS de base fournit `REDIS_HOST`/`REDIS_PORT`. Lorsque `redis_auth` est défini, `Infisical_Common` crée et injecte à la place son propre secret `REDIS_URL`. Un seul chemin n'est jamais actif à la fois.
- **La sonde de démarrage (startup probe) est TCP, et non HTTP.** Infisical expose un point de terminaison `/api/status` non authentifié qui renvoie 200 avec du JSON lorsqu'il est sain, mais uniquement une fois que l'application signale une *pleine* disponibilité (base de données + Redis + dépendances). Une sonde de démarrage HTTP ciblant ce chemin ne réussirait jamais. Le module utilise donc par défaut une sonde TCP (qui réussit dès que le port est lié) et **désactive complètement la sonde de vivacité** afin d'éviter de faire boucler un conteneur qui est encore en cours de démarrage.
- **Aucun stockage objet n'est monté.** Un compartiment GCS générique `data` est provisionné via la variable `storage_buckets` du socle, mais `gcs_volumes` est vide par défaut — Infisical conserve tout son état persistant dans PostgreSQL et ne nécessite aucun montage de compartiment.
- **Le compte administrateur est créé par le serveur lui-même, et non via l'interface web.** Le script de démarrage exécute la commande `bootstrap` de la CLI `infisical` dès que le serveur répond. Le job `admin-bootstrap` permet de répéter cette action manuellement — voir [§3](#3-infisical-application-behaviour).

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont indiqués dans la section [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Infisical {#a-cloud-run--the-infisical-service}

Infisical s'exécute en tant que service Cloud Run v2 dont la mise à l'échelle automatique s'effectue en fonction de la charge de requêtes entre les nombres d'instances minimal et maximal. Chaque déploiement crée une révision immuable.

- **Console :** Cloud Run → sélectionnez le service pour accéder aux révisions, au trafic, aux journaux et aux métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour en savoir plus sur la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Infisical stocke toutes les données applicatives (secrets, projets, organisations, utilisateurs, journaux d'audit) dans une instance Cloud SQL pour PostgreSQL 15 gérée. Le service se connecte via le proxy **Cloud SQL Auth Proxy** sur un socket Unix (`enable_cloudsql_volume =
true` par défaut) ; aucune IP publique n'est exposée. Lors du premier déploiement, le job d'initialisation `db-init` crée la base de données et le rôle applicatifs.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Redis (cache & rate-limiting) {#c-redis-cache--rate-limiting}

Redis est **activé par défaut** (`enable_redis = true`). Lorsque `redis_host` est laissé vide, l'IP de la machine virtuelle du serveur NFS est utilisée comme hôte Redis par défaut. Lorsque `redis_auth` est défini, `Infisical_Common` provisionne son propre secret Secret Manager `REDIS_URL` au lieu de s'appuyer sur l'injection en clair de l'environnement du socle.

- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  # Confirm which Redis path is active in the running revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### D. Secret Manager {#d-secret-manager}

Trois secrets cryptographiques sont générés automatiquement et stockés dans Secret Manager : `ENCRYPTION_KEY` (chiffre chaque secret stocké par Infisical), `AUTH_SECRET` (signe les jetons de session JWT) et `ADMIN_PASSWORD` (le mot de passe du premier administrateur ; le script de démarrage l'utilise et le supprime avant qu'Infisical ne démarre). Un secret `REDIS_URL` est créé de manière conditionnelle. Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~infisical"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour plus de détails sur l'injection et la rotation.

### E. Réseau et ingress {#e-networking--ingress}

Le service est joignable via son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, de Cloud CDN et de Cloud Armor peut être superposé.

- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  ```

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les journaux des conteneurs sont acheminés vers Cloud Logging ; les métriques de Cloud Run et Cloud SQL sont acheminées vers Cloud Monitoring, avec des tests de disponibilité (uptime checks) et des règles d'alerte optionnels.

- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Infisical {#3-infisical-application-behaviour}

- **Configuration de la base de données lors du premier déploiement.** Le job d'initialisation `db-init` exécute `postgres:15-alpine`, se connecte via le socket du Cloud SQL Auth Proxy et crée de manière idempotente le rôle et la base de données applicatifs (en faisant correspondre `DB_USER`/`DB_NAME` injectés par le socle). `execute_on_apply = true`, ce qui permet à cette étape de s'exécuter à chaque apply et d'être relancée en toute sécurité.
- **La chaîne de connexion à la base de données est assemblée au démarrage du conteneur, et non intégrée à la compilation au moment du plan.** Infisical accepte une seule variable `DB_CONNECTION_URI`, mais la variable d'exécution `DB_PASSWORD` (une valeur de Secret Manager) n'est pas connue lorsque Terraform génère l'image — `entrypoint.sh` l'encode en URL et construit l'URI à partir des valeurs distinctes `DB_HOST`/`DB_PORT`/`DB_USER`/`DB_PASSWORD`/`DB_NAME`, en ramifiant `sslmode` selon la forme de `DB_HOST` (chemin de socket Unix → `disable` ; boucle locale [loopback] → `disable` ; IP privée brute → `require`).
- **Le serveur crée lui-même le premier administrateur.** Pendant son démarrage, il exécute `infisical bootstrap --ignore-if-bootstrapped` avec `admin_email`, `admin_organization` et le mot de passe généré, et fait des tentatives pendant 10 minutes jusqu'à ce que le serveur confirme qu'il dispose d'un administrateur. Vérifiez l'état avant de partager l'adresse :
  ```bash
  curl -s "$SERVICE_URL/api/v1/admin/config" | grep -o '"initialized":[a-z]*'   # must be true
  ```
  S'il s'agit de `false`, recherchez `[admin-bootstrap]` dans les journaux du service et lancez le job `admin-bootstrap`. Il effectue la même opération de l'extérieur et peut être répété en toute sécurité. Il ne s'exécute pas lors d'un apply, car les jobs d'initialisation de Cloud Run s'exécutent *avant* que le service n'existe :
  ```bash
  gcloud run jobs execute <service>-admin-bootstrap --region "$REGION" --project "$PROJECT" --wait
  ```
- **Le mot de passe administrateur réside uniquement dans Secret Manager.** Récupérez l'identifiant initialisé avec :
  ```bash
  gcloud secrets versions access latest --secret=<prefix>-infisical-admin-password --project "$PROJECT"
  ```
  Le script de démarrage du conteneur et le job `admin-bootstrap` le lisent. Le script de démarrage le supprime de l'environnement avant qu'Infisical lui-même ne démarre.
- **Point de terminaison de santé.** `/api/status` renvoie le code HTTP 200 avec un corps JSON dès qu'Infisical, sa connexion à la base de données et (le cas échéant) Redis sont tous opérationnels — mais les sondes de démarrage/vivacité de la plateforme ne l'interrogent délibérément **pas** directement (voir [§1](#1-overview)) ; utilisez-le plutôt pour vos propres vérifications de santé manuelles et pour la surveillance externe de la disponibilité.
- **Redis est optionnel mais activé par défaut.** Ne définissez `enable_redis = false` que si vous êtes certain qu'aucun backend de cache ou de limitation de débit n'est souhaité ; Infisical bascule vers un comportement en mémoire sans Redis mais perd la cohérence entre les instances dès que `max_instance_count > 1`.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Infisical sont répertoriés ; chaque autre paramètre d'entrée est hérité de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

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
| `resource_labels` | `{}` | Étiquettes (labels) appliquées à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `infisical` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `Infisical` | Nom explicite affiché dans la console. |
| `description` | `Infisical - Open Source Secrets Management` | Description du service. |
| `application_version` | `latest` | Tag de version de l'image. `"latest"` correspond à un argument de build épinglé (`v0.162.10`) — la documentation officielle d'Infisical recommande de ne jamais exécuter la balise `latest` nue en production. |
| `site_url` | `""` | URL publique pour `SITE_URL` (liens d'invitation/e-mail, CORS) et la cible CLI `admin-bootstrap`. Par défaut, utilise la propre URL calculée `run.app` de ce service lorsqu'elle est vide. |
| `admin_email` | `admin@example.com` | E-mail du premier compte super-administrateur initialisé. Doit être une adresse complète (`name@example.com`). |
| `admin_organization` | `Default Organization` | Nom de l'organisation créée pour le compte initialisé. Ne doit pas être vide, 255 caractères maximum. |

> Un site initialement installé avant la version 13.8 conserve l'administrateur avec lequel il a été créé. Sauf si vous aviez saisi une autre adresse, il s'agit de `admin@techequity.cloud`.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | `custom` compile le Dockerfile de `Infisical_Common` ; `prebuilt` déploie `container_image` directement. |
| `cpu_limit` | `1000m` | Processeur (vCPU) par instance. |
| `memory_limit` | `2Gi` | Mémoire par instance. |
| `container_port` | `8080` | Port sur lequel Infisical écoute. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages NFS. |
| `enable_cloudsql_volume` | `true` | Sidecar socket Unix Cloud SQL Auth Proxy — la ramification `sslmode` du point d'entrée s'appuie sur la forme du chemin de socket. |
| `min_instance_count` | `0` | `0` active la mise à l'échelle à zéro (scale-to-zero). |
| `max_instance_count` | `3` | Sécurisé au-dessus de 1 — les migrations utilisent un verrou d'avis Postgres distribué et l'authentification est basée sur JWT (aucun état de session persistant en mémoire / sticky). |
| `enable_image_mirroring` | `true` | Met en miroir l'image compilée dans Artifact Registry. |

### Groupe 5 — Accès et contrôle des entrées {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Accès public ; Infisical est généralement consulté à la fois par des navigateurs et par des clients CLI/SDK. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via le VPC. |
| `enable_iap` | `false` | Exiger une connexion Google en amont d'Infisical. |
| `smtp_host` / `smtp_port` / `smtp_user` / `smtp_password` / `smtp_secure_enabled` / `mail_from` | divers | **Déclarées mais non transmises à `Infisical_Common` — inertes, aucun effet sur le déploiement.** |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. Les variables principales d'Infisical (`HOST`, `SITE_URL`, `DB_CONNECTION_URI`) sont définies automatiquement. |
| `secret_environment_variables` | `{}` | Correspondance variable d'env → nom du secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence des notifications de rotation de Secret Manager. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

Entrées standard de sauvegarde/restauration `App_CloudRun` — voir [App_CloudRun](App_CloudRun.md).
Entrées clés : `backup_schedule`, `backup_retention_days`, `enable_backup_import`.

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard `App_CloudRun` Cloud Build / Cloud Deploy — voir [App_CloudRun](App_CloudRun.md).

### Groupe 9 — Scripts SQL personnalisés {#group-9--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`, `custom_sql_scripts_use_root` — exécuter du code SQL à partir d'un compartiment GCS après le provisionnement. Voir [App_CloudRun](App_CloudRun.md).

### Groupe 10 — Équilibreur de charge, CDN et conservation des images {#group-10--load-balancer-cdn--image-retention}

Entrées standard `App_CloudRun` Cloud Armor / CDN / rétention Artifact Registry — voir [App_CloudRun](App_CloudRun.md).

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Crée les compartiments GCS définis dans `storage_buckets`. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Compartiment par défaut au niveau du socle — **provisionné mais jamais monté** ; Infisical ne nécessite aucun stockage objet. |
| `enable_nfs` | (Valeur par défaut du socle) | Pertinent ici uniquement en tant que source par défaut de l'IP de l'hôte Redis lorsque `redis_host` est vide. |
| `gcs_volumes` | `[]` | Compartiments GCS montés via GCS Fuse. Vides par défaut et non utilisés par Infisical. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe — Infisical nécessite PostgreSQL. |
| `db_name` | `infisical` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `infisical` | Utilisateur de la base de données applicative. Mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16 à 64 caractères). |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser les jobs par défaut `db-init` + `admin-bootstrap` de `Infisical_Common`. |
| `cron_jobs` | `[]` | Tâches récurrentes déclenchées par Cloud Scheduler. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | TCP, `container_port` | Transmis à `Infisical_Common`. TCP, et non HTTP `/api/status` — voir [§1](#1-overview). |
| `liveness_probe` | **désactivé** | Transmis à `Infisical_Common`. Désactivé pour la même raison que la sonde de démarrage. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Test de disponibilité Cloud Monitoring — envisagez de pointer `path` vers `/api/status` pour obtenir un signal de santé externe pertinent. |

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Activer Redis pour la mise en cache et la limitation de débit. |
| `redis_host` | `""` | Laisser vide pour utiliser par défaut l'IP du serveur NFS. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` (sensible) | Lorsqu'il est défini, bascule Infisical sur le propre secret `REDIS_URL` de `Infisical_Common` au lieu de l'injection en clair de l'environnement du socle. |
| `cubejs_api_url` / `hub_api_url` | URL localhost | **Déclarées mais non transmises à `Infisical_Common` — inertes, aucun effet.** |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

Entrées standard — voir [App_CloudRun](App_CloudRun.md).

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `ENCRYPTION_KEY` : chaque secret stocké dans Infisical. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde consigne une empreinte de celle-ci, et une restauration dans un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la valeur là où vous gardez des copies de vos sauvegardes (`gcloud secrets versions access latest --secret=NAME`) et transmettez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { ENCRYPTION_KEY = "..." }`. Une clé n'est générée que lors de la création du secret du site ; sur un site existant, ce paramètre ne modifie rien. Détails : le guide App_CloudRun, section « Clés après une restauration ».

---

## 5. Sorties {#5-outputs}

Renvoyées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données applicative. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Compartiments Cloud Storage créés (le compartiment `data` non utilisé). |
| `network_name` | Nom du réseau VPC. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `uptime_check_names` | État de la surveillance et tests de disponibilité. |
| `initialization_jobs` | Noms des jobs `db-init` et `admin-bootstrap`. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `artifact_registry_repository` | État de la CI/CD et registre. |
| `vpc_sc_enabled` / `audit_logging_enabled` | Posture de sécurité. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (connectez-vous avec admin_email, par défaut admin@example.com). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur du socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs et les combinaisons au moment du plan. Une configuration non valide provoque l'échec du **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `ENCRYPTION_KEY` (généré automatiquement) | Ne jamais effectuer de rotation après le premier démarrage | Critique | Effectuer sa rotation rend définitivement indéchiffrable tout secret stocké au préalable. |
| `AUTH_SECRET` (généré automatiquement) | Effectuer la rotation uniquement pendant une fenêtre de maintenance | Critique | Effectuer sa rotation invalide toutes les sessions utilisateur actives. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_redis` | Transmettre `var.enable_redis` inconditionnellement à `App_CloudRun` | Critique | Le coder en dur à `false` lors de l'appel au socle laisse `REDIS_URL` complètement indéfini dans le cas courant sans authentification — Infisical plante au démarrage avec le message "Either REDIS_URL, REDIS_SENTINEL_HOSTS or REDIS_CLUSTER_HOSTS must be defined". |
| `database_type` | `POSTGRES_15` | Critique | Toute valeur autre que PostgreSQL est rejetée par la validation, ou (si elle était définie d'une manière ou d'une autre) Infisical ne parviendrait pas du tout à se connecter — MySQL n'est pas pris en charge. |
| `startup_probe` / `liveness_probe` | Conserver les valeurs par défaut du module (démarrage TCP, vivacité désactivée) | Élevé | Pointer l'une ou l'autre vers le point HTTP `/api/status` empêche la révision Cloud Run de devenir prête (Ready) — ce point de terminaison ne renvoie un code 2xx qu'après une disponibilité complète (BD + Redis + dépendances), et Cloud Run ne routera pas le trafic vers un service qui attend toujours sa propre sonde de démarrage. |
| Premier administrateur | Vérifiez après le premier déploiement que `/api/v1/admin/config` indique `"initialized":true` | Élevé | Le serveur crée l'administrateur pendant son démarrage. Si cela a échoué, exécutez le job `admin-bootstrap` avant de partager l'adresse. |
| `site_url` | Laisser vide pour l'URL auto-calculée `run.app`, ou définir explicitement pour un domaine personnalisé | Moyen | Une valeur incorrecte perturbe les liens d'invitation/e-mail, CORS et la cible du job `admin-bootstrap`. |
| `smtp_host` / `smtp_user` / `smtp_password` / `mail_from` / `cubejs_api_url` / `hub_api_url` | N/A | Faible | Ces variables sont déclarées pour assurer la parité avec les conventions, mais ne sont jamais transmises à `Infisical_Common` — les configurer n'a aucun effet. |
| `memory_limit` | `2Gi` (par défaut) ou supérieur | Moyen | Des valeurs inférieures risquent de provoquer une erreur OOM (Out Of Memory) sous une charge concurrente de récupération de secrets. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à Infisical partagée avec la variante GKE est décrite dans **[Infisical_Common](Infisical_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Infisical sur Cloud Run](../labs/Infisical_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Infisical sur GKE Autopilot](Infisical_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Infisical Common — Configuration d'application partagée](Infisical_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Keycloak sur Google Cloud Run](Keycloak_CloudRun.md), [Passbolt sur Google Cloud Run](Passbolt_CloudRun.md) dans la solution **SSO Foundation**.
