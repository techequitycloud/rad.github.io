---
title: "Beszel on GKE Autopilot"
description: "Référence de configuration pour déployer Beszel sur GKE Autopilot avec le module RAD — variables, architecture, mise en réseau et opérations."
---

<!-- translated-from: docs/modules/Beszel_GKE.md @ 2ea88681 sha256:99540abb7721 -->

# Beszel on GKE Autopilot {#beszel-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Beszel_GKE.png" alt="Beszel sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Beszel est un hub de surveillance de serveurs open source et léger, proposant des métriques de ressources historiques, des statistiques de conteneurs Docker et des alertes configurables, le tout basé sur PocketBase (Go avec une base de données SQLite intégrée). Ce module déploie le hub Beszel sur **GKE Autopilot** par-dessus le module socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Beszel, ainsi que sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Beszel sur RAD et comment cela se compare {#what-beszel-costs-on-rad-and-how-that-compares}

**Beszel sur le module GKE Autopilot de RAD coûte environ 42 $ par mois dans votre propre projet Google Cloud, sans frais de licence supplémentaires** — Beszel est open source. Dans un projet géré par RAD pour vous, le même déploiement est facturé **75 crédits par jour** (environ 2 250 par mois, soit environ 225 $ au prix de la recharge). Vous pouvez également consulter le [guide Cloud Run](Beszel_CloudRun.md) pour découvrir l'option la moins coûteuse. Si vous n'avez besoin de Beszel que de manière occasionnelle (études, démonstration, projet de courte durée), un projet géré par RAD peut être supprimé puis restauré dans un délai de 30 jours sans frais supplémentaires, ce qui ramène ce montant mensuel à quelques dollars. Voir **Le suspendre gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Beszel étant open source, il n'y a pas de frais de licence. Vous payez pour trois éléments :

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, par déploiement | 75 crédits (7,50 $ au prix de la recharge) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civil UTC) gratuites puis 2 crédits chacune, aucun frais pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **42 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé en crédits à l'heure ; RAD affiche **75 crédits par jour**, soit environ 2 250 par mois (environ 225 $ au prix de la recharge ; estimé à partir des prix publics de Google, incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le montant géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre estimé pour votre propre projet. Ce montant est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer ; par conséquent, la confirmation du déploiement ne l'indique pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exonéré de frais de module, quel que soit leur montant : une seule fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins dans le cadre d'un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet ; ainsi, une deuxième application n'ajoute pas une deuxième base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 1 Go | 36,08 $ |
| Cloud NAT et mise en réseau | 5 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon ~73 $ |
| **Total (hors frais de cluster GKE partagés)** | **environ 42 $** |

Ces prix sont identiques dans la région africa-south1 (Johannesburg).

- **GKE Autopilot ne passe pas à zéro.** Au moins un pod s'exécute en permanence ; par conséquent, le coût ci-dessus s'applique que des utilisateurs utilisent ou non l'application. Des pods supplémentaires ne sont ajoutés qu'en cas de charge.

### Comment cela se compare pour la surveillance d'un petit parc de serveurs {#how-it-compares-for-monitoring-a-small-server-fleet}

Beszel est fourni uniquement sous forme de binaire ou d'image Docker auto-hébergée — le projet ne vend pas de version hébergée, la comparaison honnête est donc un serveur nu :

- Un droplet Hetzner CPX22 ou DigitalOcean (2 vCPU / 4 Go, environ 24 $ / mois) ou un GCP Compute Engine e2-standard-2 (2 vCPU / 8 Go, environ 49 $ / mois) ferait tourner Beszel confortablement — en réalité, il serait surdimensionné, l'empreinte propre de Beszel étant ici de seulement 1 vCPU / 1 Go ; une classe d'instance plus petite et moins chère conviendrait donc tout aussi bien.
- La différence réside dans ce qui est géré pour vous : sur un VPS nu, vous êtes responsable du système d'exploitation, des correctifs de sécurité et de votre propre stratégie de sauvegarde. Le module de RAD vous fournit la puissance de calcul, Secret Manager et Cloud Monitoring déjà configurés, moyennant les frais de module et l'utilisation de Google Cloud ci-dessus.

### Le suspendre gratuitement : supprimer un projet géré par RAD, le restaurer lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Beszel s'exécute dans **un projet géré par RAD pour vous**, la suppression de l'ensemble du projet — plutôt que la suppression de ce seul module — dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google le conserve de manière récupérable pendant 30 jours et, la facturation étant déjà dissociée, aucun frais n'est généré pendant cette période. Contrairement à la suppression d'un seul module, cela ne détruit pas Cloud SQL, les machines virtuelles ou les ressources de calcul une par une : l'ensemble du projet s'arrête tout simplement.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront exploitables après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de procéder à une suppression, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **La restauration est une vérification, pas un reconstruction.** Dans un délai de 30 jours, le propriétaire du projet peut demander à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis d'exécuter **Update** (Mettre à jour) sur chaque déploiement pour confirmer que tout est revenu. Rien n'ayant été individuellement détruit, cette mise à jour retrouve les ressources déjà présentes, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement — et satisfaire de nouveau au seuil d'admission du palier (100 crédits, ce qui correspond au palier bac à sable utilisé pour la plupart des études et des démonstrations). Selon Google, la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce de Cloud Storage, telle que configurée par le module) ; ne comptez donc pas dessus une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours. Copiez une sauvegarde en lieu sûr (sur Google Drive ou dans un bucket situé en dehors du projet) avant de la supprimer s'il s'y trouve des éléments irremplaçables ; pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

Source : [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects).

### Ne payer que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois la fenêtre de restauration de 30 jours passée, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.

- **Ce que coûte un redéploiement.** De nouveau les frais de module (les builds sont inclus) : 75 crédits (7,50 $) au prix de la recharge. La suppression permet de réaliser des économies uniquement si Beszel devait autrement rester inutilisé pendant environ **3 jours ou plus** — dans votre propre projet, cela représente environ 1,40 $ par jour, et dans un projet géré par RAD, cela représente 75 crédits par jour.
- La majeure partie du coût de fonctionnement est généralement constituée par la base de données et/ou la machine virtuelle ou le cluster de fichiers/cache partagé. Ceux-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise ; par conséquent, supprimer Beszel alors qu'une autre application partage le projet ne permet d'économiser que la part de calcul propre à Beszel.
- **Conservez d'abord les données.** Les sauvegardes nocturnes sont envoyées dans un bucket à l'intérieur du déploiement et sont supprimées avec lui ; veillez donc à copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour un groupe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant une durée allant de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour l'ensemble de la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance l'ensemble, soit chaque participant paie pour sa propre utilisation. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle directement ses comptes avec le client. Si le solde du portefeuille faibli, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux de ce dernier.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud issus de l'API Cloud Billing Catalog ; frais de RAD et estimation des crédits quotidiens sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la période de suspension/restauration et la mise en garde concernant le bucket de sauvegarde ; les prix étant susceptibles d'évoluer, vérifiez chaque source avant de vous fier à un montant.

## 1. Vue d'ensemble {#1-overview}

Beszel s'exécute sous la forme d'un **StatefulSet** Kubernetes à réplica unique sur Autopilot, exposant son interface web et son API REST sur le port 8090 et persistant l'ensemble de son état sur un volume persistant de type bloc monté à l'emplacement `/beszel_data`. Le déploiement associe un ensemble volontairement restreint de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pod Go unique, StatefulSet, 1 vCPU / 1 Go par défaut, port 8090 |
| Base de données | **Aucune** | Beszel intègre sa propre base de données PocketBase/SQLite — aucune instance Cloud SQL n'est provisionnée |
| Stockage persistant | Persistent Disk (PVC) | PVC de type bloc de 20 Go à l'emplacement `/beszel_data` pour l'ensemble de l'état (StatefulSet) |
| Cache & file d'attente | **Aucun** | Beszel n'utilise pas Redis ; `enable_redis` est explicitement désactivé |
| Secrets | Secret Manager | Mot de passe généré du premier administrateur |
| Ingress | Cloud Load Balancing | Public par défaut via une passerelle (Gateway) avec HTTPS sur `<reserved-ip>.nip.io` ; domaine personnalisé facultatif |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de base de données, pas de Redis.** Beszel est autonome — `database_type = "NONE"`, `enable_cloudsql_volume = false` et `enable_redis = false`. Tout l'état réside dans la base de données SQLite intégrée sous `/beszel_data`.
- **StatefulSet avec un PVC de type bloc par défaut.** `stateful_pvc_enabled = true` (valeur par défaut de GKE), si bien que `workload_type` se résout automatiquement en `StatefulSet` et qu'un Persistent Disk de 20 Go est monté à l'emplacement `/beszel_data`. Un PVC de type bloc constitue le support persistant adapté pour SQLite (contrairement à un montage de fichiers réseau). Le PVC couvrant `/beszel_data`, le volume GCS FUSE situé au même chemin est désactivé afin d'éviter un double montage.
- **Un réplica unique est un choix délibéré.** `min_instance_count = max_instance_count = 1`. Beszel est une application à écriture unique (un seul fichier SQLite) ; ne **modifiez pas** le nombre de réplicas.
- **Mise à jour de type `Recreate`.** Un seul pod peut s'approprier le PVC SQLite à la fois ; le StatefulSet remplace le pod plutôt que d'en exécuter deux simultanément sur le même volume.
- **Port 8090.** Le hub de Beszel écoute sur le port 8090 ; le port du conteneur et les sondes sont configurés en conséquence.
- **Public par défaut.** `enable_custom_domain = true` crée une passerelle publique avec HTTPS. En l'absence de `application_domains`, l'adresse `<reserved-ip>.nip.io` est utilisée. Pour conserver le site en interne, définissez `enable_custom_domain = false` et `service_type = "ClusterIP"` ; `ClusterIP` seul ne suffit pas.
- **Chemin de santé `/api/health`.** Les sondes de démarrage et de vivacité interrogent l'endpoint de santé public et non authentifié du hub (renvoie 200 lorsqu'il est prêt).
- **L'administrateur existe avant que le site ne soit accessible.** Un nouveau site démarre avec un administrateur dont l'e-mail de connexion est `admin_email` (par défaut `admin@example.com`) et un mot de passe généré dans Secret Manager (sortie `admin_password_secret`), afin qu'aucun visiteur ne puisse s'approprier le site. Un site configuré antérieurement conserve ses comptes et mots de passe ; pour celui-ci, ce secret n'est pas utilisé.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Beszel {#a-gke-autopilot--the-beszel-workload}

Beszel est planifié en tant que StatefulSet à réplica unique sur Autopilot, qui facture le processeur et la mémoire réellement demandés par le pod. L'application étant à écriture unique, elle ne fait pas l'objet d'un dimensionnement horizontal.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Beszel pour afficher le pod, le StatefulSet et les événements. Kubernetes Engine → Services & Ingress indique comment le service est exposé.
- **CLI :**
  ```bash
  kubectl get statefulset,pods,svc,pvc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=beszel
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, l'autoscaling et le type de charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Persistent Disk (PVC) — the `/beszel_data` volume {#b-persistent-disk-pvc--the-beszel_data-volume}

L'intégralité de l'état de Beszel (la base de données SQLite, la configuration importée et les métriques historiques) réside sur un volume persistant de type bloc réclamé par le StatefulSet et monté à l'emplacement `/beszel_data` (20 Go par défaut).

- **Console :** Kubernetes Engine → Storage (Stockage) → Persistent Volume Claims ; Compute Engine → Disks (Disques).
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl describe pvc -n "$NAMESPACE" <pvc-name>
  gcloud compute disks list --project "$PROJECT" --filter="name~beszel"
  ```

> **Attention :** Ce PVC **est** la base de données. Supprimer le StatefulSet avec son PVC, ou supprimer le disque sous-jacent, efface tout l'historique de surveillance ainsi que le compte administrateur. Consultez [App_GKE](App_GKE.md) pour plus de détails sur les StatefulSets et les classes de stockage.

### C. Secret Manager {#c-secret-manager}

Le mot de passe généré du premier administrateur est stocké en tant que `secret-<prefix>-<app>-admin-password` ; la sortie `admin_password_secret` indique le nom du secret. Il n'est lu que tant que le site ne comporte aucun utilisateur : un mot de passe modifié ultérieurement dans Beszel n'est pas réécrit dans Secret Manager, et la modification du secret ne modifie pas Beszel. Il n'y a pas de clé de chiffrement, de secret JWT ou de mot de passe de base de données à gérer (la base SQLite est intégrée).

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~beszel"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration de Secret Store CSI si vous ajoutez des secrets via `secret_environment_variables`.

### D. Réseau et ingress {#d-networking--ingress}

Par défaut, une passerelle publique avec HTTPS sur `<reserved-ip>.nip.io` mène au site (`enable_custom_domain = true`) ; le service sous-jacent est `ClusterIP`. Définissez `application_domains` pour utiliser votre propre domaine. Pour conserver le site en interne, définissez `enable_custom_domain = false` et `service_type = "ClusterIP"`. Les agents distants doivent pouvoir joindre le hub.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails relatifs aux adresses IP statiques.

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

La sortie standard et l'erreur standard (stdout/stderr) des pods sont acheminées vers Cloud Logging ; les métriques GKE sont transmises à Cloud Monitoring, avec des tests de disponibilité (uptime checks) et des politiques d'alerte facultatifs. (Notez que Beszel est lui-même un produit de surveillance — la surveillance GCP observe ici le *hub*, et non les machines surveillées par Beszel.)

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards (Tableaux de bord) / Alerting (Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Beszel {#3-beszel-application-behaviour}

- **Pas de job d'initialisation ; le schéma est autogéré.** Beszel crée et migre automatiquement sa base de données PocketBase/SQLite intégrée lors du premier démarrage (et lors de chaque mise à niveau de version). Il n'y a aucun job `db-init` car il n'y a pas de base de données externe.
- **L'état réside sur le PVC de type bloc.** Tout ce qui se trouve sous `/beszel_data` — la base de données SQLite, la configuration et les métriques historiques — est conservé sur le volume persistant. Les redémarrages de pods et les mises à niveau de version rattachent le même PVC, préservant ainsi l'historique.
- **Première connexion.** Accédez à l'URL du service, connectez-vous avec `admin_email` et le mot de passe provenant du secret désigné par la sortie `admin_password_secret`, puis modifiez le mot de passe. Si le conteneur ne parvient pas à déterminer si le site possède un administrateur, il s'arrête et redémarre en boucle au lieu d'ouvrir le site. Une fois connecté, ajoutez les systèmes à surveiller et installez l'agent Beszel sur chacun d'eux (le hub affiche la commande d'installation de l'agent ainsi que la clé publique).
- **Écrivain unique — ne procédez pas à un passage à l'échelle horizontal.** Un seul fichier SQLite sur un seul PVC signifie qu'un seul pod peut écrire. `min = max = 1`, et un seul pod peut s'approprier le PVC à la fois. Une règle de validation au moment du plan rejette `min_instance_count > max_instance_count`.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/api/health`, qui renvoie `200` une fois que le hub est prêt. Vérifiez le port et les variables d'environnement injectés :
  ```bash
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- env | grep -i port
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Beszel sont répertoriés ; tous les autres paramètres sont hérités d'[App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe — Identité de l'application {#group--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `beszel` | Nom de base des ressources. Ne le modifiez pas après le premier déploiement. |
| `application_version` | `latest` | Tag de l'image Beszel. `latest` résout l'image de base vers le tag épinglé `0.21.2` ; définissez un tag explicite pour contrôler les mises à niveau. |
| `admin_email` | `admin@example.com` | E-mail de connexion du premier administrateur. Utilisé uniquement tant que le site ne comporte aucun utilisateur. |

### Groupe — Exécution et mise à l'échelle {#group--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | Processeur (CPU) par pod ; Beszel étant léger, 1 vCPU est amplement suffisant. |
| `memory_limit` | `1Gi` | Mémoire par pod ; 512 Mo à 1 Go est une valeur typique. |
| `min_instance_count` | `1` | Maintenu à 1 — un seul écrivain SQLite. |
| `max_instance_count` | `1` | **Ne l'augmentez pas.** L'utilisation de plus d'un pod corrompt la base de données SQLite partagée. |
| `enable_cloudsql_volume` | `false` | Aucun sidecar Cloud SQL Auth Proxy ; Beszel utilise une base SQLite intégrée. |
| `enable_image_mirroring` | `true` | Met en miroir l'image Beszel dans Artifact Registry. |

### Groupe — Backend GKE et cluster {#group--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Interne par défaut ; exposez le service via un domaine personnalisé / LoadBalancer pour les agents externes. |
| `workload_type` | `null` → `StatefulSet` | Se résout automatiquement en `StatefulSet` car `stateful_pvc_enabled = true`. |
| `session_affinity` | `None` | Pod unique, le routage persistant (sticky) n'est donc pas nécessaire. |

### Groupe — StatefulSet {#group--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Beszel est doté d'un état — un PVC de type bloc prend en charge sa base de données SQLite. |
| `stateful_pvc_size` | `20Gi` | Taille du PVC par pod pour `/beszel_data`. |
| `stateful_pvc_mount_path` | `/beszel_data` | Chemin de montage pour la base de données SQLite et l'historique des métriques. |

### Groupe — Stockage et système de fichiers {#group--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | NFS est désactivé ; Beszel persiste ses données sur le PVC de type bloc, et non sur NFS. |
| `gcs_volumes` | `[]` | Montages GCS Fuse supplémentaires (le volume GCS `/beszel_data` est désactivé lorsque le PVC est utilisé). |
| `create_cloud_storage` | `true` | Provisionne les bucket(s) de stockage déclarés. |

### Groupe — Cache et file d'attente Redis {#group--redis-cache--queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` (effectif) | La variable elle-même a pour valeur par défaut `true`, mais le paramètre `main.tf` du wrapper force la valeur `enable_redis = false` lors de l'appel au socle et ne transmet jamais `var.enable_redis` — Beszel n'utilise pas Redis. |

### Groupe — Observabilité et santé {#group--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/health` délai de 15s | Sonde de démarrage ; fenêtre de 55 tentatives pour la création du schéma au premier démarrage. |
| `liveness_probe` | HTTP `/api/health` délai de 30s | Sonde de vivacité. |
| `uptime_check_config` | `{ enabled=false, path="/api/health" }` | Test de disponibilité Cloud Monitoring facultatif ciblant le hub. |

Tous les autres paramètres suivent le comportement standard d'[App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | Adresse ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances des adresses ClusterIP pour les services spécifiques à chaque environnement. |
| `service_external_ip` | Adresse IP externe du LoadBalancer (lorsqu'une adresse IP statique est réservée). |
| `service_url` | URL pour accéder à Beszel. |
| `statefulset_name` | Nom du StatefulSet Beszel. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État et canaux de surveillance (monitoring). |
| `initialization_jobs` | Noms des éventuels jobs de configuration (aucun par défaut). |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (`admin_email`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster ou la charge de travail est prêt. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | État des journaux d'audit et de CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur du socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment de l'établissement du plan — IAP sans identités autorisées, type de charge de travail `Deployment` combiné avec `stateful_pvc_enabled = true`, valeurs de mémoire ResourceQuota exprimées en unités binaires, `min_instance_count > max_instance_count`. Une configuration non valide provoque l'échec du **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée ; par conséquent, la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| PVC du StatefulSet / disque sous-jacent | Ne jamais supprimer | Critique | Le PVC **est** la base de données SQLite — sa suppression efface tout l'historique de surveillance et le compte administrateur. |
| `max_instance_count` | `1` | Critique | L'exécution de plus d'un pod sur le PVC SQLite partagé provoque des conflits de verrouillage et la corruption de la base de données. |
| `stateful_pvc_enabled` | `true` | Critique | Sa désactivation supprime le volume de blocs persistant, entraînant la perte de l'état SQLite lors du redémarrage du pod. |
| `workload_type` | conserver `null` (→ StatefulSet) | Élevé | Définir `Deployment` avec `stateful_pvc_enabled = true` provoque l'échec d'une règle de validation au moment du plan. |
| `enable_cloudsql_volume` / `database_type` | `false` / pas de SQL | Élevé | Beszel ne dispose pas de base de données externe ; activer Cloud SQL provisionne une instance inutilisée et configure mal le démarrage. |
| `enable_custom_domain` | `true` (par défaut) | Élevé | Avec `false` et `service_type = "ClusterIP"`, les agents distants situés en dehors du cluster ne peuvent pas joindre le hub. |
| `enable_iap` | uniquement pour l'interface web, jamais avec des agents extérieurs à Google | Élevé | IAP bloque toutes les requêtes non authentifiées, y compris la transmission des métriques par les agents. |
| `quota_memory_requests` / `_limits` | unités binaires (`1Gi`, `1024Mi`) | Critique | Des nombres entiers bruts sont interprétés comme des octets et bloquent la planification de tous les pods dans l'espace de noms. |
| `container_port` | `8090` | Moyen | Le hub n'écoute que sur le port 8090 ; le modifier sans aligner l'image rompt les sondes et le service. |
| `application_version` | épingler explicitement | Moyen | `latest` résout l'image de base vers le tag épinglé `0.21.2` ; épinglez un tag réel pour contrôler les mises à niveau et les migrations de schémas. |
| Premier administrateur | Se connecter avec `admin_email` et modifier le mot de passe généré | Moyen | Le mot de passe reste lisible dans Secret Manager pour toute personne ayant accès aux secrets du projet tant qu'il n'est pas modifié dans l'interface web. |

---

Pour en savoir plus sur le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, autoscaling, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à Beszel partagée avec la variante Cloud Run est décrite dans **[Beszel_Common](Beszel_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Beszel on GKE Autopilot](../labs/Beszel_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Beszel on Google Cloud Run](Beszel_CloudRun.md) — la même application sur Cloud Run, pour les cas où vous avez besoin de l'autre cible de déploiement.
- [Beszel Common — Shared Application Configuration](Beszel_Common.md) — la configuration partagée par les deux cibles de déploiement.
