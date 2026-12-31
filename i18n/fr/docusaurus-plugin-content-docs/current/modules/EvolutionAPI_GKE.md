---
title: "EvolutionAPI sur GKE Autopilot"
description: "Référence de configuration pour le déploiement d'EvolutionAPI sur GKE Autopilot avec le module RAD : variables, architecture, mise en réseau et opérations."
---

<!-- translated-from: docs/modules/EvolutionAPI_GKE.md @ 2ea88681 sha256:d52c658fc807 -->

# EvolutionAPI sur GKE Autopilot {#evolutionapi-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/EvolutionAPI_GKE.png" alt="EvolutionAPI on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Evolution API est une passerelle d'API WhatsApp Business open-source en Node.js (basée sur la bibliothèque Baileys) qui provisionne des instances WhatsApp, envoie et reçoit des messages, et expose une API REST ainsi qu'une interface de gestion pour connecter WhatsApp à d'autres systèmes. Ce module déploie Evolution API sur **GKE Autopilot** par-dessus le module socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Evolution API ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, consultez le [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce qu'Evolution API coûte sur RAD et comment cela se compare {#what-evolution-api-costs-on-rad-and-how-that-compares}

**Dans un projet Google Cloud qui vous appartient, Evolution API sur le module GKE Autopilot de RAD coûte environ 150 $ par mois, plus 30 $ une seule fois par déploiement, sans frais de licence par utilisateur.** Pour un coût minimal, le [module Cloud Run](EvolutionAPI_CloudRun.md) exécute le même Evolution API pour environ 181 $ par mois. Evolution API est une passerelle d'API WhatsApp Business open-source utilisée pour envoyer et recevoir des messages et gérer plusieurs instances par programmation. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si l'application s'exécute dans un projet géré par RAD pour vous, elle peut être supprimée et restaurée dans un délai de 30 jours sans frais supplémentaires au lieu de tourner en continu — un déploiement à usage occasionnel ne coûte donc que quelques dollars par mois, au lieu des 423 $ par mois nécessaires pour le maintenir actif en permanence. Voir **Pause gratuite**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 300 crédits (30 $ au tarif de recharge) | 270 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civils UTC) offertes puis 2 crédits chacune, rien pour la suppression ou en cas d'échec de build (jusqu'à 10 échecs de build par jour en UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, soit environ **150 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD affiche **141 crédits par jour**, soit environ 4 230 par mois (environ 423 $ au tarif de recharge ; estimé à partir des prix publics de Google, frais de cluster inclus) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console, et un solde minimum acheté est maintenu en réserve |

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de deuxième base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2 vCPU / 4 Go, exécution continue | 79 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51 $ |
| Serveur de fichiers NFS/cache : une petite VM | 13 $ |
| Passerelle Cloud NAT et adresse IP | 5 $ |
| Cloud Storage pour les modules complémentaires et les sauvegardes | 1 $ |
| **Total** | **environ 150 $** |

Le niveau gratuit de GKE couvre les frais de gestion d'un cluster Autopilot ou zonal par compte de facturation. Le total ci-dessus suppose donc qu'il s'agit de ce cluster ; le cas échéant, ajoutez environ 73 $ par mois.

### Comparaison {#how-it-compares}

Nous n'avons trouvé aucune offre commerciale gérée ou SaaS spécifique pour Evolution API au 8 octobre 2026. La comparaison honnête consiste donc à l'exécuter vous-même :

| Option | Par mois | Qui l'exécute |
|---|---|---|
| Hetzner CPX22 (2 vCPU / 4 Go) | ~24 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| DigitalOcean Droplet 2 vCPU / 4 Go | 24 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| GCP Compute Engine e2-standard-2 (2 vCPU / 8 Go) | ~49 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| **RAD, GKE Autopilot, votre propre projet** | **150 $**, plus 30 $ une seule fois | Automatisation de RAD, dans votre projet |
| RAD, Cloud Run | environ 181 $ ; voir le [guide Cloud Run](EvolutionAPI_CloudRun.md) | RAD |

- **RAD n'est généralement pas moins cher en argent qu'un VPS nu — la différence réside dans ce qui est géré pour vous.** Le prix d'un VPS n'inclut pas le temps passé par l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau de l'OS ; le service Cloud SQL géré par RAD (où cette application utilise une base de données), Secret Manager et la surveillance prennent cela en charge à la place.
- **Evolution API est une passerelle d'API WhatsApp Business open-source utilisée pour envoyer et recevoir des messages et gérer plusieurs instances par programmation.** Cela détermine quelle colonne importe : un fonctionnement prévisible et sans intervention vaut plus pour la plupart des équipes exécutant ce type d'outil que d'économiser quelques dollars sur la facture mensuelle.

### Pause gratuite : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Evolution API s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une option allant au-delà de la réduction d'échelle : **supprimer l'entièreté du projet et le restaurer dans un délai de 30 jours pour quasi rien.** Cette option convient beaucoup mieux à un déploiement dont vous n'avez besoin qu'occasionnellement — étude pour une certification, démonstration, besoin saisonnier — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application, et d'avoir stocké celles-ci en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne le supprime pas immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est généré pendant cette attente. Contrairement à la suppression d'un module unique, cela ne supprime pas un par un Cloud SQL, la VM ou GKE Autopilot — l'ensemble du projet et tout ce qu'il contient s'arrête simplement.
- **La restauration est une vérification, pas un re-build.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis vous invite à exécuter **Update** (Mettre à jour) sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été détruit individuellement, cette mise à jour constate que les mêmes ressources sont déjà présentes — il s'agit d'une vérification et non d'un re-build, et une mise à jour ne facture jamais à nouveau les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, au lieu des 423 $ par mois nécessaires pour le maintenir actif.** Déployez Evolution API, utilisez-la pour une session, supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois ainsi que les heures pendant lesquelles il a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet personnel dont RAD gère uniquement la facturation), et vous devez effectuer la restauration vous-même dans les 30 jours — passé ce délai, Google supprime définitivement le projet. La restauration est soumise aux mêmes conditions que la création d'un nouveau projet : votre solde de crédits achetés doit toujours couvrir le plancher du palier (le palier sandbox utilisé pour la plupart des études et démos, fixé à 100 crédits, convient). Google indique que la plupart des services sont à nouveau entièrement opérationnels dans les 36 heures suivant une restauration.
- **Une réelle lacune : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression logicielle Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois que vous avez supprimé le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé ce déploiement et souhaitez conserver ce travail, copiez une sauvegarde en dehors (vers Google Drive ou un bucket externe au projet) avant la suppression. Pour une installation par défaut sans élément irremplaçable, cela n'a pas d'importance.

### Ne payer que pendant l'utilisation, autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE maintient au moins un pod en cours d'exécution, de sorte qu'Evolution API ne descend jamais automatiquement à zéro. L'option ci-dessus s'applique uniquement à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la solution pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Le coût d'un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 300 crédits (30,00 $). La suppression permet de faire des économies si Evolution API devait autrement rester inutilisée pendant environ 7 jours ou plus dans votre propre projet (environ 5 $ par jour), ou environ 2 jours ou plus dans un projet géré par RAD (141 crédits par jour).
- **Tout supprimer ce qu'Evolution API utilise.** La majeure partie du coût de fonctionnement provient généralement de la base de données et de toute machine virtuelle de fichiers/cache partagée. Celles-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise. Par conséquent, supprimer cette application alors qu'une autre partage le projet ne permet d'économiser que la partie calcul propre à cette application.
- **Conserver d'abord les données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui. Copiez donc la dernière sauvegarde avant la suppression si vous souhaitez la conserver.
- **Noter vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous ressaisissez les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour un groupe. Chaque participant obtient Evolution API dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie pour le sien. Tout est supprimé à la fin de la session et les crédits non utilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le solde du portefeuille faibli, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud provenant de l'API Cloud Billing Catalog ; frais propres de RAD et estimation des crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de pause/restauration. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Evolution API s'exécute en tant que charge de travail web Node.js sur GKE Autopilot. Le déploiement assemble un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pod Node.js, 2 vCPU / 4 Go par défaut ; **épinglé à un unique réplica** |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — Evolution API utilise Prisma exclusivement avec PostgreSQL |
| Cache | Redis | **Activé par défaut** (`CACHE_REDIS_URI`) ; met en cache l'état des instances/messages |
| Stockage d'objets | Cloud Storage | Un bucket de données dédié provisionné automatiquement |
| Secrets | Secret Manager | Généré automatiquement (`AUTHENTICATION_API_KEY`) ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe avec affinité de session `ClientIP` ; domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est figé par la couche applicative partagée ; Evolution API utilise Prisma et ne prend pas en charge d'autres moteurs.
- **La charge de travail est épinglée à un unique réplica** (`min_instance_count = 1`, `max_instance_count = 1`). Evolution API maintient en mémoire des sessions de socket WhatsApp (Baileys) en direct, par pod ; ces sessions ne sont **pas** partagées entre les réplicas, de sorte qu'une mise à l'échelle horizontale fragmente les connexions actives. N'augmentez pas `max_instance_count`.
- **`AUTHENTICATION_API_KEY` est généré automatiquement** et stocké dans Secret Manager. Il s'agit de la clé d'administration globale d'Evolution API, qui ne doit **jamais être pivotée après le premier démarrage** — la faire pivoter rend injoignables les instances WhatsApp déjà provisionnées et renvoie `401` à chaque client détenant encore l'ancienne clé.
- **Redis est activé par défaut** (`enable_redis = true`). Laissez `redis_host` vide pour utiliser l'IP de la machine virtuelle du serveur NFS comme point de terminaison Redis (nécessite `enable_nfs = true`), ou pointez-le vers une instance gérée explicite.
- **L'affinité de session est fixée à `ClientIP`** et le type de Service est `LoadBalancer` par défaut, exposant une IP externe pour les webhooks de rappel WhatsApp et l'interface de gestion.
- **La mémoire par défaut est de 4 Go** — Evolution API a besoin d'au moins 2 Go pour un fonctionnement fiable.
- **`SERVER_URL` reçoit une valeur par défaut au moment de l'exécution** par le point d'entrée du conteneur à partir de l'URL de service injectée, garantissant que les URL des codes QR et des rappels de webhooks reflètent l'adresse réelle.

---

**Ses propres bases de données Redis.** Sur le Redis partagé du tenant, ce site utilise son propre bloc de dix bases de données ; la plateforme attribue la première comme `RAD_REDIS_DATABASE`. Jusqu'au 26-12-2026, il utilisait la base de données 6, que tous les autres sites de cette application au sein du tenant utilisaient également. Ainsi, un site pouvait lire le cache d'un autre et s'emparer de ses jobs en attente. Lors de la première mise à jour suivant cette date, le site bascule sur ses propres bases de données, et l'ancien contenu est abandonné une seule fois : les utilisateurs peuvent devoir se reconnecter, et un job en attente à ce moment-là ne s'exécute pas. Si `redis_host` est défini (un Redis qui vous appartient), rien ne change.

## 2. Services Google Cloud et exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Evolution API {#a-gke-autopilot--the-evolution-api-workload}

Les pods d'Evolution API sont planifiés sur Autopilot, qui facture le CPU et la mémoire effectivement demandés par les pods. La charge de travail s'exécute avec un réplica unique par conception.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Evolution API pour afficher les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Evolution API stocke toutes les données applicatives (instances WhatsApp, contacts, discussions, historique des messages) dans une instance Cloud SQL pour PostgreSQL 15 gérée. Les pods y accèdent de manière privée via le conteneur secondaire (**sidecar**) **Cloud SQL Auth Proxy** sur une boucle locale TCP (`127.0.0.1`) ; aucune IP publique n'est exposée. Lors du premier déploiement, un job d'initialisation crée la base de données applicative et l'utilisateur ; les migrations Prisma créent ensuite le schéma au démarrage du conteneur.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données (`evolution`), l'utilisateur (`evolution`) et le secret Secret Manager contenant le mot de passe apparaissent tous dans les [Sorties](#5-outputs). Pour le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe, consultez [App_GKE](App_GKE.md).

### C. Cloud Storage {#c-cloud-storage}

Un bucket de données **Cloud Storage** dédié est provisionné automatiquement pour le stockage de fichiers d'Evolution API. Le compte de service de la charge de travail dispose des accès nécessaires. Des buckets supplémentaires peuvent être déclarés via `storage_buckets`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/          # bucket name is in the Outputs
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### D. Redis (cache) {#d-redis-cache}

Redis est **activé par défaut** (`enable_redis = true`). Evolution API l'utilise pour la mise en cache des instances et des messages (`CACHE_REDIS_URI`, index de base de données Redis `6`). Lorsque `redis_host` est laissé vide et `enable_nfs = true`, l'IP de la machine virtuelle du serveur NFS est utilisée comme point de terminaison Redis ; le point d'entrée du conteneur assemble l'URI au moment de l'exécution.

- **Console :** Memorystore → Redis (en cas d'utilisation d'une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  # Confirm the cache URI is injected into the running pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep CACHE_REDIS
  ```

### E. Secret Manager {#e-secret-manager}

Un secret cryptographique est généré automatiquement et stocké dans Secret Manager : `AUTHENTICATION_API_KEY` — la clé d'API administrateur globale d'Evolution API, montée via le pilote CSI Secret Store. Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~api-key"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation du pilote CSI Secret Store.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une IP externe Cloud Load Balancing avec une affinité de session `ClientIP` — requise pour que les requêtes d'un client WhatsApp restent attachées au pod unique qui détient son socket. Un domaine personnalisé doté d'un certificat géré par Google peut être activé, et une IP statique peut être réservée afin que l'adresse survive aux redéploiements.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails relatifs aux IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

La sortie standard et la sortie d'erreur (stdout/stderr) des pods sont acheminées vers Cloud Logging ; les métriques de GKE et Cloud SQL vont vers Cloud Monitoring. Le point d'entrée émet des marqueurs `[cloud-entrypoint]` qui confirment la configuration résolue de la base de données, de Redis et de l'URL au démarrage. Des tests de disponibilité (uptime checks) et des politiques d'alerte optionnels sont disponibles.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards / Alerting (Tableaux de bord / Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application EvolutionAPI {#3-evolutionapi-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute `db-init.sh` à l'aide de `postgres:15-alpine`. Il se connecte via le Cloud SQL Auth Proxy et crée de manière idempotente la base de données et le rôle `evolution`, accorde les privilèges et fait de l'utilisateur de l'application le propriétaire du schéma `public`, puis signale au sidecar du proxy de s'arrêter afin que le pod du job se termine. Le job peut être relancé en toute sécurité.
- **Migrations Prisma au démarrage.** Evolution API exécute `prisma migrate deploy` à chaque démarrage de conteneur (via le script enveloppe `deploy_database.sh`). Ainsi, la mise à niveau de la version de l'application applique les modifications de schéma sans nécessiter d'étape de migration séparée. Sur GKE, le sidecar cloud-sql-proxy constitue une boucle locale TCP, de sorte que le point d'entrée se connecte avec `sslmode=disable`.
- **`AUTHENTICATION_API_KEY` est immuable après le premier démarrage.** La clé d'administrateur globale est générée une seule fois et écrite dans Secret Manager. La faire pivoter rend toutes les instances WhatsApp déjà provisionnées injoignables et renvoie `401` à chaque client qui détient encore l'ancienne clé. Ne procédez à une rotation que lors d'une migration planifiée.
- **Réplica unique par conception.** Les sessions de socket WhatsApp (Baileys) résident dans la mémoire du pod et ne sont pas partagées entre les réplicas. `min_instance_count = 1` en maintient un actif ; `max_instance_count = 1` empêche la fragmentation des connexions en direct. Ne procédez pas à une mise à l'échelle horizontale (scale out). L'affinité de session `ClientIP` maintient chaque client épinglé au pod.
- **Version de WhatsApp Web.** Le module laisse `CONFIG_SESSION_PHONE_VERSION` vide. Evolution API demande donc la version actuelle de WhatsApp Web à chaque connexion. L'image elle-même nomme une version de son jour de sortie, que WhatsApp n'accepte plus : aucun code QR n'était généré. Définissez la variable dans `environment_variables` uniquement si vous avez besoin d'une version exacte. Le service doit avoir accès à l'Internet pour cela.
- **URL de webhook / de rappel de code QR.** Le point d'entrée définit par défaut `SERVER_URL` sur l'URL de service injectée. Une fois l'IP externe du LoadBalancer attribuée, définissez `SERVER_URL` (via `environment_variables`) sur l'URL externe pour que les rappels de code QR et de webhook utilisent une adresse joignable :
  ```bash
  kubectl get svc <service-name> -n "$NAMESPACE" \
    -o jsonpath='{.status.loadBalancer.ingress[0].ip}'
  ```
- **Configuration initiale.** Après le déploiement, récupérez `AUTHENTICATION_API_KEY` depuis Secret Manager et utilisez-le (en tant qu'en-tête `apikey`) pour accéder à l'interface de gestion sur `/manager`, créez une instance WhatsApp (`POST /instance/create`), puis scannez le code QR renvoyé depuis WhatsApp sur votre téléphone pour connecter le numéro.
- **Chemin de santé (Health path).** Les sondes de démarrage et de vivacité ciblent la racine `/` — un point de terminaison d'état non authentifié qui répond dès que le serveur est opérationnel. Prévoyez plusieurs minutes lors du premier démarrage pendant l'exécution des migrations Prisma.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Evolution API sont répertoriés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `evolutionapi` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `v2.1.1` | Tag d'image Evolution API ; `latest` correspond à un tag épinglé `v2.1.1` dans l'argument de build. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `min_instance_count` | `1` | Nombre minimal de réplicas de pod ; en maintient un actif pour les sockets WhatsApp en mémoire. |
| `max_instance_count` | `1` | **Épinglé à 1.** Ne pas augmenter — les sessions ne sont pas partagées entre les pods. |
| `container_port` | `8080` | Evolution API écoute sur le port 8080 (`SERVER_PORT`). |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy pour la connectivité PostgreSQL. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Expose une IP externe pour les rappels de webhooks et l'interface de gestion. |
| `workload_type` | `null` (résolution auto vers `Deployment`) | Déploiement sans état (tous les états résident dans PostgreSQL + Redis). |
| `session_affinity` | `ClientIP` | Routage persistant (sticky) afin que les requêtes d'un client atteignent le pod détenant son socket WhatsApp. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Provisionne la machine virtuelle du serveur NFS, qui héberge également le point de terminaison Redis (voir le Groupe 15). |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 15 — Cache Redis {#group-15--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Active le cache Redis d'Evolution API (`CACHE_REDIS_URI`). |
| `redis_host` | `""` | Point de terminaison Redis. Laisser vide pour utiliser l'IP du serveur NFS (nécessite `enable_nfs = true`). |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis optionnel (sensible). |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_database_name` | `evolution` | Nom de la base de données PostgreSQL. Immuable après le premier déploiement. |
| `application_database_user` | `evolution` | Utilisateur de la base de données applicative. Immuable après le premier déploiement. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques aux environnements (stages). |
| `service_external_ip` | IP du LoadBalancer externe (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à Evolution API. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données applicative. |
| `database_user` | Utilisateur de la base de données applicative. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État de la surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration et (optionnel) d'importation. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | Statut CI/CD et détails (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails CI/CD GitHub. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment de la planification.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment de la planification — un conflit `StatefulSet`, IAP sans identités autorisées, des unités `quota_memory_*` non binaires, un intervalle hors limites `redis_port`/`backup_retention_days`, `enable_cloudsql_volume = false` sur une application reposant sur une base de données. Une configuration non valide provoque l'échec de la **planification** (plan) avec une erreur claire et explicite avant qu'aucune ressource ne soit créée. Par conséquent, la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'application ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `AUTHENTICATION_API_KEY` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | La faire pivoter rend chaque instance WhatsApp déjà provisionnée injoignable et renvoie `401` à tous les clients détenant l'ancienne clé. |
| `application_database_name` / `application_database_user` | Définir une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et détruit tout l'historique des messages. |
| `max_instance_count` | `1` | Critique | La mise à échelle horizontale fragmente les sessions de socket WhatsApp en mémoire entre les pods, rompant les connexions en direct et dupliquant les livraisons de webhooks. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | Activer sans un `backup_file` valide fait échouer le job d'importation. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Des entiers bruts correspondent à des octets et bloquent toute planification de pods dans l'espace de noms. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy est requis pour la connectivité PostgreSQL ; le désactiver rompt la connexion à la base de données. |
| `enable_redis` | `true` | Élevé | La désactivation supprime le cache d'instances/messages d'Evolution API ; l'application est configurée pour l'attendre (`CACHE_REDIS_ENABLED = true`). |
| `redis_host` | `""` (NFS) ou explicite | Élevé | Lorsque Redis est activé mais que NFS est désactivé et qu'aucun hôte n'est défini, l'URI du cache est vide et la mise en cache est silencieusement désactivée. |
| `session_affinity` | `ClientIP` | Élevé | Sans persistance (stickiness), les requêtes peuvent être routées hors du pod unique qui détient le socket WhatsApp, rompant les opérations sur les instances. |
| `service_type` | `LoadBalancer` | Élevé | `ClusterIP` rend l'interface de gestion et les points de terminaison des webhooks injoignables depuis l'extérieur du cluster. |
| `min_instance_count` | `1` | Élevé | GKE exige min ≥ 1 ; le garde-fou de validation rejette les valeurs non valides. Conserver 1 préserve les sockets WhatsApp chauds. |
| `enable_iap` | uniquement lorsque les webhooks ne sont pas nécessaires | Élevé | IAP bloque toutes les requêtes non authentifiées, y compris les rappels de webhooks externes. |
| `application_version` | Épingler (ex. `v2.1.1`) | Moyen | `latest` correspond à un tag épinglé, mais un épinglage explicite évite les mises à niveau surprises qui exécutent de nouvelles migrations Prisma. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à Evolution API partagée avec la variante Cloud Run est décrite dans **[EvolutionAPI_Common](EvolutionAPI_Common.md)**.

## Guides associés {#related-guides}

- [Lab pratique : Evolution API sur GKE Autopilot](../labs/EvolutionAPI_GKE.md) — déployez-la étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [EvolutionAPI sur Google Cloud Run](EvolutionAPI_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [EvolutionAPI Common — Shared Application Configuration](EvolutionAPI_Common.md) — la configuration partagée par les deux cibles de déploiement.
