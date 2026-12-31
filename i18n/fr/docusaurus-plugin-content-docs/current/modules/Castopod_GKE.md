---
title: "Castopod sur GKE Autopilot"
description: "Référence de configuration pour déployer Castopod sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Castopod_GKE.md @ 2ea88681 sha256:d9b9a19b635b -->

# Castopod sur GKE Autopilot {#castopod-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Castopod_GKE.png" alt="Castopod sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Castopod est une plateforme d'hébergement de podcasts open source native à ActivityPub, construite sur
CodeIgniter 4 (PHP 8) et servie par FrankenPHP/Caddy. Ce module déploie Castopod sur
**GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère
l'infrastructure mutualisée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Castopod et sur la manière de les explorer
et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs
à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP,
Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous
au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Castopod sur RAD et comment cela se compare {#what-castopod-costs-on-rad-and-how-that-compares}

**Castopod sur le module GKE Autopilot de RAD coûte environ 110 $ par mois dans votre propre projet Google Cloud, sans frais de licence supplémentaires** — Castopod est open source. Dans un projet géré par RAD pour vous, le même déploiement est facturé à hauteur de **129 crédits par jour** (environ 3 870 par mois, soit environ 387 $ au prix de la recharge). Vous pouvez également consulter le [guide Cloud Run](Castopod_CloudRun.md) pour découvrir l'option la moins coûteuse. Si vous n'avez besoin de Castopod que de manière ponctuelle — étude, démo, projet éphémère —, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui ramène ce montant mensuel à quelques dollars. Voir **Le mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Castopod est open source, il n'y a donc pas de frais de licence. Vous payez pour trois éléments :

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, par déploiement | 110 crédits (11 $ au prix de la recharge) | 99 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucuns frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **110 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD affiche **129 crédits par jour**, soit environ 3 870 par mois (environ 387 $ au prix de la recharge ; estimé à partir des prix publics de Google, frais de cluster inclus) |
| Propriété | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le montant géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre du projet personnel. Ce montant est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer, de sorte que la confirmation de déploiement ne l'indique pas. Une seconde application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une seule fois par compte, pour un module que vous déployez et payez vous-même (dans le cadre d'une solution, les frais d'une seule application : la première qui réussit ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet ; par conséquent, une seconde application n'ajoute pas de seconde base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 2 GiB | 39,68 $ |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, SSD 10 Go | 51,02 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (add-ons, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon ~73 $ |
| **Total (hors frais du cluster GKE partagé)** | **environ 110 $** |

La tarification de Cloud SQL et des pods Cloud Run/GKE est la même dans la région africa-south1 (Johannesburg) ; la petite VM y coûte environ 10 % de plus.

- **GKE Autopilot ne descend pas à zéro.** Au moins un pod tourne en permanence, le coût ci-dessus s'applique donc que l'application soit utilisée ou non ; des pods supplémentaires ne sont ajoutés qu'en cas de charge.

### Comment cela se compare pour un podcast indépendant {#how-it-compares-for-an-independent-podcast}

L'équipe de Castopod vend sa propre solution d'hébergement officielle sur castopod.com :

| Formule | Par mois | Stockage |
|---|---|---|
| Starter | 9,96 € (environ 11 $) | 5 Go |
| Podcaster | 24 € (environ 26 $) | Plus de stockage et de bande passante |
| Network | 96 € (environ 104 $) | Jusqu'à 500 Go, plusieurs émissions |

(Les montants en dollars sont une conversion approximative ; les formules sont facturées en euros.) Les offres d'hébergement de Castopod se basent sur le stockage et la bande passante plutôt que sur la taille de calcul, il ne s'agit donc pas d'une comparaison directe avec le tableau ci-dessus — le module de RAD vous fournit le même Castopod open source sur une infrastructure facturée selon l'utilisation réelle de Google Cloud, avec en plus Cloud SQL géré, Secret Manager et Cloud Monitoring.

### Le mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Castopod s'exécute dans **un projet géré par RAD pour vous**, supprimer le projet entier — plutôt que de supprimer
uniquement ce module — dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google
le conserve, récupérable, pendant 30 jours et, la facturation étant déjà dissociée, aucun frais n'est appliqué pendant cette
période. Contrairement à la suppression d'un seul module, cela ne détruit pas Cloud SQL, une quelconque VM ou la ressource de calcul
une par une : tout le projet s'arrête simplement.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **La restauration est une vérification, pas un rebuild.** Dans un délai de 30 jours, le propriétaire du projet peut demander à Google d'annuler la suppression
  du projet et de rattaché son compte de facturation, puis d'exécuter **Update** sur chaque déploiement pour confirmer
  que tout est revenu. Étant donné que rien n'a été détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources
  déjà présentes, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère seulement la facturation), le restaurer
  vous-même dans les 30 jours — après quoi Google le supprime définitivement — et satisfaire de nouveau
  au seuil d'admission de la formule (100 crédits pour la formule sandbox que la plupart des utilisateurs d'études/démos utilisent conviennent). Google indique que la plupart des services fonctionnent de nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du
  projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par
  le module), ne comptez donc pas dessus une fois le projet supprimé — même si le projet
  lui-même reste récupérable pendant 30 jours. Copiez une sauvegarde en dehors (sur Google Drive ou dans un bucket hors du
  projet) avant la suppression s'il s'y trouve des éléments à conserver ; pour une installation par défaut sans
  rien d'irremplaçable, cela n'a pas d'importance.

Source : [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects).

### Ne payer que lorsque vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois la fenêtre de restauration de 30 jours passée, la méthode pour cesser de payer consiste à
supprimer le déploiement et à le déployer à nouveau lorsque vous en avez besoin.

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $) au prix de la recharge. La suppression ne fait faire des économies que si Castopod doit par la suite rester inutilisé pendant environ
  **2 jours ou plus** — dans votre propre projet, cela représente environ 3,67 $ par jour, et
  dans un projet géré par RAD, cela représente 129 crédits par jour.
- La majeure partie du coût d'exécution provient généralement de la base de données et/ou de la VM/du cluster de fichiers/cache partagés. Ceux-ci ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise ; par conséquent, supprimer Castopod alors qu'une autre application partage le projet ne permet d'économiser que la part de calcul propre à Castopod.
- **Conservez vos données au préalable.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui,
  veuillez donc copier la dernière sauvegarde vers l'extérieur avant de supprimer si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur lance une session pour une classe. Chaque participant obtient l'application dans
  son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé pour toute la classe, et tout le monde utilise la même application et ses données. Soit
  le formateur finance chaque place, soit chaque participant paie pour sa propre utilisation. Tout est supprimé à la fin de la
  session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille isolé
  qu'il alimente, et règle directement avec le client. Si le portefeuille s'épuise, la facturation s'interrompt et les
  données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet
  et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire,
virement ou mobile money.

**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits journaliers issus de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de pause/restauration et la mise en garde concernant le bucket de sauvegarde ;
[Hébergement Castopod](https://castopod.com/) ; les prix changent, veuillez vérifier chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Castopod s'exécute en tant que charge de travail web unique FrankenPHP/Caddy. Le déploiement relie
un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pods FrankenPHP/Caddy sur le port 8080, 1 vCPU / 2 Go par défaut |
| Base de données | Cloud SQL pour MySQL 8.0 | Obligatoire — le moteur est fixé à `MYSQL_8_0` ; Castopod ne prend pas en charge PostgreSQL |
| Persistance des fichiers | Cloud Filestore (NFS) | Les médias de podcast (audio, visuels) persistent sur le stockage NFS monté dans le répertoire multimédia de Castopod, `/var/www/html/public/media` |
| Stockage d'objets | Cloud Storage | Deux buckets sont provisionnés par aucun défaut (suffixes `data` et `media`) — aucun n'est monté dans le pod à moins que `gcs_volumes` ne soit configuré |
| Cache | Redis (optionnel) | Castopod utilise par défaut un cache système de fichiers (`CP_CACHE_HANDLER = file`) ; Redis est optionnel (opt-in) |
| Secrets | Secret Manager | `CP_ANALYTICS_SALT` généré automatiquement ; mot de passe généré du premier administrateur ; mot de passe de base de données |
| Ingress | Cloud Load Balancing / Gateway API | LoadBalancer externe avec une IP statique réservée et HTTPS sans configuration via un nom d'hôte `<ip>.nip.io` auto-émis |

**Valeurs par défaut judicieuses à connaître dès le départ :**

- **MySQL 8.0 est obligatoire.** Le moteur de base de données est figé par la couche
  d'application partagée (la variante transmet `database_type = null`, ce qui conserve la valeur par défaut
  Commune `MYSQL_8_0`) ; les autres moteurs ne sont pas pris en charge et interrompent les migrations CodeIgniter.
- **Cloud SQL est atteint via le sidecar Auth Proxy sur la boucle locale (loopback), mais l'application s'y connecte en TCP.** `enable_cloudsql_volume = true` monte un sidecar cloud-sql-proxy
  écoutant sur `127.0.0.1:3306`, et le module Commun intègre en dur `DB_HOST = 127.0.0.1`
  pour le conteneur de service. Étant donné que Castopod (CodeIgniter 4) lit sa connexion
  à la base de données à partir de clés `database.default.*` **notées avec des points** — lesquelles ne peuvent
  pas être exprimées sous forme de noms de variables d'environnement Cloud Run/K8s — le point d'entrée de la plateforme les écrit dans
  le fichier `.env` de Castopod au démarrage du conteneur plutôt que de les injecter en tant que variables d'environnement.
- **Deux réplicas de configuration existent pour les sondes de santé — une seule est effective.**
  Les variables spécifiques à l'application Castopod `startup_probe`/`liveness_probe` (Groupe 10) l'emportent
  toujours ; les variables génériques `health_check_config`/`startup_probe_config` héritées
  d'App_GKE sont transmises mais structurellement écrasées par la configuration de sonde propre au module Commun, elles n'ont donc aucun effet pour cette application.
- **Un seul réplica par défaut.** `min_instance_count = 1`, `max_instance_count = 1`.
  La charge de travail basée sur NFS se déploie avec la stratégie `Recreate`, ne montez donc pas au-delà
  de 1 sans vérifier le comportement du stockage partagé pour les imports de médias et le cache d'objets.
- **Le travail planifié s'exécute chaque minute** (`enable_timed_work`). Les publications auprès des abonnés sur d'autres serveurs, les notifications aux hubs de podcasts,
  les clips vidéo, les imports de podcasts et les chiffres de téléchargement sont gérés par une minuterie à l'intérieur du pod ; cela ne coûte rien de plus. Avec
  plusieurs pods, un seul fonctionne à la fois. Un clip ou un import utilise la mémoire et le CPU du propre pod.
  Voir son fonctionnement : `kubectl logs -n "$NAMESPACE" deploy/<service-name> | grep '\[timed\]'` (il écrit uniquement une ligne lorsqu'une
  tâche était due).

  **Mise à jour d'un site existant.** Jusqu'à cette mise à jour, aucun de ces travaux ne s'exécutait. Afin que les abonnés ne reçoivent pas des mois de publications
  en une seule fois, la première exécution ignore toute publication destinée à des abonnés qui était due depuis plus d'un jour ; le journal indique le nombre de publications concernées.
  Elles restent visibles sur votre propre site. Les réponses adressées à une seule personne sont envoyées, y compris les anciennes. Les clips vidéo en attente sont créés et
  les imports de podcasts en attente démarrent, ce qui peut prendre des heures et saturer le disque multimédia : examinez-les (Admin > Imports) avant
  la mise à jour et supprimez ce dont vous ne voulez plus. Un import en cours ne s'arrête pas lorsque vous appuyez sur Annuler. Pour tout
  retenir, définissez `enable_timed_work = false`. Les publications en attente pendant que le travail planifié est désactivé partent ensuite lorsque vous l'activez.
- **NFS est activé par défaut** (`enable_nfs = true`, monté sur `/var/www/html/public/media`) de sorte
  que l'audio et les visuels des épisodes téléchargés persistent à travers les redémarrages des pods et sont partagés entre
  les réplicas — Castopod stocke les médias sur le système de fichiers, et non dans la base de données.
- **L'affinité de session est définie sur `ClientIP`** afin que les requêtes d'un client atteignent le même pod.
- **Le protocole HTTPS sans configuration est activé par défaut.** `enable_custom_domain = true` et
  `reserve_static_ip = true` sont tous deux des valeurs par défaut ; avec `application_domains` laissé vide,
  App_GKE provisionne une passerelle (Gateway) et dérive un nom d'hôte `<ip>.nip.io` gratuit muni d'un
  certificat géré par Google — aucune configuration DNS n'est requise pour accéder à Castopod en HTTPS.
- **`CP_ANALYTICS_SALT` est généré automatiquement** et stocké dans Secret Manager. Il
  rend anonymes les analyses d'écoute des podcasts et doit rester stable après le premier démarrage.
- **Aucun job de migration séparé — mais les migrations ne sont pas automatiques non plus dans l'image de base.**
  L'image `castopod/castopod` (construite sur `serversideup/php`) ne possède pas de crochet de
  migration CodeIgniter propre ; son unique comportement de migration automatique intégré
  est spécifique à Laravel (`php artisan migrate`, confiné derrière
  `AUTORUN_ENABLED`, valeur par défaut `false`). Le point d'entrée de la plateforme (wrapper)
  (`Castopod_Common/scripts/entrypoint.sh`) exécute explicitement `php spark migrate --all`
  à chaque démarrage de conteneur, de sorte que le schéma est créé au premier démarrage une fois que le job `db-init`
  a provisionné la base de données et l'utilisateur. Il patiente jusqu'à 5 minutes pour la base de données au départ,
  et arrête le conteneur s'il n'y a pas de réponse.
- **L'administrateur existe avant que le site ne soit accessible.** Un nouveau site démarre avec
  l'administrateur `admin_email` et un mot de passe généré dans Secret Manager (sortie
  `admin_password_secret`). Il n'y a pas d'assistant d'installation : ses pages sont
  supprimées à chaque démarrage.
- **Vérifier un site existant après la mise à jour.** Dans les versions antérieures de ce module,
  les pages d'installation de Castopod restaient ouvertes sur chaque site, y compris après la
  configuration, de sorte que n'importe qui pouvait ajouter un administrateur. La mise à jour ferme ces pages mais ne
  supprime pas les comptes. Parcourez la liste des utilisateurs dans la zone d'administration de Castopod et supprimez tous
  les administrateurs que vous ne connaissez pas.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Castopod {#a-gke-autopilot--the-castopod-workload}

Les pods Castopod sont planifiés sur Autopilot, qui facture le processeur et la mémoire que les pods
demandent réellement. La charge de travail étant basée sur NFS, le déploiement utilise la
stratégie `Recreate` (une mise à jour propagée (rolling update) ferait tourner deux pods sur le même répertoire multimédia
basé sur NFS et la base de données partagée, entraînant un interblocage (deadlock)).

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Castopod pour les pods,
  les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type
de charge de travail (Deployment vs StatefulSet) sont gérés.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

Castopod stocke toutes les données de l'application (podcasts, épisodes, utilisateurs, analyses) dans une
instance Cloud SQL pour MySQL 8.0 gérée. Les pods l'atteignent via le sidecar **Cloud SQL Auth
Proxy** sur `127.0.0.1:3306` ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, le
job `db-init` crée la base de données de l'application, l'utilisateur et les privilèges ; les migrations
CodeIgniter créent ensuite le schéma au premier démarrage du conteneur de l'application.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT" --filter="name~castopod"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe
se trouvent tous dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour connaître le
modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe.

### C. Cloud Storage et persistance des fichiers {#c-cloud-storage--file-persistence}

**Deux buckets Cloud Storage** sont provisionnés automatiquement par défaut — un bucket générique
`data` (valeur par défaut du socle App_GKE) et un bucket spécifique à Castopod `media`
déclaré par `Castopod_Common`. Aucun des deux n'est monté dans le système de fichiers du pod à moins que
`gcs_volumes` ne soit explicitement configuré ; à la place, le répertoire multimédia réel de Castopod
(`/var/www/html/public/media`) est lui-même le point de montage **NFS (Cloud Filestore)**. Un partage
neuf se monte vide, de sorte que le point d'entrée réinitialise l'arborescence multimédia (`persons/`, `podcasts/`,
`site/`) et la confie à `www-data` à chaque démarrage.

- **Console :** Cloud Storage → Buckets ; Filestore → Instances.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~castopod"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl get pvc -n "$NAMESPACE"
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### D. Redis (cache d'objets optionnel) {#d-redis-optional-object-cache}

Redis est **désactivé par défaut** — Castopod utilise un cache de système de fichiers
(`CP_CACHE_HANDLER = file`). Lorsque `enable_redis = true`, le module injecte
`REDIS_HOST`/`REDIS_PORT` pour le cache d'objets de Castopod ; si `redis_host` est laissé vide,
le socle résout cette valeur vers l'adresse IP de la machine virtuelle du serveur NFS (nécessite `enable_nfs = true`).

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée plutôt que le
  Redis co-localisé avec NFS).
- **CLI :**
  ```bash
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -i redis
  ```

### E. Secret Manager {#e-secret-manager}

Un secret cryptographique est généré automatiquement et stocké dans Secret Manager :
`CP_ANALYTICS_SALT` (utilisé pour rendre anonymes les analyses d'écoute des podcasts).
Le mot de passe généré du premier administrateur (`admin_email`) constitue un second secret, nommé
par la sortie `admin_password_secret`. Il n'est lu que tant que le site ne possède pas d'administrateur :
un mot de passe modifié ultérieurement dans Castopod n'est pas réécrit. Le mot de passe de la base de données est géré
séparément par le socle. Sur GKE, les secrets sont projetés dans
les pods via le pilote Secret Store CSI.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~castopod"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe Cloud Load Balancing
(`service_type = LoadBalancer`, `reserve_static_ip = true`). Étant donné que
`enable_custom_domain = true` par défaut, App_GKE provisionne en outre une passerelle (Gateway) et — lorsque
`application_domains` est laissé vide — un nom d'hôte `<ip>.nip.io` sans configuration
muni d'un certificat géré par Google, de sorte que Castopod est accessible en HTTPS immédiatement
sans posséder de domaine. Un véritable domaine personnalisé peut être fourni à la place.

- **Console :** Network services (Services réseau) → Load balancing / Gateways ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get svc,gateway,httproute -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

La sortie standard (stdout/stderr) des pods est acheminée vers Cloud Logging ; les métriques de GKE et Cloud SQL sont acheminées vers Cloud
Monitoring. Des tests de disponibilité et des règles d'alerte facultatifs sont disponibles.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Castopod {#3-castopod-application-behaviour}

- **Configuration de la base de données lors du premier déploiement.** Le job `db-init` exécute `db-init.sh` en utilisant
  `mysql:8.0-debian`. Il se connecte à Cloud SQL (socket Unix sous `/cloudsql` via le
  sidecar Auth Proxy, avec repli sur TCP en IP privée), crée de manière idempotente la
  base de données de l'application, l'utilisateur et les privilèges, vérifie que l'utilisateur de l'application peut se connecter, puis
  arrête le sidecar du proxy. Le job peut être relancé en toute sécurité (`execute_on_apply = true`,
  `max_retries = 3`).
- **Les migrations s'exécutent au démarrage du conteneur (pas de job de migration séparé) — via le point d'entrée de la plateforme, et non l'image de base.** L'image `castopod/castopod` (construite sur
  `serversideup/php`) n'a pas de crochet de migration CodeIgniter propre ; son seul comportement de migration
  automatique est spécifique à Laravel (`php artisan migrate`, confiné derrière
  `AUTORUN_ENABLED`, valeur par défaut `false`) et n'exécuterait pas les instructions `spark migrate` de CI4 même si
  elles étaient activées. Le point d'entrée (wrapper) de la plateforme (`Castopod_Common/scripts/entrypoint.sh`)
  exécute explicitement `php spark migrate --all` — de manière idempotente, sans risque à chaque démarrage — une fois que
  `.env`/la connectivité à la base de données est écrite, de sorte que le schéma est créé au premier démarrage dès que
  `db-init` a provisionné la base de données et l'utilisateur, et la mise à niveau de `application_version`
  applique les modifications de schéma au démarrage suivant, sans nécessiter de job séparé. Si cet appel
  explicite venait à être supprimé, chaque requête renverrait une erreur 500 avec `Table '...' doesn't exist` bien
  que `db-init` ait réussi — vérifiez d'abord `entrypoint.sh` lors du débogage de ce
  symptôme.
- **La configuration de la base de données réside dans `.env`, matérialisée au démarrage du conteneur.** Castopod
  (CodeIgniter 4) lit sa connexion par défaut à partir de clés natives du framework notées avec des points
  (`database.default.hostname|database|username|password|port|DBDriver|DBPrefix`) qui
  ne peuvent pas être exprimées comme des noms de variables d'environnement Kubernetes. Le point d'entrée (wrapper) de la plateforme
  les écrit dans le fichier `.env` de Castopod à partir de `DB_HOST` injecté par le socle (qui sur
  GKE est `127.0.0.1`, le sidecar Auth Proxy) et de `DB_NAME`/`DB_USER`/`DB_PASSWORD`,
  puis délègue au point d'entrée amont FrankenPHP/Caddy.
- **`CP_BASEURL` est dérivé automatiquement.** Lorsqu'il n'est pas défini explicitement, le point d'entrée
  le déduit de `GKE_SERVICE_URL` injecté par le socle et l'écrit sous la forme
  `app.baseURL` dans `.env`, afin que les flux RSS des podcasts et les liens multimédias reflètent la véritable adresse
  du service (y compris le nom d'hôte nip.io émis automatiquement).
- **`CP_ANALYTICS_SALT` doit être stable après le premier démarrage.** Il est généré une seule fois et
  écrit dans Secret Manager ; le modifier rompt la continuité de la déduplication pour
  les analyses enregistrées précédemment, bien qu'il ne corrompe pas les lignes existantes.
- **Les déploiements basés sur NFS utilisent `Recreate`.** Les mises à jour arrêtent l'ancien pod avant de lancer
  le nouveau, évitant ainsi que deux pods ne se bloquent mutuellement (interblocage) sur le répertoire multimédia partagé basé sur NFS
  et les verrous de base de données.
- **Chemin de santé.** La sonde de démarrage (startup probe) est de type **TCP** sur le port du conteneur avec un délai
  initial de 30 secondes et une fenêtre de 20 réessais (`period_seconds = 15`), donnant aux migrations
  CodeIgniter du premier démarrage tout le temps nécessaire pour s'achever. La sonde de vivacité (liveness probe) est de type **HTTP
  `GET /`** avec un délai initial de 300 secondes (5 minutes) — la page d'accueil non authentifiée de Castopod
  renvoie 200 une fois démarrée et connectée à MySQL.
- **Première connexion.** Ouvrez `/cp-admin` sur l'URL du service et connectez-vous avec `admin_email` et
  le mot de passe issu du secret nommé par la sortie `admin_password_secret`. Modifiez le
  mot de passe, puis définissez le nom de l'instance dans la zone d'administration. Les imports de médias persistent dans
  le répertoire multimédia basé sur NFS.
- **Le site ne s'ouvre qu'avec un administrateur.** À chaque démarrage, le point d'entrée vérifie la
  présence d'un administrateur dans la base de données et en crée un sur un nouveau site. Il supprime ensuite les
  pages d'installation. Si l'une de ces étapes échoue, le conteneur s'arrête et redémarre.
- **Inspecter le job d'initialisation et la configuration en cours :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- cat /var/www/html/.env
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement (par leur
étiquette `{{UIMeta group=N}}`, qui ne correspond pas toujours aux titres de sections du
fichier source). Seuls les paramètres spécifiques ou notables pour Castopod sont listés ; toutes les
autres entrées sont héritées d'[App_GKE](App_GKE.md) avec leur comportement standard et leurs
valeurs par défaut.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `castopod` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Étiquette d'image `castopod/castopod` utilisée comme base de build personnalisé ; `latest` est épinglée à une étiquette de référence (`1.15.5`) au moment du build via l'ARG de build spécifique à l'application `CASTOPOD_VERSION`. |
| `admin_email` | `admin@example.com` | E-mail de connexion du premier administrateur. Utilisé uniquement tant que le site n'a pas d'utilisateur. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `1000m` | 1 vCPU par instance de conteneur Castopod. |
| `memory_limit` | `2Gi` | ~512 Mio minimum pour démarrer ; 2 Gio recommandés pour les grandes bibliothèques de médias. |
| `min_instance_count` | `1` | Maintenir à 1 pour garder la charge de travail accessible. |
| `max_instance_count` | `1` | **Maintenir à 1** à moins que le comportement du stockage NFS partagé/cache ne soit vérifié pour plusieurs pods. |
| `container_port` | `8080` | Le serveur FrankenPHP/Caddy de Castopod écoute sur le port 8080. |
| `enable_cloudsql_volume` | `true` | Sidecar Auth Proxy (boucle locale) — requis sur GKE. |
| `php_memory_limit` | `512M` | Mémoire maximale qu'une requête de page de Castopod peut utiliser. Doit être inférieure à la mémoire du conteneur (memory_limit). (ex. : '256M', '512M', '1G') |
| `upload_max_filesize` / `post_max_size` | `512M` | Fichier unique le plus volumineux et requête de téléchargement la plus volumineuse ; le premier ne doit pas dépasser le second. |

> **Sites installés avant le 28 décembre 2026 : vérifiez cette limite avant de mettre à jour.** Jusqu'alors,
> `upload_max_filesize` et `post_max_size` n'avaient aucun effet, et Castopod acceptait les fichiers jusqu'à 512M. L'ancienne
> valeur par défaut de `64M` peut être enregistrée dans votre déploiement, et elle devient effective lors de la mise à jour. Si vous utilisez des fichiers plus
> volumineux, définissez les deux sur `512M` au préalable.

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | IP externe pour l'interface utilisateur de Castopod et les flux RSS publics de podcasts. |
| `workload_type` | `null` → `Deployment` | Déploiement (basé sur NFS, stratégie `Recreate`). |
| `session_affinity` | `ClientIP` | Routage persistant (sticky) afin qu'un client atteigne le même pod. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | TCP, délai de 30s, 20 réessais | Sonde de démarrage effective — remplace la sonde générique `startup_probe_config`, qui est transmise mais écrasée et n'a aucun effet. |
| `liveness_probe` | HTTP `/`, délai de 300s | Sonde de vivacité effective pointant sur la page d'accueil non authentifiée de Castopod — remplace la sonde générique `health_check_config`. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_timed_work` | `true` | Exécute le travail planifié chaque minute à l'intérieur du pod (§3) : publications aux abonnés, clips, imports, chiffres de téléchargement. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | NFS est activé par défaut afin que l'audio/les visuels des épisodes téléchargés persistent et soient partagés. |
| `nfs_mount_path` | `/var/www/html/public/media` | Emplacement où l'état multimédia partagé de Castopod est monté. |

### Groupe 15 — Cache Redis {#group-15--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Bascule le cache d'objets de Castopod du système de fichiers vers Redis. |
| `redis_host` | `""` | Point de terminaison Redis. Laisser vide pour utiliser l'IP du serveur NFS (nécessite `enable_nfs = true`). |
| `redis_port` | `6379` | Port Redis. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `null` → `MYSQL_8_0` | Conserve la valeur par défaut Commun MySQL 8.0 ; Castopod ne prend pas en charge d'autres moteurs. |
| `application_database_name` | `castopod` | Nom de la base de données. Immuable après le premier déploiement. |
| `application_database_user` | `castopod` | Utilisateur de base de données de l'application ; mot de passe généré automatiquement dans Secret Manager. |

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionne une passerelle ; avec `application_domains` vide, génère un nom d'hôte HTTPS `<ip>.nip.io` sans configuration. |
| `application_domains` | `[]` | À définir pour utiliser un véritable nom d'hôte personnalisé + un certificat géré au lieu du repli nip.io. |
| `reserve_static_ip` | `true` | IP externe stable lors des redéploiements — requise pour que le nom d'hôte nip.io reste constant. |

Toutes les autres entrées suivent le comportement standard d'[App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées en cas de déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | Adresse ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Correspondance des adresses ClusterIP pour les services spécifiques aux environnements (stages). |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à Castopod. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés (`data` et `media`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État de la surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms du job de configuration (`db-init`) et du job d'import (optionnel). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | État de la journalisation d'audit et de CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (`admin_email`). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et leurs combinaisons* au moment du plan — `StatefulSet` forcé en même temps qu'un paramètre sans état, IAP sans identités autorisées, `quota_memory_*` fournis sous forme d'entiers bruts, `container_port`/`backup_retention_days` hors limites. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant la création de la moindre ressource. Ainsi, la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur raisonnable | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | **Ne restaure que dans une base de données vide**, effectuez donc la restauration sur un nouveau site. Sur un site contenant des données, l'import s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les logs du job indique l'autorisation ponctuelle qui remplace intentionnellement les données. |
| `database_type` | `null` (→ `MYSQL_8_0`) | Critique | Choisir un autre moteur que MySQL perturbe les migrations CodeIgniter et toutes les routes dépendant de la base de données. |
| `application_database_name` / `application_database_user` | Définir une fois | Critique | Immuable après le premier déploiement ; renommer recrée la base de données / l'utilisateur et détruit toutes les données des podcasts. |
| `enable_nfs` | `true` | Critique | Si NFS est désactivé, les fichiers audio des épisodes et les illustrations importés résident sur un disque éphémère et sont perdus à chaque redémarrage ou redéploiement d'un pod. |
| Premier administrateur | Se connecter en tant que `admin_email` et modifier le mot de passe généré | Moyen | Le mot de passe reste lisible dans Secret Manager pour toute personne ayant accès aux secrets du projet tant qu'il n'est pas modifié dans Castopod. |
| Administrateurs d'un site provenant d'une version antérieure | Vérifier la liste des utilisateurs après la mise à jour | Critique | Les pages d'installation étaient ouvertes sur tous les sites ; un administrateur qui y a été ajouté conserve un accès complet tant que vous ne supprimez pas le compte. |
| `CP_ANALYTICS_SALT` (généré automatiquement) | Ne jamais modifier | Élevé | Le modifier après le premier démarrage rompt la continuité de la déduplication des auditeurs pour les analyses enregistrées précédemment. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy sur `127.0.0.1:3306` est requis pour la connectivité à la base de données sur GKE. |
| `max_instance_count` | `1` | Élevé | Un dimensionnement supérieur à 1 sans comportement validé de stockage partagé/cache risque de provoquer un état des médias incohérent et des analyses en double. |
| `session_affinity` | `ClientIP` | Élevé | Sans affinité de session (stickiness), les requêtes rebondissent entre les pods et perturbent les sessions d'administration authentifiées. |
| `memory_limit` | `2Gi` | Élevé | En dessous d'environ 512Mi, le pod PHP/FrankenPHP ne parvient pas à démarrer ; les bibliothèques de médias volumineuses nécessitent une marge plus importante. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont traités comme des octets et bloquent la planification de tous les pods dans l'espace de noms. |
| `reserve_static_ip` | `true` | Moyen | Sans cela, l'IP externe et tout nom d'hôte dérivé automatiquement via nip.io peuvent changer d'un redéploiement à l'autre, ce qui rend obsolètes les URLs des favoris ou des flux RSS. |
| `enable_custom_domain` + `application_domains` vide | Correct par défaut (nip.io) | Faible | Produit une URL `<ip>.nip.io` fonctionnelle mais sans marque personnalisée ; définissez `application_domains` pour obtenir un vrai nom d'hôte. |
| `backup_retention_days` | `7` (augmenter pour la prod) | Moyen | Trop court pour la conservation exigée par la conformité. |

---

Pour en savoir plus sur le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez la section **[App_GKE](App_GKE.md)**. La configuration d'application spécifique à Castopod partagée avec la variante Cloud Run est décrite dans **[Castopod_Common](Castopod_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Castopod sur GKE Autopilot](../labs/Castopod_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Castopod sur Google Cloud Run](Castopod_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Castopod Common — Configuration d'application partagée](Castopod_Common.md) — la configuration partagée par les deux cibles de déploiement.
