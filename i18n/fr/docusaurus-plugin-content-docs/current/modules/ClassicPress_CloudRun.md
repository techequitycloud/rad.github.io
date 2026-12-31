---
title: "ClassicPress sur Google Cloud Run"
description: "Référence de configuration pour déployer ClassicPress sur Google Cloud Run avec le module RAD : variables, architecture, réseau et exploitation."
---

<!-- translated-from: docs/modules/ClassicPress_CloudRun.md @ 3ab7d334 sha256:7dfb01adc68a -->

# ClassicPress sur Google Cloud Run {#classicpress-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/ClassicPress_CloudRun.png" alt="ClassicPress sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

ClassicPress est un CMS gratuit, open source et axé sur les entreprises — un fork léger de WordPress 4.9.x qui préserve l'expérience d'édition classique (d'avant Gutenberg), avec des plugins, des thèmes, une médiathèque et une API REST. Ce module déploie ClassicPress sur **Cloud Run v2** par-dessus le socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par ClassicPress et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant et équilibrage de charge (load balancing), mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte ClassicPress sur RAD et comment cela se compare {#what-classicpress-costs-on-rad-and-how-that-compares}

**ClassicPress sur le module Cloud Run de RAD coûte environ 83,61 $ US par mois dans un projet Google Cloud qui vous appartient, plus des frais de module uniques de 75 crédits (7,50 $ US).** ClassicPress est un fork léger de WordPress d'avant Gutenberg destiné aux sites d'entreprise. GKE Autopilot convient à ClassicPress s'il doit rester en ligne, s'étendre sur plusieurs pods ou s'exécuter aux côtés d'autres charges de travail Kubernetes ; pour un coût minimal, ce module Cloud Run est généralement le bon choix — consultez le [guide GKE](ClassicPress_GKE.md) si vous avez besoin de l'autre option.

Si ClassicPress n'est nécessaire qu'occasionnellement — une démo, un essai, une charge de travail saisonnière ou d'étude —, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui réduit ces 83,61 $ US à quelques dollars par mois. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 75 crédits (7,50 $ US au prix des recharges) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civil UTC) gratuites puis 2 crédits chacune, et rien en cas de suppression ou de build échoué (jusqu'à 10 builds échoués par jour UTC). Les sessions de lab et les projets clients font exception : la durée des builds continue d'y être facturée à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **83,61 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé en crédits à l'heure ; RAD publie **67 crédits par jour**, soit environ 2 010 par mois (environ 201 $ US au prix des recharges) |
| Propriété | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez l'accès à la console et un solde minimum acheté est maintenu en réserve |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ US lors d'une recharge ponctuelle, moins avec un abonnement. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de seconde base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1 vCPU / 2 Go (scaleToZero) | 13,16 $ US |
| Cloud SQL for MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (add-ons, sauvegardes) | 1 $ US |
| **Total** | **environ 83,61 $ US** |

### Comment cela se compare {#how-it-compares}

- Gérez-le vous-même : un VPS exécutant PHP, MySQL et ClassicPress par vos soins coûte moins cher en argent direct : une machine Hetzner CPX22 ou DigitalOcean 2 vCPU / 4 Go coûte environ 24 $ par mois, ou une instance GCP `e2-standard-2` environ 49 $ par mois — sans compter votre propre temps pour les sauvegardes, les correctifs de sécurité et les mises à niveau, que Cloud SQL géré par RAD, Secret Manager et la surveillance prennent en charge pour vous.
- RAD ne prétend jamais être moins cher que de l'infrastructure brute en termes financiers — ce n'est généralement pas le cas. La différence réside dans ce que RAD gère pour vous : les correctifs, les sauvegardes, les secrets et la surveillance, ainsi que la possibilité de mettre ClassicPress en pause gratuitement au lieu de payer pour de la capacité inactive (voir ci-dessous).
- La majeure partie du coût d'exécution ci-dessus provient de la base de données MySQL gérée (et, lorsqu'il est utilisé, du serveur de fichiers partagé) — la partie qu'une comparaison avec un VPS nu oblige à exécuter et à sauvegarder manuellement.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si ClassicPress s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer tout le projet et le restaurer dans les 30 jours pour un coût quasi nul.** Cette approche convient bien mieux à un ClassicPress dont vous n'avez besoin qu'occasionnellement qu'une exécution continue.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, on ne peut pas compter sur la restauration comme moyen fiable de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est généré pendant cette attente. Contrairement à la suppression d'un module individuel, cela ne détruit pas Cloud SQL, la VM ou les ressources Cloud Run une par une — tout le projet et tout ce qu'il contient s'arrêtent simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à lancer **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes : il s'agit d'une vérification et non d'un rebuild, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, et non les 201 $ US par mois nécessaires pour le maintenir en marche.** Déployez ClassicPress, utilisez-le, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et le nombre d'heures où il a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet personnel où RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : le solde de vos crédits achetés doit toujours respecter le plancher du palier (100 crédits pour le palier bac à sable [sandbox] utilisé par la plupart des études et démos conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : le bucket de sauvegarde ne survit pas.** Les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé ClassicPress et que vous souhaitez conserver ce travail, copiez une sauvegarde en dehors (vers Google Drive ou un bucket externe au projet) avant de supprimer. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Cloud Run passe déjà à zéro entre les requêtes. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 75 crédits (7,50 $) dans votre propre projet. La suppression ne fait faire des économies que si ClassicPress devait par ailleurs rester inutilisé pendant environ 3 jours ou plus, que ce soit dans votre propre projet ou dans un projet géré par RAD.
- **La majeure partie du coût de fonctionnement provient généralement de la base de données et du serveur de fichiers partagés ou de cache.** Ils ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, de sorte que supprimer ClassicPress alors qu'un autre élément partage le projet n'économise que la partie calcul de cette application spécifique.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du déploiement et sont supprimées avec lui ; par conséquent, copiez la dernière sauvegarde vers l'extérieur avant la suppression si vous souhaitez la conserver.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur lance une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie pour le sien. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation s'interrompt et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix catalogués Google Cloud issus de l'API Cloud Billing Catalog ; tarifs propres à RAD et estimations de crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'elle indique concernant les objets Cloud Storage sans suppression différée. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

ClassicPress s'exécute sous la forme d'un conteneur PHP/Apache unique construit à partir d'une image personnalisée légère
`FROM classicpress/classicpress`. Le déploiement relie un ensemble ciblé de
services Google Cloud :

| Capacité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Service PHP/Apache sur le port 80, 1 vCPU / 2 Go par défaut ; le passage à zéro (`min_instance_count = 0`) est le comportement par défaut |
| Base de données | Cloud SQL pour MySQL 8.0 | Fixe — `ClassicPress_Common` intègre en dur `database_type = "MYSQL_8_0"` |
| Persistance des fichiers | Cloud Filestore (NFS), optionnel | Monté sur `/var/www/html/wp-content` par défaut (`enable_nfs = true`) — voir la [Section 3](#3-classicpress-application-behaviour) pour savoir comment cela permet la persistance des uploads, plugins et thèmes |
| Stockage d'objets | Cloud Storage | Un bucket `data` (provenant du propre paramètre `storage_buckets` de la variante) et un bucket `classicpress-uploads` (provenant de `ClassicPress_Common`) sont tous deux provisionnés automatiquement ; aucun des deux n'est monté dans le conteneur par défaut |
| Secrets | Secret Manager | `CLASSICPRESS_SALT_SEED` généré automatiquement (dérive les 8 clés d'authentification/sels de type WordPress) ; mot de passe de la base de données |
| Trafic entrant (Ingress) | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **MySQL 8.0 est obligatoire et intégré en dur.** Le paramètre `config` de `ClassicPress_Common` définit
  directement `database_type = "MYSQL_8_0"` ; la propre variable `database_type`
  de la variante est largement décorative — la modifier perturbe le job `db-init` et le point d'entrée
  spécifiques à MySQL. Conservez la valeur par défaut.
- **Build personnalisé, non préconstruit.** `container_image_source` utilise par défaut `"custom"` —
  Cloud Build produit une image légère `FROM classicpress/classicpress` qui greffe un
  adaptateur (shim) de point d'entrée faisant le lien entre les variables `DB_*` injectées par le socle et le code `CLASSICPRESS_DB_*`
  de ClassicPress, tout en dérivant des sels d'authentification stables. L'image en amont d'origine n'est
  jamais déployée directement.
- **Cloud SQL est atteint via TCP en IP privée par défaut**, et non via un socket Unix.
  `enable_cloudsql_volume` utilise par défaut `false` (la variante force explicitement cette
  valeur dans la configuration de l'application, remplaçant tout ce que `ClassicPress_Common`
  pourrait définir par ailleurs) ; le point d'entrée construit `CLASSICPRESS_DB_HOST` à partir de `DB_IP:DB_PORT`.
  MySQL sur la plage privée Cloud SQL ne nécessite pas de SSL. Définissez `enable_cloudsql_volume =
  true` pour utiliser le socket Auth Proxy à la place.
- **L'installation *core* (cœur) de ClassicPress réside sur le système de fichiers éphémère du conteneur, mais les uploads/plugins/thèmes persistent via NFS.** Cloud Run ne dispose pas d'équivalent de volume persistant de bloc par instance tel que le PVC StatefulSet de GKE, de sorte que le point d'entrée en amont recopie l'application de base ClassicPress dans
  `/var/www/html` lors du premier démarrage de *chaque* instance de conteneur — ce qui est attendu, puisque ces fichiers de base sont fournis avec l'image et ne nécessitent aucune persistance. `enable_nfs = true`
  monte Filestore sur `/var/www/html/wp-content` par défaut, et la logique de copie du point d'entrée en amont ignore explicitement un répertoire `wp-content` existant plutôt
  que de l'écraser, de sorte que les médias téléversés, les plugins installés et les thèmes sous
  `wp-content` persistent bel et bien au fil des démarrages à froid, des redéploiements et des remplacements
  d'instances — c'est ainsi que la persistance est réellement obtenue, et non d'une lacune.
- **`CLASSICPRESS_SALT_SEED` est généré automatiquement** et stocké dans Secret
  Manager ; le point d'entrée en dérive de manière déterministe les 8 valeurs de `AUTH_KEY`/`SALT` de type WordPress,
  de sorte que les cookies et les sessions survivent aux redémarrages et concordent sur
  toutes les instances démarrées à froid sans persister d'état `wp-config.php`.
- **Pas d'installation automatique — la première connexion est manuelle.** `ClassicPress_Common` ne génère aucun
  secret de mot de passe administrateur et ne définit aucun indicateur d'installation automatique. Un mot de passe de configuration (voir *Configurer un nouveau site*)
  protège la page de configuration. ClassicPress crée son
  schéma et son compte administrateur via sa propre interface web d'installation lors du premier lancement, une fois que `db-init`
  a provisionné la base de données vide.
- **Deux buckets GCS sont créés mais non utilisés par défaut.** La propre valeur par défaut `storage_buckets` de la variante
  (`data`) et le préréglage `ClassicPress_Common`
  (`classicpress-uploads`) sont tous deux créés (avec des suffixes de nom différents pour éviter les
  conflits) — aucun des deux n'est connecté en tant que point de montage `gcs_volumes` à moins que vous n'en ajoutiez un.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont
indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service ClassicPress {#a-cloud-run--the-classicpress-service}

ClassicPress s'exécute en tant que service Cloud Run v2 qui s'adapte automatiquement en fonction de la charge des requêtes entre
les nombres d'instances minimal et maximal. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des lancements en toute sécurité.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux (logs) et
  les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour le dimensionnement, la concurrence, l'environnement
d'exécution et la répartition du trafic.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

ClassicPress stocke toutes les données de l'application (articles, pages, utilisateurs, options, paramètres de plugins/thèmes)
dans une instance Cloud SQL pour MySQL 8.0 gérée. Par défaut, le service
se connecte via **TCP en IP privée** (`enable_cloudsql_volume = false`) ; Cloud SQL MySQL
accepte le TCP non chiffré sur la plage privée, de sorte qu'aucune configuration SSL n'est requise. Lors du
premier déploiement, un job d'initialisation (`db-init`) crée la base de données de l'application ainsi que l'utilisateur et vérifie que ce dernier peut s'y connecter.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les
[Sorties](#5-outputs). Voir [App_CloudRun](App_CloudRun.md) pour le
modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage {#c-cloud-storage}

Deux buckets Cloud Storage sont provisionnés par défaut : un bucket `data` (déclaré par le propre paramètre par défaut `storage_buckets` de cette variante) et un bucket `classicpress-uploads` (déclaré par `ClassicPress_Common`). Aucun des deux n'est monté dans le conteneur par défaut ; la persistance des médias, plugins et thèmes est plutôt assurée par le montage NFS sur `/var/www/html/wp-content` (voir la [section D](#d-cloud-filestore-nfs)). Un montage `gcs_volumes` ne constitue une alternative que si vous préférez un stockage basé sur GCS plutôt que sur Filestore.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<bucket-name>/        # bucket names are in the Outputs
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK.

### D. Cloud Filestore (NFS) {#d-cloud-filestore-nfs}

`enable_nfs = true` est activé par défaut, montant une instance Filestore partagée sur `/var/www/html/wp-content`. ClassicPress (un fork de WordPress) lit et écrit les médias téléversés, les plugins installés et les thèmes sous `wp-content`. La logique de copie du premier démarrage du point d'entrée amont ignore explicitement un répertoire `wp-content` existant. Ce montage constitue donc le chemin validé pour garantir la persistance lors des redémarrages, des redéploiements et des démarrages à froid (cold starts). `enable_nfs = true` permet également à `redis_host = ""` de se replier sur l'IP Redis co-hébergée du serveur NFS (voir le Groupe 21).

- **Console :** Filestore → Instances.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la découverte NFS et les mécanismes de montage.

### E. Secret Manager {#e-secret-manager}

Un secret spécifique à ClassicPress est généré automatiquement et stocké dans Secret Manager : `CLASSICPRESS_SALT_SEED`, une clé aléatoire de 64 caractères à partir de laquelle le point d'entrée dérive les 8 valeurs de type WordPress `AUTH_KEY`/`SECURE_AUTH_KEY`/`LOGGED_IN_KEY`/`NONCE_KEY` ainsi que leurs valeurs correspondantes `SALT` (SHA-256 de la clé suivi d'un suffixe fixe par clé). Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~classicpress"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Réseau et ingress {#f-networking--ingress}

Le service est accessible par défaut via son URL `run.app` (`ingress_settings =
"all"`). Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, de Cloud CDN et de Cloud Armor peut être ajouté en amont. Les paramètres d'ingress (trafic entrant) et de contrôle d'egress (trafic sortant) du VPC gèrent la connectivité.

- **Console :** Cloud Run (URL du service) ; Network services (Services réseau) → Load balancing (Équilibrage de charge).
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les logs des conteneurs sont acheminés vers Cloud Logging. Les métriques de Cloud Run et Cloud SQL sont transmises à Cloud Monitoring, avec des tests de disponibilité (uptime checks) et des politiques d'alerte facultatifs.

- **Console :** Logging → Logs Explorer (Explorateur de logs) ; Monitoring → Dashboards (Tableaux de bord) / Alerting (Alertes).
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application ClassicPress {#3-classicpress-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation (`db-init`, `mysql:8.0-debian`) attend que la connectivité soit établie (socket Unix si `enable_cloudsql_volume = true`, sinon TCP via `DB_IP`), crée de manière idempotente la base de données de l'application et l'utilisateur avec `CREATE USER IF NOT EXISTS` / `GRANT ALL PRIVILEGES`, vérifie que l'utilisateur de l'application peut se connecter, puis arrête proprement le sidecar Cloud SQL Auth Proxy si celui-ci a été démarré. Le job peut être relancé en toute sécurité (`execute_on_apply = true`, `max_retries = 3`).
- **Pas de job de migration séparé — installation manuelle au premier lancement.** Il n'existe pas d'indicateur d'installation automatique pour ClassicPress. Une fois que `db-init` a provisionné la base de données vide, ClassicPress crée son propre schéma et son compte administrateur via l'installateur Web du premier lancement (`/wp-admin/install.php` dans l'image amont). Visitez l'URL du service après le premier déploiement et terminez l'installation pour définir le nom d'utilisateur, le mot de passe et l'e-mail de l'administrateur. Aucun secret de mot de passe administrateur n'est généré.
- **Remplacement (alias) des variables d'environnement de la base de données en TCP.** Le socle injecte `DB_IP` (l'IP privée de Cloud SQL sur Cloud Run), `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` ; ClassicPress lit `CLASSICPRESS_DB_*`. Le composant greffé `entrypoint.sh` construit `CLASSICPRESS_DB_HOST` sous la forme `<DB_IP>:<DB_PORT>` (ou la forme `localhost:<socket>` si un répertoire de socket Cloud SQL est trouvé sous `enable_cloudsql_volume = true`) et crée des alias pour le reste, avant de passer le relais au point d'entrée amont `docker-entrypoint.sh`.
- **Les clés d'authentification et les sels (salts) sont dérivés, et non stockés individuellement.** `CLASSICPRESS_SALT_SEED` est le seul secret généré. Le point d'entrée calcule les 8 valeurs `CLASSICPRESS_AUTH_KEY` / `..._SALT` sous la forme `sha256(seed-<key-name>)`, de sorte que chaque redémarrage et chaque instance démarrée à froid utilisent les mêmes valeurs sans persister d'état `wp-config.php`. Les sessions et les cookies de connexion restent valides malgré le renouvellement des instances (instance churn), et ce, même si le système de fichiers ne l'est pas.
- **Les fichiers *core* (de base) de l'installation résident sur le système de fichiers éphémère du conteneur ; `wp-content` assure la persistance via NFS.** L'image amont `docker-entrypoint.sh` écrit `wp-config.php` et copie l'application ClassicPress dans `/var/www/html` lors du premier démarrage de chaque instance de conteneur. Avec `enable_nfs = true` (valeur par défaut), Filestore est monté directement sur `/var/www/html/wp-content`, et la logique de copie ignore explicitement un répertoire `wp-content` existant au lieu de l'écraser. Ainsi, les médias téléversés, les plugins et les thèmes installés via wp-admin persistent chaque fois que l'instance est recyclée (redéploiement, passage à zéro des instances, remplacement d'instance). Seuls les fichiers de base situés en dehors de `wp-content` sont recopiés à chaque fois, ce qui est attendu puisqu'ils sont fournis avec l'image.
- **Le chemin de montage NFS est le mécanisme de persistance validé.** `enable_nfs = true` monte Filestore sur `/var/www/html/wp-content` par défaut. ClassicPress (un fork de WordPress) lit et écrit les médias téléversés, les plugins et les thèmes sous `wp-content` par rapport à sa racine Web. La logique de contournement de copie du point d'entrée amont pour un répertoire `wp-content` existant est précisément ce qui rend le montage NFS à cet endroit sûr et efficace. C'est ainsi que la persistance est réellement obtenue, et non par un stockage de rechange ou inutilisé.
- `php_memory_limit`, `upload_max_filesize` et `post_max_size` définissent les limites de PHP dans le conteneur. La formule refuse une valeur d'`upload_max_filesize` supérieure à `post_max_size`. Sur Cloud Run, Google refuse toute requête dépassant 32 MiB, quelles que soient ces valeurs.
- **Redis est optionnel et désactivé par défaut.** Lorsque `enable_redis = true` est activé, laisser `redis_host` vide permet au socle de se replier sur l'IP Redis du serveur NFS co-hébergé (nécessite `enable_nfs = true`). Définir explicitement `redis_host` pointe ClassicPress vers une instance Redis/Memorystore externe à la place.
- **Chemins de santé.** La sonde de démarrage (startup probe) est de type **TCP** sur le port 80 (avec un délai généreux `failure_threshold = 20`, laissant le temps au point d'entrée de l'image amont de peupler le répertoire vide `/var/www/html` lors du premier démarrage d'une nouvelle instance). La sonde de vivacité (liveness probe) est de type **HTTP** `GET /` avec un délai initial de 300 secondes ; un code 200 (site installé) ou une redirection 302 vers l'installateur (installation fraîche) sont tous deux considérés comme valides.
- **Inspection de l'exécution du job et de la configuration en cours :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### After a restore into a new site: pictures and links in old posts {#after-a-restore-into-a-new-site-pictures-and-links-in-old-posts}

Sans domaine personnel, un nouveau site possède une nouvelle adresse. Le site restauré lui-même l'utilise, mais ClassicPress stocke des adresses complètes à l'intérieur des publications. Par conséquent, les images et les liens des articles écrits avant la restauration pointent toujours vers l'**ancien** site. Tout s'affiche correctement tant que l'ancien site fonctionne. Le jour où il est supprimé, ces images disparaissent, bien que les fichiers soient également présents sur le nouveau site. Si vous possédez votre propre domaine configuré sur le nouveau site, aucune action n'est requise.

Avant de supprimer l'ancien site :

1. Effectuez une sauvegarde du nouveau site.
2. Dans ses pages d'administration, ajoutez le plugin **Better Search Replace** et activez-le.
3. Ouvrez **Tools (Outils) → Better Search Replace**. Recherchez l'ancienne adresse, par exemple `https://OLD-ADDRESS`, et remplacez-la par la nouvelle, toutes deux sans barre oblique (slash) à la fin. Sélectionnez toutes les tables.
4. Exécutez l'opération une première fois en cochant **Run as dry run** (Mode simulation) et vérifiez le nombre d'occurrences trouvées, puis exécutez-la sans cette option.
5. Ouvrez quelques anciens articles et vérifiez d'où proviennent leurs images.

Ne remplacez pas l'adresse avec du SQL brut : ClassicPress conserve certains paramètres sous forme de listes qui contiennent la longueur de chaque texte, et une telle liste est corrompue lorsque la longueur change. Le plugin les réécrit correctement.

### Configurer un nouveau site : le mot de passe de configuration {#setting-up-a-new-site-the-setup-password}

ClassicPress n'a pas d'administrateur tant que quelqu'un n'a pas terminé sa page de configuration, et quiconque le fait devient propriétaire du site. Ce module demande donc d'abord un **mot de passe de configuration** (setup password). Vous en avez besoin une seule l'fois :

1. Lisez le secret nommé par la sortie `setup_password_secret` (il se termine par `-setup-password`), par exemple dans la console Google Cloud sous **Secret Manager**.
2. Ouvrez `/wp-admin/install.php` sur votre site, saisissez le mot de passe de configuration et choisissez votre propre nom d'administrateur et mot de passe.

Les sites déjà configurés n'ont besoin de rien et ne remarquent rien. La page demande également le mot de passe si la base de données est vide un instant, par exemple lors d'un retour arrière. Cette protection fait partie de l'image que ce module build ; une image personnelle ne l'a pas.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement (par leur tag `{{UIMeta group=N}}`, et non par les commentaires de section du fichier `.tf`, qui sont parfois désynchronisés des tags). Seuls les paramètres spécifiques ou notables pour ClassicPress sont répertoriés ; tous les autres paramètres sont hérités de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails disposant d'un accès au projet et recevant les alertes de surveillance. |
| `resource_labels` | `{}` | Libellés appliqués à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `classicpress` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `ClassicPress` | Nom lisible affiché dans la console. |
| `description` | `ClassicPress wiki on Cloud Run` | Description du service. |
| `application_version` | `latest` | Associe au tag d'image `classicpress/classicpress` via l'argument de build `CLASSICPRESS_VERSION` spécifique à l'application (`latest` se résout en `php8.3-apache` ; l'argument de build générique `APP_VERSION` injecté par le module socle écraserait sinon silencieusement un argument portant le même nom). |
| `php_memory_limit` | `512M` | Mémoire maximale qu'une requête de page ClassicPress peut utiliser. Doit être inférieure à la mémoire du conteneur (memory_limit). (par ex. '256M', '512M', '1G') |
| `upload_max_filesize` / `post_max_size` | `64M` / `64M` | Fichier unique le plus volumineux et requête de téléchargement la plus volumineuse ; le premier ne doit pas dépasser le second. Sur Cloud Run, 32 Mio maximum par requête. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | Build l'image légère `FROM classicpress/classicpress` avec le shim de point d'entrée greffé — requis, l'image standard ne peut pas créer d'alias pour `DB_*` d'elle-même. |
| `cpu_limit` | `1000m` | CPU par instance ; ClassicPress avec MySQL nécessite au moins 1 vCPU. |
| `memory_limit` | `2Gi` | Mémoire par instance ; minimum ~512 Mo pour PHP/Apache. |
| `min_instance_count` | `0` | `0` active le passage à zéro (scale-to-zero) — mais consultez la mise en garde concernant le système de fichiers éphémère à la section 3 avant de l'utiliser en production. |
| `max_instance_count` | `1` | Conserver à `1` — le système de fichiers du conteneur est propre à chaque instance et n'est pas partagé. |
| `container_port` | `80` | ClassicPress s'exécute sur Apache, port 80. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Durée maximale des requêtes (0 à 3600 secondes). |
| `enable_cloudsql_volume` | `false` | La valeur par défaut est TCP en IP privée ; définissez `true` pour utiliser à la place le socket Unix Cloud SQL Auth Proxy. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image buildée dans Artifact Registry. |
| `traffic_split` | `[]` | Diviser le trafic entre les révisions pour les déploiements progressifs. |
| `max_revisions_to_retain` | `7` | Déclaré par parité de convention ; non référencé par le déploiement de ce module. |

### Groupe 5 — Accès et contrôle des entrées {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Ingress public pour le front-end du CMS et l'interface d'administration. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via le VPC. |
| `enable_iap` | `false` | Exiger une connexion Google pour l'ensemble du service (y compris le site public). |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Personnes autorisées à accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires, fusionnés avec les valeurs par défaut de `ClassicPress_Common` (`DB_PORT`, `CLASSICPRESS_TABLE_PREFIX=cp_`, `CLASSICPRESS_DB_CHARSET=utf8mb4`). |
| `secret_environment_variables` | `{}` | Correspondance variable d'env → nom du secret Secret Manager. `CLASSICPRESS_SALT_SEED` est injecté automatiquement et n'a pas besoin d'être défini ici. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence des notifications de rotation Secret Manager. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; à augmenter pour la production ou la conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restaure un dump MySQL depuis GCS ou Google Drive lors du déploiement. **Restaure uniquement dans une base de données vide**, effectuez donc la restauration sur un nouveau site. Sur un site contenant déjà des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les logs du job indique l'autorisation ponctuelle qui permet de remplacer les données intentionnellement. |

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard Cloud Build / Cloud Deploy d'App_CloudRun — voir [App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`, `github_repository_url`, `github_token`, `enable_cloud_deploy`, `enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — Scripts SQL personnalisés {#group-9--custom-sql-scripts}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_sql_scripts` / `custom_sql_scripts_bucket` / `custom_sql_scripts_path` / `custom_sql_scripts_use_root` | off | Exécuter du SQL à partir d'un bucket GCS après le provisionnement. |

### Groupe 10 — Équilibreur de charge, CDN et conservation des images {#group-10--load-balancer-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner un LB HTTPS global + WAF Cloud Armor. |
| `admin_ip_ranges` | `[]` | Plages CIDR exemptées des règles du WAF. |
| `application_domains` | `[]` | Noms de domaines personnalisés pour le LB HTTPS. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend du LB HTTPS. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | Politique de nettoyage d'Artifact Registry pour l'image buildée. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer les buckets GCS définis dans `storage_buckets`. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Bucket GCS supplémentaire au-delà du propre bucket `classicpress-uploads` de `ClassicPress_Common` (les deux sont créés ; aucun n'est monté par défaut). |
| `enable_nfs` | `true` | Activé par défaut, monté sur `/var/www/html/wp-content` — c'est ainsi que la persistance des uploads, plugins et thèmes est assurée (voir la section 3). |
| `nfs_mount_path` | `/var/www/html/wp-content` | Chemin de montage à l'intérieur du conteneur. La logique de copie du point d'entrée amont ignore un répertoire `wp-content` existant, le montage ici est donc sans danger. |
| `gcs_volumes` | `[]` | Montages de volumes GCS Fuse (nécessite gen2) ; ajoutez une entrée montée sur `/var/www/html/wp-content/uploads` pour une réelle persistance des médias. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Par défaut | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | Figé en dur par `ClassicPress_Common` ; modifier la variable ne change pas le moteur de base de données déployé. |
| `db_name` | `classicpress` | Nom de la base de données MySQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `classicpress` | Utilisateur de la base de données de l'application. Mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off | Rotation du mot de passe de la base de données. |
| `db_host_env_var_name` / `db_user_env_var_name` / `db_name_env_var_name` / `db_port_env_var_name` / `service_url_env_var_name` | `""` | Déclaré uniquement pour la mise en miroir des conventions — `main.tf` intègre des alias vides en dur pour cette variante, donc définir ces valeurs n'a aucun effet ; le propre point d'entrée de ClassicPress gère l'aliasing `CLASSICPRESS_DB_*`. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré de `ClassicPress_Common`. |
| `cron_jobs` | `[]` | Aucune tâche récurrente planifiée par la plateforme par défaut. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Par défaut | Description |
|---|---|---|
| `startup_probe` | TCP port 80, premier check at once, puis toutes les secondes, 330 tentatives | Seuil généreux pour le peuplement initial de `/var/www/html` au premier démarrage. |
| `liveness_probe` | HTTP `/`, délai initial de 300 s | Un code 200 ou une redirection 302 vers l'installateur comptent tous deux comme un état sain. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Test de disponibilité Cloud Monitoring ; désactivé par défaut. |
| `alert_policies` | `[]` | Politiques d'alerte sur les métriques. |

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Active le backend de cache d'objets de style WordPress de ClassicPress. |
| `redis_host` | `""` | Laisser vide pour utiliser l'injection `REDIS_HOST` propre au socle (l'IP Redis de la VM NFS si `enable_nfs = true`) ; à définir explicitement pour une instance Redis/Memorystore externe. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis optionnel (sensible). |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | CIDR des niveaux d'accès / mode simulation (dry-run). |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Renvoyés en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région d'exécution du service. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du balanceur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `setup_password_secret` | Secret contenant le mot de passe d'installation, nécessaire une seule fois pour configurer un nouveau site. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés (`data` et `classicpress-uploads`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | État de la surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs d'installation. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État du VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | État de la journalisation d'audit et de CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan (plan-time) — un réplica de lecture sans son maître, IAP sans identités autorisées, un runtime `gen1` avec des montages NFS/GCS, ou un `redis_port`/`backup_retention_days` hors limites. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée. ClassicPress exécute également sa propre précondition (`validations.tf`) pour `upload_max_filesize ≤ post_max_size`.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| Persistance des médias/plugins sur `/var/www/html/wp-content` | Conserver `enable_nfs = true` (par défaut) | Faible | Avec `enable_nfs = true`, Filestore est monté sur `/var/www/html/wp-content` et la logique de copie du point d'entrée amont l'ignore au démarrage, de sorte que les médias importés et les plugins/thèmes installés via wp-admin survivent aux démarrages à froid (cold starts). Désactiver `enable_nfs` supprime cette persistance — chaque instance démarrée à froid repartirait alors d'un dossier `wp-content` vide. |
| `CLASSICPRESS_SALT_SEED` (généré automatiquement) | Ne jamais faire de rotation après le premier démarrage | Critique | Le faire pivoter invalide tous les cookies signés et les sessions connectées sur l'ensemble des instances. |
| `database_type` | Laisser la valeur par défaut (`MYSQL_8_0`) | Critique | Le job et le point d'entrée `db-init` de `ClassicPress_Common` sont spécifiques à MySQL ; la valeur est figée en dur indépendamment de la variable, mais compter sur la variable pour sélectionner un moteur est une impasse. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | Activer cette option sans `backup_file` valide fait échouer le job d'importation. **Restauration uniquement dans une base de données vide**, donc à effectuer sur un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les logs du job nomme l'autorisation ponctuelle qui remplace intentionnellement les données. |
| `max_instance_count` | `1` | Moyen | `wp-content` (uploads/plugins/themes) est partagé via le montage NFS, mais les fichiers du cœur de ClassicPress situés en dehors de celui-ci sont copiés indépendamment par instance ; un passage à une échelle supérieure à 1 n'a pas été validé pour la sécurité des écritures concourantes sur `wp-content`. |
| Configuration initiale de l'admin | Compléter `/wp-admin/install.php` avec le mot de passe d'installation | Moyen | Jusqu'à cette étape, le site n'a pas d'administrateur. La page demande le mot de passe d'installation pour empêcher des tiers de finaliser la configuration. |
| `enable_nfs` | `true` | Moyen | Provisionne et facture une instance Filestore montée sur `/var/www/html/wp-content` — le mécanisme confirmé pour la persistance des uploads, plugins et thèmes (voir la section 3). La désactivation supprime cette persistance. |
| `php_memory_limit` / `upload_max_filesize` / `post_max_size` | Au moins la taille de votre fichier le plus volumineux | Faible | Un fichier plus grand sera refusé. Sur Cloud Run, 32 MiB maximum par requête. |
| `memory_limit` | `2Gi` | Moyen | En dessous d'environ 512 Mio, le conteneur PHP/Apache risque une erreur OOM en cas de charge ou avec des plugins plus lourds. |
| `min_instance_count` | `1` pour la production | Moyen | Le passage à zéro (scale-to-zero, `0`) ajoute une latence de démarrage à froid pendant que les fichiers du cœur sont recopiés dans `/var/www/html` ; les uploads/plugins/thèmes sous `wp-content` ne sont pas affectés puisqu'ils persistent via NFS. |
| `enable_cloud_armor` | Activer pour la production | Moyen | L'interface d'administration et le site public sont accessibles sans protection WAF par défaut. |
| `backup_retention_days` | `7` (à augmenter pour la prod) | Moyen | Trop court pour une conservation conforme (rétention de conformité). |

---

Pour tout ce qui concerne le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle et concurrence, trafic entrant (ingress) et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à ClassicPress partagée avec la variante GKE se trouve dans le module `ClassicPress_Common` (il n'existe pas encore de guide `ClassicPress_Common.md` autonome dans cet ensemble de documentation) ; voir aussi [ClassicPress_GKE](ClassicPress_GKE.md) pour découvrir le comportement de la même application sur un StatefulSet avec un PVC bloc par pod.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : ClassicPress sur Cloud Run](../labs/ClassicPress_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [ClassicPress sur GKE Autopilot](ClassicPress_GKE.md) — la même application sur Kubernetes, pour les cas où vous avez besoin de l'autre cible de déploiement.
- [ClassicPress Common — Configuration d'application partagée](ClassicPress_Common.md) — la configuration partagée par les deux cibles de déploiement.
