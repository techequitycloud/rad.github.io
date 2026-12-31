---
title: "Ghostfolio sur Google Cloud Run"
description: "Référence de configuration pour déployer Ghostfolio sur Google Cloud Run avec le module RAD — variables, architecture, mise en réseau et exploitation."
---

<!-- translated-from: docs/modules/Ghostfolio_CloudRun.md @ 3ab7d334 sha256:56962b574b17 -->

# Ghostfolio sur Google Cloud Run {#ghostfolio-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Ghostfolio_CloudRun.png" alt="Ghostfolio sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Ghostfolio est une application de gestion de patrimoine open-source sous licence AGPL permettant de suivre votre valeur nette, vos portefeuilles d'investissement et l'allocation de vos actifs sur plusieurs comptes et plateformes de courtage — une alternative axée sur la confidentialité face aux outils commerciaux de suivi de portefeuille. Ce module déploie Ghostfolio sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Ghostfolio, ainsi que sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, entrée et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Ghostfolio sur RAD et comparaison {#what-ghostfolio-costs-on-rad-and-how-that-compares}

**Exécuter Ghostfolio dans votre propre projet Google Cloud coûte environ 82,03 $ US/mois en frais Google Cloud, en plus de 110 crédits de frais de module RAD payés une seule fois** (99 crédits — soit 10 % de moins — dans un projet géré par RAD). Ghostfolio est une application de gestion de patrimoine open-source conçue pour suivre la valeur nette, les portefeuilles d'investissement et l'répartition des actifs sur plusieurs comptes et plateformes. Si vous déployez l'application dans un projet géré par RAD, vous pouvez interrompre l'ensemble gratuitement et reprendre plus tard — voir « Mettre en pause gratuitement » ci-dessous.

*Ghostfolio est également disponible sur GKE — consultez le [guide GKE](Ghostfolio_GKE.md) si vous avez besoin d'une orchestration basée sur Kubernetes ; ce guide couvre l'option Cloud Run, plus économique.*

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | **110 crédits** (en une seule fois) | **99 crédits** (en une seule fois, 10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (calendrier UTC) gratuites puis 2 crédits chacune, aucun frais en cas de suppression ou d'échec de build (jusqu'à 10 builds échoués par jour UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | ~82,03 $ US/mois, facturé sur votre propre compte de facturation Google au tarif public | ~67 crédits/jour (~6,70 $ US/jour), mesuré à l'heure au tarif public majoré de la marge de RAD |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une seule fois par compte, pour un module que vous déployez et payez vous-même (dans le cadre d'une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (tarif public Google, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 1 Go (scaleToZero) | 11,58 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et mise en réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **82,03 $ US** |

### Comment se situe la comparaison {#how-it-compares}

- Il n'existe pas de version hébergée ou cloud officielle de Ghostfolio avec laquelle comparer ; la comparaison honnête s'établit donc face à une infrastructure autogérée, et non face à un SaaS concurrent.
- Un VPS nu dimensionné à environ 1 vCPU / 1 Go — un Hetzner CPX22 (2 vCPU/4 Go, ~24 $ US/mois), un Droplet DigitalOcean 2 vCPU/4 Go (24 $ US/mois) ou l'e2-standard-2 de Google Compute Engine (2 vCPU/8 Go, ~49 $ US/mois) — est généralement moins cher que le prix affiché par RAD ; un VPS d'une ou deux tailles inférieures serait encore plus économique.
- Ce prix inférieur n'inclut pas le temps de l'administrateur : application des correctifs du système d'exploitation, rotation des sauvegardes de base de données, renouvellement des certificats TLS et surveillance des pannes. Le Cloud SQL géré, Secret Manager et la surveillance de RAD s'occupent de tout cela pour vous, ce qui constitue le véritable compromis par rapport au prix affiché.
- RAD ne prétend pas être moins cher qu'un VPS nu en termes purement financiers — ce n'est généralement pas le cas. L'intérêt de RAD réside dans ce qui est géré pour vous.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Ghostfolio s'exécute dans un **projet géré par RAD**, vous pouvez cesser totalement de payer pour ce service sans le détruire. La suppression de ce projet dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — bénéficiant de la suppression douce (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression du module Ghostfolio de manière isolée, cette opération ne démonte pas Cloud SQL, les machines virtuelles ou la ressource de calcul une par une : l'ensemble du projet s'arrête simplement et aucun frais n'est facturé pendant son inactivité, la facturation ayant déjà été dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après leur restauration ; vous ne pouvez donc pas compter sur la restauration comme méthode de récupération d'un projet supprimé. Avant de procéder à une suppression, assurez-vous d'avoir réalisé les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou de dysfonctionnement du projet restauré, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et de réassocier son compte de facturation, puis vous invite à exécuter une mise à jour (Update) sur chaque déploiement pour confirmer que tout est revenu à la normale. Étant donné qu'aucun élément n'a été détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà en place : il s'agit d'une vérification et non d'une reconstruction, et une mise à jour (Update) ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit. Les frais de module de 99 crédits ne sont pas facturés une seconde fois.

Prérequis : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez effectuer la restauration vous-même dans un délai de 30 jours — passé ce délai, Google le supprime définitivement —, et la restauration est assimilée à la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours couvrir le plan minimal (les 100 crédits du palier bac à sable (sandbox), utilisé pour la plupart des études ou des démos, conviennent). Selon Google, la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Une lacune concrète : les sauvegardes nocturnes sont écrites dans un compartiment (bucket) à l'intérieur du projet, et ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Ghostfolio et que vous souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (vers Google Drive ou un compartiment hors du projet) avant de procéder à la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Si Ghostfolio se trouve dans votre propre projet (ou si plus de 30 jours se sont écoulés sur un projet géré par RAD), la méthode pour arrêter les frais consiste à supprimer le déploiement et à le redéployer ultérieurement lorsque vous en aurez à nouveau besoin.

Un redéploiement entraîne à nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $ US) dans votre propre projet, ou **99 crédits** sur un projet géré par RAD.

La suppression ne permet de réaliser des économies que si Ghostfolio devait autrement rester inutilisé assez longtemps pour que le coût du redéploiement soit compensé par son propre coût de fonctionnement : environ **5 jours ou plus** d'inactivité dans votre propre projet (au regard de sa facture Google Cloud d'environ 82,03 $ US/mois), ou **environ 4 jours ou plus** d'inactivité dans un projet géré par RAD (au regard de ses ~67 crédits/jour).

La majeure partie du coût de fonctionnement de Ghostfolio provient de la base de données et de la machine virtuelle partagée de fichiers et de cache. Celles-ci ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise ; par conséquent, supprimer cette application alors qu'une autre partage le projet ne permet d'économiser que la part de calcul propre à cette application sur le total ci-dessus.

Conservez d'abord vos données : les sauvegardes nocturnes vont dans un compartiment (bucket) situé à l'intérieur du déploiement et sont supprimées avec lui. Veillez donc à copier la dernière sauvegarde vers l'extérieur avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (pour la formation) :** un formateur lance une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant une durée comprise entre 15 minutes et 24 heures, dans la limite d'un crédit alloué par le formateur. Le formateur peut également créer un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Le formateur finance l'ensemble des places ou chaque participant règle sa part. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés (pour les cabinets de conseil) :** un partenaire exécute l'application pour le compte d'un client à partir d'un portefeuille cloisonné qu'il alimente, et règle les comptes directement avec le client. Si le solde du portefeuille s'épuise, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de prélèvement imprévu. À la fin, le partenaire transfère le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, dont le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** prix de la liste de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les frais propres à RAD et les estimations de crédits journaliers ; [documentation Google sur la suppression et la restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de suspension/restauration.

## 1. Vue d'ensemble {#1-overview}

Ghostfolio s'exécute sous la forme d'un conteneur NestJS (Prisma ORM) sur Cloud Run v2. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | API NestJS + interface Angular servies à partir d'un seul conteneur, 1 vCPU / 1 Go par défaut, facturation basée sur les requêtes, mise à l'échelle à zéro (scale-to-zero) |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — l'ORM Prisma de Ghostfolio ne prend pas en charge MySQL |
| Cache & file d'attente | Redis (**obligatoire**, non optionnel) | Mise en cache des données de marché, sessions et gestion des files d'attente/jobs Bull |
| Secrets | Secret Manager | `ACCESS_TOKEN_SALT` et `JWT_SECRET_KEY` générés automatiquement ; mot de passe de base de données |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est imposé par la couche applicative partagée ; l'ORM Prisma de Ghostfolio ne prend pas en charge d'autres moteurs.
- **Redis est obligatoire et non optionnel.** Contrairement à de nombreuses applications de ce catalogue où Redis est une option de performance, le point de terminaison de santé de Ghostfolio vérifie lui-même la connectivité Redis et l'application refuse de traiter du trafic réel sans lui.
- **`ACCESS_TOKEN_SALT` et `JWT_SECRET_KEY` sont générés automatiquement** et stockés dans Secret Manager. Tous deux bloquent le démarrage — Ghostfolio ne propose aucune valeur par défaut sensée pour l'un ou l'autre. La rotation de `ACCESS_TOKEN_SALT` après le premier démarrage invalide tous les jetons de sécurité émis précédemment (voir la section §3).
- **Le premier compte est créé avant que le site ne soit public.** Sur un site ne comportant aucun compte, le script de démarrage crée l'administrateur avec le mot de passe généré issu du secret Secret Manager se terminant par `-admin-password`. Les comptes existants ne sont jamais modifiés ; s'ils ne peuvent pas être lus, le serveur web ne démarre pas. L'inscription est désactivée par défaut sur un nouveau site ; un site existant conserve son paramètre. L'entrée `registration` détermine ce choix : `auto`, `open` ou `closed`. L'administrateur peut également ouvrir les inscriptions depuis la page d'administration ; avec `auto`, le module laisse ce choix intact.
- **La mise à l'échelle à zéro (scale-to-zero) est activée par défaut** (`min_instance_count = 0`, `cpu_always_allocated = false`). Ghostfolio exécute des jobs planifiés et une file d'attente à l'intérieur du conteneur (données de marché toutes les heures, jobs quotidiens et hebdomadaires). Avec les valeurs par défaut, ils se mettent en pause entre les requêtes, ce qui fait que les cours peuvent être obsolètes jusqu'à ce que quelqu'un ouvre le site. Pour obtenir des travaux exécutés à l'heure, configurez `cpu_always_allocated = true` et `min_instance_count = 1` ; cela implique le coût d'un conteneur en fonctionnement continu.
- **Aucun stockage de fichiers ou de médias en volume n'est provisionné.** Ghostfolio ne possède aucun équivalent de pièces jointes importées par les utilisateurs ; `storage_buckets` est toujours vide.
- **`DATABASE_URL` est composé à l'exécution, jamais via un socket Unix.** La chaîne de connexion Prisma de Ghostfolio est un DSN de type URL-authority (`postgresql://user:pass@host:port/db`), et les deux-points d'un chemin de socket Cloud SQL cassent ce format — le point d'entrée Cloud du conteneur se connecte toujours en TCP via l'IP privée Cloud SQL, avec `sslmode=require`.
- **`application_version = "latest"` est authentique.** Contrairement à plusieurs autres modules à image préconstruite de ce catalogue, le dépôt `ghostfolio/ghostfolio` de Docker Hub publie un véritable tag `latest`, ce qui évite d'avoir à recourir à une solution de contournement pour épingler la version (l'épinglage reste toutefois recommandé pour des builds reproductibles).

---


**Ses propres bases de données Redis.** Sur le Redis partagé du tenant, ce site utilise son propre bloc de dix bases de données ; la plateforme attribue la première comme `RAD_REDIS_DATABASE`. Jusqu'au 26-12-2026, il utilisait la base de données 0, employée également par tous les autres sites de cette application au sein du tenant, de sorte qu'un site pouvait lire le cache d'un autre et s'emparer de ses jobs en attente. Lors de la première mise à jour suivant cette date, le site bascule sur ses propres bases de données, et le contenu de l'ancienne est abandonné, une seule fois : les utilisateurs peuvent devoir se reconnecter, et un job en attente à ce moment précis ne s'exécutera pas. Si `redis_host` est défini (un serveur Redis qui vous est propre), rien ne change.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont indiqués dans la section [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Ghostfolio {#a-cloud-run--the-ghostfolio-service}

Ghostfolio s'exécute en tant que service Cloud Run v2 dont la mise à l'échelle s'effectue en fonction de la charge de requêtes entre les nombres minimal et maximal d'instances. Le maximum est fixé à un par défaut : chaque conteneur exécute le calendrier de collecte de données de Ghostfolio, de sorte qu'avec plusieurs instances, les mêmes données de marché sont récupérées une fois par conteneur. Cette valeur peut être augmentée via `max_instance_count` si vous l'acceptez. Chaque déploiement crée une révision immutable ; le trafic peut être réparti entre les révisions pour des déploiements en douceur et sécurisés.

- **Console :** Cloud Run → sélectionnez le service pour accéder aux révisions, au trafic, aux journaux et aux métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour en savoir plus sur la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Ghostfolio stocke l'ensemble des données applicatives (comptes, portefeuilles, activités, cache de données de marché, enregistrements utilisateurs) dans une instance gérée Cloud SQL pour PostgreSQL 15. Lors du premier déploiement, un job d'initialisation crée la base de données et le rôle applicatifs ; le point d'entrée du conteneur de Ghostfolio exécute les migrations Prisma à chaque démarrage ultérieur.

- **Console :** SQL → sélectionnez l'instance pour gérer les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe figurent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Redis (obligatoire) {#c-redis-required}

Redis prend en charge la mise en cache des données de marché, les sessions ainsi que la gestion des files d'attente/jobs Bull — Ghostfolio ne démarrera pas correctement sans une instance Redis accessible. Lorsque `redis_host` est laissé vide, l'IP de la machine virtuelle NFS de la plateforme est utilisée comme point de terminaison Redis (nécessite `enable_nfs = true` ou un serveur NFS `Services_GCP` découvert).

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  # Confirm the running revision's Redis env vars:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### D. Secret Manager {#d-secret-manager}

Deux secrets cryptographiques sont générés automatiquement et stockés dans Secret Manager :
`ACCESS_TOKEN_SALT` (qui hache les identifiants de connexion par jeton de sécurité anonyme) et
`JWT_SECRET_KEY` (qui signe les JWT d'authentification). Le mot de passe de la base de données est géré séparément par
le socle.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### E. Réseau et ingress {#e-networking--ingress}

Le service est joignable à son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, de Cloud CDN et de Cloud Armor peut être superposé ; les paramètres d'ingress et le contrôle d'egress VPC gèrent la connectivité.

- **Console :** Cloud Run (URL du service) ; Network services → Load balancing.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les logs des conteneurs affluent vers Cloud Logging ; les métriques de Cloud Run et Cloud SQL affluent vers Cloud Monitoring, avec des tests de disponibilité (uptime checks) et des règles d'alerte facultatifs.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Ghostfolio {#3-ghostfolio-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute `db-init.sh` à l'aide de
  `postgres:15-alpine`. Il se connecte à Cloud SQL et crée de manière idempotente le
  rôle applicatif, la base de données et les privilèges. Le job peut être relancé sans risque.
- **Les migrations et le seeding s'exécutent à CHAQUE démarrage de conteneur**, dans le même processus
  que le serveur, et non comme un job d'initialisation séparé. L'élément amont `docker/entrypoint.sh`
  exécute `prisma migrate deploy`, puis `prisma db seed`, avant de lancer le serveur
  NestJS. Une migration échouée fait planter le conteneur bruyamment (le script amont utilise
  `set -ex`) plutôt que de déployer un service sain sur une base de données vide.
- **`ACCESS_TOKEN_SALT` et `JWT_SECRET_KEY` sont immuables après le premier démarrage.**
  Ils sont générés une seule fois et écrits dans Secret Manager. `ACCESS_TOKEN_SALT`
  hache le jeton de sécurité anonyme — sa rotation invalide tous les jetons émis
  précédemment (les utilisateurs doivent se réinscrire). `JWT_SECRET_KEY` signe les JWT de session —
  sa rotation déconnecte tout le monde.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `GET /api/v1/health`, qui
  vérifie À LA FOIS la base de données ET les connexions Redis et renvoie `503` jusqu'à ce que les deux soient
  saines — cela sert également de véritable sas de disponibilité (readiness), et pas seulement d'un simple ping de vivacité.
- **Inspecter l'exécution d'un job :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls
les paramètres spécifiques ou notables pour Ghostfolio sont répertoriés ; tous les autres paramètres sont hérités
de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `ghostfolio` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `Ghostfolio` | Nom explicite affiché dans la console. |
| `application_version` | `latest` | Tag de suivi de déploiement. Le dépôt Docker Hub `ghostfolio/ghostfolio` publie un véritable tag `latest`, il est donc directement utilisable — épinglez-le à une version spécifique (par ex. `2.153.0`) pour des builds reproductibles. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `1000m` | 1 vCPU suffit pour un usage typique. |
| `memory_limit` | `1Gi` | 1 Go suffit pour un usage typique. |
| `min_instance_count` | `0` | Mise à l'échelle à zéro (scale-to-zero). Les jobs planifiés (données de marché) se mettent en attente lorsqu'aucun conteneur ne tourne ; définissez `1`, avec `cpu_always_allocated = true`, pour les exécuter à l'heure. |
| `max_instance_count` | `1` | Plafond de coûts. Par défaut à 1 : chaque conteneur exécute le calendrier de collecte de données de Ghostfolio, donc avec plus d'un conteneur, les mêmes données de marché sont récupérées une fois par conteneur. |
| `container_port` | `3333` | `DEFAULT_PORT` de Ghostfolio (`libs/common/src/lib/config.ts`). |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes. Les jobs planifiés et la file d'attente de Ghostfolio se mettent en pause entre les requêtes, les prix peuvent donc être obsolètes ; définissez `true`, avec `min_instance_count = 1`, pour les exécuter à l'heure. |
| `enable_cloudsql_volume` | `true` | Monte un sidecar Cloud SQL Auth Proxy, mais le point d'entrée cloud de Ghostfolio ne se connecte jamais directement par le chemin du socket — voir la section §1. |
| `container_image_source` | `custom` | Cloud Build enveloppe l'image préconstruite `ghostfolio/ghostfolio` avec un point d'entrée cloud léger. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `registration` | `auto` | Qui peut créer un compte. `auto` : fermé sur un nouveau site, inchangé sur un site existant. `closed` : personne ne s'inscrit. `open` : toute personne connaissant l'adresse. |
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. `DATABASE_URL`, `PORT` et `REDIS_PASSWORD` (dont l'alias provient de `REDIS_AUTH`) sont composés par le point d'entrée cloud — ne les définissez pas ici. |
| `secret_environment_variables` | `{}` | Table de correspondance entre variable d'environnement et secret Secret Manager (par ex. une clé d'API fournisseur de données de marché personnalisée). |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `db_name` | `ghostfolio` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `ghostfolio` | Utilisateur de la base de données applicative. Mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser le job intégré `db-init`. Il n'existe pas de job de migration séparé — les migrations s'exécutent à l'intérieur du conteneur de l'application à chaque démarrage. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/v1/health`, délai de 30 s, seuil de 12 échecs | Vérifie À LA FOIS la connectivité de la base de données ET de Redis. |
| `liveness_probe` | HTTP `/api/v1/health`, délai de 30 s, seuil de 3 échecs | Même point de terminaison que la sonde de démarrage. |

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | OBLIGATOIRE — toujours transmettre sans condition, ne jamais filtrer sur `redis_host != ""`. |
| `redis_host` | `""` | Point de terminaison Redis. Laissez vide pour utiliser l'IP du serveur NFS (nécessite `enable_nfs = true`). |
| `redis_port` | `"6379"` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis (sensible). Associé à l'exécution à la variable d'environnement `REDIS_PASSWORD` de Ghostfolio. |

---

## 5. Sorties {#5-outputs}

Renvoyés lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données applicative / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Toujours vide — Ghostfolio n'a pas besoin de stockage de fichiers ou de médias en masse. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `initialization_jobs` | Noms des jobs d'installation. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `admin_password_secret` | Secret Secret Manager contenant le jeton de sécurité généré avec lequel l'administrateur se connecte (il n'y a pas de nom d'utilisateur). |

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au
> moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs
> *et les combinaisons* au moment du plan. Une configuration invalide fait échouer le
> **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `ACCESS_TOKEN_SALT` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | Le faire pivoter invalide tous les jetons de sécurité émis précédemment — chaque utilisateur doit se réinscrire. |
| `JWT_SECRET_KEY` (généré automatiquement) | Ne faire pivoter que pendant une fenêtre de maintenance | Critique | Le faire pivoter invalide toutes les sessions actives, forçant une reconnexion immédiate. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_redis` | `true`, toujours transmis sans condition | Critique | Le point de terminaison de santé de Ghostfolio vérifie Redis directement — sans lui, l'application ne se déclare jamais saine, indépendamment de `redis_host`. |
| `redis_host` | `""` (NFS) ou explicite | Élevé | Lorsque Redis est activé mais qu'aucun hôte ne résout (NFS désactivé, aucun hôte explicite), `REDIS_HOST` est vide et l'application échoue à sa propre vérification de santé. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activer sans `backup_file` valide fait échouer le job d'importation. |
| `restore_data_keys` | `{}` | map de nom de clé à valeur | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a généré la sauvegarde. Voir ci-dessous. |
| `application_version` | Fixer (pin) pour la production | Moyen | `latest` est véritablement valide ici (contrairement à la plupart des modules), mais pointe tout de même vers ce que Docker Hub étiquette actuellement comme latest — fixez la version pour des déploiements reproductibles. |
| `min_instance_count` | `0` convient à la plupart des déploiements | Faible | La mise à l'échelle à zéro (scale-to-zero) ajoute un bref délai de démarrage à froid lors de la première requête après une inactivité, et les jobs de données de marché attendent jusque-là. Définissez `1` si cette latence importe ; ajoutez `cpu_always_allocated = true` si les prix doivent être rafraîchis à temps. |

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `ACCESS_TOKEN_SALT` : le jeton de sécurité de chaque utilisateur, conservé sous forme de hachage réalisé avec ce sel : sans le bon sel, personne ne peut se connecter. Il n'est pas inclus dans une sauvegarde. Chaque sauvegarde note l'empreinte de cette clé, et une restauration sur un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique comment procéder. Conservez la valeur là où vous conservez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { ACCESS_TOKEN_SALT = "..." }`. Une clé n'est définie qu'à la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_CloudRun, « Keys after a restore ».

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service,
mise à l'échelle et concurrence, entrée (ingress) et équilibrage de charge, CI/CD, Cloud Armor,
IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, reportez-vous à
**[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à Ghostfolio
partagée avec la variante GKE est décrite dans
**[Ghostfolio_Common](Ghostfolio_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Ghostfolio sur Cloud Run](../labs/Ghostfolio_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Ghostfolio sur GKE Autopilot](Ghostfolio_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Ghostfolio Common — Configuration applicative partagée](Ghostfolio_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Firefly III sur Google Cloud Run](FireflyIII_CloudRun.md), [Wallos sur Google Cloud Run](Wallos_CloudRun.md), [ActualBudget sur Google Cloud Run](ActualBudget_CloudRun.md) dans la solution **Finance & Wealth Tracking**.
