---
title: "Hoppscotch on GKE Autopilot"
description: "Configuration reference for deploying Hoppscotch on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Hoppscotch_GKE.md @ 2ea88681 sha256:848128abf72d -->

# Hoppscotch on GKE Autopilot {#hoppscotch-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Hoppscotch_GKE.png" alt="Hoppscotch on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Hoppscotch est une plateforme de développement d'API open source de type Postman permettant de concevoir, d'envoyer et d'inspecter des requêtes HTTP, GraphQL et WebSocket directement depuis le navigateur. Ce module déploie le **frontend Hoppscotch auto-hébergé** sous forme d'application monopage (SPA) sans état sur **GKE Autopilot**, au-dessus du socle [App_GKE](App_GKE.md) qui provisionne et gère l'infrastructure Google Cloud et Kubernetes partagée.

Ce guide se concentre sur les services cloud utilisés par Hoppscotch ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Hoppscotch sur RAD, et comment cela se compare {#what-hoppscotch-costs-on-rad-and-how-that-compares}

**Hoppscotch sur le module GKE de RAD coûte environ 24 $ par mois dans votre propre projet, plus des frais de module de 40 crédits (4 $) par déploiement.** Si vous n'en avez besoin que ponctuellement, consultez la section « Mettre en pause gratuitement » ci-dessous pour cesser de payer sans perdre votre configuration. Hoppscotch est également disponible en tant que module Cloud Run, qui représente l'option la plus économique (environ 17 $/mois) car il passe à zéro entre les requêtes au lieu de mobiliser l'allocation d'un cluster — consultez le guide Cloud Run sauf si vous utilisez déjà GKE Autopilot pour d'autres applications.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD |
|---|---|---|
| Frais de module, par déploiement | 40 crédits (4,00 $) | 36 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (calendrier UTC) gratuites puis 2 crédits chacune, et aucun frais pour la suppression ou l'échec d'un build (jusqu'à 10 builds échoués par jour UTC). Les sessions de lab et les projets clients constituent une exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, soit environ **24,04 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **62 crédits par jour**, soit environ 1 860 par mois (environ 186 $ au tarif des recarches ; estimé à partir des prix publics de Google et incluant les frais de cluster) |
| Propriété | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console, et un solde minimum de crédits achetés est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre pour le projet géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, l'offre gratuite de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre estimé pour votre propre projet. Ce montant est calculé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer précisément ; il n'est donc pas affiché lors de la confirmation du déploiement. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans le cadre d'une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins dans le cadre d'un abonnement. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet ; ainsi, une seconde application n'ajoute pas de seconde base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 0,5 vCPU / 0,5 Go | 18,04 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon ~73 $ |
| **Total** | **environ 24,04 $** |

### Comment cela se compare {#how-it-compares}

- Il n'existe pas de solution SaaS hébergée officielle pour le frontend Hoppscotch auto-hébergé qui permette une comparaison directe — les offres cloud de Postman constituent un produit fermé différent —, la comparaison la plus honnête est donc celle d'un serveur nu (bare metal / VPS).
- Le frontend de Hoppscotch est léger (1 vCPU, 0,5 Go), de sorte qu'un VPS moins cher ou plus petit que ceux présentés ci-dessous suffit à l'exécuter ; à titre de référence, un droplet Hetzner CPX22 ou DigitalOcean 2 vCPU / 4 Go coûte environ 24 $/mois et une instance GCP Compute Engine e2-standard-2 environ 49 $/mois.
- Ce que RAD apporte par rapport à un VPS nu inclut la gestion des certificats TLS, un accès délimité par l'IAM, Secret Manager et la surveillance (monitoring) ; ce module ne comportant pas de base de données à administrer, l'écart réside principalement dans l'identité et l'observabilité plutôt que dans l'administration de bases de données.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Hoppscotch s'exécute dans un projet géré par RAD et que vous prévoyez d'y revenir — entre deux cours, lors d'une période creuse ou tout simplement si vous ne savez pas encore si vous en aurez besoin le mois prochain —, c'est la meilleure option, et elle ne coûte presque rien.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera utilisable après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant de procéder à une suppression, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet : il s'agit de la suppression douce (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression de Hoppscotch en tant que module isolé, cela ne supprime pas un à un le pod GKE, le réseau et le stockage — l'ensemble du projet s'arrête simplement et aucun frais n'est facturé pendant cette période, puisque la facturation a été dissociée.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis vous invite à exécuter un Update sur chaque déploiement pour confirmer que tout est revenu en ordre. Rien n'ayant été individuellement détruit, cet Update retrouve les mêmes ressources déjà en place — il s'agit d'une vérification et non d'un re-build, et un Update ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Prérequis : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez effectuer la restauration vous-même dans les 30 jours — passé ce délai, Google supprime définitivement le projet —, et la restauration est assimilée à la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours respecter le plancher du palier (100 crédits pour le palier bac à sable que la plupart utilisent). Selon Google, la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

Un point important à noter : les sauvegardes nocturnes sont écrites dans un bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce de Cloud Storage, telle qu'elle est configurée par le module). Par conséquent, ne comptez pas sur ce bucket une fois que vous avez supprimé le projet, même si le projet lui-même reste récupérable pendant 30 jours. Hoppscotch ne conservant que très peu d'état côté serveur (les collections et environnements résident principalement dans le navigateur), il y a peu de données à perdre pour une installation par défaut.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois la période de 30 jours susmentionnée écoulée, la solution de repli consiste à supprimer purement et simplement Hoppscotch et à le redéployer ultérieurement.

- **Coût d'un redéploiement :** les frais de module s'appliquent à nouveau (les builds sont inclus) — les frais de module indiqués ci-dessus.
- **Quand est-ce intéressant :** la suppression permet de réaliser des économies uniquement si Hoppscotch devait autrement rester inutilisé pendant environ 6 jours ou plus dans votre propre projet (moins d'un jour dans un projet géré par RAD, étant donné que le tarif journalier géré de GKE est relativement élevé pour cette application). La majeure partie du coût de fonctionnement provient ici des frais de gestion du cluster GKE partagé et du NAT ; par conséquent, la suppression de Hoppscotch seul ne permet d'économiser que la part de son propre pod si d'autres applications partagent le cluster.
- **Conservez vos données au préalable.** Les sauvegardes nocturnes sont écrites dans un bucket inclus dans le déploiement, et ce bucket est supprimé avec lui — veillez à copier la dernière sauvegarde (sur Google Drive ou dans un bucket que vous conservez) avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (pour la formation).** Un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance l'ensemble des places, soit chaque participant règle sa part. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés (pour les cabinets de conseil).** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle les comptes directement avec le client. Si le solde du portefeuille faibli, la facturation s'interrompt et les données sont conservées, de sorte que personne ne reçoit de facturation imprévue. À la fin, le partenaire transfère le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud issus de l'API Cloud Billing Catalog ; frais de RAD et estimation des crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Google Cloud : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de mise en pause et de restauration. Les prix sont susceptibles d'évoluer ; veuillez vérifier chaque source avant de vous baser sur un montant.

---

## 1. Vue d'ensemble {#1-overview}

Hoppscotch s'exécute sous la forme d'une application web monopage statique (servie par Caddy) au sein d'un Deployment sur GKE Autopilot. Elle est délibérément **sans état (stateless)** — pas de base de données, pas de cache, pas de stockage persistant —, de sorte que le déploiement assemble un ensemble réduit de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods SPA statiques sur le port 3000 ; mise à l'échelle horizontale automatique ; min 1 réplica |
| Image de conteneur | Artifact Registry + Cloud Build | Build personnalisé léger `FROM hoppscotch/hoppscotch-frontend`, mis en miroir dans Artifact Registry |
| Ingress | Cloud Load Balancing | Service LoadBalancer externe avec une IP statique réservée par défaut |
| Secrets | Secret Manager | **Aucun secret spécifique à l'application** — Hoppscotch ne requiert aucun secret |
| Observabilité | Cloud Logging & Monitoring | Journaux des pods, métriques GKE, test de disponibilité (uptime check) et alertes facultatifs |

Services délibérément **non** utilisés : **Cloud SQL** (`database_type = "NONE"`, appliqué par une règle au moment du plan), **Cloud Storage** (aucun bucket) et **Redis** (désactivé par défaut ; le frontend statique ne dispose d'aucune limitation de débit ni de file d'attente côté serveur à alimenter).

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Aucune base de données, jamais — et cela est strictement appliqué.** `database_type = "NONE"` et `enable_cloudsql_volume = false`. Une condition préalable au moment du plan (`validation.tf`) **provoque l'échec du plan** si `database_type` est défini sur autre chose que `NONE`, empêchant ainsi un opérateur de provisionner par inadvertance une instance Cloud SQL inutilisée. Hoppscotch conserve tout son état dans le **stockage local du navigateur**.
- **L'image dédiée au frontend est utilisée à dessein.** L'image tout-en-un `hoppscotch/hoppscotch` intègre un backend NestJS qui `exit(1)` sans `DATABASE_URL`. Ce module utilise `hoppscotch/hoppscotch-frontend`, qui sert la SPA sur le port 3000 sans nécessiter de backend.
- **`HOPPSCOTCH_VERSION`, et non `APP_VERSION`, épingle l'image.** Un build personnalisé définit un ARG `HOPPSCOTCH_VERSION` spécifique à l'application afin que l'élément `APP_VERSION` injecté par le socle n'écrase pas le tag ; `application_version = "latest"` se résout vers un tag épinglé et validé au moment du build.
- **Un LoadBalancer avec une IP statique réservée constitue le comportement par défaut.** `service_type =
  "LoadBalancer"` et `reserve_static_ip = true`, ce qui permet à l'adresse externe de survivre aux redéploiements.
- **Un réplica minimum est maintenu** (`min_instance_count = 1` ; GKE ne prenant pas en charge l'échelle à zéro), garantissant que la SPA reste joignable en permanence. `max_instance_count = 3` par défaut et peut être augmenté sans risque — il n'y a pas d'état partagé à coordonner.
- **Un Deployment sans état, et non un StatefulSet.** `workload_type` n'est pas défini (se résout à `Deployment`) et `stateful_pvc_enabled` n'est pas défini ; la SPA ne nécessite aucun volume par pod.
- **`session_affinity = "None"`.** Le bundle statique est identique sur chaque pod, rendant le routage persistant (sticky routing) inutile.
- **Aucun secret ni bucket de stockage** n'est provisionné par ce module.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Hoppscotch {#a-gke-autopilot--the-hoppscotch-workload}

Les pods Hoppscotch sont planifiés sur Autopilot, qui facture le processeur et la mémoire réellement demandés par les pods. Le Horizontal Pod Autoscaling dimensionne le Deployment entre le nombre minimal (`1`) et maximal de réplicas. Le conteneur écoute sur le **port 3000** et répond à `GET /` en renvoyant l'interface utilisateur de l'application (HTTP 200).

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Hoppscotch pour afficher les pods et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **Ligne de commande :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Container image — Artifact Registry & Cloud Build {#b-container-image--artifact-registry--cloud-build}

Puisque `container_image_source = "custom"`, l'image est construite par Cloud Build à partir du build léger `Dockerfile` (`FROM hoppscotch/hoppscotch-frontend:${HOPPSCOTCH_VERSION}`) et poussée vers Artifact Registry (la mise en miroir des images est activée par défaut). Les images personnalisées ou mises en miroir sont récupérées avec `imagePullPolicy=Always` sur GKE, garantissant qu'un tag reconstruit n'est jamais servi de manière obsolète depuis le cache d'un nœud.

- **Console :** Artifact Registry → Repositories ; Cloud Build → History.
- **Ligne de commande :**
  ```bash
  gcloud builds list --project "$PROJECT" --region "$REGION" --limit 5
  gcloud artifacts docker images list \
    "$REGION-docker.pkg.dev/$PROJECT/<repo>" --project "$PROJECT" \
    --include-tags --filter="package~hoppscotch"
  # Confirm the image the running pod actually pulled:
  kubectl get deploy -n "$NAMESPACE" -o jsonpath='{.items[0].spec.template.spec.containers[0].image}'
  ```

### C. Secret Manager {#c-secret-manager}

Hoppscotch ne provisionne **aucun secret applicatif** — `secret_ids` est vide, de sorte qu'aucun volume Secret Store CSI n'est monté pour ce module. Vous pouvez toujours mapper vos propres références de variables d'environnement vers Secret Manager via `secret_environment_variables` si vous étendez le déploiement, mais rien n'est requis.

- **Console :** Security (Sécurité) → Secret Manager.
- **Ligne de commande :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~hoppscotch"
  ```

Consultez [App_GKE](App_GKE.md) pour en savoir plus sur l'intégration et la rotation de Secret Store CSI.

### D. Réseau et ingress {#d-networking--ingress}

Par défaut, la charge de travail est exposée via une IP externe Cloud Load Balancing (`service_type = "LoadBalancer"`), et une adresse IP statique est réservée (`reserve_static_ip = true`) afin que l'adresse survive aux redéploiements. Un domaine personnalisé doté d'un certificat géré par Google peut être activé.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses.
- **Ligne de commande :**
  ```bash
  kubectl get svc -n "$NAMESPACE"                       # EXTERNAL-IP of the LoadBalancer
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour plus de détails sur les domaines personnalisés, Cloud CDN et les adresses IP statiques.

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

Les flux stdout/stderr des pods sont acheminés vers Cloud Logging ; les métriques GKE sont transmises à Cloud Monitoring. Des tests de disponibilité (uptime checks) facultatifs (visant l'hôte du LoadBalancer) ainsi que des règles d'alerte sont disponibles.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **Ligne de commande :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Hoppscotch {#3-hoppscotch-application-behaviour}

- **Aucune configuration de base de données au premier déploiement.** Il n'y a aucun job `db-init`, aucune instance Cloud SQL et aucun schéma. Les pods servent immédiatement un bundle statique.
- **Aucune persistance côté serveur.** Les collections, les environnements, l'historique des requêtes et les paramètres résident dans le **stockage local du navigateur** de la machine de chaque utilisateur. Le redémarrage des pods, la mise à l'échelle ou le redéploiement ne font perdre aucune donnée utilisateur — il n'y en a aucune sur le serveur à perdre. La SPA étant sans état, la stratégie par défaut `RollingUpdate` est sûre (aucun verrou NFS/DB partagé susceptible de provoquer un interblocage).
- **Aucune clé immuable.** En l'absence de secrets et de base de données, il n'y a aucun élément cryptographique qui pourrait corrompre les données stockées en cas de modification.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent la racine `/`, qui renvoie l'interface utilisateur de l'application (HTTP 200) dès que Caddy lie le port 3000 — généralement en quelques secondes. Une sonde en échec signifie presque toujours que le tag de l'image est invalide, et non qu'un backend est injoignable.
- **Aucun compte administrateur au premier lancement.** Le frontend auto-hébergé ne dispose d'aucune connexion ni gestion des utilisateurs propre ; accédez à l'adresse IP du LoadBalancer et commencez à créer des requêtes. (Les espaces de travail d'équipe, qui nécessitent le backend et la base de données, sont délibérément hors champ pour ce module.)
- **La mise à l'échelle est libre de contraintes.** En l'absence de file d'attente ou de base de données partagée, n'importe quel nombre de pods s'exécute de manière indépendante — augmentez `max_instance_count` sans restriction comme plafond de débit.
- **Vérifier la charge de travail en cours d'exécution :**
  ```bash
  kubectl get deploy,pods -n "$NAMESPACE"
  EXTERNAL_IP=$(kubectl get svc -n "$NAMESPACE" -o jsonpath='{.items[0].status.loadBalancer.ingress[0].ip}')
  curl -sS -o /dev/null -w '%{http_code}\n' "http://$EXTERNAL_IP/"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Hoppscotch sont répertoriés ; tous les autres paramètres sont hérités de [App_GKE](App_GKE.md) avec leur comportement standard et leurs valeurs par défaut.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région de la charge de travail et des ressources régionales. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `hoppscotch` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag de l'image Hoppscotch ; `latest` se résout vers un tag `hoppscotch-frontend` épinglé et validé au moment du build. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure de support. |
| `container_image_source` | `custom` | Build personnalisé léger `FROM hoppscotch/hoppscotch-frontend`. Conserver `custom`. |
| `container_port` | `3000` | Le port sur lequel écoute la SPA du frontend. |
| `min_instance_count` | `1` | Nombre minimal de réplicas ; GKE ne prenant pas en charge l'échelle à zéro, maintenez ≥ 1. |
| `max_instance_count` | `3` | Nombre maximal de réplicas ; peut être augmenté sans risque (pas d'état partagé). |
| `enable_cloudsql_volume` | `false` | Hoppscotch ne comporte pas de base de données — laissez `false`. |
| `enable_image_mirroring` | `true` | Mettre l'image en miroir dans Artifact Registry (évite les limites de Docker Hub). |

Tous les autres paramètres suivent le comportement standard d'App_GKE.

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Variables d'environnement en texte clair supplémentaires facultatives. Aucune n'est requise. |
| `secret_environment_variables` | `{}` | Références facultatives de variables d'environnement vers Secret Manager. Aucune n'est requise. |

Tous les autres paramètres suivent le comportement standard d'App_GKE.

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Le LoadBalancer externe expose la SPA. |
| `workload_type` | `null` (→ `Deployment`) | Deployment sans état ; aucun StatefulSet nécessaire. |
| `session_affinity` | `None` | Le bundle statique est identique sur chaque pod ; aucun routage persistant (stickiness) requis. |
| `reserve_static_ip` | `true` | Conserver une adresse IP externe stable lors des redéploiements. |
| `namespace_name` | `""` | Espace de noms Kubernetes pour la charge de travail. Généré automatiquement à partir de `application_name` et `tenant_id` lorsqu'il est vide. |

Tous les autres paramètres suivent le comportement standard d'App_GKE.

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Laisser non défini — Hoppscotch est sans état et ne requiert aucun PVC par pod. |

Tous les autres paramètres suivent le comportement standard d'App_GKE.

### Groupe 15 — Cache et file d'attente Redis {#group-15--redis-cache--queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Désactivé par défaut. Le frontend statique ne comporte ni file d'attente ni limiteur de débit côté serveur, conservez-le donc désactivé. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | Uniquement pertinent si vous connectez Redis pour un usage personnalisé. |

Tous les autres paramètres suivent le comportement standard d'App_GKE.

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | **Doit rester `NONE`.** Une règle de validation au moment du plan provoque l'échec de ce dernier si un autre moteur est défini. |

Tous les autres paramètres suivent le comportement standard d'App_GKE.

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées en cas de déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques à chaque étape. |
| `service_external_ip` | Adresse IP externe du LoadBalancer (une IP statique est réservée par défaut). |
| `service_url` | URL permettant d'accéder à Hoppscotch. |
| `storage_buckets` | Buckets Cloud Storage créés (vides — Hoppscotch est sans état). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et référentiel Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de surveillance et canaux. |
| `initialization_jobs` | Noms des jobs d'installation (vides — aucun amorçage de base de données). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (référentiel, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut de la journalisation d'audit et de CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur du socle [App_GKE](App_GKE.md) ainsi qu'à une règle de validation spécifique à Hoppscotch (`validation.tf`), qui valide les valeurs *et leurs combinaisons* au moment du plan — par exemple `database_type` autre que `NONE`, `min_instance_count > max_instance_count`, IAP activé sans identifiants OAuth, `quota_memory_*` sans suffixes d'unités binaires. Une configuration non valide provoque l'échec du **plan** en affichant une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment du apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `NONE` | Élevé | Tout autre moteur provoque l'échec du plan (règle de validation) ; s'il passait outre, cela provisionnerait une instance Cloud SQL inutilisée et facturée. |
| `container_image_source` | `custom` | Élevé | Basculer vers `prebuilt` déclenche le chemin de build sans image utilisable et laisse les pods tenter de récupérer un tag inexistant. |
| `application_version` | `latest` ou un vrai tag `hoppscotch-frontend` | Élevé | Un tag invalide entraîne l'échec de Cloud Build ; les pods se retrouvent alors à `ImagePullBackOff` ou servent une image obsolète. |
| `container_port` | `3000` | Élevé | Le frontend ne sert que sur le port 3000 ; un port non concordant fait échouer la sonde de démarrage et les pods ne deviennent jamais Ready. |
| `min_instance_count` | `1` | Élevé | GKE exige min ≥ 1 ; la règle de validation rejette `0`. Conserver 1 permet de garder la SPA joignable. |
| `enable_cloudsql_volume` | `false` | Moyen | L'activer ajoute un conteneur secondaire Auth Proxy pour une base de données qui n'existe pas — coût gaspillé et dépendance inutile. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Des entiers bruts sont interprétés comme des octets et bloquent la planification de tous les pods dans l'espace de noms. |
| `session_affinity` | `None` | Faible | Le routage persistant est inutile pour un bundle statique identique ; l'activer ne fait que limiter la répartition de la charge. |
| `enable_redis` | `false` | Faible | Le frontend statique ne comporte aucune file d'attente côté serveur ; activer Redis ajoute des coûts sans aucun bénéfice. |

---

Pour tout ce qui concerne le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**.
La configuration de l'application spécifique à Hoppscotch et partagée avec la variante Cloud Run est décrite dans **[Hoppscotch_Common](Hoppscotch_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Hands-on lab: Hoppscotch on GKE Autopilot](../labs/Hoppscotch_GKE.md) — déployez l'application étape par étape, avec les captures d'écran de la console et les commandes à chaque phase.
- [Hoppscotch on Google Cloud Run](Hoppscotch_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Hoppscotch Common — Shared Application Configuration](Hoppscotch_Common.md) — la configuration partagée par les deux cibles de déploiement.
