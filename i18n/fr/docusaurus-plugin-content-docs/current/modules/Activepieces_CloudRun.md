---
title: "Activepieces sur Google Cloud Run"
description: "Référence de configuration pour le déploiement d'Activepieces sur Google Cloud Run avec le module RAD — variables, architecture, réseau et exploitation."
---

<!-- translated-from: docs/modules/Activepieces_CloudRun.md @ 11f6b7b5 sha256:15c7efcbf74b -->

# Activepieces sur Google Cloud Run {#activepieces-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Activepieces_CloudRun.png" alt="Activepieces on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Activepieces est une plateforme d'automatisation de workflows sans code open-source, sous licence Apache 2.0, permettant de connecter des applications, des API et des sources de données. Ce module déploie Activepieces sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Activepieces et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité du service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce qu'Activepieces coûte sur RAD et comparaison {#what-activepieces-costs-on-rad-and-how-that-compares}

**Activepieces sur le module Cloud Run de RAD coûte environ 83 $ US par mois dans un projet qui vous appartient, sans frais de licence pour le logiciel lui-même.** RAD facture des frais de module uniques de 75 crédits (7,50 $ US au prix des recharges) dans un projet qui vous appartient, et de 67,5 crédits (10 % de moins) dans un projet géré par RAD. Si Activepieces doit s'exécuter en continu sur des pods ou aux côtés d'autres charges de travail Kubernetes, consultez plutôt le [guide GKE](Activepieces_GKE.md). Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si vous n'en avez besoin que de manière occasionnelle — préparation d'une certification, démo, besoin saisonnier —, un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, ce qui fait que le coût d'environ 83 $ US par mois devient presque nul. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Vous payez pour trois éléments :

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 75 crédits (7,50 $ US au prix des recharges) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civil UTC) gratuites, puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : la durée des builds continue d'y être facturée à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ 83 $ US par mois pour la configuration par défaut (tableau ci-dessous) | Comptabilisé par heure en crédits ; RAD publie **67 crédits par jour**, soit environ 2 010 par mois (environ 201 $ US au prix des recharges) |
| Propriété | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum acheté est maintenu en réserve |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ US lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données est partagée par toutes les applications du projet, de sorte qu'une deuxième application n'en ajoute pas une seconde.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Cloud Run, 2 vCPU / 2 Go (chaud) | 26,28 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, SSD de 10 Go | 51,02 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (suppléments, sauvegardes) | 1 $ US |
| **Total** | **environ 83 $ US** |

### Comparaison {#how-it-compares}

- Le plan Professionnel de Zapier commence à **29,99 $/mois** (facturation mensuelle) pour 750 tâches et augmente avec le volume — 58,50 $/mois pour 1 500 tâches, 73,50 $/mois pour 2 000, et jusqu'à plusieurs milliers de dollars par mois à fort volume ; son plan Équipe (dont l'espace de travail partagé et multi-utilisateur d'Activepieces se rapproche) commence à **103,50 $/mois** pour 2 000 tâches/mois.
- **RAD exécute le projet open-source lui-même, et non l'infrastructure hébergée d'un éditeur.** Vous obtenez le même logiciel, sous votre propre infrastructure (ou celle de RAD), au lieu d'un abonnement par utilisateur ou par volume qui augmente indépendamment de ce que vous utilisez réellement.
- **Par rapport à un serveur auto-géré nu :** Exécuter soi-même le même logiciel open-source sur un Hetzner CPX22 (2 vCPU/4 Go, environ 24 $/mois) ou un Droplet DigitalOcean 2 vCPU/4 Go (également 24 $/mois) revient à peu près au même ; une instance e2-standard-2 de GCP Compute Engine (2 vCPU/8 Go) coûte environ 49 $/mois. RAD n'est pas moins cher en termes monétaires — la différence réside dans la base de données gérée, Secret Manager et la surveillance qui accompagnent le module au lieu d'être à votre charge.

### Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Activepieces s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer tout le projet et le restaurer dans un délai de 30 jours pour presque rien.** Cela convient beaucoup mieux à un usage occasionnel — préparation d'une certification, démo, besoin saisonnier — que de faire tourner Activepieces en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera utilisable après sa restauration ; il ne faut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google ne le supprime pas immédiatement : il conserve le projet de manière récupérable pendant 30 jours, et comme la facturation est déjà dissociée, aucun frais n'est prélevé pendant cette attente. Contrairement à la suppression d'un seul module, cela ne détruit pas un à un la base de données, les machines virtuelles ou les ressources de calcul — tout le projet s'arrête simplement et rien n'est facturé entre-temps.
- **La restauration est une vérification, pas un recompilation.** Dans les 30 jours, seul le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** (Mettre à jour) sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été détruit individuellement, cette mise à jour retrouve les mêmes ressources déjà présentes — c'est une vérification, pas un recompilation, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez posséder le projet (et non un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours (passé ce délai, Google le supprime définitivement) et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil plancher du palier (100 crédits pour le palier bac à sable utilisé pour la plupart des études et des démos). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes ne survivent pas.** Tout ce qu'Activepieces écrit dans un compartiment de sauvegarde à l'intérieur du projet ne doit pas être considéré comme garanti une fois que vous supprimez le projet, même si le projet lui-même est récupérable pendant 30 jours — ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression logique de Cloud Storage, telle que configurée par le module). Toute personne ayant personnalisé le déploiement et souhaitant conserver ce travail doit copier une sauvegarde en dehors du projet (vers Google Cloud Drive ou un compartiment externe) avant la suppression. Pour une installation par défaut sans élément irremplaçable, cela n'a pas d'importance.

### Ne payer que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

C'est la solution de repli pour un projet qui vous appartient, ou une fois le délai de restauration de 30 jours écoulé : **supprimer le déploiement et le redéployer lorsque vous en aurez à nouveau besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 75 crédits (7,50 $ US) dans votre propre projet, ou 67,5 crédits dans un projet géré par RAD, car RAD reconstruit les ressources à partir de zéro. La suppression permet de faire des économies dès lors qu'Activepieces resterait autrement inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution — environ 3 jours ou plus dans votre propre projet (2,78 $ US/jour) ou 2 jours ou plus dans un projet géré par RAD (67 crédits/jour).
- **La majeure partie du coût d'exécution correspond généralement à de l'infrastructure partagée.** La base de données ne s'arrête que lorsque aucune autre application du projet ne l'utilise ; supprimer Activepieces alors qu'une autre application partage le projet ne permet donc d'économiser que la partie calcul propre à Activepieces.
- **Conservez vos données d'abord.** Tout ce qu'Activepieces écrit dans un compartiment de sauvegarde à l'intérieur du déploiement est supprimé avec lui — copiez la dernière sauvegarde à l'extérieur (vers Google Cloud Drive ou un compartiment que vous conservez) avant la suppression si vous souhaitez la conserver.
- **RAD ne recrée pas un déploiement supprimé à votre place.** Vous devez saisir à nouveau les paramètres lors du redéploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient Activepieces dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour la sienne. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exploite Activepieces pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le solde du portefeuille faibli, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; tarifs de RAD et estimation des crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Suppression et restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restoration ; [Tarifs de Zapier](https://zapier.com/pricing). Les prix sont sujets à modification ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Activepieces s'exécute sous la forme d'un conteneur Node.js sur Cloud Run v2. Le déploiement assemble un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service Node.js, 2 vCPU / 2 Go par défaut, mise à l'échelle automatique sans serveur (serverless) ; mise à l'échelle à zéro prise en charge |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — Activepieces ne prend pas en charge MySQL ou d'autres moteurs |
| Stockage d'objets | Cloud Storage | Un compartiment de données dédié provisionné automatiquement |
| Cache et file d'attente | Redis (optionnel) | Requis pour la mise à l'échelle horizontale ; le mode file d'attente en mémoire est défini par défaut |
| Secrets | Secret Manager | `AP_ENCRYPTION_KEY` et `AP_JWT_SECRET` générés automatiquement ; mot de passe de la base de données |
| Trafic entrant (Ingress) | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est figé par la couche applicative partagée ; la sélection de tout autre moteur provoque l'échec du démarrage.
- **Le mode file d'attente en mémoire est activé par défaut.** `AP_QUEUE_MODE = MEMORY` signifie que tous les jobs de workflow s'exécutent en interne (in-process) dans une seule instance. La mise à l'échelle au-delà d'une instance nécessite Redis (`enable_redis = true`).
- **`AP_ENCRYPTION_KEY` et `AP_JWT_SECRET` sont générés automatiquement** et stockés dans Secret Manager. Ces clés ne doivent jamais être pivotées après le premier démarrage sans fenêtre de maintenance — la rotation de `AP_ENCRYPTION_KEY` corrompt tous les identifiants de connexion stockés, et la rotation de `AP_JWT_SECRET` invalide toutes les sessions utilisateur actives.
- **Une instance est maintenue au chaud par défaut** (`min_instance_count = 1`), car le planificateur d'Activepieces s'exécute en interne (in-process). Définir cette valeur sur `0` active la mise à l'échelle à zéro, ce qui ajoute 5 à 15 secondes de latence de démarrage à froid après une période d'inactivité.
- **L'accès public entrant est requis pour les webhooks.** `ingress_settings = "all"` est la valeur par défaut afin que les services externes puissent effectuer des requêtes POST vers les points de terminaison de webhook d'Activepieces. L'activation d'IAP bloquera ces appels externes.
- **NFS est désactivé par défaut.** Activepieces stocke l'état de tous ses workflows dans PostgreSQL. N'activez NFS que si vous co-localisez Redis sur la VM du serveur NFS.
- **L'extension `pgvector` est installée automatiquement** lors du job de configuration de la base de données du premier déploiement, permettant l'utilisation de composants de workflow alimentés par l'IA.
- **`AP_FRONTEND_URL` et `AP_WEBHOOK_URL_PREFIX` sont définis à partir de l'URL du service prédite au moment de la planification et corrigés à l'exécution** par le point d'entrée du conteneur, garantissant que les URL de redirection des webhooks et d'OAuth reflètent toujours l'URL réelle du service Cloud Run.
- **Les flux planifiés ou déclenchés nécessitent une instance chaude — conservez `min_instance_count = 1`.** Activepieces intègre ses propres composants de déclenchement de type planificateur/worker/cron/file d'attente, qui ne s'exécutent que tant qu'une instance existe ; par conséquent, sur un service configuré pour passer à l'échelle à zéro (`0`), les flux planifiés ne se déclenchent jamais silencieusement. Le module utilise donc par défaut `min_instance_count = 1`. Le worker a également besoin de CPU entre les requêtes : `cpu_always_allocated = true` est la valeur par défaut. Ne réduisez le minimum à `0` que pour un usage interactif ou limité aux webhooks.

---


**Ses propres bases de données Redis.** Sur le Redis partagé du tenant, ce site utilise son propre bloc de dix bases de données ; la plateforme attribue la première en tant que `RAD_REDIS_DATABASE`. Jusqu'au 2026-12-26, il utilisait la base de données 0, que tous les autres sites de cette application au sein du tenant utilisaient également, de sorte qu'un site pouvait lire le cache d'un autre et récupérer ses jobs en attente. Lors de la première mise à jour suivant cette date, le site bascule vers ses propres bases de données, et le contenu de l'ancienne est abandonné, une seule fois : les utilisateurs peuvent avoir à se reconnecter, et un job qui était en attente à ce moment-là ne s'exécute pas. Si `redis_host` est défini (un serveur Redis qui vous est propre), rien ne change.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Activepieces {#a-cloud-run--the-activepieces-service}

Activepieces s'exécute sous la forme d'un service Cloud Run v2 qui s'adapte automatiquement en fonction de la charge des requêtes entre les nombres d'instances minimal et maximal. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements progressifs en toute sécurité.

- **Console :** Cloud Run → sélectionnez le service pour accéder aux révisions, au trafic, aux journaux et aux métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Activepieces stocke toutes les données applicatives (flux, connexions, historique d'exécution, utilisateurs) dans une instance Cloud SQL pour PostgreSQL 15 gérée. Le service se connecte de manière privée via le **proxy d'authentification Cloud SQL** sur un socket Unix ; aucune IP publique n'est exposée. Lors du premier déploiement, un job d'initialisation crée la base de données applicative ainsi que l'utilisateur, et installe l'extension `pgvector`.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage {#c-cloud-storage}

Un compartiment de données **Cloud Storage** dédié est provisionné automatiquement pour le stockage des fichiers d'Activepieces. Des compartiments supplémentaires peuvent être déclarés via `storage_buckets`.

- **Console :** Cloud Storage → Buckets (Compartiments).
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/        # bucket name is in the Outputs
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK.

### D. Redis (queue mode) {#d-redis-queue-mode}

Redis est **désactivé par défaut** (`AP_QUEUE_MODE = MEMORY`). Lorsque `enable_redis = true` est défini, le backend de file d'attente bascule sur `AP_QUEUE_MODE = REDIS`, ce qui est requis avant de passer à l'échelle au-delà d'une seule instance. Lorsque `redis_host` est laissé vide et que `enable_nfs` est défini sur true, l'IP de la machine virtuelle du serveur NFS est utilisée comme point de terminaison Redis.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  # Confirm queue mode in the running revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### E. Secret Manager {#e-secret-manager}

Deux secrets cryptographiques sont générés automatiquement et stockés dans Secret Manager : `AP_ENCRYPTION_KEY` (utilisé pour chiffrer tous les identifiants de connexion stockés) et `AP_JWT_SECRET` (utilisé pour signer les jetons de session utilisateur). Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Réseau et ingress {#f-networking--ingress}

Le service est accessible par défaut via son URL `run.app`, ce qui autorise l'accès public requis pour les points de terminaison de webhook. Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, de Cloud CDN et de Cloud Armor peut être superposé ; les paramètres de trafic entrant (ingress) et le contrôle de sortie (egress) VPC gèrent la connectivité.

- **Console :** Cloud Run (URL du service) ; Network services (Services réseau) → Load balancing (Équilibrage de charge).
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les journaux des conteneurs affluent vers Cloud Logging ; les métriques de Cloud Run et Cloud SQL affluent vers Cloud Monitoring, avec des tests de disponibilité (uptime checks) et des politiques d'alerte optionnels.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards / Alerting (Tableaux de bord / Alertes).
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Activepieces {#3-activepieces-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute `db-init.sh` en utilisant `postgres:15-alpine`. Il se connecte via le proxy d'authentification Cloud SQL et crée de manière idempotente la base de données applicative et l'utilisateur, accorde les privilèges et installe l'extension `pgvector` pour les composants de flux alimentés par l'IA. Le job peut être réexécuté sans risque.
- **Migrations de base de données au démarrage.** Activepieces applique automatiquement ses propres migrations de schéma à chaque démarrage, de sorte que la mise à niveau de la version de l'application applique les modifications de schéma sans étape de migration séparée.
- **`AP_ENCRYPTION_KEY` et `AP_JWT_SECRET` sont immuables après le premier démarrage.** Ces clés sont générées une seule fois et écrites dans Secret Manager. Modifier `AP_ENCRYPTION_KEY` corrompt définitivement tous les identifiants de connexion stockés. Modifier `AP_JWT_SECRET` invalide toutes les sessions utilisateur actives. N'effectuez une rotation que pendant une fenêtre de maintenance planifiée.
- **Points de terminaison de webhook.** La valeur par défaut `ingress_settings = "all"` permet aux systèmes externes d'effectuer des requêtes POST vers les URL de webhook d'Activepieces. L'activation d'IAP bloquera ces appels. Après le déploiement, vérifiez que `AP_FRONTEND_URL` et `AP_WEBHOOK_URL_PREFIX` correspondent à l'URL réelle du service. Inspectez la révision en cours d'exécution :
  ```bash
  gcloud run services describe <service-name> \
    --region "$REGION" --project "$PROJECT" \
    --format='value(status.url)'
  ```
- **L'administrateur est créé avant que le site ne soit public.** Sur un site dépourvu de tout compte, le script de démarrage crée `admin_email` (par défaut `admin@example.com`) avec le mot de passe généré issu du secret Secret Manager se terminant par `-admin-password`. L'édition communautaire ne dispose d'aucune page permettant de modifier un mot de passe, protégez donc l'accès à ce secret. Ensuite, Activepieces n'accepte que les personnes invitées par l'administrateur. Si les comptes ne peuvent pas être lus, rien n'est modifié et le site ne démarre pas.
- **`AP_SIGN_UP_ENABLED` n'a aucun effet** dans les versions actuelles d'Activepieces. Le premier compte d'un site devient toujours l'administrateur, et les suivants nécessitent toujours une invitation.
- **Le serveur web et le worker s'exécutent dans le même conteneur.** Le worker exécute les flux. Les versions antérieures de ce module ne le démarraient pas, de sorte que les flux ne pouvaient être ni publiés ni exécutés.
- **CPU en permanence.** `cpu_always_allocated = true` (par défaut) permet au worker d'exécuter des flux entre les requêtes. Avec `false`, les flux attendent la requête suivante.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/api/v1/flags` — le point de terminaison de l'API des indicateurs d'Activepieces qui ne répond que lorsque le serveur est entièrement initialisé et connecté à PostgreSQL. Prévoyez au moins 7 minutes au premier démarrage (la sonde de démarrage par défaut offre un délai initial de 120 secondes suivi d'une fenêtre de nouvelle tentative de 300 secondes).
- **Inspecter l'exécution des jobs :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Activepieces sont répertoriés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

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
| `resource_labels` | `{}` | Libellés appliqués à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `activepieces` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `Activepieces Workflow Automation` | Nom lisible par l'homme affiché dans la console. |
| `description` | _(défini)_ | Description du service. |
| `application_version` | `latest` | Version d'Activepieces à compiler, par ex. `0.50.0`. `latest` installe la version la plus récente à chaque build ; épinglez une version en production. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner l'infrastructure uniquement. |
| `cpu_limit` | `2000m` | CPU par instance ; 2 vCPU recommandés. |
| `memory_limit` | `2Gi` | Mémoire par instance ; 1 Go minimum. |
| `min_instance_count` | `1` | `0` active la mise à l'échelle à zéro ; définissez `1` pour éviter les démarrages à froid sur les webhooks. |
| `cpu_always_allocated` | `true` | CPU entre les requêtes, pour le worker. Facturé pour toute la durée de vie d'une instance. |
| `max_instance_count` | `1` | **À augmenter uniquement si `enable_redis = true`.** |
| `container_port` | `8080` | Activepieces écoute sur le port 8080. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Durée maximale des requêtes (0 à 3 600 secondes). |
| `enable_cloudsql_volume` | `true` | Proxy d'authentification Cloud SQL pour les connexions par socket. |
| `enable_image_mirroring` | `true` | Mettre l'image Activepieces en miroir dans Artifact Registry. |
| `traffic_split` | `[]` | Répartir le trafic entre les révisions pour des déploiements progressifs. |
| `max_revisions_to_retain` | `7` | Déclaré pour des raisons de conformité avec les conventions ; non référencé par le déploiement de ce module. |

### Groupe 5 — Accès et contrôle des entrées {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | `all` est requis pour les points de terminaison de webhook publics. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via le VPC. |
| `enable_iap` | `false` | Exiger la connexion Google. **Bloque les points de terminaison de webhook publics.** |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Personnes autorisées à accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. Les valeurs principales `AP_*` sont définies automatiquement — ne définissez pas `AP_ENCRYPTION_KEY`, `AP_JWT_SECRET` ou `AP_POSTGRES_*` ici. |
| `secret_environment_variables` | `{}` | Correspondance entre variable d'environnement et nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence des notifications de rotation de Secret Manager. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; à augmenter pour la production ou la conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site sur lequel vous restaurez : les clés du site ayant généré la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie des données conservées par cette application est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `AP_ENCRYPTION_KEY` : les identifiants des connexions enregistrées dans Activepieces (clés d'API et jetons des services connectés). Cette clé ne figure pas dans une sauvegarde. Chaque sauvegarde consigne son empreinte, et une restauration sur un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la valeur là où vous stockez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et transmettez-la au site sur lequel vous effectuez la restauration lors de son premier déploiement : `restore_data_keys = { AP_ENCRYPTION_KEY = "..." }`. Une clé n'est prise en compte que lors de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_CloudRun, section « Clés après une restauration ».

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard Cloud Build / Cloud Deploy d'App_CloudRun — consultez [App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`, `github_repository_url`, `github_token`, `enable_cloud_deploy`, `enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque environnement intermédiaire possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusque-là reste où il est et n'est pas copié.

### Groupe 9 — Équilibreur de charge, CDN et conservation des images {#group-9--load-balancer-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner un équilibreur de charge HTTPS global + WAF Cloud Armor. |
| `admin_ip_ranges` | `[]` | Plages CIDR exemptées des règles du WAF. |
| `application_domains` | `[]` | Noms de domaine personnalisés pour l'équilibreur de charge HTTPS. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'équilibreur de charge HTTPS. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 10 — Stockage et système de fichiers {#group-10--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer les compartiments GCS définis dans `storage_buckets`. |
| `storage_buckets` | `[]` | Compartiments GCS supplémentaires au-delà du compartiment de données provisionné automatiquement. |
| `enable_nfs` | `false` | NFS est désactivé par défaut ; à n'activer qu'en cas de co-localisation de Redis sur le serveur NFS. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |
| `gcs_volumes` | `[]` | Montages de volumes GCS Fuse (nécessite gen2). |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 11 — Scripts SQL personnalisés {#group-11--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`, `custom_sql_scripts_use_root` — exécuter du code SQL à partir d'un compartiment GCS après le provisionnement. Consultez [App_CloudRun](App_CloudRun.md).

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `db_name` | `activepieces_db` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsqu'une application possède une base de données, celle-ci et son utilisateur prennent le nom du déploiement. |
| `db_user` | `ap_user` | Utilisateur de la base de données applicative. Mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsqu'une application possède une base de données, celle-ci et son utilisateur prennent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16 à 64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off | Rotation du mot de passe de la base de données. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré. |
| `cron_jobs` | `[]` | Non transmis — Activepieces ne comporte pas de tâches récurrentes planifiées par la plateforme. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/v1/flags`, délai de 120 s | Sonde de démarrage. Prévoyez 7 minutes ou plus au premier démarrage. |
| `liveness_probe` | HTTP `/api/v1/flags`, délai de 30 s | Sonde de vivacité. |
| `startup_probe_config` | désactivé | Sonde structurée alternative (désactivée par défaut ; `startup_probe` prend effet). |
| `health_check_config` | HTTP `/` | Sonde de vivacité structurée alternative. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Test de disponibilité Cloud Monitoring ; désactivé par défaut, activez-le explicitement pour l'utiliser. |
| `alert_policies` | `[]` | Politiques d'alerte sur les métriques. |

### Groupe 21 — Cache et file d'attente Redis {#group-21--redis-cache--queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Faire basculer `AP_QUEUE_MODE` de `MEMORY` à `REDIS`. Requis lorsque `max_instance_count > 1`. |
| `redis_host` | `""` | Point de terminaison Redis. Laisser vide pour utiliser l'IP du serveur NFS (nécessite `enable_nfs = true`). |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis optionnel (sensible). |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | Plages CIDR du niveau d'accès / mode simulation (dry-run). |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Renvoyées en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région où s'exécute le service. |
| `stage_services` | URL du service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du balanceur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs d'installation. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (connectez-vous avec admin_email, par défaut admin@example.com). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — un réplica en lecture sans sa base principale, IAP sans identités autorisées, un runtime `gen1` avec des montages NFS/GCS, un `database_type` qui ne correspond pas à une extension activée, un `redis_port`/`backup_retention_days` hors limites. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment du apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `AP_ENCRYPTION_KEY` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | Faire pivoter ce secret corrompt définitivement tous les identifiants de connexion stockés — ils ne peuvent plus être déchiffrés. |
| `AP_JWT_SECRET` (généré automatiquement) | Ne faire pivoter que pendant une fenêtre de maintenance | Critique | Faire pivoter ce secret invalide toutes les sessions utilisateur actives, ce qui force une reconnexion immédiate pour tout le monde. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | Activer sans un `backup_file` valide fait échouer le job d'importation. |
| `AP_FRONTEND_URL` / `AP_WEBHOOK_URL_PREFIX` | URL réelle du service | Critique | Une URL incorrecte rompt toutes les intégrations de webhooks et les retours (callbacks) OAuth. |
| `max_instance_count` | `1` sauf si Redis est activé | Élevé | Dépasser 1 en mode file d'attente en mémoire fragmente la file d'attente des jobs entre les instances, provoquant des exécutions en double et des exécutions perdues. |
| `enable_redis` | `true` avant la mise à l'échelle | Élevé | Sans Redis, chaque instance gère sa propre file d'attente en mémoire — exécution incohérente avec plus de 1 instance. |
| `redis_host` | `""` (NFS) ou explicite | Élevé | Lorsque Redis est activé mais que NFS est désactivé et qu'aucun hôte n'est défini, la chaîne de connexion Redis est vide et l'application ne parvient pas à démarrer. |
| `memory_limit` | `2Gi` | Élevé | Des valeurs inférieures à 1 GiB provoquent des arrêts par OOM kills lors d'exécutions de flux simultanées. |
| `ingress_settings` | `all` | Élevé | Définir sur `internal` bloque tous les retours (callbacks) de webhooks externes. |
| `enable_iap` | uniquement lorsque les webhooks ne sont pas nécessaires | Élevé | IAP bloque toutes les requêtes non authentifiées, y compris les retours (callbacks) de webhooks externes. |
| `admin_email` | Votre adresse, avant le premier déploiement | Moyen | Utilisé une seule fois, sur un site ne comportant aucun compte. |
| `min_instance_count` | `1` (par défaut) | Moyen | La mise à l'échelle à zéro (`0`) ajoute des délais de démarrage à froid de 5 à 15 secondes sur les webhooks entrants après une inactivité. |
| `min_instance_count` et `cpu_always_allocated` (avec des flux planifiés ou déclenchés) | `1` et `true` (par défaut) | Élevé | Le worker et le planificateur s'exécutent à l'intérieur de l'instance. À `min_instance_count = 0`, les flux planifiés ne démarrent pas tant qu'aucune instance ne tourne ; avec `cpu_always_allocated = false`, ils attendent la prochaine requête. |
| `backup_retention_days` | `7` (augmenter pour la prod) | Moyen | Trop court pour la rétention exigée par la conformité. |
| `enable_cloud_armor` | activer pour la production | Moyen | Les points de terminaison des webhooks et l'interface d'administration sont accessibles publiquement sans protection WAF. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration de l'application spécifique à Activepieces partagée avec la variante GKE est décrite dans **[Activepieces_Common](Activepieces_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Hands-on lab : Activepieces sur Cloud Run](../labs/Activepieces_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Activepieces sur GKE Autopilot](Activepieces_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Activepieces Common — Configuration applicative partagée](Activepieces_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [n8n sur Google Cloud Run](N8N_CloudRun.md), [Node-RED sur Google Cloud Run](NodeRED_CloudRun.md), [Ntfy sur Google Cloud Run](Ntfy_CloudRun.md), [EvolutionAPI sur Google Cloud Run](EvolutionAPI_CloudRun.md) dans la solution **Workflow Automation Hub**.
