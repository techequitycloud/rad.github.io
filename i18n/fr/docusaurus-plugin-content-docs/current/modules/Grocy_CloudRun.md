---
title: "Grocy sur Google Cloud Run"
description: "Référence de configuration pour déployer Grocy sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Grocy_CloudRun.md @ 3ab7d334 sha256:5f92b39f8694 -->

# Grocy sur Google Cloud Run {#grocy-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Grocy_CloudRun.png" alt="Grocy sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

[Grocy](https://grocy.info/) est un progiciel de gestion intégré (ERP) domestique et de gestion des courses auto-hébergé : suivi des stocks avec lecture de codes-barres, gestion des tâches et corvées, listes de courses et planification des repas. Il se distingue du module `Mealie` de ce catalogue, qui couvre uniquement la planification des recettes et des repas — Grocy est l'outil ERP domestique le plus complet. Ce module déploie Grocy sur **Cloud Run v2** par-dessus le socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée ; `Grocy_CloudRun` est une fine surcouche qui fournit la configuration propre à Grocy (image, port, sondes, raccordement du stockage) et transmet tout le reste directement.

Ce guide se concentre sur les services cloud utilisés par Grocy ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toute application Cloud Run — identité de service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Grocy sur RAD, et comment cela se compare {#what-grocy-costs-on-rad-and-how-that-compares}

**Exécuter Grocy sur Cloud Run dans votre propre projet Google Cloud coûte environ 32,57 $/mois en frais Google Cloud**, en plus d'une redevance de module RAD unique de 75 crédits prélevée une seule fois au moment du déploiement. Grocy est un ERP domestique léger doté de sa propre base de données SQLite intégrée, de sorte que le coût de fonctionnement de ce déploiement provient presque entièrement du petit serveur de fichiers NFS sous-jacent, et non d'une base de données gérée. Dans un projet géré par RAD, la redevance du module tombe à 67,5 crédits (10 % de moins) et le coût de fonctionnement est facturé à l'heure en crédits au lieu d'être facturé directement par Google — voir [Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous pour découvrir le seul avantage d'un projet géré par RAD qu'un VPS auto-hébergé ne peut pas égaler — ou consultez le [guide GKE](Grocy_GKE.md) si vous préférez l'exécuter sur Kubernetes.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Redevance de module (unique) | 75 crédits | 67,5 crédits (10 % de moins) |
| Builds | Compris dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (calendrier UTC) gratuites puis 2 crédits chacune, rien pour la suppression ou un build en échec, jusqu'à 10 builds en échec par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés pour le temps de build à la minute | Idem |
| Coût de fonctionnement Google Cloud | 32,57 $/mois, facturé par Google au tarif public | ~23 crédits/jour, facturés au tarif public majoré de la marge de RAD |

Votre premier déploiement réussi sur RAD est exonéré de la redevance de module, quel que soit son montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, la redevance d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

**Coût de fonctionnement par défaut dans votre propre projet**

| Ressource | US$/mois (tarif public Google, us-central1) |
|---|---|
| Cloud Run, 1 vCPU / 1 Gio (à chaud) | 13,14 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| **Total** | **32,57 $** |

### Comment cela se compare {#how-it-compares}

- Une comparaison auto-gérée : l'empreinte de Grocy de 1 vCPU / 1 Gio est suffisamment légère pour une classe de VPS moins chère et plus petite que les machines de milieu de gamme habituellement citées ici — mais pour un point de repère direct, un Hetzner CPX22 / DigitalOcean 2 vCPU / 4 Go coûte environ 24 $/mois et un e2-standard-2 GCP environ 49 $/mois.
- Grocy ne propose pas d'offre SaaS hébergée officielle — il est uniquement distribué sous forme de logiciel auto-hébergé, il s'agit donc d'une comparaison entre un VPS et une pile gérée par RAD, et non entre RAD et un abonnement.
- Ce qu'un VPS nu ne vous offre pas : des sauvegardes automatiques du fichier de données SQLite, la rotation des secrets ou la surveillance — la pile gérée de RAD prend tout cela en charge, même si la base de données sous-jacente n'est ici qu'un simple fichier.

### Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage phare d'un projet géré par RAD, et cela ne coûte rien pendant la pause.
Supprimer un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — bénéficiant de la suppression réversible (*soft delete*) de 30 jours propre à Google. Contrairement à la suppression d'un module isolé, cela ne détruit **pas** Cloud SQL, une machine virtuelle ou une ressource de calcul une par une : tout le projet s'arrête simplement, et plus rien n'est facturé pendant cette période d'attente, puisque la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à lancer une mise à jour (*Update*) sur chaque déploiement pour confirmer que tout est revenu en ordre. Étant donné qu'aucune ressource n'a été individuellement détruite, cette mise à jour retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et une mise à jour ne refacture jamais la redevance du module.

Ce que cela implique : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement — et la restauration est assimilée à la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours couvrir le plancher du palier (100 crédits pour le palier bac à sable utilisé pour la plupart des études et démos suffisent). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

Un réel manque à noter : les sauvegardes nocturnes sont écrites dans un seau (*bucket*) situé à l'intérieur du projet, et ce seau conserve les objets supprimés pendant seulement 7 jours (suppression réversible Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois le projet supprimé — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Grocy et souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un seau hors du projet) avant de procéder à la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Ne payer que lorsque vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois les 30 jours écoulés sur un projet géré par RAD, il n'y a pas de pause gratuite — la suppression élimine définitivement les ressources, et ramener Grocy implique un redéploiement complet à partir de zéro. Cela coûte 75 crédits (la redevance de module ; les builds sont compris).

La suppression ne fait faire des économies que si Grocy devait par ailleurs rester inutilisé assez longtemps pour amortir ce coût de redéploiement par rapport à son propre coût de fonctionnement — pour Grocy, cela représente environ 8 jours ou plus. La majeure partie de ce coût de fonctionnement correspond généralement à la base de données (et, lorsque ce module en utilise une, à la machine virtuelle du serveur de fichiers partagé ou au cluster GKE) — celles-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise, de sorte que supprimer cette application alors qu'une autre partage le projet n'économise que sa propre part des ressources de calcul.

Sauvegardez d'abord vos données : les sauvegardes nocturnes vont dans un seau situé à l'intérieur du déploiement et sont supprimées avec lui ; veillez donc à copier la sauvegarde la plus récente avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Les sessions de lab, pour la formation : un formateur lance une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour la sienne. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.

Les environnements gérés (Managed Environments), pour les sociétés de conseil : un partenaire fait fonctionner l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle directement avec le client. Si le portefeuille s'épuise, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de prélèvement imprévu. À la fin, le partenaire transfère le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, dont le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres à RAD et les estimations de crédits journaliers ; [documentation Google sur la suppression et la restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) concernant les affirmations sur la mise en pause et la restauration.

## 1. Vue d'ensemble {#1-overview}

Grocy s'exécute sous la forme d'un conteneur nginx + php-fpm (l'image amont LinuxServer.io `grocy`, non modifiée) sur Cloud Run v2. Le déploiement connecte un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | 1 vCPU / 1 Go par défaut, `min=max=1` (pas d'autoscaling — SQLite à écriture unique) |
| Base de données | Aucun | Grocy utilise une base de données SQLite intégrée — aucune instance Cloud SQL n'est créée |
| État persistant | Cloud Filestore (NFS) | `/config` (base de données SQLite, configuration, fichiers importés, sauvegardes) est monté via NFS, **et non** GCS FUSE — voir §4 |
| Stockage objet | Cloud Storage | Un bucket `storage` est provisionné mais non utilisé par défaut (voir §4) |
| Secrets | Secret Manager | Le mot de passe du premier administrateur |
| Ingress | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **SQLite est la seule base de données prise en charge par Grocy.** Confirmé par la lecture du code source amont de Grocy (`services/DatabaseService.php`) — il n'y a aucune bifurcation de pilote MySQL/Postgres. `database_type` est fixé à `NONE`.
- **`/config` est persisté via NFS, et non via GCS FUSE — un choix délibéré, et non le comportement par défaut habituel du catalogue.** Grocy écrit dans `data/grocy.db-journal` toutes les 1 à 2 secondes ; la couche de traduction de stockage objet de GCS FUSE ne peut pas supporter ce modèle d'écriture. Un répertoire `/config` adossé à GCS FUSE s'est mis à boucler sur les plantages en production (confirmé en conditions réelles sur 12 cycles de démarrage / plus de 20 minutes — `BufferedWriteHandler.OutOfOrderError` répétés, limitation de débit HTTP `429`, erreurs de descripteur de fichier obsolète). `Grocy_CloudRun` définit à la place `enable_nfs = true`, `nfs_mount_path = "/config"`. Voir §4 pour l'historique complet.
- **Il s'agit d'une catégorie de bug fondamentalement différente de l'incident SQLite sur NFS d'UptimeKuma.** Le problème d'UptimeKuma venait d'une incompatibilité de verrouillage en mode WAL. Grocy n'active jamais le mode WAL (aucun PRAGMA `journal_mode` dans son code source) — son problème est la *fréquence* des écritures, et non la sémantique des verrous. Ensemble, ils montrent que l'affirmation selon laquelle « gcsfuse casse SQLite » constitue un enseignement plus large que le simple verrouillage WAL.
- **Instance unique uniquement.** `min_instance_count = 1`, `max_instance_count = 1`. La base de données SQLite de Grocy fonctionne avec un seul écrivain et ne prend pas en charge le clustering — exécuter plusieurs réplicas sur le même volume n'est pas sûr.
- **Mot de passe administrateur généré.** L'image amont crée l'utilisateur `admin` avec un mot de passe connu publiquement et ne dispose d'aucune variable d'environnement pour en définir un autre. Une étape de démarrage le remplace par un mot de passe généré avant le lancement du serveur web. Il se trouve dans le secret Secret Manager nommé par la sortie `admin_password_secret`.
- **Les sondes de santé ciblent `/`, et non `/health`.** Grocy ne possède pas de point de terminaison de santé dédié ; la page de connexion (`200`, non authentifiée) est utilisée à la fois pour les sondes de démarrage et de vivacité.
- **Un seul conteneur utilise les données à la fois.** L'application conserve ses données dans un fichier que deux conteneurs ne doivent pas utiliser simultanément. Un petit conteneur supplémentaire (`rad-one-owner`) s'en charge. Lors d'une mise à jour, le nouveau conteneur attend que l'ancien se soit terminé, de sorte que le site est brièvement injoignable (environ 20 à 45 secondes dans les applications mesurées). Au plus un conteneur s'exécute, également avec un `max_instance_count` plus élevé. Si une mise à jour échoue, l'ancienne version continue de tourner ou récupère les données. La **première** mise à jour d'un site antérieur à cette modification est plus longue : environ 7 minutes, le site étant injoignable pendant environ 2 minutes, en deux parties. Ne définissez pas manuellement le scaling à plus d'un conteneur, ne répartissez pas les visiteurs entre deux versions et ne revenez pas à une version dépourvue du conteneur supplémentaire. Avec `min_instance_count = 0`, le site peut mettre jusqu'à environ 4 minutes pour répondre après une sortie de veille, environ 1 fois sur 3 ; consultez le guide App_CloudRun.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont indiqués dans les [Sorties](#6-outputs) du déploiement.

### A. Cloud Run — le service Grocy {#a-cloud-run--the-grocy-service}

Grocy s'exécute sous la forme d'un service Cloud Run v2 à instance unique. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements sécurisés.

- **Console :** Cloud Run → sélectionner le service pour les révisions, le trafic, les logs et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour le scaling, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud Filestore (NFS) — the `/config` volume {#b-cloud-filestore-nfs--the-config-volume}

 l'ensemble de l'état de Grocy — la base de données SQLite intégrée (`grocy.db`), `config.php`, les images et pièces jointes importées, ainsi que les sauvegardes — réside sous `/config`, monté sur une instance Cloud Filestore (NFS) plutôt que sur GCS FUSE. C'est la décision de stockage structurelle pour ce module (voir §4) ; perdre ou mal configurer ce point de montage entraîne la perte de toutes les données de Grocy.

- **Console :** Filestore → Instances.
- **CLI :**
  ```bash
  gcloud filestore instances list --project "$PROJECT" --zone "$REGION-a"
  gcloud filestore instances describe <instance-name> --project "$PROJECT" --zone "$REGION-a"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour le comportement de découverte automatique et de provisionnement de NFS.

### C. Cloud Storage {#c-cloud-storage}

Un bucket `storage` **Cloud Storage** dédié est provisionné automatiquement, mais il n'est **pas** utilisé par défaut pour héberger `/config` — ce montage passe par NFS à la place (voir §4). Il reste disponible pour tout stockage `gcs_volumes` personnalisé qu'un opérateur souhaiterait ajouter.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK.

### D. Réseau et ingress {#d-networking--ingress}

Le service est joignable via son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, de Cloud CDN et de Cloud Armor peut être superposé ; les paramètres d'ingress et le contrôle de l'egress VPC régissent la connectivité.

- **Console :** Cloud Run (URL du service) ; Network services → Load balancing.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

Les logs des conteneurs affluent vers Cloud Logging ; les métriques Cloud Run affluent vers Cloud Monitoring, avec des tests de disponibilité et des règles d'alerte optionnels.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Grocy {#3-grocy-application-behaviour}

- **Pas de configuration de base de données au premier déploiement.** Grocy n'a pas de base de données externe et aucun job `db-init` — l'application crée et migre son propre schéma SQLite intégré sous `/config` au premier démarrage.
- **La durabilité de `/config` dépend du montage NFS, et non d'une base de données gérée.** Étant donné que tout l'état de Grocy (base de données, configuration, imports, sauvegardes) réside dans des fichiers sur `/config`, la fiabilité du montage NFS *équivaut* à la fiabilité du déploiement. Vérifiez que le montage est sain avant de faire confiance aux données qui y sont écrites.
- **Mot de passe du premier administrateur.** Connectez-vous en tant que `admin` avec le mot de passe lu par `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`. La vérification s'exécute à chaque démarrage du conteneur. Seul le mot de passe public connu est remplacé ; un mot de passe que vous choisissez n'est jamais modifié. Si la vérification n'est pas claire, le démarrage s'interrompt avec une erreur. Grocy ne dispose d'aucune variable d'environnement pour le mot de passe ; le secret `ADMIN_PASSWORD` est lu lors de cette étape.
- **Chemin de santé.** Les sondes de démarrage et de vivacité effectuent toutes deux des requêtes HTTP `GET /`, ce qui renvoie la page de connexion de Grocy (`200`) sans authentification requise. Il ne s'agit pas d'un point de terminaison de santé dédié — Grocy n'en a aucun — mais cela indique de manière fiable que la pile nginx + php-fpm fonctionne.
- **La contrainte d'écriture unique est architecturale, pas un paramètre de dimensionnement.** Étant donné que la base de données SQLite de Grocy n'a pas d'équivalent MySQL/Postgres et ne prend pas en charge le clustering, `max_instance_count` doit rester à `1`. Aucune configuration ne permet d'activer en toute sécurité la mise à l'échelle horizontale pour ce module.
- **Vérifié en conditions réelles.** `https://grocycr31ffe08b-kj6qcu2rxa-uc.a.run.app` — 16 échantillons de curl sur environ 5 minutes par rapport à une révision stable unique (`grocycr31ffe08b-00003-h4w`), desservant systématiquement `<title>Login | Grocy</title>`, sans aucune entrée de journal avec signature de corruption (`OutOfOrderError` / `429` / `stale file` / `database is locked` / `disk I/O error` tous absents) après la correction NFS décrite au §4.

---

## 4. Pourquoi `/config` utilise NFS au lieu de GCS FUSE — La vraie histoire {#4-why-config-uses-nfs-instead-of-gcs-fuse--the-real-story}

Le câblage du stockage persistant de ce module n'est pas le choix par défaut habituel de ce catalogue, et il est utile de comprendre pourquoi avant de le modifier.

Grocy écrit sur `data/grocy.db-journal` à chaque transaction de base de données — confirmé en conditions réelles, environ toutes les 1 à 2 secondes sous une faible utilisation. La couche de traduction de stockage d'objet de GCS FUSE repose sur la cohérence éventuelle et des sémantiques au niveau de l'objet entier ; elle ne peut pas maintenir ce type de modèle de petites écritures à haute fréquence. `Grocy_CloudRun` montait à l'origine `/config` sur un compartiment (bucket) géré par GCS FUSE — le modèle habituel de ce catalogue pour la configuration d'application persistante —, ce qui a provoqué des boucles de plantage en production. Confirmé en conditions réelles sur 12 cycles de démarrage complets répartis sur plus de 20 minutes, les vérifications HTTP réelles n'ayant jamais renvoyé une seule page fonctionnelle :

- `BufferedWriteHandler.OutOfOrderError` répétés
- Réponses HTTP `429` de limitation du taux de requêtes (rate-limiting) provenant de GCS
- Erreurs de descripteur de fichier obsolète (stale-file-handle)
- Une boucle permanente de plantage et redémarrage

La solution : faire passer `/config` de GCS FUSE au support de volume **NFS** natif du socle — `enable_nfs = true`, `nfs_mount_path = "/config"` — avec le propre `enable_gcs_storage_volume` de `Grocy_Common` défini sur `false` pour éviter un double montage au même chemin. NFS met en œuvre de véritables sémantiques de fichiers POSIX (rename/fsync/verrous consultatifs) que la couche de traduction de GCS FUSE ne propose pas, et il prend en charge le modèle d'écriture de Grocy sans problème.

**Pourquoi il s'agit d'un bogue véritablement différent de l'autre incident de type SQLite sur stockage partagé du catalogue (UptimeKuma) :** Le problème d'UptimeKuma était l'incompatibilité du **verrouillage en mode WAL** avec NFS. Grocy n'active jamais le mode WAL — il n'y a aucun PRAGMA `journal_mode` nulle part dans son code source (vérifié par rapport à l'amont `DatabaseService.php`) ; il utilise le mode par défaut DELETE/journal de restauration de SQLite. Par conséquent, l'échec de Grocy sur GCS FUSE n'avait rien à voir avec le verrouillage — c'était purement un problème de *fréquence* d'écriture que les sémantiques de stockage d'objets de GCS FUSE ne peuvent pas absorber. En filigrane, la leçon générale s'élargit : **gcsfuse peut casser une base de données SQLite intégrée pour plusieurs raisons** — non seulement le verrouillage en mode WAL, mais aussi les modèles d'écriture à haute fréquence en général, indépendamment du mode de journalisation.

Un deuxième bogue sans rapport a été corrigé au passage lors du build de ce module : une surcharge `container_image_source = "prebuilt"` parasite dans `deploy.tfvars` contournait silencieusement la construction du Dockerfile personnalisé — la même catégorie de piège déjà documentée dans ce catalogue pour UptimeKuma.

**La variante GKE adopte une approche différente pour le même problème sous-jacent.** `Grocy_GKE` est échafaudé mais n'a **pas encore été déployé ni vérifié**. Sa correction planifiée est un **PVC de bloc** StatefulSet sur `/config` — un véritable stockage par blocs, et non un système de fichiers réseau —, ce qui correspond au modèle général de ce catalogue pour les variantes GKE des applications gourmandes en SQLite (par exemple CalibreWeb_GKE). Ce guide sera mis à jour une fois cette variante déployée et vérifiée.

---

## 5. Variables de configuration {#5-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Grocy sont répertoriés ; tous les autres paramètres d'entrée sont hérités de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `grocy` | Nom de base des ressources. Ne le modifiez pas après le premier déploiement. |
| `application_display_name` | `Grocy` | Nom explicite affiché dans la console. |
| `application_version` | `latest` | Tag d'image LinuxServer. `"latest"` résout vers le tag épinglé `v4.6.0-ls333` (l'argument de build `GROCY_VERSION`, et non le générique `APP_VERSION`). |

### Groupe 4 — Runtime et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` / `memory_limit` | `1000m` / `1Gi` | Grocy est léger ; la valeur par défaut pour la mémoire offre une marge pour les imports d'images et de pièces jointes. |
| `min_instance_count` | `1` | Maintient l'instance chaude — évite les démarrages à froid (cold starts). |
| `max_instance_count` | `1` | **Doit rester à `1`.** La base de données SQLite de Grocy fonctionne avec un seul écrivain et ne prend pas en charge le clustering. |
| `container_port` | `80` | Port HTTP par défaut de Grocy. |
| `container_protocol` | `http1` | Grocy sert du HTTP/1.1 en clair ; `h2c` n'est pas requis. |
| `execution_environment` | `gen2` | Requis pour le montage NFS. |
| `enable_cloudsql_volume` | `false` | Grocy n'utilise pas Cloud SQL — conservez `false`. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Fusionné avec les valeurs par défaut de `Grocy_Common` : `PUID=1000`, `PGID=1000`, `TZ=Etc/UTC`. |
| `secret_environment_variables` | `{}` | Aucun secret par défaut n'existe pour Grocy — cette correspondance est entièrement fournie par l'opérateur. |

### Groupe 11 — Stockage Cloud et système de fichiers {#group-11--cloud-storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | **Défini par défaut à `true` pour ce module** — requis pour que `/config` puisse supporter le modèle d'écriture SQLite de Grocy (voir le §4). Ne le désactivez pas, sauf si vous le remplacez par un montage tout aussi durable et compatible POSIX. |
| `nfs_mount_path` | `/config` | Grocy conserve tout son état (base de données, configuration, imports, sauvegardes) ici. Ne changez rien, sauf si le chemin des données de l'image amont change. |
| `create_cloud_storage` | `true` | Le compartiment `storage` est toujours créé (inutilisé pour `/config` par défaut ; disponible pour les `gcs_volumes` personnalisés). |

### Groupe 12 — Back-end de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixe — Grocy n'a aucune base de données SQL de quelque nature que ce soit. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Aucun job d'initialisation par défaut — Grocy initialise son propre schéma SQLite au premier démarrage. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/` , délai de 15 s, 10 essais | Page de connexion de Grocy — aucun point de terminaison de santé dédié n'existe. |
| `liveness_probe` | HTTP `/` , délai de 30 s, 3 essais | Même point de terminaison que la sonde de démarrage. |

Tous les autres paramètres d'entrée sont hérités de [App_CloudRun](App_CloudRun.md) avec un comportement standard.

---

## 6. Sorties {#6-outputs}

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `grocy_url` | URL de l'interface utilisateur de Grocy (port 80). Accessible uniquement au sein du VPC lorsque `ingress_settings = "internal"`. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | Détails du service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du répartiteur de charge HTTPS externe (lorsqu'il est activé). |
| `storage_buckets` | Compartiments Cloud Storage créés (le compartiment `storage`, inutilisé pour `/config` par défaut). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `initialization_jobs` | Noms des jobs d'initialisation créés (vides par défaut). |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de l'utilisateur admin. |

## 7. Pièges de configuration et valeurs par défaut judicieuses {#7-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan. La plupart des saisies hors limites ou contradictoires sont interceptées avant la création de toute ressource.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_nfs` | `true` | Critique | Le désactiver sans montage POSIX équivalent et durable fait repasser `/config` sur GCS FUSE (ou un chemin éphémère dans le conteneur), ce qui reproduit la boucle de redémarrage sur plantage confirmée (`BufferedWriteHandler.OutOfOrderError`, `429`s, erreurs de descripteur de fichier obsolète) — ou entraîne la perte silencieuse de tout l'état à chaque redémarrage. |
| `nfs_mount_path` | `/config` | Critique | Grocy intègre en dur son chemin de données vers `/config`. Modifier le chemin de montage sans modification d'image correspondante fait perdre l'accès à la base de données, à la configuration et aux fichiers téléchargés. |
| `max_instance_count` | `1` | Critique | La base de données SQLite de Grocy fonctionne avec un seul auteur (single-writer) sans prise en charge du clustering. Toute valeur supérieure à `1` risque de corrompre la base de données par des écritures simultanées. |
| `container_image_source` | `custom` (valeur par défaut du module) | Élevé | Une surcharge isolée de `"prebuilt"` contourne silencieusement le build du Dockerfile personnalisé (déjà rencontré une fois lors du build de ce module, et documenté pour UptimeKuma) — Cloud Run pointe alors vers un chemin Artifact Registry non construit. |
| `database_type` | `NONE` | Moyen | Grocy l'ignore totalement (aucun code ne le lit), mais configurer autre chose provisionne une instance Cloud SQL facturée et non utilisée. |
| Mot de passe administrateur | Généré (`admin_password_secret`) | Moyen | Une sauvegarde restaurée à partir d'un site plus ancien peut réintroduire le mot de passe publiquement connu ; le démarrage suivant du conteneur le remplace. |
| `min_instance_count` | `1` | Faible | Définir `0` permet de réaliser des économies mais réintroduit des démarrages à froid sur la pile nginx + php-fpm de Grocy. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, trafic entrant (ingress) et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à Grocy est décrite dans **[Grocy_Common](Grocy_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Grocy sur Cloud Run](../labs/Grocy_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Grocy sur GKE Autopilot](Grocy_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Grocy Common — Configuration applicative partagée](Grocy_Common.md) — la configuration partagée par les deux cibles de déploiement.
