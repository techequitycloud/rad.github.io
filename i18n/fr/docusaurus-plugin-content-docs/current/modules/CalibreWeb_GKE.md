---
title: "Calibre-Web on GKE Autopilot"
description: "Configuration reference for deploying Calibre-Web on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/CalibreWeb_GKE.md @ 2ea88681 sha256:e52eb80cced5 -->

# Calibre-Web on GKE Autopilot {#calibre-web-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/CalibreWeb_GKE.png" alt="Calibre-Web on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Calibre-Web est une application web auto-hébergée épurée pour parcourir, lire et télécharger des livres électroniques depuis une bibliothèque Calibre existante. Elle propose un lecteur intégré au navigateur, un flux OPDS, la gestion des utilisateurs et la synchronisation Kobo par-dessus l'image amont LinuxServer.io `calibre-web`. Ce module déploie Calibre-Web sur **GKE Autopilot** en s'appuyant sur le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes ; `CalibreWeb_GKE` est un wrapper léger qui fournit la configuration propre à Calibre-Web (image, ports, sondes, câblage du stockage) et transmet tout le reste directement.

Ce guide se concentre sur les services cloud utilisés par Calibre-Web et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Calibre-Web sur RAD, et comparaison {#what-calibre-web-costs-on-rad-and-how-that-compares}

**Calibre-Web sur le module GKE Autopilot de RAD coûte environ 42 $ par mois dans votre propre projet Google Cloud, sans frais de licence supplémentaires** — Calibre-Web est open source. Dans un projet géré par RAD pour vous, le même déploiement est facturé **75 crédits par jour** (environ 2 250 par mois, soit environ 225 $ au prix de la recharge). Vous pouvez aussi consulter le [guide Cloud Run](CalibreWeb_CloudRun.md) pour découvrir l'option la plus économique. Si vous n'avez besoin de Calibre-Web que de temps en temps (études, démo, projet de courte durée), un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui ramène ce montant mensuel à quelques dollars. Voir **Pause it for free**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Calibre-Web étant open source, il n'y a pas de frais de licence. Vous payez pour trois éléments :

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, par déploiement | 75 crédits (7,50 $ au prix de la recharge) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (calendrier UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **42 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé en crédits à l'heure ; RAD affiche **75 crédits par jour**, soit environ 2 250 par mois (environ 225 $ au prix de la recharge ; estimé à partir des prix publics de Google et incluant les frais de cluster) |
| Propriété | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le montant géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit (free tier) de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre du projet personnel. Ce montant est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer, et la confirmation du déploiement ne l'affiche donc pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 1 Go | 36,08 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (suppléments, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon ~73 $ |
| **Total (hors frais de cluster GKE partagés)** | **environ 42 $** |

Ces tarifs sont les mêmes dans la région africa-south1 (Johannesburg).

- **GKE Autopilot ne descend pas à zéro.** Au moins un pod tourne en permanence, le coût ci-dessus s'applique donc que quelqu'un utilise l'application ou non ; des pods supplémentaires ne sont ajoutés qu'en cas de charge.

### Comparaison pour un serveur d'ebooks personnel ou pour petite bibliothèque {#how-it-compares-for-a-personal-or-small-library-ebook-server}

Calibre-Web ne propose pas d'offre hébergée officielle — il est conçu pour fonctionner avec votre propre bibliothèque Calibre existante, la comparaison réaliste est donc un serveur nu :

- Un droplet Hetzner CPX22 ou DigitalOcean (2 vCPU / 4 Go, environ 24 $/mois) ou un e2-standard-2 de GCP (2 vCPU / 8 Go, environ 49 $/mois) le fera tourner confortablement — surdimensionné pour l'empreinte de 1 vCPU / 1 Go de Calibre-Web ici, une classe d'instance plus petite et moins chère conviendrait tout aussi bien.
- Sur un VPS nu, vous êtes propriétaire du système d'exploitation, des correctifs de sécurité et de votre propre politique de sauvegarde. Le module de RAD vous fournit la puissance de calcul, Secret Manager et Cloud Monitoring déjà connectés, moyennant les frais de module et l'utilisation Google Cloud ci-dessus.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Calibre-Web s'exécute dans **un projet géré par RAD pour vous**, la suppression du projet entier — plutôt que la suppression de ce seul module — dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google le conserve, récupérable, pendant 30 jours, et comme la facturation est déjà dissociée, aucun frais n'est prélevé pendant cette attente. Contrairement à la suppression d'un module unique, cela ne supprime pas Cloud SQL, une machine virtuelle ou la ressource de calcul une par une : c'est le projet tout entier qui s'arrête simplement.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Une restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut demander à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Rien n'ayant été détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes, et un Update ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez posséder le projet (et non un projet dont RAD gère uniquement la facturation), le restaurer vous-même dans les 30 jours (passé ce délai, Google le supprime définitivement) et respecter à nouveau le seuil d'admission du palier (100 crédits pour le palier sandbox utilisé par la plupart des sessions d'étude/démo). Google indique que la plupart des services refonctionnent pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois le projet supprimé, même si le projet lui-même est récupérable pendant 30 jours. Copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un bucket hors du projet) avant la suppression s'il s'y trouve quelque chose qui mérite d'être conservé ; pour une installation par défaut sans élément irremplaçable, cela n'a pas d'importance.

Source : [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects).

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois la fenêtre de restauration de 30 jours passée, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.

- **Le coût d'un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 75 crédits (7,50 $) au prix de la recharge. La suppression ne fait faire des économies que si Calibre-Web devait par ailleurs rester inutilisé pendant environ **3 jours ou plus** — dans votre propre projet, cela représente environ 1,40 $ par jour, et dans un projet géré par RAD, cela représente 75 crédits par jour.
- La majeure partie du coût de fonctionnement est généralement constituée par la base de données et/ou la machine virtuelle ou le cluster de fichiers/cache partagés. Ils ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise, de sorte que la suppression de Calibre-Web alors qu'une autre application partage le projet ne permet d'économiser que la partie calcul propre à Calibre-Web.
- **Conservez vos données d'abord.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui. Veillez donc à copier la sauvegarde la plus récente avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur lance une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance l'ensemble des places, soit chaque participant paie pour la sienne. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle ses comptes directement avec le client. Si le portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux de ce dernier.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits journaliers issus de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de pause/restauration et la mise en garde concernant le bucket de sauvegarde ; les prix sont sujets à modification, veuillez vérifier chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Calibre-Web s'exécute en tant que charge de travail unique avec état. Elle ne possède **aucune base de données externe** — l'intégralité de son état (la base de données de l'application, la base de données de métadonnées de la bibliothèque Calibre, la configuration, le cache et les journaux) réside dans des fichiers SQLite internes sous `/config`. Le déploiement assemble un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods Calibre-Web sur le port 8083, 1 vCPU / 1 Go par défaut |
| Type de charge de travail | **StatefulSet** Kubernetes | Sélectionné automatiquement car `stateful_pvc_enabled = true` par défaut |
| Persistance de la configuration et de la bibliothèque | **Persistent Volume** en mode bloc GKE (`standard-rwo`, sur SSD) | Monté sur `/config` ; contient `app.db`, le répertoire `metadata.db` de Calibre, la configuration, le cache et les journaux |
| Stockage d'objets | Cloud Storage | Un bucket dont le suffixe est `storage` est toujours provisionné, mais il n'est **pas monté** tant que le PVC du StatefulSet est utilisé (voir §2.C) |
| Secrets | Secret Manager | `CALIBRE_ADMIN_PASSWORD` généré automatiquement : le premier mot de passe de `admin` (voir §3) |
| Base de données | Aucune | `database_type = "NONE"` ; aucune instance Cloud SQL, utilisateur ou job `db-init` |
| Ingress | Équilibreur de charge simple, ou Kubernetes Gateway API lorsqu'un domaine personnalisé est configuré | `service_type` utilise par défaut `LoadBalancer` (voir §2.E) |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Avec état (stateful), sauvegardé par un PVC par défaut.** `stateful_pvc_enabled = true` et `workload_type` sont laissés à `null`, ce qui se résout automatiquement en `StatefulSet` (conformément au comportement de "sélection automatique du StatefulSet" d'App_GKE). Un véritable PVC de type bloc est utilisé à la place de gcsfuse spécifiquement parce que les fichiers SQLite de Calibre-Web (`app.db`, `metadata.db`) seraient corrompus par le modèle de cohérence assouplie de GCS FUSE.
- **La classe de stockage du PVC utilise des SSD par défaut (`standard-rwo`).** Cela consomme le quota régional `SSD_TOTAL_GB`, qui est restreint sur les projets aux quotas limités. Calibre-Web n'a pas besoin d'IOPS SSD pour sa charge SQLite — envisagez de remplacer `stateful_pvc_storage_class = "rad-hdd-rwo"` par du HDD (`pd-standard`) afin de préserver votre quota SSD pour d'autres applications, tout en conservant l'intégrité du verrouillage en écriture sur périphérique bloc dont SQLite a besoin.
- **Un seul réplica par défaut.** `min_instance_count = 1`, `max_instance_count = 1`. Comme le StatefulSet utilise `volumeClaimTemplates`, chaque réplica obtient son **propre PVC indépendant** — un passage à une échelle supérieure à 1 ne partage pas `/config` entre les pods ; cela duplique silencieusement la bibliothèque et la configuration en copies séparées et non synchronisées par pod. N'augmentez pas `max_instance_count` sans une stratégie de synchronisation externe.
- **Pas de base de données.** `database_type = "NONE"` ; il n'y a pas de job `db-init` et aucune des variables liées à la base de données dans ce module n'est référencée.
- **Pas de Redis.** `enable_redis` est déclaré pour la mise en miroir des variables du socle mais n'est **pas transmis** — `main.tf` force en dur `enable_redis = false` lors de l'appel au socle, quelle que soit la valeur de la variable.
- **`service_type` vaut `LoadBalancer` par défaut.** Le site dispose d'une adresse publique dès le premier déploiement. Pour utiliser votre propre adresse, définissez `application_domains`.
- **`preserve_client_ip` vaut par défaut `true` ici** (autres modules : `false`). Calibre-Web associe chaque session à l'adresse du visiteur. Derrière un équilibreur de charge simple sans ce paramètre, l'adresse change d'une connexion à l'autre et la connexion (sign-in) ne se maintient pas.
- **Le premier administrateur est `admin`, avec un mot de passe généré.** L'image amont démarre avec le mot de passe publiquement connu `admin123`. Avant que le serveur web ne démarre, ce module le remplace par `CALIBRE_ADMIN_PASSWORD` provenant de Secret Manager, sur un nouveau site ainsi que sur un site existant utilisant encore le mot de passe connu. Si cette étape échoue, Calibre-Web ne démarre pas. Un mot de passe défini par vos soins n'est jamais modifié, par conséquent modifier le secret ultérieurement ne modifie pas les identifiants de connexion.
- **Un bucket Cloud Storage est créé mais inutilisé par défaut.** `create_cloud_storage
  = true` provisionne toujours le bucket avec le suffixe `storage`, mais celui-ci n'est monté sur `/config` que lorsque `stateful_pvc_enabled = false` est activé (mode de déploiement). Avec le chemin par défaut StatefulSet/PVC, le bucket existe mais n'est pas attaché à la charge de travail.
- **La version de l'image est épinglée via un ARG de build spécifique à l'application.** Le Dockerfile lit `CALIBREWEB_VERSION` (et non le paramètre générique `APP_VERSION` injecté par le socle) ; lorsque `application_version = "latest"`, le build est épinglé à une version `0.6.24` connue et validée.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — the Calibre-Web StatefulSet {#a-gke-autopilot--the-calibre-web-statefulset}

Les pods Calibre-Web sont planifiés sur Autopilot, qui facture le processeur et la mémoire réellement demandés par les pods. La charge de travail s'exécute en tant que `StatefulSet` (et non en tant que `Deployment`), ce qui lui confère une identité de pod stable et une séquence de redémarrage ordonnée (`stateful_pod_management_policy` vaut par défaut `OrderedReady` lorsqu'il est laissé à `null`).

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Calibre-Web pour accéder aux pods, révisions et événements.
- **CLI :**
  ```bash
  kubectl get statefulset,pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle (scaling) et la sélection du type de charge de travail sont gérés.

### B. Block storage — the `/config` Persistent Volume Claim {#b-block-storage--the-config-persistent-volume-claim}

Les fichiers SQLite de Calibre-Web (`app.db`, le répertoire `metadata.db` de Calibre), la configuration, le cache et les journaux résident sur un PVC de type bloc par pod monté sur `/config` (`stateful_pvc_mount_path`), d'une taille par défaut de `20Gi` (`stateful_pvc_size`) sur la StorageClass `standard-rwo` (SSD `pd-balanced`) (`stateful_pvc_storage_class`).

- **Console :** Kubernetes Engine → Storage (Stockage) → Persistent Volume Claims ; Compute Engine → Storage (Stockage) → Disks (Disques).
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl describe pvc -n "$NAMESPACE" -l app=<application-name>
  gcloud compute disks list --project "$PROJECT" --filter="name~<service-name>"
  ```

Étant donné que les PVC SSD consomment le quota restreint `SSD_TOTAL_GB` et que la réduction à zéro d'une application avec état **conserve** son PVC (seule la suppression du PVC ou de l'espace de noms récupère le quota), vérifiez l'utilisation actuelle avant de lancer une campagne massive d'applications GKE avec état. Consultez [App_GKE](App_GKE.md) pour en savoir plus sur le cycle de vie général des StatefulSets et des PVC.

### C. Cloud Storage {#c-cloud-storage}

Un bucket **Cloud Storage** (portant le suffixe `storage`) est toujours provisionné lorsque `create_cloud_storage = true` (valeur par défaut) est activé et que le compte de service de la charge de travail dispose des droits d'accès, mais il n'est **monté** dans le pod sur `/config` via GCS FUSE que lorsque `stateful_pvc_enabled = false` est défini (c'est-à-dire lors d'une exécution en tant que `Deployment` au lieu de la valeur par défaut `StatefulSet`). Avec la configuration par défaut, le bucket existe mais n'est pas attaché à la charge de travail en cours d'exécution.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
  ```

Consultez [App_GKE](App_GKE.md) pour les montages GCS FUSE et les options CMEK.

### D. Secret Manager {#d-secret-manager}

Un secret Calibre-Web est généré automatiquement et stocké dans Secret Manager : `CALIBRE_ADMIN_PASSWORD` (une valeur aléatoire de 24 caractères, `secret-<prefix>-<app>-admin-password`), injecté dans le conteneur en tant que variable d'environnement secrète. Sur GKE, les secrets sont projetés via le pilote Secret Store CSI / SecretSync ; la clé ne comporte pas de `__`, il s'agit donc d'un `targetKey` valide.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~admin-password"
  gcloud secrets versions access latest --secret=<admin-password-secret-name> --project "$PROJECT"
  ```

Remarque : le secret injecté n'est pas appliqué automatiquement comme identifiant de connexion Calibre-Web — voir la section §3 pour les identifiants réels de première connexion. Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation du Secret Store CSI.

### E. Réseau et ingress {#e-networking--ingress}

`service_type` a pour valeur par défaut **`LoadBalancer`**, de sorte que le site dispose d'une adresse publique dès le premier déploiement. `enable_custom_domain = true` provisionne également une ressource Kubernetes Gateway API ; celle-ci ne route rien tant que vous n'avez pas défini `application_domains` sur un nom d'hôte réel. Définissez `service_type = "ClusterIP"` pour un site accessible uniquement par le cluster.

Conservez `preserve_client_ip = true` (valeur par défaut de ce module) tant que le site est accessible via l'équilibreur de charge simple. Son activation interrompt un site existant pendant environ deux minutes, puis lors des mises à jour ultérieures pendant environ 15 secondes maximum.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) / Gateways ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get svc,gateway,httproute -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les détails concernant les domaines personnalisés, Cloud CDN et les adresses IP statiques.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les flux stdout/stderr des pods sont acheminés vers Cloud Logging ; les métriques GKE vont vers Cloud Monitoring. Les tests de disponibilité (uptime checks) sont désactivés par défaut (`uptime_check_config.enabled = false`).

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards (Tableaux de bord) / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Calibre-Web {#3-calibre-web-application-behaviour}

- **Aucun job d'initialisation par défaut.** `initialization_jobs` a pour valeur par défaut `[]` ; Calibre-Web gère son propre stockage SQLite et ne nécessite aucun amorçage de base de données (il n'y a pas de job `db-init` car `database_type = "NONE"`). Seuls les jobs fournis par l'utilisateur sont exécutés.
- **Image de type wrapper léger, sans point d'entrée personnalisé.** Le Dockerfile est `FROM lscr.io/linuxserver/calibre-web:${CALIBREWEB_VERSION}` sans aucun script de point d'entrée supplémentaire — le processus d'initialisation s6 de LinuxServer s'exécute sans modification. `image_source = "custom"` est défini uniquement pour que le socle construise et mette en miroir l'image dans Artifact Registry.
- **Agencement du stockage au premier démarrage.** L'image LinuxServer rétrograde les privilèges vers l'utilisateur `PUID=1000` et le groupe `PGID=1000` et conserve tout l'état sous `/config` (`app.db`, le répertoire `metadata.db` de Calibre, la configuration, le cache et les journaux). Les livres se trouvent dans `/config/books`, sur le même disque ; `/books` est un lien vers celui-ci. Un nouveau site démarre avec une bibliothèque vide à cet endroit, il n'y a donc aucun assistant à compléter. `stateful_fs_group` a pour valeur par défaut `3000` (selon la convention du chart Helm CalibreWeb) de sorte que le PVC dispose des droits d'écriture pour le groupe.
- **Identifiants de connexion.** L'utilisateur est `admin`, le premier mot de passe est `CALIBRE_ADMIN_PASSWORD` récupéré depuis Secret Manager. Une étape de démarrage de l'image le configure avant que le serveur web ne démarre ; les journaux affichent alors `Now with the password from Secret Manager`.
- **Sondes de santé.** Les sondes de démarrage (startup) et de vivacité (liveness) effectuent toutes deux une requête **HTTP GET sur `/`** (la page de connexion de Calibre-Web), qui renvoie `200` sans authentification requise — les sondes réussissent donc dès que le serveur répond, indépendamment de tout état de connexion.
  Démarrage (Startup) : `initial_delay=15s`, `timeout=5s`, `period=10s`, `failure_threshold=10`.
  Vivacité (Liveness) : `initial_delay=30s`, `timeout=5s`, `period=30s`, `failure_threshold=3`.
- **Contrainte de mise à l'échelle (scaling).** `min_instance_count = 1` / `max_instance_count = 1` par défaut. Le StatefulSet provisionnant un PVC distinct par réplica (`volumeClaimTemplates`), augmenter `max_instance_count` ne dote **pas** les pods d'une bibliothèque partagée — chaque pod obtient son propre répertoire `/config` indépendant et non synchronisé.
- **Vérifier le déploiement :**
  ```bash
  kubectl get statefulset,pods,pvc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl exec -n "$NAMESPACE" <pod-name> -- ls -la /config
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Calibre-Web sont répertoriés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `calibreweb` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag `lscr.io/linuxserver/calibre-web` utilisé comme base de build personnalisé ; `latest` est épinglé à un tag connu et validé (`0.6.24`) au moment du build via l'ARG de build spécifique `CALIBREWEB_VERSION`. |
| `application_display_name` | `Calibre-Web` | Nom convivial à des fins d'affichage. |
| `description` | `Calibre-Web — a web app for browsing, reading and downloading ebooks from a Calibre library.` | Remplit la description de la charge de travail GKE. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `1000m` | 1 vCPU. |
| `memory_limit` | `1Gi` | Limite de mémoire pour le conteneur Calibre-Web. |
| `min_instance_count` / `max_instance_count` | `1` / `1` | Maintenir à 1 — voir la contrainte de scaling au §3 (duplication du PVC par réplica). |
| `container_port` | `8083` | Défini par `CalibreWeb_Common` ; la variable du module n'est pas transmise à App_GKE et n'a aucun effet. |
| `enable_cloudsql_volume` | `false` | Correctement désactivé — Calibre-Web n'utilise pas Cloud SQL. |
| `enable_image_mirroring` | `true` | Met en miroir l'image dans Artifact Registry pour éviter les limitations de taux (rate limits) de Docker Hub. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Accessible de l'extérieur par défaut. Définissez `ClusterIP` et `enable_custom_domain = false` pour un accès strictement interne — voir le §2.E pour le piège d'ingress que cela engendre en combinaison avec `application_domains = []`. |
| `workload_type` | `null` → `StatefulSet` | Résolu automatiquement car `stateful_pvc_enabled = true`. |
| `preserve_client_ip` | `true` | Transmet à Calibre-Web l'adresse réelle du visiteur ; la connexion en dépend derrière l'équilibreur de charge simple. |
| `session_affinity` | `None` | Pas de routage persistant (sticky) par défaut (un réplica unique rend cette option sans objet à l'échelle par défaut). |

### Groupe 7 — Configuration du StatefulSet {#group-7--statefulset-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Provisionne un PVC de type bloc par pod — requis car gcsfuse corromprait les fichiers SQLite de Calibre-Web. |
| `stateful_pvc_size` | `20Gi` | Taille pour `/config` et la bibliothèque Calibre. |
| `stateful_pvc_mount_path` | `/config` | Emplacement où Calibre-Web stocke ses bases de données SQLite, sa configuration, son cache et ses journaux. |
| `stateful_pvc_storage_class` | `standard-rwo` (SSD) | Consomme le quota régional `SSD_TOTAL_GB`. La charge SQLite de Calibre-Web ne nécessite pas d'IOPS SSD — envisagez `rad-hdd-rwo` (HDD `pd-standard`) pour préserver le quota SSD. |
| `stateful_fs_group` | `3000` | Conforme à la convention du chart Helm CalibreWeb afin que le PVC dispose des droits d'écriture pour le groupe par `PUID:PGID=1000:1000`. |

### Group 9 — PodDisruptionBudget {#group-9--poddisruptionbudget}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Activé par défaut (contrairement à la plupart des modules). |
| `pdb_min_available` | `1` | Avec `max_instance_count = 1`, un PDB de `1` bloque effectivement l'éviction volontaire de l'unique pod jusqu'à ce qu'il puisse être replanifié. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` (from `CalibreWeb_Common`) | HTTP `/` | `/` redirige vers la page de connexion, ce que Kubernetes accepte. L'équilibreur de charge sollicite `/login`, car il n'accepte qu'un code `200`. |
| `uptime_check_config.enabled` | `false` | Les tests de disponibilité sont désactivés par défaut. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Le protocole NFS n'est **pas** utilisé par Calibre-Web — la persistance est assurée par le PVC du StatefulSet (ou GCS FUSE en mode de déploiement) à la place. |
| `network_tags` | `["nfsserver"]` | Inclut par défaut le tag `nfsserver` même si le NFS est désactivé par défaut ; sans effet de bord mais uniquement pertinent si vous activez NFS séparément. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les tags de ses machines. |

### Groupe 14 — Cloud Storage {#group-14--cloud-storage}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionne toujours le bucket avec le suffixe `storage`, mais voir le §2.C — il n'est pas monté tant que `stateful_pvc_enabled = true` (valeur par défaut). |

### Groupe 15 — Redis {#group-15--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` (déclaré) | **Inerte** — `main.tf` force en dur `enable_redis = false` lors de l'appel au socle, quelle que soit la valeur de cette variable. Calibre-Web n'utilise pas Redis. |
| `redis_host` / `redis_port` | `""` / `6379` | Déclarées pour la mise en miroir des variables du socle mais **non transmises** à App_GKE. |

### Groupe 16 — Base de données {#group-16--database}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Défini par `CalibreWeb_Common` ; aucune instance Cloud SQL, base de données ou utilisateur n'est créé. Toutes les autres variables `database_*`/`sql_*` de ce groupe sont explicitement indiquées comme "Non référencées" (Not referenced). |

### Groupe 19 — Domaine personnalisé, adresse IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionne la ressource Gateway API, mais ne remplit aucune fonction externe utile sans `application_domains` configuré (voir §2.E). |
| `application_domains` | `[]` | Vide par défaut. À configurer pour servir le site sous votre propre nom d'hôte. |
| `reserve_static_ip` | `true` | Conserve la même adresse pour le site et lui attribue le nom d'hôte par défaut App_GKE `<reserved-ip>.nip.io` avec `service_type = LoadBalancer`. |

Toutes les autres entrées suivent le comportement standard [App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques aux environnements (stages). |
| `service_external_ip` | Adresse IP externe de l'équilibreur de charge (LoadBalancer) (lorsqu'une adresse IP statique est réservée et que `service_type = LoadBalancer`). |
| `service_url` | URL d'accès à Calibre-Web. |
| `calibreweb_admin_password_secret_id` | ID du secret Secret Manager contenant la valeur générée `CALIBRE_ADMIN_PASSWORD` (le premier mot de passe de `admin`). |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de surveillance et canaux. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `initialization_jobs` | Noms de tout job d'initialisation fourni par l'utilisateur (aucun par défaut). |
| `statefulset_name` | Nom du StatefulSet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub pour la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et statut CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* lors du plan — un `StatefulSet` forcé en même temps qu'un paramètre sans état, IAP sans identités autorisées, un `quota_memory_*` fourni sous forme d'entier brut, un `container_port`/`backup_retention_days` hors limites. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant la création de toute la ressource, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `max_instance_count` | `1` | Critique | Chaque réplica de StatefulSet obtient son propre PVC (`volumeClaimTemplates`) — un passage à l'échelle supérieure (scaling up) fragmente `/config` en copies indépendantes et non synchronisées par pod, au lieu d'une bibliothèque partagée. |
| `stateful_pvc_enabled` | `true` (à conserver) | Critique | Le passage au mode `false`/`Deployment` déplace `/config` sur GCS FUSE, ce qui peut corrompre les fichiers SQLite de Calibre-Web (`app.db`, `metadata.db`) en raison de ses schémas d'accès. |
| `preserve_client_ip` | `true` (à conserver) | Élevé | Avec `false` derrière l'équilibreur de charge simple, la session ne se maintient pas : la page suivante redemande le mot de passe. |
| `service_type` + `application_domains` | `LoadBalancer`, ou définir `application_domains` | Élevé | `ClusterIP` avec un `application_domains` vide prive le site de toute adresse en dehors du cluster. |
| `stateful_pvc_storage_class` | `rad-hdd-rwo` (HDD) pour les projets aux quotas contraints | Moyen | Le `standard-rwo` par défaut (SSD) sollicite le quota strict de `SSD_TOTAL_GB` ; une campagne d'applications GKE avec état peut l'épuiser autour de la 8e application. Le passage à zéro (scaling to zero) ne libère **pas** le PVC — seule sa suppression le fait. |
| `CALIBRE_ADMIN_PASSWORD` (généré automatiquement) | Le lire depuis Secret Manager pour la première connexion | Élevé | Il s'agit du mot de passe de `admin` jusqu'à ce que vous le modifiiez dans l'interface. Modifier le secret ultérieurement ne change pas la connexion. |
| `enable_resource_quota` | À comprendre avant l'activation | Moyen | Les variables `quota_cpu_*`/`quota_memory_*`/`quota_max_*` de ce module sont déclarées mais **non transmises** à App_GKE — l'activation du quota utilise les propres valeurs par défaut du socle (4 CPU / 4 Go à 8 Go de mémoire / 20 pods), et non les valeurs définies sur ce module. |
| `enable_redis` | À ignorer — inerte | Faible | `main.tf` code en dur `enable_redis = false` indépendamment de cette variable ; Calibre-Web n'a aucune dépendance envers Redis. |
| `create_cloud_storage` | `false` si vous n'avez pas besoin du bucket de secours | Faible | Avec le chemin StatefulSet par défaut, le bucket `storage` est provisionné mais jamais monté — un coût faible et évitable si vous ne prévoyez pas de passer au mode Deployment. |
| `memory_limit` | `1Gi` (à augmenter pour les bibliothèques volumineuses) | Moyen | Calibre-Web charge les index de bibliothèque/collection en mémoire ; un sous-dimensionnement risque une erreur OOM avec une grande bibliothèque Calibre. |
| `quota_memory_requests` / `_limits` (au niveau du socle, en activant les quotas directement sur App_GKE) | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont traités comme des octets et bloquent toute planification de pod dans l'espace de noms. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity,
mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez la section **[App_GKE](App_GKE.md)**.
La configuration applicative spécifique à Calibre-Web partagée entre les variantes de plateforme
est décrite dans **[CalibreWeb_Common](CalibreWeb_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Calibre-Web sur GKE Autopilot](../labs/CalibreWeb_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Calibre-Web sur Google Cloud Run](CalibreWeb_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Calibre-Web Common — Configuration applicative partagée](CalibreWeb_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Komga sur GKE Autopilot](Komga_GKE.md), [Kavita sur GKE Autopilot](Kavita_GKE.md), [Audiobookshelf sur GKE Autopilot](Audiobookshelf_GKE.md), [Navidrome sur GKE Autopilot](Navidrome_GKE.md) dans la solution **Digital Library**.
