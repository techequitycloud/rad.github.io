---
title: "FreeScout sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de FreeScout sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/FreeScout_GKE.md @ 3ab7d334 sha256:6339d8243e85 -->

# FreeScout sur GKE Autopilot {#freescout-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/FreeScout_GKE.png" alt="FreeScout sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

FreeScout est une plateforme gratuite et auto-hébergée de **centre d'assistance (help desk) et de boîte aux lettres partagée** construite sur Laravel (PHP) — elle transforme des boîtes e-mail partagées en une file d'attente de tickets collaborative comprenant des conversations, des étiquettes, des réponses enregistrées, un profil client, une API REST et un système de plugins. Ce module déploie FreeScout sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure Google Cloud et Kubernetes partagée.

Ce guide se concentre sur les services cloud utilisés par FreeScout et sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, entrée (ingress), mise à l'échelle automatique (autoscaling), CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte FreeScout sur RAD et comment cela se compare {#what-freescout-costs-on-rad-and-how-that-compares}

**L'exécution de FreeScout dans votre propre projet Google Cloud coûte environ 110,13 $US/mois en frais Google Cloud, en plus d'une redevance de module RAD unique de 110 crédits** (99 crédits — soit 10 % de moins — dans un projet géré par RAD). FreeScout est une boîte aux lettres partagée et un centre d'assistance open source gratuit basé sur Laravel. Si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement et reprendre plus tard — voir « Mettre en pause gratuitement » ci-dessous.

*FreeScout est également disponible sur Cloud Run — consultez le [guide Cloud Run](FreeScout_CloudRun.md) pour l'option la moins coûteuse ; ce guide couvre la variante GKE.*

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | **110 crédits** (en une seule fois) | **99 crédits** (en une seule fois, 10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés au temps de build à la minute | Idem |
| Coût de fonctionnement Google Cloud | ~110,13 $US/mois, facturé sur votre propre compte de facturation Google au tarif public | ~129 crédits/jour (~12,90 $US/jour), mesurés à l'heure au tarif public majoré de la marge de RAD |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

**Coût de fonctionnement par défaut dans votre propre projet**

| Ressource | $US/mois (tarif public Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 2 Go | 39,68 $US |
| Cloud SQL for MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $US |
| Serveur de fichiers NFS/cache (petite machine virtuelle) | 13,43 $US |
| Cloud NAT et réseau | 5 $US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 |
| **Total** | **110,13 $US** |

### Comment cela se compare {#how-it-compares}

- Il n'existe pas de version hébergée ou cloud officielle de FreeScout à comparer, la comparaison honnête se fait donc avec une infrastructure autogérée, et non avec un SaaS concurrent.
- Un VPS nu dimensionné à environ 1 vCPU / 2 Go — un Hetzner CPX22 (2 vCPU/4 Go, ~24 $US/mois), un Droplet DigitalOcean 2 vCPU/4 Go (24 $US/mois), ou l'e2-standard-2 de Compute Engine de GCP (2 vCPU/8 Go, ~49 $US/mois) — est généralement moins cher que le prix affiché par RAD ; un VPS d'une ou deux tailles inférieures le serait encore plus.
- Ce prix inférieur n'inclut pas le temps propre de l'administrateur : application des correctifs de l'OS, rotation des sauvegardes de bases de données, renouvellement des certificats TLS et surveillance des temps d'indisponibilité. Le Cloud SQL géré, Secret Manager et la surveillance de RAD s'occupent de cela pour vous, ce qui constitue le véritable compromis par rapport au prix affiché.
- RAD ne prétend pas être moins cher qu'un VPS nu en termes pécuniaires — ce n'est généralement pas le cas. L'argument en faveur de RAD est ce qui est géré pour vous.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si FreeScout s'exécute dans un **projet géré par RAD**, vous pouvez cesser totalement de payer pour celui-ci sans le détruire. La suppression de ce projet dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — suppression douce récupérable de 30 jours propre à Google. Contrairement à la suppression du module FreeScout seul, cela ne supprime pas Cloud SQL, une machine virtuelle ou la ressource de calcul une par une : tout le projet s'arrête simplement, et rien n'est facturé pendant son attente, car la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; il ne faut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans un délai de 30 jours et effectuée uniquement par le propriétaire du projet, demande à Google de rétablir le projet et rattache son compte de facturation, puis vous invite à exécuter Update (Mise à jour) sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cette mise à jour (Update) trouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit. Les frais de module de 99 crédits ne sont pas facturés à nouveau.

Ce que cela nécessite : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — après quoi Google le supprime définitivement —, et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil plancher du palier (100 crédits pour le palier bac à sable utilisé par la plupart des sessions d'étude/démo conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Une véritable lacune : les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce de Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous avez supprimé le projet — même si le projet lui-même est récupérable pendant 30 jours. Si vous avez personnalisé FreeScout et souhaitez conserver ce travail, copiez une sauvegarde (sur Google Drive ou dans un bucket en dehors du projet) avant la suppression. Pour une installation par défaut sans élément irremplaçable, cela n'a pas d'importance.

### Ne payer que pendant son utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Si FreeScout se trouve dans votre propre projet (ou si plus de 30 jours se sont écoulés sur un projet géré par RAD), la façon d'arrêter les frais consiste à supprimer le déploiement et à le redéployer plus tard lorsque vous en aurez à nouveau besoin.

Un redéployement coûte à nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $US) dans votre propre projet, ou **99 crédits** sur un projet géré par RAD.

La suppression ne permet de faire des économies que si FreeScout devait autrement rester inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût de fonctionnement : environ **4 jours ou plus** d'inactivité dans votre propre projet (par rapport à sa facture Google Cloud d'environ 110,13 $US/mois), ou **environ 2 jours ou plus** d'inactivité dans un projet géré par RAD (par rapport à ses ~129 crédits/jour).

La majeure partie du coût de fonctionnement de FreeScout correspond à la base de données et à la machine virtuelle de fichiers/cache partagées. Celles-ci ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise ; par conséquent, la suppression de cette application alors qu'une autre partage le projet ne permet d'économiser que la part de calcul propre à cette application du total ci-dessus.

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec celui-ci ; copiez donc la dernière sauvegarde avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (pour la formation) :** un formateur lance une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Le formateur peut également créer un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Le formateur finance toutes les places, ou chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés (pour les cabinets de conseil) :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle les comptes directement avec le client. Si le solde du portefeuille baisse, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire transmet le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** API Google Cloud Billing Catalog (prix publics) ; radmodules.dev/pricing pour les frais propres à RAD et les estimations de crédits journaliers ; [documentation Google sur la suppression et la restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de pause/restauration.

## 1. Vue d'ensemble {#1-overview}

FreeScout s'exécute en tant que charge de travail web PHP unique (nginx + php-fpm), construite sous la forme d'une image personnalisée légère `FROM nfrastack/freescout`. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods PHP sur le port 80, 1 vCPU / 2 GiB par défaut, mise à l'échelle horizontale automatique |
| Base de données | Cloud SQL for MySQL 8.0 | Obligatoire — FreeScout ne prend pas en charge PostgreSQL ou d'autres moteurs |
| Fichiers persistants | Cloud Filestore (NFS) | Activé par défaut ; monté sur `/var/lib/freescout` pour les pièces jointes et les données d'exécution (le dossier `DATA_PATH` de l'image pointe ici) |
| Stockage d'objets | Cloud Storage | Un bucket de téléversements (`freescout-uploads`) provisionné automatiquement |
| Cache (optionnel) | Redis | Non utilisé par FreeScout actuellement ; désactivé par défaut |
| Secrets | Secret Manager | Clé Laravel `APP_KEY` et premier lancement `ADMIN_PASS` générés automatiquement ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing | Service LoadBalancer externe, domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **MySQL 8.0 est obligatoire.** Le moteur de base de données est imposé par la couche applicative partagée (`MYSQL_8_0`) ; la sélection de tout autre moteur provoque l'échec du démarrage.
- **La clé Laravel `APP_KEY` est générée automatiquement** et stockée dans Secret Manager. Elle chiffre les données de session ainsi que toutes les colonnes de base de données chiffrées (identifiants de messagerie stockés, jetons OAuth). **Ne la faites jamais pivoter après le premier démarrage** — cela invaliderait définitivement toutes les données précédemment chiffrées.
- **Un administrateur de premier lancement est créé automatiquement.** `ADMIN_EMAIL` (par défaut `admin@example.com`) avec le secret généré `ADMIN_PASS` crée le premier administrateur lors du premier démarrage. Modifiez le mot de passe dans l'interface utilisateur après la première connexion.
- **Cloud SQL est joint via le conteneur secondaire Auth Proxy.** `enable_cloudsql_volume` utilise par défaut `true` ; la variante GKE définit `DB_HOST = "127.0.0.1"` pour que FreeScout contacte le proxy de bouclage (loopback) sur le port 3306.
- **NFS est activé par défaut** afin que les pièces jointes et les fichiers d'exécution soient partagés entre les pods et survivent aux replanifications, montés sur `/var/lib/freescout`.
- **L'affinité de session est définie sur `ClientIP` par défaut**, ce qui maintient les requêtes d'un client sur le même pod — un point important pour l'expérience de session et d'interface utilisateur PHP.
- **Un réplica minimum est maintenu** (`min_instance_count = 1`, `max_instance_count = 1`) pour que le point de terminaison du service d'assistance soit toujours accessible.
- **Les sondes sont basées sur TCP, et non sur HTTP.** FreeScout rejette avec une erreur 403 toute requête dont l'en-tête `Host` ne correspond pas à `APP_URL`, et le kubelet effectue ses sondages en utilisant l'adresse IP du pod comme `Host` — aucun chemin de sonde HTTP ne peut donc aboutir. Les sondes de démarrage (startup) et de vivacité (liveness) sont toutes deux en TCP, et la vérification de santé de la Gateway suit la sonde de vivacité.

> Un site installé pour la conserve l'administrateur avec lequel il a été créé. Sauf si vous aviez saisi une autre adresse, il s'agit de `admin@techequity.cloud`.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans la section [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail FreeScout {#a-gke-autopilot--the-freescout-workload}

Les pods FreeScout sont planifiés sur Autopilot, qui facture le processeur et la mémoire réellement demandés par les pods. L'application reposant sur NFS, le socle la déploie avec une stratégie de mise à jour par `Recreate` (et non RollingUpdate) afin que deux pods ne se disputent jamais le même volume NFS et la même base de données partagée lors d'une mise à jour.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail FreeScout pour afficher les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment vs StatefulSet) sont gérés.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

FreeScout stocke toutes les données applicatives (conversations, boîtes aux lettres, utilisateurs, clients, paramètres) dans une instance gérée Cloud SQL for MySQL 8.0. Les pods y accèdent de manière privée via le conteneur secondaire **Cloud SQL Auth Proxy** lié à `127.0.0.1:3306` ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, le job `db-init` crée la base de données applicative, l'utilisateur et les privilèges ; l'application exécute ensuite ses propres migrations de schéma au démarrage.

- **Console :** SQL → sélectionnez l'instance pour accéder aux connexions, aux sauvegardes, aux indicateurs et aux métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT" --filter="name~freescout"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe sont tous affichés dans les [Sorties](#5-outputs). Pour le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe, consultez [App_GKE](App_GKE.md).

### C. Cloud Filestore (NFS) {#c-cloud-filestore-nfs}

Les pièces jointes et les fichiers d'exécution de FreeScout sont conservés sur un volume NFS monté sur `/var/lib/freescout` (activé par défaut) et partagé entre les pods pour que les téléversements survivent aux replanifications.

- **Console :** Filestore → Instances (une instance gérée par Services_GCP ou intégrée).
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl get pvc,pv -n "$NAMESPACE"
  ```

Consultez [App_GKE](App_GKE.md) pour découvrir le modèle de découverte NFS partagé et la stratégie `Recreate` utilisée pour les applications s'appuyant sur NFS.

### D. Cloud Storage {#d-cloud-storage}

Un bucket de téléversements **Cloud Storage** dédié (`freescout-uploads`) est provisionné automatiquement ; le compte de service de la charge de travail se voit accorder les accès nécessaires. Des buckets supplémentaires peuvent être déclarés via `storage_buckets`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~freescout"
  gcloud storage ls gs://<bucket-name>/          # bucket name is in the Outputs
  ```

Consultez [App_GKE](App_GKE.md) pour en savoir plus sur les options CMEK et les montages GCS Fuse.

### E. Redis (cache d'objets facultatif) {#e-redis-optional-object-cache}

Redis est **désactivé par défaut**. Son activation ne modifie pas le comportement actuel de FreeScout : l'image conserve son cache de fichiers et n'active aucun client PHP Redis. Lorsque `enable_redis = true`, `REDIS_HOST`/`REDIS_PORT` sont injectés dans le pod en tant que backend de cache d'objets. Lorsque `redis_host` est laissé vide et que `enable_nfs` est défini sur true, l'adresse IP de la machine virtuelle du serveur NFS est utilisée comme point de terminaison Redis.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep REDIS
  ```

### F. Secret Manager {#f-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager : la clé Laravel
`APP_KEY` (qui chiffre les données de session et les colonnes de base de données chiffrées) et `ADMIN_PASS` (le
mot de passe administrateur initial généré lors du premier lancement). Ils sont transmis aux pods via le pilote CSI Secret Store. Le mot de passe de la base de données est géré séparément par le module socle.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~freescout"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans les [Sorties](#5-outputs). Consultez
[App_GKE](App_GKE.md) pour en savoir plus sur l'intégration et la rotation du pilote CSI Secret Store.

### G. Réseau et entrée {#g-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe Cloud Load Balancing
(`service_type = LoadBalancer`). Un domaine personnalisé avec un certificat géré par Google
peut être activé, et une adresse IP statique peut être réservée afin que l'adresse persiste lors des redéploiements.

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour plus de détails sur les domaines personnalisés, Cloud CDN et l'adresse IP statique.

### H. Cloud Logging et Monitoring {#h-cloud-logging--monitoring}

Les flux stdout/stderr des pods sont acheminés vers Cloud Logging ; les métriques de GKE et Cloud SQL sont acheminées vers Cloud Monitoring. Des tests de disponibilité et des politiques d'alerte facultatifs sont disponibles.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application FreeScout {#3-freescout-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute `db-init.sh` à l'aide
  de `mysql:8.0-debian`. Il se connecte via le proxy d'authentification Cloud SQL, crée de manière idempotente
  la base de données et l'utilisateur de l'application, accorde les privilèges et vérifie que
  l'utilisateur de l'application peut se connecter. Le job peut être relancé en toute sécurité.
- **Les migrations s'exécutent au démarrage du conteneur.** Il n'y a pas de job de migration séparé — l'image
  nfrastack exécute `php artisan migrate --force` à chaque démarrage du conteneur, de sorte que la mise
  à niveau de `application_version` applique les modifications de schéma au prochain démarrage.
- **L'administrateur initial est généré.** Au premier démarrage, l'image crée l'administrateur défini par
  `ADMIN_EMAIL` / `ADMIN_FIRST_NAME` / `ADMIN_LAST_NAME` avec le secret `ADMIN_PASS`.
  Connectez-vous et changez immédiatement le mot de passe.
- **`APP_KEY` est immuable après le premier démarrage.** La clé Laravel est générée une seule fois et
  écrite dans Secret Manager. La modifier invalide définitivement toutes les données précédemment
  chiffrées. Ne procédez à une rotation que lors d'une fenêtre de maintenance planifiée avec une
  reconfiguration complète.
- **`APP_URL` doit correspondre à l'hôte du navigateur.** FreeScout génère des liens absolus et son
  routage `/` à partir de `APP_URL` ; le point d'entrée le définit à partir de
  `GKE_SERVICE_URL` injecté. Une fois l'adresse IP du LoadBalancer ou le domaine personnalisé connu, définissez
  `APP_URL` sur cet hôte externe afin que les liens et les redirections se résolvent correctement :
  ```bash
  kubectl patch deploy <service-name> -n "$NAMESPACE" \
    -p '{"spec":{"template":{"spec":{"containers":[{"name":"freescout","env":[
      {"name":"APP_URL","value":"https://freescout.example.com"}
    ]}]}}}}'
  ```
  Ou définissez `environment_variables` dans la configuration du module avant le déploiement.
- **Les déploiements s'appuyant sur NFS utilisent `Recreate`.** Étant donné que FreeScout utilise NFS, les mises
  à jour arrêtent complètement l'ancien pod avant de démarrer le nouveau, évitant ainsi que deux pods
  ne se disputent le même volume NFS et la même base de données partagée.
- **Chemin de santé.** La sonde de démarrage (startup probe) est TCP sur le port du conteneur (délai de 30 s, 20
  échecs) et la sonde de vivacité (liveness probe) est également TCP (délai initial de 120 s) — une sonde HTTP serait
  rejetée par la vérification d'hôte de FreeScout. Prévoyez plusieurs
  minutes lors du premier démarrage pendant que les migrations s'exécutent avant que le pod ne se déclare sain.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres
spécifiques ou notables pour FreeScout sont listés ; tous les autres paramètres sont hérités de
[App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `freescout` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag de l'image de base pour le build léger (`latest` épingle sur `2.2.30-php8.5`) ; définissez un tag explicite tel que `2.2.30-php8.5` en production. |
| `php_memory_limit` | `512M` | Limite de mémoire PHP ; à augmenter pour le traitement de pièces jointes volumineuses. |
| `upload_max_filesize` / `post_max_size` | `64M` | Taille maximale des pièces jointes pour l'envoi / POST. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `min_instance_count` | `1` | Réplicas minimums ; maintenir à 1 pour que le point de terminaison soit toujours accessible. |
| `max_instance_count` | `1` | Maintenir à 1 sauf si le comportement multi-pod est confirmé comme sûr (soutenu par NFS, base de données partagée). |
| `container_port` | `80` | FreeScout (nginx/php-fpm) écoute sur le port 80. |
| `enable_cloudsql_volume` | `true` | Sidecar Proxy d'authentification pour MySQL sur boucle locale (loopback) (`DB_HOST = 127.0.0.1`) ; conserver `true`. |
| `enable_image_mirroring` | `true` | Mettre l'image de base en miroir dans Artifact Registry avant le build léger. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets (par exemple, un `APP_URL` personnalisé). Les valeurs de base de la base de données et de l'administrateur sont définies automatiquement. Les serveurs de messagerie ne sont pas définis ici : saisissez-les dans FreeScout lui-même, par boîte aux lettres (Manage > Mailboxes) et pour les e-mails système (Manage > Settings > Mail Settings). FreeScout ignore les paramètres `MAIL_*`. |
| `secret_environment_variables` | `{}` | Association de variable d'environnement → nom de secret Secret Manager. `APP_KEY` et `ADMIN_PASS` sont configurés automatiquement — ne les définissez pas ici. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Comment le Service Kubernetes est exposé. |
| `workload_type` | `null` (effective : `Deployment`) | `Deployment` (par défaut) ou `StatefulSet`. FreeScout s'appuie sur NFS, un Deployment avec une stratégie `Recreate` est donc utilisé. |
| `session_affinity` | `ClientIP` | Le routage persistant maintient un client sur un seul pod pour la session/l'interface PHP. |
| `network_tags` | `["nfsserver"]` | `nfsserver` requis lorsque `enable_nfs = true`. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | TCP `/` délai de 30 s, 20 échecs | Fenêtre généreuse pour les migrations au premier démarrage. |
| `liveness_probe` | TCP, délai de 120 s | Conserver TCP : FreeScout répond à une sonde HTTP (Host = IP du pod) par un code 403. Pilote également la vérification de santé de la Gateway. |
| `uptime_check_config` | désactivé | Test de disponibilité Cloud Monitoring optionnel. |
| `alert_policies` | `[]` | Politiques d'alerte sur métriques optionnelles. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | NFS est **activé** par défaut — conserve les pièces jointes et les fichiers d'exécution d'un pod à l'autre. |
| `nfs_mount_path` | `/var/lib/freescout` | Chemin de montage à l'intérieur du conteneur. |

### Groupe 15 — Cache Redis {#group-15--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Aucun effet sur FreeScout aujourd'hui : il injecte `REDIS_HOST`/`REDIS_PORT`, mais l'image conserve son cache de fichiers. Conserver `false`. |
| `redis_host` | `""` | Point de terminaison Redis. Laisser vide pour utiliser l'IP du serveur NFS (nécessite `enable_nfs = true`). |
| `redis_port` | `6379` | Port Redis. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` (provenant de Common) | MySQL 8.0 fixe ; ne pas changer de moteur. |
| `application_database_name` | `freescout` | Nom de la base de données MySQL (injecté en tant que `DB_DATABASE`). Immuable après le premier déploiement. |
| `application_database_user` | `freescout` | Utilisateur de la base de données de l'application (injecté en tant que `DB_USERNAME`). Immuable après le premier déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |

Tous les autres paramètres suivent le comportement standard de [App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondance des ClusterIPs pour les services spécifiques à chaque étape. |
| `service_external_ip` | IP externe du LoadBalancer (quand une IP statique est réservée). |
| `service_url` | URL pour accéder à FreeScout. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms du job d'installation (`db-init`) et du job d'importation (optionnel). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails CI/CD GitHub. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut de la journalisation d'audit et de CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (connectez-vous avec admin@example.com). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration via le moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — un `gen1` runtime avec des montages NFS/GCS, un `database_type` qui ne correspond pas à l'application, un `quota_memory_*` fourni sous forme d'entiers bruts, `stateful_pvc_enabled` avec `workload_type = "Deployment"`, IAP sans identités autorisées. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment du apply ou à l'exécution.

| Paramètre | Valeur par défaut judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `APP_KEY` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | Faire pivoter cette valeur invalide définitivement toutes les données précédemment chiffrées — les identifiants de messagerie et les jetons OAuth chiffrés ne pourront plus être déchiffrés. |
| `database_type` | `MYSQL_8_0` | Critique | FreeScout fonctionne exclusivement avec MySQL ; un autre moteur comme Postgres provoque l'échec du démarrage. |
| `application_database_name` / `application_database_user` | Définir une seule fois | Critique | Immuable après le premier déploiement ; renommer recrée la base de données / l'utilisateur et détruit toutes les données. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | Activer cette option sans `backup_file` valide fait échouer le job d'importation. **La restauration s'effectue uniquement dans une base de données vide**, effectuez donc la restauration sur un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les journaux (logs) du job indique l'autorisation ponctuelle qui remplace intentionnellement les données. |
| `restore_data_keys` | `{}` | map de nom de clé vers valeur | Uniquement lors du premier déploiement du site sur lequel vous restaurez : les clés du site qui a généré la sauvegarde. Voir ci-dessous. |
| `APP_URL` | LoadBalancer externe / URL du domaine | Élevé | Un hôte incorrect rompt les liens absolus, le routage `/`, ainsi que les liens de réinitialisation de mot de passe et de courriel. |
| `enable_nfs` | `true` | Élevé | La désactivation entraîne la perte des pièces jointes partagées / fichiers d'exécution et compromet la cohérence des fichiers entre les pods. |
| `enable_cloudsql_volume` | `true` (GKE) | Élevé | Le conteneur secondaire (sidecar) Auth Proxy fournit le point de terminaison MySQL `127.0.0.1:3306` ; sa désactivation est bloquée par une règle de validation au moment du plan. |
| `session_affinity` | `ClientIP` | Élevé | Sans affinité de session (stickiness), la session PHP / l'interface utilisateur peut basculer sur un pod différent entre deux requêtes. |
| `min_instance_count` | `1` | Élevé | GKE exige un minimum ≥ 1 ; la règle de validation rejette les valeurs non valides. |
| `memory_limit` | `2Gi` | Élevé | Une valeur trop basse provoque la suppression du travailleur PHP par le mécanisme OOM (OOM-kill) lors du traitement de charges de pièces jointes. |
| `max_instance_count` | `1` | Élevé | Un passage à l'échelle supérieur à 1 sans stockage partagé / gestion de session confirmés peut entraîner un état incohérent entre les pods. |
| `enable_iap` | uniquement pour les déploiements privés | Élevé | IAP bloque toutes les requêtes non authentifiées, y compris les rappels (callbacks) d'intégration entrants. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Des entiers bruts sont interprétés comme des octets et bloquent la planification de tous les pods dans l'espace de noms. |
| `ADMIN_PASS` (généré automatiquement) | Modifier dans l'interface après la première connexion | Moyen | Le mot de passe généré se trouve dans Secret Manager ; faites-le pivoter dans l'application pour obtenir un identifiant géré par un utilisateur. |
| `application_version` | Épingler (pin) en production | Moyen | `latest` peut modifier l'image de base à votre insu entre les déploiements. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Durée trop courte pour la conformité en matière de conservation. |

**Clés après une restauration.** Une partie des données conservées par cette application est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` indique son nom) — `APP_KEY` : les mots de passe des boîtes aux lettres (leurs serveurs de messagerie) et d'autres valeurs que FreeScout stocke de manière chiffrée. Cette clé ne figure pas dans une sauvegarde. Chaque sauvegarde consigne son empreinte (fingerprint), et une restauration sur un site doté d'une autre clé s'interrompt avant de modifier quoi que ce soit en indiquant la marche à suivre. Conservez la valeur là où vous stockez les copies de vos sauvegardes (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site sur lequel vous effectuez la restauration lors de son premier déploiement : `restore_data_keys = { APP_KEY = "..." }`. Une clé n'est attribuée que lors de la création du secret du site ; sur un site existant, ce paramètre ne modifie rien. Détails : le guide App_GKE, section « Keys after a restore ».

---

Pour tout ce qui concerne le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique (autoscaling), ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à FreeScout, partagée avec la variante Cloud Run, est décrite dans **[FreeScout_Common](FreeScout_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : FreeScout sur GKE Autopilot](../labs/FreeScout_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [FreeScout sur Google Cloud Run](FreeScout_CloudRun.md) — la même application sur Cloud Run, si vous avez besoin de l'autre cible de déploiement.
- [FreeScout Common — Shared Application Configuration](FreeScout_Common.md) — la configuration partagée par les deux cibles de déploiement.
