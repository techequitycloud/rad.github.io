---
title: "Activepieces on GKE Autopilot"
description: "Configuration reference for deploying Activepieces on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Activepieces_GKE.md @ 3ab7d334 sha256:57df37376fc5 -->

# Activepieces sur GKE Autopilot {#activepieces-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Activepieces_GKE.png" alt="Activepieces sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Activepieces est une plateforme open-source d'automatisation de workflows sans code (no-code), sous licence Apache 2.0, permettant de connecter des applications, des API et des sources de données. Ce module déploie Activepieces sur **GKE Autopilot** en s'appuyant sur le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Activepieces ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Activepieces sur RAD, et comment cela se compare {#what-activepieces-costs-on-rad-and-how-that-compares}

**Le module Activepieces sur GKE Autopilot de RAD coûte environ 129 $ US par mois dans un projet que vous possédez, sans frais de licence pour le logiciel lui-même.** RAD facture des frais de module uniques de 110 crédits (11 $ US au prix de la recharge) dans un projet que vous possédez, et de 99 crédits (10 % de moins) dans un projet géré par RAD. GKE convient aux Activepieces qui doivent rester opérationnels en continu ou s'adapter à travers plusieurs pods ; pour le coût le plus bas, le [module Cloud Run](Activepieces_CloudRun.md) exécute les mêmes Activepieces pour environ 83 $ US par mois. Les chiffres sont valables au 8 octobre 2026 ; les sources sont listées à la fin de cette section.

Si vous n'en avez besoin qu'occasionnellement — pour préparer une certification, une démo, un besoin saisonnier — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que les quelque 129 $ US par mois deviennent presque nuls. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Vous payez pour trois choses :

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11 $ US au prix de la recharge) | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites, puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés au temps de build à la minute | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ 129 $ US par mois pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **137 crédits par jour**, soit environ 4 110 par mois (environ 411 $ US au prix de la recharge ; estimé à partir des prix catalogue Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ US par mois) et la fondation partagée du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que le chiffre du projet propre suppose. Il est estimé à partir des prix catalogue de Google, car il n'y a pas encore suffisamment d'historique GKE géré par RAD pour le mesurer, de sorte que la confirmation de déploiement ne le cite pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge ponctuelle, et moins avec un plan mensuel. Dans un projet géré par RAD, la base de données est partagée par toutes les applications du projet, de sorte qu'une deuxième application n'en ajoute pas une deuxième.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2x vCPU / 2 Gio | 72,16 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| Frais de gestion de cluster GKE | 0 $ US si c'est votre seul cluster Autopilot/zonal sur le compte de facturation, sinon environ 73 $ US (partagé entre toutes les applications GKE du projet) |
| **Total** | **environ 129 $ US** |

### Comment cela se compare {#how-it-compares}

- Le plan Professionnel de Zapier commence à **29,99 $/mois** (facturation mensuelle) pour 750 tâches et augmente avec le volume — 58,50 $/mois pour 1 500 tâches, 73,50 $/mois pour 2 000, jusqu'à plusieurs milliers de dollars par mois à volume élevé ; son plan Équipe (auquel l'espace de travail partagé et multi-utilisateur d'Activepieces est plus proche) commence à **103,50 $/mois** pour 2 000 tâches/mois.
- **RAD exécute le projet open source lui-même, pas une location hébergée par un fournisseur.** Vous obtenez le même logiciel, sur votre propre infrastructure (ou celle de RAD), au lieu d'un abonnement par siège ou par utilisation qui augmente indépendamment de ce que vous utilisez réellement.
- **Par rapport à un serveur auto-géré nu :** L'exécution du même logiciel open source par vous-même, un Hetzner CPX22 (2 vCPU/4 Go, environ 24 $/mois) ou un DigitalOcean 2 vCPU/4 Go Droplet (également 24 $/mois) est à peu près de la même forme ; un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) coûte environ 49 $/mois. RAD n'est pas moins cher en termes monétaires — la différence est la base de données gérée, Secret Manager et la surveillance qui accompagnent le module au lieu d'être votre propre travail.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Activepieces s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'intégralité du projet et le restaurer dans un délai de 30 jours pour un coût quasi nul.** Cette solution convient beaucoup mieux à un usage occasionnel (préparation d'une certification, démonstration, besoin saisonnier) que de laisser tourner Activepieces en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront exploitables après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant de procéder à une suppression, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment ça fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google ne le supprime pas immédiatement : le projet est conservé et peut être récupéré pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est généré pendant cette attente. Contrairement à la suppression d'un seul module, cette opération ne détruit pas la base de données, les machines virtuelles ou les ressources de calcul une par une : l'ensemble du projet s'arrête simplement et rien n'est facturé entre-temps.
- **La restauration est une vérification, pas une reconstruction.** Dans un délai de 30 jours, seul le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à lancer une **Update** sur chaque déploiement pour confirmer que tout est revenu. Rien n'ayant été détruit individuellement, cette opération Update retrouve les mêmes ressources déjà en place : il s'agit d'une vérification et non d'une reconstruction, et une opération Update ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet pour lequel RAD gère uniquement la facturation), vous devez effectuer la restauration vous-même dans les 30 jours (passé ce délai, Google le supprime définitivement) et la restauration est traitée comme la création d'un nouveau projet. Par conséquent, votre solde de crédits achetés doit toujours atteindre le seuil minimal du palier (100 crédits, ce qui correspond au palier sandbox généralement utilisé pour les études et les démonstrations). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune importante : les sauvegardes ne survivent pas.** Tout ce qu'Activepieces écrit dans un bucket de sauvegarde à l'intérieur du projet ne doit pas être considéré comme acquis une fois que vous supprimez le projet, même si le projet lui-même peut être récupéré pendant 30 jours. Ce bucket ne conserve les objets supprimés que pendant 7 jours (conformément au paramètre de suppression logicielle/soft delete de Cloud Storage défini par le module). Toute personne ayant personnalisé le déploiement et souhaitant conserver ce travail doit copier une sauvegarde hors du projet (sur Google Drive ou dans un bucket externe) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

C'est la solution de repli pour un projet que vous possédez, ou une fois que la fenêtre de restauration de 30 jours ci-dessus est passée : **supprimez le déploiement et redéployez-le lorsque vous en aurez à nouveau besoin.**

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) : 110 crédits (11,00 $ US) dans votre propre projet, ou
  99 crédits dans un projet géré par RAD, car RAD reconstruit les ressources
  à partir de zéro. La suppression permet d'économiser de l'argent une fois qu'Activepieces resterait inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution — environ 3 jours ou plus dans votre propre projet (4,31 $ US/jour) ou 1 jour ou plus dans un projet géré par RAD (137 crédits/jour).
- **La majeure partie du coût d'exécution est généralement l'infrastructure partagée.** La base de données ne s'arrête que lorsque rien d'autre dans le projet ne les utilise, donc la suppression d'Activepieces alors qu'une autre application partage le projet n'économise que la partie calcul d'Activepieces.
- **Conservez d'abord vos données.** Tout ce qu'Activepieces écrit dans un bucket de sauvegarde à l'intérieur du déploiement est
  supprimé avec lui — copiez la dernière sauvegarde (vers Google Drive, ou un bucket que vous conservez) avant
  de supprimer si vous voulez la conserver.
- **RAD ne recrée pas un déploiement supprimé pour vous.** Vous saisissez à nouveau les paramètres lorsque
  vous redéployez.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose d'Activepieces dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits non utilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute Activepieces pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais de RAD et estimation des crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration ; [Tarification Zapier](https://zapier.com/pricing). Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Activepieces s'exécute en tant que charge de travail web Node.js. Le déploiement relie un ensemble ciblé
de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pods Node.js, 2 vCPU / 2 GiB par défaut, mise à l'échelle horizontale automatique |
| Base de données | Cloud SQL for PostgreSQL 15 | Obligatoire — Activepieces ne prend pas en charge MySQL ni d'autres moteurs |
| Stockage d'objets | Cloud Storage | Un bucket de données dédié provisionné automatiquement |
| Cache et file d'attente | Redis (optionnel) | Requis pour la mise à l'échelle horizontale ; le mode file d'attente en mémoire est la valeur par défaut |
| Secrets | Secret Manager | Clés `AP_ENCRYPTION_KEY` et `AP_JWT_SECRET` générées automatiquement ; mot de passe de base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé optionnel + certificat managé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est figé par la couche applicative partagée ; sélectionner tout autre moteur entraîne un échec au démarrage.
- **Le mode file d'attente en mémoire est la valeur par défaut.** `AP_QUEUE_MODE = MEMORY` signifie que tous les jobs de workflow
  s'exécutent au sein du processus. Cela fonctionne pour un réplica unique, mais un passage à l'échelle au-delà d'un pod
  nécessite Redis (`enable_redis = true`).
- **Les éléments `AP_ENCRYPTION_KEY` et `AP_JWT_SECRET` sont générés automatiquement** et stockés
  dans Secret Manager. Ces clés ne doivent jamais être modifiées (rotation) après le premier démarrage sans fenêtre de maintenance : modifier `AP_ENCRYPTION_KEY` corrompt tous les identifiants de connexion stockés, et modifier `AP_JWT_SECRET` invalide toutes les sessions utilisateur actives.
- **L'affinité de session est définie sur `ClientIP` par défaut.** Activepieces utilise des connexions WebSocket
  persistantes pour les mises à jour de flux en temps réel ; les requêtes provenant du même client
  doivent atteindre le même pod.
- **Le NFS est désactivé par défaut.** Contrairement aux applications axées sur les fichiers, Activepieces stocke tout l'état des workflows
  dans PostgreSQL. N'activez NFS que si vous co-localisez Redis sur la VM du serveur NFS.
- **L'extension `pgvector` est installée automatiquement** lors du job de configuration de la base de données au premier déploiement, permettant l'utilisation de pièces de workflow alimentées par l'IA.
- **Un réplica minimum est maintenu** (GKE ne prenant pas en charge la mise à l'échelle à zéro) afin de garantir que les points de terminaison de webhook restent toujours joignables.

---


**Ses propres bases de données Redis.** Sur le Redis partagé du tenant, ce site utilise son propre bloc de dix
bases de données ; la plateforme attribue la première comme `RAD_REDIS_DATABASE`. Jusqu'au 2026-12-26, il utilisait
la base de données 0, que tous les autres sites de cette application au sein du tenant utilisaient également, de sorte qu'un site pouvait
lire le cache d'un autre et récupérer ses jobs en file d'attente. Lors de la première mise à jour suivant cette date, le site
bascule sur ses propres bases de données, et les données présentes dans l'ancienne sont abandonnées (une seule fois) : les utilisateurs peuvent devoir
se reconnecter, et un job en attente à ce moment-là ne s'exécutera pas. Si `redis_host` est configuré
(un serveur Redis qui vous est propre), rien ne change.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Activepieces {#a-gke-autopilot--the-activepieces-workload}

Les pods Activepieces sont planifiés sur Autopilot, qui facture le CPU/la mémoire
que les pods demandent réellement. L'autoscaling horizontal des pods dimensionne
le déploiement entre le nombre minimum et maximum de réplicas.

- **Console :** Kubernetes Engine → Charges de travail → sélectionnez la charge de
  travail Activepieces pour voir les pods, les révisions et les événements.
  Kubernetes Engine → Services et Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Voir [App_GKE](App_GKE.md) pour la gestion d'Autopilot, de la mise à l'échelle
et du type de charge de travail (Deployment vs StatefulSet).

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Activepieces stocke toutes les données de l'application (flux, connexions, historique d'exécution, utilisateurs) dans une instance Cloud SQL for PostgreSQL 15 gérée. Les pods y accèdent de manière privée via le sidecar **Cloud SQL Auth Proxy** sur un socket Unix ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, un job d'initialisation crée la base de données et l'utilisateur de l'application et installe l'extension `pgvector`.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe sont tous affichés dans les [Sorties](#5-outputs). Pour en savoir plus sur le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe, consultez [App_GKE](App_GKE.md).

### C. Cloud Storage {#c-cloud-storage}

Un bucket de données **Cloud Storage** dédié est provisionné automatiquement pour
le stockage de fichiers Activepieces. Le compte de service de la charge de travail
se voit accorder l'accès. Des buckets supplémentaires peuvent être déclarés via
`storage_buckets`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/          # bucket name is in the Outputs
  ```

Voir [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### D. Redis (queue mode) {#d-redis-queue-mode}

Redis est **désactivé par défaut** (`AP_QUEUE_MODE = MEMORY`). Lorsque `enable_redis = true`
est défini, le backend de file d'attente bascule vers `AP_QUEUE_MODE = REDIS`, ce qui est requis
avant de passer à l'échelle au-delà d'un seul réplica. Lorsque `redis_host` est laissé vide et que `enable_nfs`
est vrai, l'IP de la machine virtuelle du serveur NFS est utilisée comme point de terminaison Redis.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  # Confirm queue mode injected into the running pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep AP_QUEUE_MODE
  ```

### E. Secret Manager {#e-secret-manager}

Deux secrets cryptographiques sont générés automatiquement et stockés dans Secret
Manager : `AP_ENCRYPTION_KEY` (utilisé pour chiffrer toutes les informations
d'identification de connexion stockées) et `AP_JWT_SECRET` (utilisé pour signer
les jetons de session utilisateur). Le mot de passe de la base de données est
géré séparément par la fondation.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans les
[Sorties](#5-outputs). Voir [App_GKE](App_GKE.md) pour l'intégration et le
renouvellement de Secret Store CSI.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe Cloud Load Balancing. Un domaine personnalisé avec un certificat géré par Google peut être activé, et une adresse IP statique peut être réservée afin que l'adresse persiste lors des redéploiements.

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour en savoir plus sur les domaines personnalisés, Cloud CDN et les adresses IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les sorties stdout/stderr des pods sont acheminées vers Cloud Logging ; les
métriques GKE et Cloud SQL sont acheminées vers Cloud Monitoring. Des tests de
disponibilité et des stratégies d'alerte facultatifs sont disponibles.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Activepieces {#3-activepieces-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute `db-init.sh` à l'aide de
  `postgres:15-alpine`. Il se connecte via le Cloud SQL Auth Proxy et
  crée de manière idempotente la base de données de l'application et son utilisateur, accorde les privilèges et
  installe l'extension `pgvector` pour les composants de flux propulsés par l'IA. Le job peut être relancé sans risque.
- **Migrations de base de données au démarrage.** Activepieces applique automatiquement ses propres migrations de schéma
  à chaque démarrage, de sorte que la mise à niveau de la version de l'application applique les modifications de schéma
  sans étape de migration séparée.
- **`AP_ENCRYPTION_KEY` et `AP_JWT_SECRET` sont immuables après le premier démarrage.** Ces
  clés sont générées une seule fois et écrites dans Secret Manager. Modifier `AP_ENCRYPTION_KEY`
  corrompt définitivement tous les identifiants de connexion stockés. Modifier `AP_JWT_SECRET`
  invalide toutes les sessions utilisateur actives. N'effectuez une rotation que pendant une
  fenêtre de maintenance planifiée.
- **Les points de terminaison de webhook nécessitent une IP externe.** Le `service_type = LoadBalancer`
  par défaut expose une IP externe pour les appels de webhook entrants. Définissez `AP_FRONTEND_URL` et
  `AP_WEBHOOK_URL_PREFIX` sur l'URL externe une fois l'IP du LoadBalancer attribuée :
  ```bash
  kubectl patch deploy <service-name> -n "$NAMESPACE" \
    -p '{"spec":{"template":{"spec":{"containers":[{"name":"activepieces","env":[
      {"name":"AP_FRONTEND_URL","value":"https://activepieces.example.com"},
      {"name":"AP_WEBHOOK_URL_PREFIX","value":"https://activepieces.example.com"}
    ]}]}}}}'
  ```
  Ou définissez `environment_variables` dans la configuration du module avant le déploiement.
- **L'administrateur est créé avant que le site ne soit public.** Sur un site ne comportant aucun compte, le
  script de démarrage crée `admin_email` (par défaut `admin@example.com`) avec le mot de passe généré issu du secret Secret Manager
  se terminant par `-admin-password`. L'édition communautaire ne dispose d'aucune page pour modifier un mot de passe, protégez donc l'accès à ce secret. Ensuite,
  Activepieces n'accepte que les personnes invitées par l'administrateur. Si les comptes ne peuvent pas être
  lus, rien n'est modifié et le site ne démarre pas.
- **`AP_SIGN_UP_ENABLED` ne fait rien** dans les versions actuelles d'Activepieces. Le premier compte d'un
  site devient toujours l'administrateur, et les suivants ont toujours besoin d'une invitation.
- **Le serveur web et le worker s'exécutent dans le même conteneur.** Le worker exécute les flux. Les versions antérieures
  de ce module ne le démarraient pas, ce qui empêchait la publication ou l'exécution des flux.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent la racine `/` par défaut. Le
  point de terminaison `/api/v1/flags` ne répond que lorsque le serveur est entièrement initialisé et
  connecté à PostgreSQL — pensez à configurer `path = "/api/v1/flags"` pour un
  signal de santé plus précis.

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la
plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour
Activepieces sont listés ; toutes les autres entrées sont héritées de
[App_GKE](App_GKE.md) avec leur comportement standard et leurs valeurs par
défaut.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(obligatoire)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail autorisées à accéder au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources pour le suivi des coûts/de la propriété. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `activepieces` | Nom de base pour les ressources. Ne le modifiez pas après le premier déploiement. |
| `application_version` | `latest` | Version (release) d'Activepieces à builder, par ex. `0.50.0`. `latest` installe la plus récente à chaque build ; épinglez une version en production. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure. |
| `min_instance_count` | `1` | Nombre minimal de réplicas ; maintenir à 1 pour garantir que les points de terminaison des webhooks sont toujours accessibles. |
| `max_instance_count` | `1` | Nombre maximal de réplicas. **N'augmenter que lorsque `enable_redis = true`.** |
| `timeout_seconds` | `300` | Durée maximale de la requête (0–3600 secondes). |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy pour les connexions socket. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Activepieces dans Artifact Registry avant le déploiement. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets. Les valeurs de base `AP_*` sont définies automatiquement — ne pas définir `AP_ENCRYPTION_KEY`, `AP_JWT_SECRET` ou `AP_POSTGRES_*` ici. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Comment le Service Kubernetes est exposé. |
| `workload_type` | `Deployment` | `Deployment` (par défaut sans état) ou `StatefulSet` (avec des PVC par pod). |
| `session_affinity` | `ClientIP` | Routage persistant (sticky) requis pour les connexions WebSocket et les sessions de l'interface. |
| `network_tags` | `["nfsserver"]` | Tags réseau des nœuds/pods ; `nfsserver` est requis lorsque `enable_nfs = true`. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `termination_grace_period_seconds` | `30` | Secondes à attendre après SIGTERM avant SIGKILL. |
| `enable_network_segmentation` | `false` | Créer des ressources NetworkPolicy Kubernetes. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `false` | Activer les modèles PVC. Non recommandé — Activepieces stocke tout l'état dans PostgreSQL. |
| `stateful_pvc_size` | `10Gi` | Taille de stockage PVC par pod. |
| `stateful_pvc_mount_path` | `/data` | Chemin de montage du conteneur pour le PVC. |
| `stateful_pvc_storage_class` | `standard-rwo` | Kubernetes StorageClass pour les PVC. |
| `stateful_headless_service` | `true` | Créer un service sans tête pour des noms DNS de pod stables. |
| `stateful_pod_management_policy` | `OrderedReady` | Ordre de création des pods : `OrderedReady` ou `Parallel`. |
| `stateful_update_strategy` | `RollingUpdate` | Stratégie de mise à jour : `RollingUpdate` ou `OnDelete`. |

### Groupe 8 — Quota de ressources {#group-8--resource-quota}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Créer un Kubernetes ResourceQuota dans l'espace de noms de l'application. **Déclaré mais non transféré** dans `main.tf` — n'a aucun effet sur le déploiement de ce module. |
| `quota_cpu_requests` | `""` | Total des requêtes CPU autorisées pour tous les pods dans l'espace de noms. Non transféré — aucun effet. |
| `quota_cpu_limits` | `""` | Total des limites CPU autorisées pour tous les pods dans l'espace de noms. Non transféré — aucun effet. |
| `quota_memory_requests` | `""` | Total des requêtes mémoire autorisées ; nécessite un suffixe binaire (par exemple `4Gi`, `8192Mi`) selon la convention. Non transféré — aucun effet. |
| `quota_memory_limits` | `""` | Total des limites mémoire autorisées ; nécessite un suffixe binaire. Non transféré — aucun effet. |
| `quota_max_pods` | `""` | Nombre maximal de pods autorisés dans l'espace de noms. Non transféré — aucun effet. |
| `quota_max_services` | `""` | Nombre maximal de services Kubernetes autorisés dans l'espace de noms. Non transféré — aucun effet. |
| `quota_max_pvcs` | `""` | Nombre maximal de PersistentVolumeClaims autorisés. Non transféré — aucun effet. |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité pendant les mises à niveau de nœuds. |
| `pdb_min_available` | `1` | Nombre minimal de pods disponibles pendant les perturbations volontaires. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/` 60s delay, 7 minutes in all | Sonde de démarrage (startup). Le premier démarrage charge une longue liste de connecteurs ; avec 90 secondes, un nouveau site a été redémarré une fois. Envisagez de configurer `path = "/api/v1/flags"` pour obtenir un signalement précis lors du premier démarrage. |
| `liveness_probe` | HTTP `/` 30s delay | Sonde de vivacité. |
| `startup_probe_config` | TCP 240s | Sonde d'infrastructure au niveau de App_GKE. |
| `health_check_config` | HTTP `/` | Sonde de vivacité au niveau de App_GKE. |
| `uptime_check_config` | disabled | Test de disponibilité Cloud Monitoring optionnel. |
| `alert_policies` | `[]` | Politiques d'alerte sur métriques optionnelles. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré. |
| `cron_jobs` | `[]` | CronJobs Kubernetes planifiés. |
| `additional_services` | `[]` | Services sidecar ou auxiliaires déployés avec Activepieces. |

### Groupe 12 — CI/CD et intégration GitHub {#group-12--cicd--github-integration}

Intégration standard Cloud Build / Cloud Deploy pour App_GKE — voir [App_GKE](App_GKE.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape dispose de sa propre base de données, de ses propres buckets et fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | NFS est désactivé par défaut. Activer uniquement si Redis est colocalisé sur la VM du serveur NFS. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer des buckets GCS supplémentaires au-delà du bucket de données auto-provisionné. |
| `storage_buckets` | `[]` | Buckets supplémentaires à provisionner. |
| `gcs_volumes` | `[]` | Montages de volume GCS Fuse via le pilote CSI. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `max_images_to_retain` | `7` | Nombre maximal d'images récentes d'Artifact Registry à conserver. |
| `delete_untagged_images` | `true` | Supprimer automatiquement les images non taguées. |
| `image_retention_days` | `30` | Jours après lesquels les images sont éligibles à la suppression. |

### Groupe 15 — Cache et file d'attente Redis {#group-15--redis-cache--queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Basculer `AP_QUEUE_MODE` de `MEMORY` à `REDIS`. Requis lorsque `max_instance_count > 1`. |
| `redis_host` | `""` | Point de terminaison Redis. Laisser vide pour utiliser l'adresse IP du serveur NFS (nécessite `enable_nfs = true`). |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Par défaut | Description |
|---|---|---|
| `db_name` | `activepieces_db` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `ap_user` | Utilisateur de la base de données de l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` | `false` | Rotation du mot de passe de la base de données sans interruption de service (zero-downtime). |
| `rotation_propagation_delay_sec` | `90` | Nombre de secondes à attendre après la rotation avant d'effectuer un redémarrage progressif (rolling restart) des pods. |

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Expression cron pour les sauvegardes automatisées (UTC). |
| `backup_retention_days` | `7` | Durée de rétention ; augmentez à 30–90 pour la production ou la conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site cible de la restauration : les clés du site qui a généré la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie des données conservées par cette application est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` l'indique) — `AP_ENCRYPTION_KEY` : les identifiants des connexions enregistrées dans Activepieces (clés d'API et jetons des services connectés). Cette clé ne figure pas dans une sauvegarde. Chaque sauvegarde enregistre son empreinte, et une restauration sur un site doté d'une autre clé s'interrompt avant d'apporter la moindre modification et indique la marche à suivre. Conservez cette valeur là où vous stockez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site cible de la restauration lors de son premier déploiement : `restore_data_keys = { AP_ENCRYPTION_KEY = "..." }`. Une clé n'est prise en compte que lors de la création du secret du site ; sur un site existant, ce paramètre est sans effet. Détails : le guide App_GKE, section « Keys after a restore ».

### Groupe 18 — Scripts SQL personnalisés {#group-18--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécuter du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_GKE](App_GKE.md).

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner Ingress pour les noms d'hôtes personnalisés + certificat géré. |
| `application_domains` | `[]` | Noms d'hôtes à servir. |
| `reserve_static_ip` | `true` | IP externe stable sur les redéploiements. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

> **Avertissement :** L'activation d'IAP requiert une authentification d'identité Google pour **toutes**
> les requêtes entrantes, y compris les rappels de webhooks (webhook callbacks) provenant de services externes. N'activez
> IAP que lorsque les webhooks publics ne sont pas nécessaires.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger une connexion Google en amont d'Activepieces. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque IAP est activé (sensible). |

> Une personne autorisée à accéder à une application protégée par IAP réussit également la connexion Google des autres applications protégées par IAP situées dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Pour en savoir plus, consultez [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cloud Armor {#group-21--cloud-armor}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attacher une politique Cloud Armor (WAF) au backend Ingress. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
| `cloud_armor_policy_name` | `default-waf-policy` | Nom de la politique. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend Ingress GKE. |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP au sein du cluster. |
| `stage_service_cluster_ips` | Table de correspondance des ClusterIPs pour les services spécifiques aux environnements (stage). |
| `service_external_ip` | Adresse IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à Activepieces. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms du job d'installation et du job d'import (optionnel). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (connectez-vous avec admin_email, par défaut admin@example.com). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — une réplique de lecture sans son primaire, IAP sans identités autorisées, un runtime `gen1` avec des montages NFS/GCS, un `database_type` qui ne correspond pas à une extension activée, un `redis_port`/`backup_retention_days` hors limites. Une configuration non valide échoue lors du **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée. La plupart des erreurs ci-dessous sont donc détectées en amont plutôt que lors de l'apply ou à l'exécution.

| Paramètre | Valeur par défaut judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `AP_ENCRYPTION_KEY` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | Faire pivoter cette valeur corrompt définitivement tous les identifiants de connexion stockés — ils ne peuvent plus être déchiffrés. |
| `AP_JWT_SECRET` (généré automatiquement) | Ne faire pivoter que pendant une fenêtre de maintenance | Critique | Faire pivoter cette valeur invalide toutes les sessions utilisateur actives, forçant une reconnexion immédiate pour tout le monde. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, cette dernière et son utilisateur portent le nom du déploiement. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | Activer cette option sans `backup_file` valide fait échouer le job d'import. |
| `AP_FRONTEND_URL` / `AP_WEBHOOK_URL_PREFIX` | URL du LoadBalancer externe | Critique | Une URL incorrecte interrompt toutes les intégrations de webhooks et les retours (callbacks) OAuth. |
| `max_instance_count` | `1` sauf si Redis est activé | Élevé | Un dimensionnement supérieur à 1 en mode file d'attente en mémoire fragmente la file d'attente des jobs entre les réplicas (pods), provoquant des exécutions en double et des runs perdus. |
| `enable_redis` | `true` avant le passage à l'échelle | Élevé | Sans Redis, chaque réplica (pod) gère sa propre file d'attente en mémoire — exécution incohérente avec plus de 1 réplica. |
| `redis_host` | `""` (NFS) ou explicite | Élevé | Lorsque Redis est activé mais que NFS est désactivé et qu'aucun hôte n'est défini, la chaîne de connexion Redis est vide et l'application ne parvient pas à démarrer. |
| `memory_limit` | `2Gi` | Élevé | Des valeurs inférieures à 1 GiB provoquent des arrêts dus à des manques de mémoire (OOM kills) lors d'exécutions de flux simultanées. |
| `session_affinity` | `ClientIP` | Élevé | Sans affinité de session (stickiness), les reconnexions WebSocket sont acheminées vers d'autres réplicas (pods), ce qui perturbe les mises à jour de flux en temps réel dans l'interface utilisateur. |
| `min_instance_count` | `1` | Élevé | GKE exige un minimum ≥ 1 ; la règle de validation rejette les valeurs non valides. Conserver 1 garantit que les webhooks sont toujours disponibles. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy est requis pour la connectivité PostgreSQL ; sa désactivation est bloquée par une règle de validation au moment du plan. |
| `admin_email` | Votre adresse, avant le premier déploiement | Moyen | Utilisé une seule fois, sur un site sans aucun compte. |
| `enable_iap` | uniquement lorsque les webhooks ne sont pas nécessaires | Élevé | IAP bloque toutes les requêtes non authentifiées, y compris les retours (callbacks) de webhooks externes. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Des entiers bruts correspondent à des octets et bloquent toute planification de réplica (pod) dans l'espace de noms. |
| `enable_pod_disruption_budget` | `true` | Moyen | La désactivation permet à GKE d'évincer tous les réplicas (pods) simultanément pendant la maintenance. |
| `backup_retention_days` | `7` (augmenter pour la prod) | Moyen | Trop court pour la conformité de rétention. |

---

Pour le comportement du socle référencé tout au long de ce document — IAM et Workload Identity, passage à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à Activepieces partagée avec la variante Cloud Run est décrite dans **[Activepieces_Common](Activepieces_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Activepieces sur GKE Autopilot](../labs/Activepieces_GKE.md)
  — déployez-le étape par étape, avec les écrans de la console et les commandes
  à chaque étape.
- [Activepieces sur Google Cloud Run](Activepieces_CloudRun.md) — la même
  application sur Cloud Run, lorsque vous avez besoin de l'autre cible de
  déploiement.
- [Activepieces Common — Configuration d'application partagée](Activepieces_Common.md)
  — la configuration partagée par les deux cibles de déploiement.
