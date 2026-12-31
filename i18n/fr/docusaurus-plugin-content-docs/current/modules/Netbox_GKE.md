---
title: "NetBox sur GKE Autopilot"
description: "Documentation de configuration pour déployer NetBox sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Netbox_GKE.md @ cd6b5825 sha256:ef839b170677 -->

# NetBox sur GKE Autopilot {#netbox-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Netbox_GKE.png" alt="NetBox on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

NetBox est la « source de vérité » open-source de référence pour les équipes d'ingénierie réseau : gestion des adresses IP (IPAM), inventaire des équipements et des baies, câblage et topologie réseau, le tout modélisé sous forme de données structurées derrière une API REST/GraphQL complète. Ce module déploie NetBox sur **GKE Autopilot** par-dessus le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par NetBox, ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Netbox sur RAD, et comment cela se compare {#what-netbox-costs-on-rad-and-how-that-compares}

**Netbox sur le module GKE Autopilot de RAD coûte environ 143 à 216 $ US par mois, les frais de module étant prélevés une seule fois en crédits RAD.** GKE Autopilot convient à Netbox s'il doit rester actif, s'adapter à plusieurs répliques (pods) ou s'exécuter aux côtés d'autres charges de travail Kubernetes ; pour un coût minimal, le [module Cloud Run](Netbox_CloudRun.md) exécute le même Netbox pour environ 99 $ US par mois. Si vous n'en avez besoin que de temps en temps — pour une démo, un projet saisonnier ou un test —, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires au lieu de payer pour le laisser inactif. Voir **Suspension gratuite**, ci-dessous. Les chiffres sont valables au 8 octobre 2026 ; les sources sont indiquées à la fin de cette section.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

RAD déploie **Netbox**, qui est open source, il n'y a donc pas de frais de licence par utilisateur. Vous payez pour trois choses :

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 175 crédits (18 $ US au prix de la recharge) | 157,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **143 $ US par mois** pour la configuration par défaut (tableau ci-dessous) — davantage si ce n'est pas votre seul cluster Autopilot | Comptabilisé heure par heure en crédits ; RAD publie **143 crédits par jour**, soit environ 4 290 par mois (environ 429 $ US au prix des recharges ; estimé à partir des prix publics de Google et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

10 crédits coûtent 1 $ US pour une recharge unique, et moins pour un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas un deuxième ensemble de ces éléments.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2x vCPU / 2 Gio | 72,16 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **environ 143 $ US** (environ 216 $ US si ce n'est pas votre seul cluster Autopilot) |

### Comment cela se compare {#how-it-compares}

- **Aucun SaaS géré clé en main n'a été vérifié pour Netbox lui-même**, la comparaison honnête est donc un serveur autogéré : un Hetzner CPX22 (2 vCPU/4 Go) coûte environ 24 $/mois, un DigitalOcean 2 vCPU/4 Go Droplet environ 24 $/mois, et un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) environ 49 $/mois.
- Aucune offre SaaS gérée pour ce projet open source exact n'a pu être vérifiée avec un prix actuel et publié, donc aucun chiffre n'est donné ici. Pour la documentation d'infrastructure et l'IPAM, le choix réaliste pour la plupart des équipes est l'auto-hébergement (NetBox est déjà gratuit et open source) contre le paiement du temps d'un ingénieur pour maintenir cette copie auto-hébergée patchée et sauvegardée, ce qui est le fossé que comblent Cloud SQL géré et l'automatisation de RAD.
- **Le prix du VPS ne représente pas le coût total.** Sur un VPS nu, c'est également vous qui appliquez les correctifs au système d'exploitation, effectuez les rotations de sauvegardes et maintenez la base de données (le cas échéant) en bonne santé. Le Cloud SQL managé, Secret Manager et la surveillance de RAD s'en chargent pour vous, ce qui constitue le véritable argument en faveur de RAD par rapport à une machine moins chère — et non le prix affiché.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Netbox fonctionne dans **un projet que RAD gère pour vous**, vous avez une deuxième option qui va bien au-delà de la mise à l'échelle à zéro : **supprimez l'ensemble du projet et restaurez-le dans les 30 jours pour presque rien.** Cela convient bien mieux à un Netbox dont vous n'avez besoin qu'occasionnellement — une démo, une évaluation, un projet saisonnier — que de le faire fonctionner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment ça marche.** La suppression d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. Comme la facturation est déjà déliée, rien n'est facturé pendant qu'il attend. Contrairement à la suppression d'un module, cela ne détruit pas la base de données, la VM, le cluster ou la ressource de calcul un par un — l'ensemble du projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le
  restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter
  **Update** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été
  détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes — c'est une vérification, pas un
  rebuild, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, et non les 429 $ US par mois nécessaires pour le maintenir en permanence.** Déployez Netbox, utilisez-le pendant un moment, puis supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous payez uniquement les frais de module une seule fois ainsi que le temps pendant lequel Netbox a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet personnel où RAD gère uniquement
  la facturation), et vous le restaurez vous-même dans les 30 jours — après quoi, Google le supprime définitivement.
  La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours couvrir
  le plan minimal (100 crédits pour le palier bac à sable utilisé pour la plupart des études et démos). Google indique que la plupart
  des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une réelle lacune : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du
  projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression logique Cloud Storage, telle que
  configurée par le module). Ne comptez donc pas dessus une fois le projet supprimé — même si le projet
  lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Netbox et souhaitez conserver ce travail, exportez une
  sauvegarde (vers Google Drive ou un bucket hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien
  d'irremplaçable, cela n'a aucune importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la fenêtre de 30 jours
passée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous
en avez besoin.**

- **Coût d'un nouveau déploiement.** À nouveau les frais de module (les builds sont inclus) : 175 crédits (17,50 $ US) dans votre propre projet, ou 157,5 crédits dans un projet géré par RAD. La suppression permet de faire des économies dès lors que Netbox serait autrement resté inutilisé pendant environ 4 jours ou plus dans votre propre projet (environ 4,75 $ US par jour), ou environ 2 jours ou plus dans un projet géré par RAD (143 crédits par jour).
- **La majeure partie du coût d'exécution est généralement la base de données et toute VM de fichier/cache partagée.** Elles ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, donc la suppression de Netbox alors que quelque chose d'autre partage le projet n'économise que la partie calcul propre à cette application.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées
  avec lui, donc copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose de Netbox dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits non utilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute Netbox pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par
  carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'elle dit sur les objets Cloud Storage sans suppression logicielle ; frais RAD et estimations de crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing). Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

NetBox s'exécute sous la forme d'un pod Python/Django personnalisé sur GKE Autopilot, encapsulant l'image officielle `netboxcommunity/netbox` avec un processus d'arrière-plan co-localisé `rqworker --with-scheduler`. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods d'images personnalisées, 2 vCPU / 2 GiB par défaut, mise à l'échelle horizontale automatique |
| Base de données | Cloud SQL pour PostgreSQL 15 | Requis — NetBox ne prend pas en charge MySQL ou SQLite en production |
| Stockage objet | Cloud Storage (GCS Fuse CSI) | Un bucket `media` monté sur `/etc/netbox/media`, le véritable `MEDIA_ROOT` de NetBox |
| Cache et file d'attente | Redis (obligatoire) | File d'attente de tâches (`REDIS_DATABASE=0`) et cache (`REDIS_CACHE_DATABASE=1`) sur des bases de données logiques distinctes ; par défaut, l'IP du serveur NFS |
| Secrets | Secret Manager | `SECRET_KEY`, `SUPERUSER_PASSWORD` et `API_TOKEN_PEPPER_1` générés automatiquement ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe par défaut ; domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est fixé par
  la couche d'application partagée ; NetBox ne prend pas en charge MySQL ou
  SQLite pour une utilisation en production.
- **Redis est obligatoire, pas optionnel.** NetBox utilise Redis comme broker pour son système de tâches en arrière-plan RQ (Redis Queue) — webhooks, scripts personnalisés, rapports et jobs planifiés/système — ainsi que comme backend de cache, sur **deux bases de données logiques distinctes** (`REDIS_DATABASE=0`, `REDIS_CACHE_DATABASE=1`).
- **Un worker en arrière-plan est co-localisé dans le même pod.** `manage.py rqworker
  --with-scheduler` s'exécute en tant que processus en arrière-plan aux côtés du serveur web Granian. Sans lui, les tâches en arrière-plan s'accumulent silencieusement dans la file d'attente et ne s'exécutent jamais.
- **Les uploads de médias sont montés au niveau du véritable `MEDIA_ROOT` de NetBox.** `/etc/netbox/media`, dont le bon fonctionnement a été confirmé via `manage.py shell`. Voir la section §3 pour l'historique complet de la découverte de ce chemin et les raisons pour lesquelles un premier chemin d'apparence plausible était erroné.
- **Les options `uid=0`/`gid=0` du montage GCS Fuse sont déterminantes sur GKE.** L'intégration GCS Fuse propre à Cloud Run applique systématiquement un `uid:1000/gid:1000` par défaut, quel que soit le paramétrage (le root peut de toute façon y écrire) ; le pilote CSI GCS Fuse de GKE ne possède pas un tel comportement par défaut, c'est donc l'attribution explicite `uid=0`/`gid=0` — correspondant au conteneur NetBox s'exécutant en root — qui rend effectivement le point de montage inscriptible.
- **Pas de mise à l'échelle à zéro.** GKE Autopilot exécute toujours au moins `min_instance_count` répliques (par défaut `1`), ce qui maintient le worker RQ continuellement actif.
- **Le conteneur s'exécute en tant que root** (uid 0 / gid 0) — l'image officielle `netboxcommunity/netbox` ne définit aucun `USER`.
- **Les tokens d'API fonctionnent dès le départ.** NetBox a besoin d'une clé qui lui est propre pour cela
  (`API_TOKEN_PEPPER_1`, générée automatiquement). Tout token d'API cesse de fonctionner en cas de modification.
- **`SECRET_KEY` et `SUPERUSER_PASSWORD` sont générés automatiquement** et stockés dans Secret Manager.
- **Les vérifications de santé utilisent `/login/`, pas
  `/api/status/`.** La page de connexion est publique et non authentifiée ;
  l'API de statut nécessite une authentification et échouerait à chaque sonde.
- **`service_type = "LoadBalancer"` et `reserve_static_ip = true` sont les valeurs par défaut** — publics par défaut. Passez à `service_type = "ClusterIP"`, `enable_custom_domain = false` et `reserve_static_ip = false` pour un déploiement strictement interne accessible via `kubectl port-forward` (ce qui est utile lorsque le quota d'adresses IP statiques du projet est restreint).

---


**Ses propres bases de données Redis.** Sur le Redis partagé du tenant, ce site utilise son propre bloc de dix
bases de données ; la plateforme fournit la première en tant qu'`RAD_REDIS_DATABASE`. Jusqu'au 26/12/2026, il utilisait
les bases de données 0 et 1, partagées par tous les autres sites de cette application sur le même tenant. Ainsi, un site pouvait
lire le cache d'un autre et s'emparer de ses jobs en file d'attente. Lors de la première mise à jour suivant cette date, le site
bascule sur ses propres bases de données et le contenu des anciennes est abandonné une seule fois : les utilisateurs peuvent devoir
se reconnecter, et un job en attente à ce moment-là ne s'exécute pas. Si `redis_host` est défini
(un Redis qui vous est propre), rien ne change.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail NetBox {#a-gke-autopilot--the-netbox-workload}

Les pods NetBox sont planifiés sur Autopilot, qui facture le processeur et la mémoire réellement demandés par les pods. La mise à l'échelle automatique des pods (Horizontal Pod Autoscaling) dimensionne le déploiement entre les nombres minimal et maximal de répliques.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail NetBox pour afficher les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress indique l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Voir [App_GKE](App_GKE.md) pour la gestion d'Autopilot, de la mise à l'échelle et du type de charge de travail
(Deployment vs StatefulSet).

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

NetBox stocke toutes les données d'inventaire et d'IPAM (équipements, racks, adresses IP, préfixes, VLANs, circuits, utilisateurs) dans une instance gérée Cloud SQL for PostgreSQL 15. Les pods y accèdent de manière privée via le sidecar **Cloud SQL Auth Proxy** sur un socket Unix (exposé au conteneur en tant que loopback `127.0.0.1`) ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, un job d'initialisation crée la base de données et l'utilisateur de l'application.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les
  sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe sont tous affichés dans les [Sorties](#5-outputs). Pour en savoir plus sur le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe, consultez [App_GKE](App_GKE.md).

### C. Cloud Storage (stockage de médias GCS Fuse) {#c-cloud-storage-gcs-fuse-media-store}

Un bucket `media` dédié est provisionné automatiquement et monté via le pilote CSI GCS Fuse sur `/etc/netbox/media` — le véritable `MEDIA_ROOT` de NetBox — pour les images d'équipements/racks et les fichiers joints importés. Le point de montage est épinglé à `uid=0`/`gid=0` pour correspondre à l'utilisateur root du conteneur ; sans cela, les droits de montage par défaut du pilote CSI GKE bloquent les écritures.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<media-bucket>/          # bucket name is in the Outputs
  # Verify a real upload landed in GCS (not just the pod's local filesystem):
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- ls -la /etc/netbox/media
  ```

Consultez [App_GKE](App_GKE.md) pour connaître les options CMEK et le réglage du montage GCS Fuse.

### D. Redis (file d'attente de tâches et cache) {#d-redis-task-queue-and-cache}

Redis est **obligatoire** (`enable_redis = true` par défaut). Lorsque `redis_host` est laissé vide et `enable_nfs` est vrai, l'IP de la VM du serveur NFS est utilisée comme point de terminaison Redis. NetBox répartit son utilisation sur deux bases de données logiques — `REDIS_DATABASE=0` pour la file d'attente de tâches RQ, `REDIS_CACHE_DATABASE=1` pour le cache.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> -n 0 llen rq:queue:default   # inspect the RQ default queue depth
  # Confirm the resolved Redis host injected into the running pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep REDIS_
  ```

### E. Secret Manager {#e-secret-manager}

Deux secrets cryptographiques sont générés automatiquement et stockés dans Secret Manager : `SECRET_KEY` (secret cryptographique Django utilisé pour les sessions, CSRF et cookies signés) et `SUPERUSER_PASSWORD` (le mot de passe du compte administrateur initial). Le mot de passe de la base de données est géré séparément par la fondation.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans les [Sorties](#5-outputs). Voir
[App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une IP de Cloud Load Balancing externe. Un domaine personnalisé avec un certificat géré par Google peut être activé, et une adresse IP statique peut être réservée pour que l'adresse persiste lors des redéploiements. Pour un déploiement strictement interne (par exemple en cas de quota d'IP statiques restreint), configurez `service_type = "ClusterIP"`, `enable_custom_domain = false` et `reserve_static_ip = false`, puis accédez au service avec `kubectl port-forward`.

- **Console :** Services réseau → Équilibrage de charge ; Réseau VPC → Adresses IP.
- **CLI :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  # Internal-only access:
  kubectl port-forward -n "$NAMESPACE" svc/<service-name> 18080:8080
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

La sortie standard (stdout/stderr) des pods est acheminée vers Cloud Logging ; les métriques GKE et Cloud SQL vont vers Cloud Monitoring. Des tests de disponibilité (uptime checks) et des politiques d'alerte facultatifs sont disponibles (les tests de disponibilité nécessitent un point de terminaison accessible publiquement).

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application NetBox {#3-netbox-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job
  d'initialisation exécute `db-init.sh` en utilisant `postgres:15-alpine`. Il
  se connecte via le proxy d'authentification Cloud SQL et crée de manière
  idempotente la base de données et l'utilisateur de l'application, et accorde
  les privilèges. Le job peut être réexécuté en toute sécurité.
- **Migrer la base de données au démarrage.** `docker-entrypoint.sh true` exécute la séquence de premier démarrage propre à NetBox de manière synchrone à chaque démarrage du conteneur — attente de disponibilité de la base de données, `migrate --no-input`, nettoyage des contenttypes obsolètes, nettoyage des sessions, et réindexation paresseuse de l'index de recherche — avant que le serveur web et le worker RQ ne démarrent.
- **Le bootstrap du superutilisateur est idempotent.** Le compte administrateur initial est créé à partir des variables d'environnement `SUPERUSER_*` au premier démarrage ; la création est ignorée — sans erreur — si un utilisateur portant ce nom existe déjà.
- **Les imports de médias persistent dans le véritable `MEDIA_ROOT` — et c'est là que `kubectl
  exec` a fait ses preuves.** Le `MEDIA_ROOT` réel de NetBox est `/etc/netbox/media` (confirmé via `manage.py shell` sur un pod en cours d'exécution), qui est l'emplacement où le volume `media` GCS Fuse est monté. Avant que cela ne soit tracé, les imports sur les deux plateformes semblaient fonctionner — un `201`, et le fichier pouvait même être relu immédiatement par l'application —, mais `gcloud storage ls` sur le bucket sous-jacent montrait **zéro objet**, même plus de 50 minutes après l'import. Un test témoin a écarté la latence d'écriture de gcsfuse et la contention multi-worker. Obtenir un véritable accès shell dans le pod en cours d'exécution (`kubectl exec ... manage.py shell` pour afficher le paramètre `MEDIA_ROOT` résolu de NetBox) est ce qui a réellement permis de résoudre le problème : le module montait le bucket GCS à un chemin différent et d'apparence plausible (`/opt/netbox/netbox/media`) par rapport à celui sur lequel le `configuration.py` propre à NetBox écrit réellement. Chaque import atterrissait silencieusement sur le système de fichiers local éphémère du pod — lisible immédiatement car le lecteur et l'écrivain étaient le même disque local, mais jamais durable et perdu au redressement suivant. Résolu en corrigeant le chemin de montage ; revérifié en direct avec `gcloud storage ls` affichant le fichier de test importé avec la bonne taille en octets, le bon type de contenu et le bon horodatage en moins de 5 secondes. **Il ne s'agit pas d'une lacune des plateformes Cloud Run ou GKE** — le même bug existait sur les deux plateformes, et Cloud Run n'offre aucun accès shell pour le diagnostiquer comme le permet le `kubectl exec` de GKE ; si cela n'avait été testé que sur Cloud Run, cela aurait ressemblé exactement à une limitation incontournable de la plateforme.
  ```bash
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- \
    /opt/netbox/venv/bin/python /opt/netbox/netbox/manage.py shell \
    -c "from django.conf import settings; print(settings.MEDIA_ROOT)"
  ```
- **Le worker RQ traite les tâches en arrière-plan.** Les webhooks, les scripts personnalisés, les rapports et les jobs planifiés/système sont exécutés par `manage.py rqworker
  --with-scheduler`, colocalisé dans le même pod que le serveur web. Contrairement à Cloud Run, GKE maintient au moins `min_instance_count` pods en fonctionnement continu (pas de réduction à zéro), de sorte que le worker est toujours actif par défaut.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent
  `/login/` — la page de connexion publique et non authentifiée de
  NetBox. `/api/status/` nécessite une authentification et échouerait à
  chaque sonde.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour NetBox sont répertoriés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec son comportement standard et ses valeurs par défaut.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `netbox` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `NetBox - Network Documentation & IPAM` | Nom lisible par l'homme affiché dans la console. |
| `application_version` | `latest` | Tag de version de l'image du conteneur, transmis à l'ARG de build `APPLICATION_VERSION` du Dockerfile. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `2000m` | CPU par pod ; partagé par le serveur web et le worker RQ. |
| `memory_limit` | `2Gi` | Mémoire par pod. |
| `container_port` | `8080` | Le serveur Granian (WSGI) de NetBox écoute sur le port 8080. |
| `min_instance_count` | `1` | Réplicas minimum ; GKE n'a pas de mise à l'échelle à zéro. |
| `max_instance_count` | `3` | Nombre maximal de réplicas. |
| `enable_vertical_pod_autoscaling` | `false` | Désactive le HPA lorsqu'il est activé pour éviter les conflits. |
| `enable_pod_disruption_budget` / `pdb_min_available` | `false` / `1` | Protection de la disponibilité pendant la maintenance des nœuds. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image construite dans Artifact Registry. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. Ne définissez pas `SECRET_KEY`, `SUPERUSER_PASSWORD`, `API_TOKEN_PEPPER_1` ou `DB_*` ici. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Comment le Service Kubernetes est exposé. Utilisez `ClusterIP` et `enable_custom_domain = false` pour un usage strictement interne. |
| `workload_type` | `Deployment` (auto) | `Deployment` (par défaut sans état) ou `StatefulSet`. |
| `session_affinity` | `ClientIP` | Routage persistant pour les sessions de l'interface utilisateur. |
| `network_tags` | `["nfsserver"]` | Requis lorsque `enable_nfs = true`. Non affiché dans le formulaire : ce paramètre n'a aucun effet, le cluster détermine lui-même les tags de ses machines. |
| `termination_grace_period_seconds` | `60` | Secondes à attendre après SIGTERM avant SIGKILL. |
| `enable_network_segmentation` | `false` | Créer des ressources Kubernetes NetworkPolicy. |
| `gke_cluster_name` / `namespace_name` | auto-discover | Laissez vide pour une découverte / génération automatique. |
| `deployment_timeout` | `1800` | Secondes maximum pendant lesquelles Terraform attend le déploiement. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Active les modèles de PVC par pod. Non défini, de sorte que la logique de résolution propre à `App_GKE` s'applique — l'état persistant de NetBox repose sur Cloud SQL + GCS, aucun PVC n'est donc nécessaire. |
| `stateful_pvc_size` / `stateful_pvc_mount_path` / `stateful_pvc_storage_class` | (defaults) | Dimensionnement des PVC, chemin de montage, StorageClass. |
| `stateful_headless_service` | `null` | Noms DNS stables des pods. Non défini, de sorte que la logique de résolution propre à `App_GKE` s'applique ; n'a de sens qu'aux côtés d'un StatefulSet. |
| `stateful_pod_management_policy` | `null` (effective: `OrderedReady`) | `OrderedReady` ou `Parallel`. |
| `stateful_update_strategy` | `null` (effective: `RollingUpdate`) | `RollingUpdate` ou `OnDelete`. |

### Groupe 8 — Scripts SQL personnalisés {#group-8--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`, `custom_sql_scripts_use_root` — exécutent du SQL depuis un bucket GCS après le provisionnement. Voir [App_GKE](App_GKE.md).

### Groupe 11 — Jobs et services {#group-11--jobs--services}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré. |
| `cron_jobs` | `[]` | CronJobs Kubernetes planifiés. |
| `additional_services` | `[]` | Services Kubernetes supplémentaires déployés aux côtés de NetBox. |

### Groupe 12 — CI/CD et intégration GitHub {#group-12--cicd--github-integration}

Intégration standard App_GKE Cloud Build / Cloud Deploy — voir
[App_GKE](App_GKE.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Provisionne Filestore ; utilisé comme hôte Redis lorsque `redis_host` est vide. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |
| `nfs_volume_name` | `nfs-data-volume` | Nom du volume Kubernetes pour le montage NFS. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Crée des buckets GCS supplémentaires au-delà du bucket de médias provisionné automatiquement. |
| `storage_buckets` | `[]` | Buckets supplémentaires à provisionner. |
| `gcs_volumes` | `[]` | Montages CSI GCS Fuse. Un volume de médias par défaut est monté automatiquement sur `/etc/netbox/media` avec des options explicites `uid=0`/`gid=0` — déterminantes sur GKE, contrairement à Cloud Run. Vos propres entrées y sont ajoutées. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | Politique de nettoyage d'Artifact Registry. |

### Groupe 15 — Paramètres de l'application NetBox {#group-15--netbox-application-settings}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `time_zone` | `UTC` | Fuseau horaire pour les horodatages et les tâches planifiées de NetBox. |
| `admin_user` | `admin` | Nom d'utilisateur du superutilisateur créé automatiquement. La création est idempotente. |
| `admin_email` | `admin@example.com` | E-mail du superutilisateur auto-créé. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `db_name` | `netbox` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur prennent le nom du déploiement. |
| `db_user` | `netbox` | Utilisateur de base de données de l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off / `90` | Rotation du mot de passe de la base de données sans interruption de service. |
| `enable_mysql_plugins` / `mysql_plugins` | `false` / `[]` | Non applicable — NetBox utilise PostgreSQL. |

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter à 30–90 pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que conserve cette application dépend d'une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `API_TOKEN_PEPPER_1` : une valeur de vérification de chaque token d'API de version 2, de sorte que les tokens créés avant cessent de fonctionner sous une autre clé. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde la nomme dans son journal. Une restauration ne s'arrête pas à cause d'elle : avec une autre clé, tout le reste est présent, seule celle-ci manque. Conservez la valeur là où vous gardez des copies de vos sauvegardes (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { API_TOKEN_PEPPER_1 = "..." }`. Une clé n'est créée qu'au moment de la génération du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_GKE, section « Keys after a restore ».

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Routage Gateway API + certificat SSL géré pour les noms d'hôtes personnalisés. |
| `application_domains` | `[]` | Noms d'hôtes à servir. |
| `reserve_static_ip` | `true` | IP externe fixe entre les redéploiements. Définissez `false` (avec `service_type = "ClusterIP"` et `enable_custom_domain = false`) pour un déploiement strictement interne, sans IP externe. |
| `static_ip_name` | `""` | Laisser vide pour auto-générer. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger une connexion Google devant NetBox. Nécessite `enable_custom_domain = true`. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque IAP est activé (sensible). |

> Une personne autorisée à accéder à une application protégée par IAP réussit également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cloud Armor et cache Redis {#group-21--cloud-armor--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attacher une politique Cloud Armor (WAF) au backend Ingress. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
| `cloud_armor_policy_name` | `default-waf-policy` | Nom de la politique. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend Ingress GKE. |
| `enable_redis` | `true` | **Requis.** Alimente la file d'attente de tâches RQ et la couche de cache de NetBox. |
| `redis_host` | `""` | Point de terminaison Redis. Laisser vide pour utiliser l'IP du serveur NFS (nécessite `enable_nfs = true`). |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

### Observabilité & Health (NetBox-specific, superseding the generic App_GKE probes) {#observability--health-netbox-specific-superseding-the-generic-app_gke-probes}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/login/`, 60s delay, 60 failure threshold | Sonde de démarrage spécifique à NetBox. |
| `liveness_probe` | HTTP `/login/`, fenêtre d'échec de 30s | Sonde de vivacité spécifique à NetBox. |
| `uptime_check_config` | _(set)_ | Test de disponibilité Cloud Monitoring facultatif — pertinent uniquement lorsque le service est accessible publiquement. |
| `alert_policies` | `[]` | Politiques d'alerte métrique facultatives. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP intra-cluster. |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (`127.0.0.1` via le proxy d'authentification) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État et canaux de surveillance. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration et d'importation (facultatif). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin_user, par défaut admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation inhérente au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et leurs combinaisons* au moment du plan — un réplica en lecture sans son principal, IAP sans identités autorisées, une valeur `redis_port`/`backup_retention_days` hors limites, ou des valeurs `quota_memory_*` sous forme d'entiers bruts. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant la création de la moindre ressource, ce qui permet de détecter la plupart des erreurs en amont plutôt qu'au moment de l'apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| Chemin de montage `gcs_volumes` (défini automatiquement sur `/etc/netbox/media`) | Ne jamais remplacer par un autre chemin à moins d'avoir confirmé le véritable `MEDIA_ROOT` de NetBox | Critique | Un mauvais chemin de montage laisse les fichiers téléchargés sur le système de fichiers éphémère du pod — lisibles immédiatement mais perdus silencieusement à chaque redémarrage. Confirmé et corrigé sur ce module précis. |
| Montage GCS Fuse `uid`/`gid` (défini automatiquement sur `0`/`0`) | Correspondre à l'UID d'exécution réel du conteneur | Critique | Sur GKE (contrairement à Cloud Run), un montage non épinglé appartient par défaut à root ; un processus non root obtiendrait l'erreur `EACCES` à chaque écriture. Le conteneur de NetBox s'exécutant déjà en tant que root, ceci est appliqué par mesure de sécurité. |
| `SECRET_KEY` (généré automatiquement) | Ne jamais effectuer de rotation après le premier démarrage | Critique | Invalide toutes les sessions actives et les cookies signés ; NetBox impose également une longueur minimale de 50 caractères. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_backup_import` | `false` sauf restauration | Critique | L'activation sans un `backup_file` valide fait échouer le job d'importation. |
| `enable_redis` | `true` (obligatoire) | Critique | Le système de tâches d'arrière-plan et la couche de cache de NetBox ne fonctionnent pas sans Redis. |
| `redis_host` | `""` (NFS) ou explicite | Élevé | Lorsque Redis est activé mais que NFS est désactivé et qu'aucun hôte n'est défini, le traitement en arrière-plan ne s'exécute jamais, silencieusement. |
| `REDIS_DATABASE` / `REDIS_CACHE_DATABASE` | Les garder séparés (`0` / `1`) | Élevé | Le partage d'une seule base de données Redis logique risque de faire perdre les tâches d'arrière-plan en file d'attente lors d'un vidage du cache. |
| `memory_limit` | `2Gi` | Élevé | Des valeurs inférieures à 1 Gi risquent de provoquer des arrêts dus à des dépassements de mémoire (OOM kills), en particulier avec le worker RQ co-localisé dans le même pod. |
| `min_instance_count` | `1` | Élevé | GKE exige un minimum ≥ 1 ; le maintenir à 1 garantit que NetBox et le worker RQ sont toujours disponibles. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy est requis pour la connectivité PostgreSQL. |
| `service_type` / `reserve_static_ip` | Public par défaut ; `ClusterIP`/`false` pour un accès strictement interne | Moyen | Opter pour un accès strictement interne permet de réduire la consommation de quotas d'IP statiques au détriment de l'accessibilité publique — vérifiez ce dont vous avez réellement besoin avant le déploiement. |
| `session_affinity` | `ClientIP` | Moyen | Sans affinité de session (stickiness), les sessions d'interface utilisateur en cours peuvent être routées vers un autre pod au milieu d'une requête. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |
| `enable_pod_disruption_budget` | `true` pour la production | Moyen | Désactivé par défaut ; sans cela, GKE peut évincer tous les pods simultanément lors de la maintenance des nœuds. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, trafic entrant et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à NetBox partagée avec la variante Cloud Run est décrite dans **[Netbox_Common](Netbox_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Hands-on lab: NetBox on GKE Autopilot](../labs/Netbox_GKE.md) — déployez l'application étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [NetBox on Google Cloud Run](Netbox_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [NetBox Common — Configuration d'application partagée](Netbox_Common.md) — la configuration partagée par les deux cibles de déploiement.
