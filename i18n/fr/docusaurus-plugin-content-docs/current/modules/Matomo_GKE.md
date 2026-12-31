---
title: "Matomo on GKE Autopilot"
description: "Configuration reference for deploying Matomo on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Matomo_GKE.md @ 2ea88681 sha256:c7f2937a7d2b -->

# Matomo on GKE Autopilot {#matomo-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Matomo_GKE.png" alt="Matomo on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Matomo est la principale plateforme d'analyse Web open source et une alternative auto-hébergée respectueuse de la vie privée à Google Analytics — sans échantillonnage des données, suivi conforme au RGPD/CCPA, cartes thermiques (heatmaps), enregistrements de sessions, tests A/B et analyses d'entonnoirs, avec une propriété à 100 % des données collectées. Ce module déploie Matomo sur **GKE Autopilot** par-dessus le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Matomo et sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique (autoscaling), CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Matomo sur RAD, et comment cela se compare {#what-matomo-costs-on-rad-and-how-that-compares}

**Matomo sur le module GKE Autopilot de RAD coûte environ 110 $ par mois dans votre propre projet, sans frais par affichage de page.** RAD facture 110 crédits une seule fois par déploiement dans votre propre projet (99 crédits, soit 10 % de moins, dans un projet géré par RAD). Les builds sont inclus dans le prix. La même application se déploie également sur Cloud Run pour environ 84 $ par mois — consultez le [guide Cloud Run](Matomo_CloudRun.md) pour l'option la moins coûteuse. Si vous n'en avez besoin que de temps en temps, un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, ce qui réduit cette facture mensuelle à quelques dollars — voir **Mettre en pause gratuitement**, ci-dessous.


### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11,00 $ au prix de la recharge) | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et rien à supprimer ou en cas d'échec de build, jusqu'à 10 échecs de build par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **110 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD publie **129 crédits par jour**, soit environ 3 870 par mois (environ 387 $ au prix de la recharge ; estimé à partir des prix publics de Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez l'accès à la console, et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le montant géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre du projet personnel. Il est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer, de sorte que la confirmation du déploiement ne l'affiche pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 2 Go | 40 $ |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51 $ |
| Serveur de fichiers NFS / cache (petite VM) | 13 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (add-ons, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 $ |
| **Total** | **environ 110 $** |

### Comment cela se compare {#how-it-compares}

- Le « Matomo Cloud » hébergé par Matomo propose des formules payantes, mais son prix dépend d'un sélecteur de niveau de trafic sans chiffre fixe publié, aucun chiffre unique ne peut donc être cité ici de manière fiable — consultez [matomo.org/pricing](https://matomo.org/pricing) pour votre propre volume de trafic avant de comparer.
- **Google Analytics est gratuit**, ce qui constitue la véritable alternative de départ pour la plupart des sites. Le module Matomo de RAD coûte environ 110 $ par mois dans votre propre projet, et l'argument pour le payer n'est pas le prix, mais la propriété à 100 % de vos données de visiteurs, sans échantillonnage et sans données partagées avec Google, ce qui compte pour les sites sensibles au RGPD/CCPA.
- Comparaison auto-hébergée : à 1 vCPU / 2 Go avec une base de données MySQL, un droplet Hetzner CPX22 ou DigitalOcean 2 vCPU / 4 Go (~24 $/mois) est envisageable, à charge pour vous d'exécuter MySQL, les sauvegardes et les mises à niveau vous-même.


### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Matomo s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer le projet entier et le restaurer dans les 30 jours pour un coût proche de zéro.** Cela convient bien mieux à un Matomo dont vous n'avez besoin qu'occasionnellement — évaluation, environnement de démonstration, charge de travail saisonnière ou intermittente — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; il ne faut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, rien n'est facturé pendant cette attente. Contrairement à la suppression d'un seul module, cela ne détruit pas la base de données, les machines virtuelles ou les ressources de calcul une par une — le projet entier, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google de rétablir le projet et réassocie son compte de facturation, puis vous demande d'exécuter **Update** (Mettre à jour) sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification, pas d'un rebuild, et un Update ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, et non les 387 $ par mois nécessaires pour le maintenir en marche.** Déployez Matomo, utilisez-le pendant un moment, supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et le temps pendant lequel il a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours couvrir le plancher du palier (100 crédits pour le palier bac à sable (sandbox) auquel correspondent la plupart des utilisations d'évaluation). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes et autres fichiers générés sont écrits dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression différée (soft delete) Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même est récupérable pendant 30 jours. Si vous avez personnalisé Matomo et que vous souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (vers Google Drive ou un bucket extérieur au projet) avant de supprimer. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.


### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois le délai de 30 jours écoulé, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redépuoiement.** À nouveau les frais de module (les builds sont inclus) — 110 crédits (11,00 $) au total. La suppression ne fait économiser de l'argent qu'une fois que Matomo serait resté inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution — **environ 4 jours ou plus**, à la fois dans votre propre projet (environ 3,67 $ par jour) et dans un projet géré par RAD (129 crédits par jour).
- **La majeure partie du coût d'exécution est généralement partagée.** Pour Matomo, il s'agit de la base de données et de la machine virtuelle partagée de fichiers/cache. Elles ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, de sorte que la suppression de cette application alors qu'une autre partage le projet ne permet d'économiser que la partie de calcul propre à cette application.
- **Conservez vos données d'abord.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, pensez donc à copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.


### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (lab sessions), pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont restitués au formateur.
- **Environnements gérés (Managed Environments), pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle directement avec le client. Si le portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, dont le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.


**Sources (8 octobre 2026) :** Prix publics de Google Cloud issus de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits journaliers issus de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration et ce qu'il advient des objets Cloud Storage sans suppression différée (soft delete). Les prix changent ; consultez chaque source avant de vous fier à un chiffre.


## 1. Vue d'ensemble {#1-overview}

Matomo s'exécute en tant que charge de travail Web PHP/Apache unique construite à partir de l'image officielle Matomo avec le script de démarrage de ce module. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pods PHP/Apache (`matomo:<application_version>`) sur le port 80, 1 vCPU / 2 Go par défaut |
| Base de données | Cloud SQL pour MySQL 8.0 | Obligatoire — le moteur est fixé à `MYSQL_8_0` |
| Persistance des fichiers | Cloud Filestore (NFS) | La racine Web (document root) de Matomo (`/var/www/html`) y persiste, partagée entre les pods |
| Cache | Redis (NFS-VM co-hébergée ou Memorystore) | Cache d'objets optionnel ; connectivité uniquement — voir la [Section 6](#6-configuration-pitfalls--sensible-defaults) |
| Stockage d'objets | Cloud Storage | Un bucket `data` provisionné automatiquement |
| Secrets | Secret Manager | Mot de passe de la base de données, mot de passe du premier propriétaire et clé de configuration, tous générés |
| Ingress | Cloud Load Balancing | LoadBalancer externe avec une IP statique réservée ; domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses utiles à connaître d'emblée :**

- **MySQL 8.0 est obligatoire.** Le moteur de base de données est fixé par la couche
  d'application partagée (`Matomo_Common` fige `database_type = "MYSQL_8_0"` en dur) ;
  les autres moteurs ne sont pas pris en charge.
- **L'image est construite par Cloud Build** à partir de l'image officielle
  `matomo:<application_version>`. Elle ajoute un script de démarrage qui installe,
  met à jour et répare le site et maintient l'installeur Web fermé.
- **Cloud SQL est joint via le sidecar Auth Proxy sur le bouclage (loopback).** GKE injecte
  `enable_cloudsql_volume = true` par défaut ; un sidecar cloud-sql-proxy écoute
  sur `127.0.0.1:3306`, et la plateforme mappe les identifiants
  de base de données de la portée du déploiement sur `MATOMO_DATABASE_HOST`/`USERNAME`/`DBNAME`/`PASSWORD`.
- **NFS est activé par défaut** (`enable_nfs = true`, monté à
  `/var/www/html`), faisant persister la configuration de Matomo (`config.ini.php`),
  les plugins installés et les ressources générées. Le script de démarrage copie Matomo vers un
  volume vide.
- **Un seul réplica par défaut.** `min_instance_count = 1`, `max_instance_count
  = 1`. `session_affinity = ClientIP` maintient les requêtes d'un client sur le même
  pod ; la charge de travail s'appuyant sur NFS se déploie avec la stratégie de mise à jour `Recreate` afin
  qu'une mise à jour propagée (rolling update) n'exécute jamais deux pods simultanément sur le même
  volume NFS et la même base de données partagée.
- Le mot de passe de la base de données, le mot de passe du premier propriétaire et la clé de la copie de configuration sont générés automatiquement et stockés dans Secret Manager.
- **La connectivité Redis est câblée mais non consommée automatiquement.** `enable_redis = true`
  injecte par défaut `REDIS_HOST`/`REDIS_PORT` dans le pod, mais rien dans
  ce module ne modifie le backend `config.ini.php` `[Cache]` de Matomo — l'utilisation de Redis
  comme cache d'objets de Matomo nécessite toujours une configuration manuelle post-déploiement.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region "$REGION" --project "$PROJECT"`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Matomo {#a-gke-autopilot--the-matomo-workload}

Les pods Matomo sont planifiés sur Autopilot, qui facture le processeur et la mémoire
que les pods demandent réellement. Étant donné que la charge de travail s'appuie sur NFS, le déploiement (Deployment) utilise la
stratégie `Recreate` (une mise à jour propagée (rolling update) exécuterait deux pods sur le même
volume NFS et la même base de données partagée, provoquant un interblocage).

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Matomo pour
  les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche
  l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type
de charge de travail (Deployment vs StatefulSet) sont gérés.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

Matomo stocke toutes les données analytiques (sites, visites, tables de logs, rapports, utilisateurs)
dans une instance Cloud SQL pour MySQL 8.0 gérée. Les pods l'atteignent via le
sidecar **Cloud SQL Auth Proxy** sur `127.0.0.1:3306` ; aucune IP publique n'est exposée.
Lors du premier déploiement, le job `db-init` crée la base de données de l'application, l'utilisateur et les
privilèges ; le job `matomo-setup` crée ensuite les tables.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et
  les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret Secret Manager contenant le
mot de passe se trouvent tous dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour
le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe.

### C. Cloud Storage et persistance des fichiers {#c-cloud-storage--file-persistence}

Un bucket **Cloud Storage** dédié (suffixe par défaut `data`) est provisionné
automatiquement et l'accès est accordé au compte de service de la charge de travail. Par ailleurs,
la racine Web (document root) de Matomo réside sur **NFS (Cloud Filestore)** à `/var/www/html`,
partagée entre les pods — la configuration, les plugins et les rapports générés y persistent
malgré les redémarrages des pods.

- **Console :** Cloud Storage → Buckets ; Filestore → Instances.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~-data"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl get pvc -n "$NAMESPACE"
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### D. Secret Manager {#d-secret-manager}

Le mot de passe de la base de données, le mot de passe du premier propriétaire (`-admin-password`) et la
clé de la copie de configuration (`-config-key`) sont générés et stockés ici. Sur GKE, les secrets sont
projetés dans les pods via le pilote Secret Store CSI.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~matomo"
  gcloud secrets versions access latest --secret=<db-password-secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI.

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, la charge de travail est exposée via une IP externe Cloud Load Balancing
(`service_type = LoadBalancer`, `reserve_static_ip = true` afin que l'adresse
survive aux redéploiements). Un domaine personnalisé avec un certificat géré par Google peut être
activé.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails
de l'IP statique.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les flux stdout/stderr des pods vont vers Cloud Logging ; les métriques GKE et Cloud SQL vont vers
Cloud Monitoring. Des tests de disponibilité (uptime checks) et des politiques d'alerte optionnels sont disponibles.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Matomo {#3-matomo-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job `db-init` exécute un script en utilisant
  `mysql:8.0-debian`. Il se connecte à Cloud SQL (via la socket du sidecar Auth Proxy,
  avec un repli (fallback) sur TCP vers l'IP privée), crée de manière idempotente
  la base de données et l'utilisateur de l'application, accorde les privilèges, vérifie que l'utilisateur de l'application
  peut se connecter, puis arrête proprement le sidecar proxy (`quitquitquit`, de sorte que
  le job se termine par `0` et n'est pas relancé sous `restartPolicy: OnFailure`). Le
  job peut être réexécuté sans risque (`execute_on_apply = true`, `max_retries = 3`).
- **Installation sans l'installeur Web.** Le job `matomo-setup` crée les tables, le premier propriétaire et un premier site Web nommé "My website". Connectez-vous en tant que `admin` avec le mot de passe provenant du secret Secret Manager se terminant par `-admin-password`, puis modifiez le mot de passe, l'adresse e-mail ainsi que le nom et l'adresse du site Web. Pour choisir d'autres valeurs avant le premier déploiement, définissez `MATOMO_ADMIN_USER`, `MATOMO_ADMIN_EMAIL`, `MATOMO_FIRST_SITE_NAME` et `MATOMO_FIRST_SITE_URL` dans `environment_variables`. Le mot de passe généré n'est utilisé que pour une base de données sans tables. Un site qui possède déjà un propriétaire conserve ses utilisateurs et ses mots de passe.
- **L'installeur Web est toujours fermé.** L'image renvoie 503 tant que `config/config.ini.php` est absent ou incomplet. Sans cela, Matomo affiche son installeur à chaque visiteur, avec un lien qui supprime toutes les tables.
- **Une configuration perdue est restaurée.** Chaque démarrage conserve une copie chiffrée de `config.ini.php` dans la base de données ; sa clé se trouve dans le secret se terminant par `-config-key`. Si le fichier ou l'ensemble du disque partagé est perdu, le démarrage suivant copie à nouveau le programme et restaure le fichier. S'il n'y a pas encore de copie, un nouveau fichier est écrit : toutes les données demeurent, mais les jetons (tokens) d'API doivent être créés à nouveau, et les paramètres qui n'étaient présents que dans l'ancien fichier (serveur de messagerie, hôtes de confiance, plugins supplémentaires) doivent être paramétrés à nouveau.
- **Lorsque le démarrage s'arrête.** Si la base de données est injoignable, qu'une requête échoue ou que la base de données est vide bien que le site ait déjà été installé auparavant, le conteneur s'arrête et ne modifie rien. La raison se trouve dans les journaux, sur les lignes commençant par `[matomo-setup]`.
- **Mises à jour.** L'application d'une version `application_version` plus récente met à jour le programme sur le disque partagé, puis la base de données. Pendant la mise à jour, qui prend quelques minutes, le site répond 503 et ne comptabilise pas les visites. Sur le site de test, le passage de la version 5.14 à la version 6.0 a pris sept minutes. Un site mis à jour pour la dernière fois avant le 26 décembre 2026 peut répondre 500 au lieu de 503 lors de sa prochaine mise à jour ; les données stockées ne sont pas affectées. Les plugins, logos et paramètres que vous avez ajoutés sont conservés. Une version plus ancienne n'est jamais installée par-dessus une version plus récente. La prochaine version majeure (de 5 à 6) nécessite `allow_matomo_major_upgrade = true` ; vérifiez vos plugins et faites une sauvegarde au préalable. Le journal indique l'heure juste avant chaque mise à niveau de la base de données, permettant une restauration à un moment précis (point-in-time) de Cloud SQL.
- **Adresses des visiteurs.** Avec l'adresse HTTPS par défaut, Matomo stocke l'adresse rapportée par l'équilibreur de charge de Google. Un visiteur ne peut pas la modifier avec un en-tête `X-Forwarded-For` falsifié. N'ajoutez pas `proxy_client_headers` à `config.ini.php`. **Sans HTTPS** (`enable_custom_domain`, `enable_cdn` et `enable_cloud_armor` tous à `false`), Matomo voit l'adresse d'un nœud de cluster au lieu de celle du visiteur.
- **Le préfixe de table et l'adaptateur sont figés.** `MATOMO_DATABASE_ADAPTER=mysql` et
  `MATOMO_DATABASE_TABLES_PREFIX=matomo_` sont définis par `Matomo_Common` et ne
  sont pas exposés en tant que variables de module.
- **Les déploiements s'appuyant sur NFS utilisent `Recreate`.** Les mises à jour mettent fin à l'ancien pod
  avant de démarrer le nouveau, évitant ainsi que deux pods ne se bloquent mutuellement (interblocage) sur le volume
  NFS partagé et les verrous de base de données.
- **Sondes de santé.** La sonde de démarrage (startup probe) est **TCP** sur `/` avec un délai initial
  généreux de 30 s, une période de 15 s et un seuil d'échec de 40 tentatives (~10,5 min
  au total) — suffisant pour la première copie du programme sur le disque partagé.
  La sonde de vivacité (liveness probe) est **HTTP** `GET /` avec un délai initial
  de 300 s (200 une fois Matomo installé).
- **Inspection du job d'initialisation et de la configuration en cours :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep MATOMO_DATABASE
  ```
- **Contrainte de mise à l'échelle.** Conservez `max_instance_count = 1` à moins que le comportement
  de multi-pods pour la session/le verrou NFS n'ait été vérifié — Matomo ne coordonne pas nativement
  l'archivage/l'écriture des journaux de suivi entre des réplicas partageant un seul volume
  NFS et une seule base de données.
- **Le cron/l'archivage n'est pas câblé.** Ce module ne provisionne pas de CronJob
  pour le traitement d'archivage périodique de Matomo (`console core:archive`) ; si un
  prétraitement des rapports planifiés est requis, ajoutez-le via la variable générique
  `cron_jobs` (Groupe 11) pointant vers l'image et la commande déployées.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls
les paramètres spécifiques ou notables pour Matomo sont répertoriés ; chaque autre saisie est héritée
de [App_GKE](App_GKE.md) avec son comportement et ses valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `matomo` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `6-apache` | Tag de l'image officielle Matomo sur laquelle baser le build. `6-apache` est le Matomo 6 le plus récent, `5-apache` le Matomo 5 le plus récent. |
| `allow_matomo_major_upgrade` | `false` | Permet à un site existant de passer à la version majeure suivante de Matomo. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_image_source` | `custom` | Construit l'image de ce module. `prebuilt` déploie l'image dans `container_image` ; avec une valeur vide ou l'image officielle Matomo, l'image de ce module est tout de même utilisée. |
| `container_port` | `80` | Matomo/Apache écoute sur le port 80. |
| `cpu_limit` | `1000m` | Limite de CPU pour le conteneur Matomo. |
| `memory_limit` | `2Gi` | Limite de mémoire ; Matomo avec des plugins courants a généralement besoin d'au moins 512 Mio. |
| `min_instance_count` | `1` | À maintenir à 1 pour garder la charge de travail accessible. |
| `max_instance_count` | `1` | **À maintenir à 1** à moins que le comportement multi-pod NFS/session ne soit vérifié. |
| `enable_cloudsql_volume` | `true` | Sidecar Auth Proxy (loopback) — requis sur GKE. |
| `php_memory_limit` | `512M` | PHP `memory_limit` ; doit être ≤ `memory_limit`. S'applique uniquement à un build d'image `custom`. |
| `upload_max_filesize` | `64M` | Téléversement unique maximal (par ex. importation de fichier de log). Doit être ≤ `post_max_size`. |
| `post_max_size` | `64M` | Taille maximale du corps POST. Doit être ≥ `upload_max_filesize`. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | IP externe pour l'interface de Matomo. |
| `workload_type` | `null` → `Deployment` | Déploiement (basé sur NFS, stratégie `Recreate`). |
| `session_affinity` | `ClientIP` | Routage persistant (sticky routing) pour qu'un client atteigne le même pod. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | TCP `/`, délai de 30 s, période de 15 s, 40 échecs (~10,5 min) | Surcharges spécifiques à Matomo avec un seuil généreux pour le premier amorçage de la population NFS + connexion DB. |
| `liveness_probe` | HTTP `/`, délai de 300 s, période de 60 s, 3 échecs | Confirme qu'Apache/PHP dessert les requêtes (200 une fois Matomo installé). |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | NFS est activé par défaut afin que `config.ini.php`, les plugins et les ressources générées persistent et soient partagés. |
| `nfs_mount_path` | `/var/www/html` | Racine Web (document root) de Matomo ; le script de démarrage copie Matomo vers un volume vide. |

### Groupe 15 — Redis {#group-15--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Injecte `REDIS_HOST`/`REDIS_PORT` dans le pod pour une utilisation comme cache d'objets de Matomo. Connectivité uniquement — voir la [Section 6](#6-configuration-pitfalls--sensible-defaults). |
| `redis_host` | `""` | Laisser vide pour utiliser par défaut l'IP Redis co-hébergée du serveur NFS ; définir explicitement pour Memorystore. |
| `redis_port` | `6379` | Port Redis standard. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `null` → `MYSQL_8_0` (fixé par Matomo_Common) | Seul MySQL est pris en charge. |
| `application_database_name` | `matomo` | Nom de la base de données, injecté en tant que `MATOMO_DATABASE_DBNAME`. Immuable après le premier déploiement. |
| `application_database_user` | `matomo` | Utilisateur de la base de données de l'application, injecté en tant que `MATOMO_DATABASE_USERNAME` ; mot de passe généré automatiquement dans Secret Manager. |

### Groupe 19 — Domaine personnalisé, adresse IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `reserve_static_ip` | `true` | IP externe stable entre les redéploiements. |
| `application_domains` | `[]` | Noms d'hôtes personnalisés + certificat géré. |

Toutes les autres entrées suivent le comportement standard de [App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide
de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Mappage des ClusterIP pour les services spécifiques à une étape. |
| `service_external_ip` | IP LoadBalancer externe (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à Matomo. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison DB (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration (`db-init`) et d'importation (optionnel). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | Statut CI/CD et détails (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails CI/CD GitHub. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service
> dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration
> au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs
> *et les combinaisons* au moment du plan — un `StatefulSet` forcé aux
> côtés d'un paramètre sans état, IAP sans identités autorisées, `quota_memory_*`
> fournis sous forme d'entiers bruts, `container_port`/
> `backup_retention_days` hors limites. Une configuration invalide fait échouer le
> **plan** avec une erreur claire et explicite avant la création de toute
> ressource. La plupart des erreurs ci-dessous sont donc interceptées en amont
> plutôt qu'au moment de l'apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | **Ne restaure que dans une base de données vide.** Restaurez donc dans un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les logs du job nomme l'autorisation ponctuelle qui remplace les données intentionnellement. |
| `database_type` | `null` (→ `MYSQL_8_0`) | Critique | Matomo nécessite MySQL/MariaDB ; le moteur ne peut pas être changé en Postgres. |
| `application_database_name` / `application_database_user` | À définir une seule fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et isole orphelines toutes les données d'analyse. |
| `enable_nfs` | `true` | Élevé | Sans cela, les plugins et les fichiers ajoutés sont perdus lorsque le pod est remplacé. Seul `config.ini.php` est restauré depuis la base de données. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy sur `127.0.0.1:3306` est requis pour la connectivité à la base de données sur GKE. |
| `max_instance_count` | `1` | Élevé | Un dimensionnement supérieur à 1 sans comportement vérifié de stockage partagé/session risque de provoquer des sessions divisées et des conflits de verrouillage NFS/DB lors du traitement de l'archivage. |
| `session_affinity` | `ClientIP` | Élevé | Sans affinité de session (stickiness), les requêtes alternent entre les pods et perturbent la session de l'interface d'administration. |
| `container_port` | `80` | Critique | Matomo/Apache écoute sur le port 80 ; une inéquation fait échouer chaque sonde de vivacité (liveness) / de démarrage et le Deployment ne devient jamais Ready. |
| `memory_limit` | `2Gi` | Élevé | En dessous d'environ 512Mi, le pod PHP/Apache subit une erreur OOM sous charge, en particulier lors de la génération d'archives/de rapports. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont traités comme des octets et bloquent toute planification de pod dans l'espace de noms. |
| `enable_redis` | `true`, avec un véritable backend de cache configuré après le déploiement | Moyen | Les variables d'environnement seules ne configurent pas le backend `[Cache]` de Matomo — laisser Redis "activé" sans service joignable (par exemple, `redis_host` vide et aucun Redis co-hébergé) peut générer des erreurs de connexion sans réel bénéfice de mise en cache. |
| `reserve_static_ip` | `true` | Moyen | Sans cela, l'IP externe peut changer lors des redéploiements, ce qui rompt le DNS et les URL de suivi enregistrées en signet ou intégrées. |
| `backup_retention_days` | `7` (à augmenter pour la production) | Moyen | Trop court pour la conservation de conformité des sauvegardes historiques d'analyse. |
| `startup_probe.failure_threshold` | `40` (~10,5 min) | Élevé | Une valeur inférieure peut arrêter le conteneur lors de la première copie du programme. Le démarrage suivant la recopie. |

---

Pour tout ce qui concerne le comportement du socle mentionné ici — IAM et
Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD,
Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir
des images —, consultez **[App_GKE](App_GKE.md)**. La configuration
d'application spécifique à Matomo partagée avec la variante Cloud Run est
décrite dans **[Matomo_Common](Matomo_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Matomo sur GKE Autopilot](../labs/Matomo_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Matomo sur Google Cloud Run](Matomo_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Matomo Common — Shared Application Configuration](Matomo_Common.md) — la configuration partagée par les deux cibles de déploiement.
