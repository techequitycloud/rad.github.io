---
title: "FreshRSS sur Google Cloud Run"
description: "Référence de configuration pour déployer FreshRSS sur Google Cloud Run avec le module RAD — variables, architecture, mise en réseau et opérations."
---

<!-- translated-from: docs/modules/FreshRSS_CloudRun.md @ 2ea88681 sha256:6c9347000816 -->

# FreshRSS sur Google Cloud Run {#freshrss-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/FreshRSS_CloudRun.png" alt="FreshRSS sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

FreshRSS est un agrégateur de flux RSS et Atom libre, auto-hébergé et sous licence GPL-3.0 — un lecteur de flux d'actualités multi-utilisateur léger écrit en PHP qui s'exécute derrière Apache et expose les API Google Reader et Fever pour les clients mobiles. Ce module déploie FreshRSS sur **Cloud Run v2** par-dessus le module socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par FreshRSS et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité du service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, référez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte FreshRSS sur RAD et comment cela se compare {#what-freshrss-costs-on-rad-and-how-that-compares}

**Exécuter FreshRSS dans votre propre projet Google Cloud coûte environ 90,17 $ US/mois en frais Google Cloud, en plus d'une redevance de module RAD unique de 75 crédits** (67,5 crédits — soit 10 % de moins — dans un projet géré par RAD). FreshRSS est un agrégateur de flux RSS et Atom libre, open-source et auto-hébergé. Si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement et reprendre plus tard — voir « Mettre en pause gratuitement » ci-dessous.

*FreshRSS est également disponible sur GKE — consultez le [guide GKE](FreshRSS_GKE.md) si vous avez besoin d'une orchestration basée sur Kubernetes ; ce guide couvre l'option Cloud Run, plus économique.*

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | **75 crédits** (unique) | **67,5 crédits** (unique, 10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et rien en cas de suppression ou de build échoué (jusqu'à 10 builds échoués par jour en UTC). Les sessions de lab et les projets clients font exception : le temps de build y est toujours facturé à la minute | Idem |
| Coût d'exécution Google Cloud | ~90,17 $ US/mois, facturé sur votre propre compte de facturation Google au tarif public | ~71 crédits/jour (~7,10 $ US/jour), comptabilisé à l'heure au tarif public majoré de la marge de RAD |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais pour une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | $ US/mois (tarif public Google, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 2 Go (chaud) | 19,72 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS / cache (petite VM) | 13,43 $ US |
| Cloud NAT et mise en réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **90,17 $ US** |

### Comment cela se compare {#how-it-compares}

- Il n'existe aucune version hébergée/cloud officielle de FreshRSS à laquelle comparer, la comparaison honnête se fait donc avec une infrastructure autogérée, et non avec un SaaS concurrent.
- Un VPS nu dimensionné à environ 1 vCPU / 2 Go — un Hetzner CPX22 (2 vCPU/4 Go, ~24 $/mois), un Droplet DigitalOcean 2 vCPU/4 Go (24 $/mois) ou le propre e2-standard-2 de Compute Engine sur GCP (2 vCPU/8 Go, ~49 $/mois) — est généralement inférieur au prix affiché par RAD ; un VPS d'une ou deux tailles en dessous le serait encore plus.
- Ce que ce prix inférieur n'inclut pas, c'est le temps de l'administrateur : application des correctifs de l'OS, rotation des sauvegardes de bases de données, renouvellement des certificats TLS et surveillance des pannes. Le Cloud SQL géré, Secret Manager et la surveillance de RAD s'occupent de tout cela pour vous, ce qui constitue le véritable compromis par rapport au prix affiché.
- RAD ne prétend pas être moins cher qu'un VPS nu en termes pécuniaires — ce n'est généralement pas le cas. L'intérêt de RAD réside dans ce qui est géré pour vous.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si FreshRSS s'exécute dans un **projet géré par RAD**, vous pouvez cesser complètement de payer pour ce service sans le détruire. La suppression de ce projet dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — avec la suppression différée récupérable de 30 jours propre à Google. Contrairement à la suppression du module FreshRSS de manière isolée, cela ne supprime pas Cloud SQL, les machines virtuelles ou les ressources de calcul une par une : tout le projet s'arrête simplement, et plus rien n'est facturé pendant cette période d'attente, puisque la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; il ne faut donc pas compter sur la restauration comme moyen infaillible de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis vous invite à exécuter un Update sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucune ressource n'a été individuellement détruite, cet Update retrouve les mêmes ressources déjà présentes : il s'agit d'une vérification et non d'une reconstruction, et un Update ne facture jamais à nouveau les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit. Les frais de module de 67,5 crédits ne sont pas facturés à nouveau.

Prérequis : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez effectuer la restauration vous-même dans les 30 jours — passé ce délai, Google supprime définitivement le projet — et la restauration est assimilée à la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil minimum du palier (le palier sandbox à 100 crédits utilisé pour la plupart des études et démos convient). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

Un point important à noter : les sauvegardes nocturnes sont écrites dans un compartiment (bucket) situé à l'intérieur du projet, et ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression différée Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois que vous avez supprimé le projet, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé FreshRSS et souhaitez conserver ce travail, copiez une sauvegarde en dehors du projet (vers Google Drive ou un compartiment externe) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Si FreshRSS se trouve dans votre propre projet (ou si plus de 30 jours se sont écoulés sur un projet géré par RAD), la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer ultérieurement lorsque vous en aurez à nouveau besoin.

Un redéployement facture à nouveau les frais de module (les builds sont inclus) : 75 crédits (7,50 $ US) dans votre propre projet, ou **67,5 crédits** sur un projet géré par RAD.

La suppression ne permet de réaliser des économies que si FreshRSS devait autrement rester inutilisé assez longtemps pour que le coût du redéploiement soit compensé par ses propres frais de fonctionnement : soit **environ 3 jours ou plus** d'inactivité dans votre propre projet (au regard de sa facture Google Cloud d'environ 90,17 $ US/mois), soit **environ 2 jours ou plus** d'inactivité dans un projet géré par RAD (au regard de ses ~71 crédits/jour).

La majeure partie du coût de fonctionnement de FreshRSS provient de la base de données et de la machine virtuelle partagée de fichiers/cache. Celles-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise. Supprimer cette application alors qu'une autre partage le projet ne permet donc d'économiser que la part de calcul propre à cette application sur le total ci-dessus.

Conservez d'abord vos données : les sauvegardes nocturnes vont dans un compartiment du déploiement et sont supprimées avec lui. Veillez donc à copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour un groupe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie pour sa propre participation. Tout est supprimé à la fin de la session et les crédits inutilisés sont restitués au formateur.
- **Environnements gérés, pour les sociétés de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation s'interrompt et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** prix publics de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les frais propres de RAD et les estimations de crédits journaliers ; [documentation Google sur la suppression et la restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de mise en pause et de restauration.

---

## 1. Vue d'ensemble {#1-overview}

FreshRSS s'exécute sous la forme d'un conteneur PHP/Apache sur Cloud Run v2. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service PHP/Apache sur le port 80, 1 vCPU / 2 Go par défaut, une instance maintenue au chaud (`min_instance_count = 1`) |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — le point d'entrée s'installe avec `--db-type pgsql` |
| Stockage persistant | NFS (Filestore / autogéré) | Monté sur `/var/www/FreshRSS/data` ; contient la configuration, l'état par utilisateur et le cache des flux. Pas de compartiment GCS |
| Cache | Redis (optionnel) | Désactivé par défaut ; FreshRSS ne l'exige pas |
| Secrets | Secret Manager | Généré automatiquement `FRESHRSS_ADMIN_PASSWORD` ; mot de passe de la base de données |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | URL par défaut `run.app` ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître dès le départ :**

- **PostgreSQL 15 est le moteur pris en charge.** Le point d'entrée du conteneur intègre en dur `--db-type pgsql` et le job `db-init` est réservé à Postgres ; le schéma est créé par l'installateur de FreshRSS lui-même au premier démarrage.
- **NFS est activé par défaut** (`enable_nfs = true`) et monté sur `/var/www/FreshRSS/data`. FreshRSS y écrit sa configuration générée (`data/config.php`), l'état par utilisateur, les articles mis en cache et les favicons — sans volume persistant, cet état est perdu à chaque démarrage à froid ou redéploiement.
- **`FRESHRSS_ADMIN_PASSWORD` est généré automatiquement** et stocké dans Secret Manager. Il initialise le compte par défaut `admin` (ainsi que son mot de passe API pour les clients mobiles) lors de la première installation.
- **Une instance est maintenue au chaud par défaut** (`min_instance_count = 1`, `max_instance_count = 1`). Elle doit rester au moins à 1 : l'actualisation des flux s'exécute sous forme de tâche cron interne au conteneur (`CRON_MIN = */15`) qui n'existe que tant qu'une instance tourne — consultez le tableau des pièges.
- **`max_instance_count = 1`.** Une seule instance gère la tâche cron d'actualisation interne et l'état de session/cache basé sur des fichiers ; exécuter plusieurs instances sans précaution duplique l'actualisation des flux.
- **Le conteneur écoute sur le port 80** (Apache) et non 8080.
- **`BASE_URL` est défini à partir de l'URL de service prédite lors du plan et corrigé au moment de l'exécution** à partir de `CLOUDRUN_SERVICE_URL`, de sorte que les liens auto-référencés de FreshRSS et la redirection de configuration `/` se résolvent sur le véritable hôte Cloud Run.

---

## 2. Services Google Cloud et exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service FreshRSS {#a-cloud-run--the-freshrss-service}

FreshRSS s'exécute en tant que service Cloud Run v2 qui s'adapte automatiquement à la charge de requêtes entre le nombre minimal et maximal d'instances. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements en douceur.

- **Console :** Cloud Run → sélectionner le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION" \
    --filter="metadata.name~freshrss"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

FreshRSS stocke toutes les données de l'application (flux, abonnements, articles, catégories, utilisateurs) dans une instance Cloud SQL pour PostgreSQL 15 gérée. Le service se connecte de manière privée via le **Cloud SQL Auth Proxy** sur un socket Unix ; aucune IP publique n'est exposée. Lors du premier déploiement, le job `db-init` crée la base de données et l'utilisateur de l'application, et l'installateur de FreshRSS crée le schéma.

- **Console :** SQL → sélectionner l'instance pour les connexions, les sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Stockage persistant (NFS) {#c-persistent-storage-nfs}

Le répertoire de données de FreshRSS (`/var/www/FreshRSS/data`) repose sur un **volume NFS** (`enable_nfs = true`), qui contient la configuration générée, l'état par utilisateur, les articles mis en cache et les favicons. Ce module ne déclare **aucun compartiment GCS** — le contenu des flux est conservé dans PostgreSQL et dans le répertoire de données NFS.

- **Console :** Filestore → Instances (NFS géré), ou Compute Engine → Instances de VM (serveur NFS autogéré).
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  # Confirm the mount inside the running revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.volumes)'
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de serveur NFS et les options GCS Fuse.

### D. Redis (cache optionnel) {#d-redis-optional-cache}

Redis est **désactivé par défaut** (`enable_redis = false`) et FreshRSS ne l'exige pas. Il est exposé comme une option transférée pour assurer la parité avec les modules PHP frères ; laissez-le désactivé à moins d'avoir une raison spécifique de l'activer.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  ```

### E. Secret Manager {#e-secret-manager}

Un secret d'application est généré automatiquement : `FRESHRSS_ADMIN_PASSWORD`, qui initialise le compte par défaut `admin` et son mot de passe API lors de la première installation. Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Sécurité (Security) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~freshrss"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Mise en réseau et trafic entrant {#f-networking--ingress}

Le service est accessible via son URL `run.app` par défaut (trafic entrant public). Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, de Cloud CDN et de Cloud Armor peut être superposé ; les paramètres de trafic entrant et le contrôle de sortie VPC gèrent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau (Network services) → Équilibrage de charge (Load balancing).
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et surveillance {#g-cloud-logging--monitoring}

Les journaux des conteneurs affluent vers Cloud Logging ; les métriques de Cloud Run et Cloud SQL affluent vers Cloud Monitoring, avec des tests de disponibilité et des règles d'alerte optionnels.

- **Console :** Journaux (Logging) → Explorateur de journaux (Logs Explorer) ; Surveillance (Monitoring) → Tableaux de bord (Dashboards) / Alertes (Alerting).
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application FreshRSS {#3-freshrss-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job `db-init` s'exécute à l'aide de `postgres:15-alpine`. Il se connecte via le Cloud SQL Auth Proxy et crée de manière idempotente la base de données et l'utilisateur de l'application, puis attribue les privilèges. Le job peut être relancé en toute sécurité.
- **Installation et réparation.** À chaque démarrage, `rad-setup.php` installe un nouveau site ou en vérifie un existant et y écrit le mot de passe actuel de la base de données. Si le disque partagé est vide mais que la base de données contient encore des articles, FreshRSS ne démarre pas et rien n'est modifié. Consultez [FreshRSS_Common](FreshRSS_Common.md), section 4.
- **Adresse du visiteur.** FreshRSS voit l'adresse rapportée par le frontal de Google. Un en-tête `X-Forwarded-For` forgé n'a aucun effet.
- **Tâche cron d'actualisation des flux.** Les flux sont actualisés toutes les 15 minutes (`CRON_MIN`) par un job à l'intérieur du conteneur. Il nécessite `min_instance_count = 1`, la valeur par défaut. Lorsque personne n'utilise le site, Cloud Run alloue peu de CPU au conteneur, ce qui rend l'actualisation lente : 15 flux sur 40 en 5 minutes lors d'un test. Pour plus d'environ 50 flux, définissez `cpu_always_allocated = true`, qui coûte plus cher, ou un paramètre `CRON_MIN` plus long.
- **Identifiants administrateur.** La connexion par défaut est `admin` avec la valeur générée `FRESHRSS_ADMIN_PASSWORD` ; cette même valeur est définie comme mot de passe API utilisé par les clients mobiles Google Reader / Fever API. Modifiez-le dans l'interface utilisateur de FreshRSS après la première connexion — la simple rotation de la valeur dans Secret Manager ne réinitialise pas un compte déjà installé.
- **Chemin de santé (health path).** La sonde de démarrage (startup probe) est un test TCP sur le port 80 ; la sonde de vivacité (liveness probe) est une requête HTTP GET sur `/i/`, qui renvoie un littéral `200` et s'affiche à partir de la base de données (`/` répond par une redirection 302, qu'un test de santé d'un équilibreur de charge rejette). FreshRSS expose également un point de terminaison JSON non authentifié `/status` adapté aux tests de disponibilité (uptime checks). Prévoyez une large fenêtre au premier démarrage pendant que l'installateur crée le schéma.
- **URL de base.** `BASE_URL` est défini sur l'URL Cloud Run prédite lors du plan et corrigé au moment de l'exécution à partir de `CLOUDRUN_SERVICE_URL`. Vérifiez la révision en cours d'exécution :
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  ```
- **Inspecter l'exécution du job :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour FreshRSS sont répertoriés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `freshrss` | Nom de base des ressources. Ne le modifiez pas après le premier déploiement. |
| `display_name` | `FreshRSS` | Nom lisible par l'homme affiché dans la console. |
| `application_version` | `latest` | Tag d'image FreshRSS ; `latest` est épinglé à un tag valide connu (`1.31.1`) au moment du build. Éinglez explicitement en production. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | FreshRSS intègre un build personnalisé léger ; utilisez `prebuilt` uniquement avec un dépôt `container_image` externe. |
| `cpu_limit` | `1000m` | CPU par instance (1 vCPU). |
| `memory_limit` | `2Gi` | Mémoire par instance ; maintenez ≥ 512 Mio. |
| `min_instance_count` | `1` | Conservez `1` pour que le cron d'actualisation des flux continue de tourner ; `0` active la mise à l'échelle à zéro (scale-to-zero) et arrête les actualisations en cas d'inactivité. |
| `max_instance_count` | `1` | Maintenez à 1 — une seule instance gère le cron d'actualisation et l'état basé sur les fichiers. |
| `rebuild_lost_accounts` | `false` | Uniquement lorsque les fichiers du disque partagé sont perdus sans sauvegarde. Consultez [FreshRSS_Common](FreshRSS_Common.md), section 4. |
| `cpu_always_allocated` | `false` | `true` actualise un grand nombre de flux plus rapidement, mais coûte plus cher. Recommandé au-delà d'environ 50 flux. |
| `container_port` | `80` | FreshRSS/Apache écoute sur le port 80. |
| `execution_environment` | `gen2` | Gen2 obligatoire pour les montages NFS. |
| `enable_cloudsql_volume` | `true` | Socket Cloud SQL Auth Proxy pour les connexions Postgres. |
| `timeout_seconds` | `300` | Durée maximale des requêtes (0 à 3 600 secondes). |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 5 — Accès et contrôle du trafic entrant {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | `all` autorise l'accès public. |
| `enable_iap` | `false` | Exiger une connexion Google en amont de FreshRSS. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui est autorisé à accéder via IAP. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Monte un volume NFS persistant pour le répertoire de données de FreshRSS. **À garder activé** — requis pour conserver la configuration et l'état par utilisateur. |
| `nfs_mount_path` | `/var/www/FreshRSS/data` | Emplacement du montage du volume NFS à l'intérieur du conteneur. |
| `create_cloud_storage` / `storage_buckets` | `true` / `[]` | FreshRSS ne déclare aucun compartiment propre ; ajoutez-en un ici si nécessaire. |
| `gcs_volumes` | `[]` | Montages de volumes GCS Fuse optionnels (nécessite gen2). |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 12 — Base de données sous-jacente {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Version du moteur PostgreSQL. FreshRSS s'installe avec `--db-type pgsql`. |
| `db_name` | `freshrss` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `freshrss` | Utilisateur de la base de données de l'application. Mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16 à 64). |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | TCP `/` délai de 30s, seuil 20 | Sonde de démarrage (startup probe) ; le seuil élevé permet d'allouer le temps d'installation au premier démarrage. |
| `liveness_probe` | HTTP `/api/` délai de 300s | Sonde de vivacité (liveness probe) ; `/status` est un point de terminaison JSON non authentifié alternatif. |
| `uptime_check_config` | désactivé, chemin `/` | Test de disponibilité (uptime check) Cloud Monitoring ; désactivé par défaut. |
| `alert_policies` | `[]` | Règles d'alerte sur les métriques. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Désactivé par défaut ; FreshRSS ne nécessite pas Redis. |
| `redis_host` / `redis_port` | `""` / `6379` | Point de terminaison Redis si activé. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

---

## 5. Sorties {#5-outputs}

Renvoyées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région d'exécution du service. |
| `stage_services` | URL de service spécifiques aux environnements (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Compartiments Cloud Storage créés (FreshRSS n'en déclare aucun). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration (`db-init`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur du socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et leurs combinaisons* lors de la phase de plan — un runtime `gen1` avec des montages NFS, IAP sans identités autorisées, un paramètre `redis_port`/`backup_retention_days` hors limites, un `database_type` qui ne correspond pas à une extension activée. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_nfs` | `true` | Critique | Le désactiver place le répertoire de données de FreshRSS sur un disque éphémère — `config.php`, l'état par utilisateur et le cache sont effacés à chaque démarrage à froid/redéploiement, ce qui force une réinstallation. |
| `nfs_mount_path` | `/var/www/FreshRSS/data` | Critique | Le monter ailleurs laisse le répertoire de données éphémère (même effet que l'absence de NFS). |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_type` | `POSTGRES_15` | Critique | FreshRSS s'installe avec `--db-type pgsql` ; un moteur autre que Postgres perturbe l'installateur et `db-init`. |
| `enable_backup_import` | `false` sauf restauration | Critique | Activer cette option sans `backup_file` valide fait échouer le job d'importation. |
| `container_port` | `80` | Élevé | FreshRSS/Apache écoute sur le port 80 ; un mauvais port fait échouer la sonde de démarrage et le service n'est jamais prêt. |
| `enable_cloudsql_volume` | `true` | Élevé | Le socket Auth Proxy évite l'exigence SSL d'une connexion TCP directe en IP privée vers Cloud SQL Postgres ; le désactiver peut rompre la connectivité. |
| `min_instance_count` | `1` (par défaut) pour une actualisation fiable | Élevé | Avec `0` (mise à l'échelle à zéro), le cron d'actualisation des flux intégré au conteneur s'arrête en cas d'inactivité ; les flux ne se mettent à jour que lorsqu'une requête réveille le service. |
| `max_instance_count` | `1` | Élevé | Exécuter plusieurs instances duplique le cron d'actualisation interne et fragmente l'état de session/cache basé sur les fichiers. |
| `enable_iap` | uniquement pour les déploiements privés | Élevé | IAP bloque toutes les requêtes non authentifiées, y compris les clients mobiles utilisant l'API Google Reader / Fever. |
| `FRESHRSS_ADMIN_PASSWORD` (généré automatiquement) | À modifier dans l'interface après la première connexion | Moyen | La rotation du secret seule ne réinitialise pas un compte déjà installé ; le mot de passe initial reste valide tant qu'il n'est pas modifié dans l'application. |
| `memory_limit` | `2Gi` | Moyen | Les valeurs inférieures à 512 Mio risquent de provoquer une erreur OOM (Out Of Memory) en cas d'actualisation intensive des flux. |
| `application_version` | À épingler en production | Moyen | `latest` se résout à un tag épinglé au moment du build, mais un épinglage explicite rend les mises à niveau délibérées. |

---

Pour en savoir plus sur le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle et concurrence, trafic entrant et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à FreshRSS partagée avec la variante GKE est décrite dans **[FreshRSS_Common](FreshRSS_Common.md)**.

## Guides associés {#related-guides}

- [Lab pratique : FreshRSS sur Cloud Run](../labs/FreshRSS_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes correspondantes à chaque étape.
- [FreshRSS sur GKE Autopilot](FreshRSS_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [FreshRSS Common — Configuration applicative partagée](FreshRSS_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Memos sur Google Cloud Run](Memos_CloudRun.md), [Trilium sur Google Cloud Run](Trilium_CloudRun.md), [Linkwarden sur Google Cloud Run](Linkwarden_CloudRun.md), [Wallabag sur Google Cloud Run](Wallabag_CloudRun.md) dans la solution **Connaissance personnelle et lecture**.
