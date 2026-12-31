---
title: "Fider on GKE Autopilot"
description: "Configuration reference for deploying Fider on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Fider_GKE.md @ 2ea88681 sha256:b8dd81cd3ca8 -->

# Fider on GKE Autopilot {#fider-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Fider_GKE.png" alt="Fider on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Fider est un tableau d'idées et de suggestions open source et autohébergé : les clients y publient des idées, votent et commentent, et vous priorisez en fonction de la demande. Ce module déploie Fider sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Fider ainsi que sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique (autoscaling), CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Fider sur RAD, et comment cela se compare {#what-fider-costs-on-rad-and-how-that-compares}

**Dans un projet Google Cloud dont vous êtes propriétaire, Fider sur le module GKE Autopilot de RAD coûte environ 136 $ par mois, plus 17,50 $ une seule fois par déploiement et sans licence par utilisateur.** Pour un coût minimal, le [module Cloud Run](Fider_CloudRun.md) exécute le même Fider pour environ 89 $ par mois. Fider est un tableau d'idées et de suggestions open source où les clients suggèrent, discutent et votent sur des idées. Les chiffres sont valables au 8 octobre 2026 ; les sources sont listées à la fin de cette section.

Si cette application s'exécute dans un projet géré par RAD, elle peut être supprimée et restaurée dans un délai de 30 jours sans frais supplémentaires au lieu de tourner en continu : un déploiement à usage occasionnel ne coûte donc que quelques dollars par mois, au lieu des 405 $ par mois nécessaires pour le maintenir en fonctionnement permanent. Voir **Pause it for free**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD |
|---|---|---|
| Frais de module, une fois par déploiement | 175 crédits (17,50 $ au prix de la recharge) | 157,5 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, aucun frais pour la suppression ou un build en échec (jusqu'à 10 builds en échec par jour UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **136 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD publie **135 crédits par jour**, soit environ 4 050 par mois (environ 405 $ au prix de la recharge ; estimé d'après les prix publics de Google, frais de cluster inclus) |
| Propriété | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum acheté est maintenu en réserve |

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2 vCPU / 4 GiB, en fonctionnement continu | 79 $ |
| Cloud SQL for PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51 $ |
| Passerelle Cloud NAT et adresse IP | 5 $ |
| Cloud Storage pour les sauvegardes | 1 $ |
| **Total** | **environ 136 $** |

Le niveau gratuit (free tier) de GKE couvre les frais de gestion d'un cluster Autopilot ou zonal par compte de facturation. Le total ci-dessus suppose donc qu'il s'agit de ce cluster ; sinon, ajoutez environ 73 $ par mois.

### Comment cela se compare {#how-it-compares}

Fider dispose de sa propre formule hébergée officielle, **Fider Pro** : la formule Pro hébergée de Fider est à 25 $/mois (éléments de rétroaction illimités plus modération de contenu, mois par mois) — relevé le 8 octobre 2026.

| Option | Par mois | Qui l'exécute |
|---|---|---|
| Fider Pro (formule hébergée officielle) | 25 $/mois | Fider |
| **RAD, GKE Autopilot, votre propre projet** | **136 $**, plus 17,50 $ une fois | L'automatisation de RAD, dans votre projet |
| **RAD, GKE Autopilot, un projet géré par RAD** | **environ 3 150 crédits (315 $)** | RAD |
| RAD, Cloud Run | environ 89 $ ; voir le [guide Cloud Run](Fider_CloudRun.md) | RAD |

Le prix de Fider Pro a été relevé sur sa page de tarification officielle le 8 octobre 2026 et a pu changer depuis — vérifiez la source avant de vous fier à ce chiffre.

- **Fider Pro est la référence fixe ; un serveur autogéré est la solution flexible.** Sur votre propre serveur Hetzner ou DigitalOcean (2 vCPU/4 Go, environ 24 $/mois) ou une instance GCP Compute Engine e2-standard-2 (2 vCPU/8 Go, environ 49 $/mois), vous dépenseriez moins en espèces que dans l'une ou l'autre option, mais vous gérez vous-même le système d'exploitation, la base de données, les sauvegardes, les correctifs de sécurité et les mises à niveau — exactement ce que font pour vous les services gérés Cloud SQL, Secret Manager et la surveillance de RAD.
- **Un serveur bon marché ne l'est plus dès qu'un problème survient.** Sur RAD, les sauvegardes, la récupération à un instant précis (point-in-time recovery), la rotation des mots de passe via Secret Manager, ainsi que les journaux et la surveillance sont pris en charge par défaut par Google Cloud. Sur votre propre serveur, ou sur une formule hébergée à prix fixe sans contrôle de l'infrastructure, chacune de ces tâches reste à la charge de quelqu'un ou correspond à une limite que vous ne pouvez pas modifier.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Fider s'exécute dans **un projet géré par RAD**, vous disposez d'une option supplémentaire par rapport à la réduction d'échelle : **supprimer l'entité projet entière et la restaurer dans les 30 jours pour quasi-gratuitement.** Cette approche convient bien mieux à un déploiement dont vous n'avez besoin que de manière occasionnelle — préparation à une certification, démonstration, besoin saisonnier — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. Il ne faut donc pas compter sur la restauration comme seule méthode de récupération d'un projet supprimé. Avant de supprimer, assurez-vous d'avoir pris des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne le supprime pas immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est appliqué pendant cette période d'attente. Contrairement à la suppression d'un module unique, cela ne détruit pas Cloud SQL, la machine virtuelle ou GKE Autopilot un par un : le projet entier, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans un délai de 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu en l'état. Étant donné que rien n'a été détruit individuellement, cette opération Update retrouve les mêmes ressources déjà présentes : il s'agit d'une vérification et non d'un rebuild, et un Update ne refacture jamais les frais de module. Les mises à jour (Updates) sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle ne coûte donc que quelques dollars, au lieu des 405 $ par mois d'un fonctionnement continu.** Déployez Fider, utilisez-le pour une session, puis supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois ainsi que les heures où l'application a réellement été en ligne.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet personnel où RAD gère uniquement la facturation), et vous devez effectuer la restauration vous-même dans les 30 jours — passé ce délai, Google supprime définitivement le projet. La restauration est admise de la même manière que la création d'un nouveau projet : votre solde de crédits achetés doit toujours dépasser le plancher du palier (100 crédits pour le palier bac à sable utilisé pour la plupart des études/démos). Selon Google, la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Une lacune notable : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un compartiment (bucket) à l'intérieur du projet, et ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé ce déploiement et souhaitez conserver ce travail, copiez une sauvegarde en dehors du projet (sur Google Drive ou dans un bucket externe) avant de procéder à la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Ne payez que pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE maintient au moins un pod en cours d'exécution, de sorte que Fider ne passe jamais automatiquement à zéro. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours passée, la seule façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 175 crédits (17,50 $). La suppression permet de faire des économies si Fider devait autrement rester inutilisé pendant environ 4 jours ou plus dans votre propre projet (environ 4,55 $ par jour), ou environ 2 jours ou plus dans un projet géré par RAD (135 crédits par jour).
- **Supprimer tout ce que Fider utilise.** La majeure partie du coût de fonctionnement provient généralement de la base de données et des machines virtuelles partagées de fichiers/cache. Celles-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise. Supprimer cette application alors qu'une autre partage le projet ne permet donc d'économiser que la partie calcul propre à cette application.
- **Conserver les données au préalable.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui. Veillez donc à copier la sauvegarde la plus récente avant la suppression si vous souhaitez la conserver.
- **Noter vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous devez saisir à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (Lab sessions) pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient Fider dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés (Managed Environments) pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné (wallet) qu'il alimente et règle directement avec le client. Si le solde du portefeuille faibli, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud issus de l'API Cloud Billing Catalog ; tarifs propres de RAD et estimation des crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Suppression et restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de pause/restauration ; [Tarification de Fider Pro](https://fider.io/pricing). Les prix sont susceptibles d'évoluer ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Fider s'exécute sous la forme d'un unique service web Go. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Binaire Go unique, mis à l'échelle horizontalement de manière automatique |
| Base de données | Cloud SQL for PostgreSQL 15 | Requis — Fider ne prend pas en charge MySQL ou d'autres moteurs |
| Stockage d'objets | Cloud Storage | Un bucket `storage` dédié provisionné automatiquement |
| Stockage de fichiers | PostgreSQL (pièces jointes) | Fider stocke les pièces jointes dans PostgreSQL ; le montage NFS optionnel est désactivé par défaut et non utilisé |
| Secrets | Secret Manager | Généré automatiquement `JWT_SECRET` ; lien de première connexion de l'administrateur ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses à connaître au préalable :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est imposé par la couche applicative partagée (`database_type = POSTGRES_15`) ; la sélection de tout autre moteur provoque l'échec du démarrage.
- **`JWT_SECRET` est généré automatiquement** et stocké dans Secret Manager. Il signe tous les jetons d'authentification et de session (y compris les liens magiques de connexion envoyés par e-mail) et **ne doit jamais être renouvelé après le premier démarrage** — le faire invaliderait toutes les sessions actives et tous les liens de connexion en attente.
- **Fider est un binaire Go unique ; sa file d'attente s'exécute dans le même processus.** Les publications, votes et commentaires résident dans PostgreSQL. La file d'attente pour les e-mails, les webhooks et les petites tâches de nettoyage planifiées s'exécute à l'intérieur du pod, qui fonctionne en permanence : un minimum de 1 réplica est conservé (GKE ne prend pas en charge le scale-to-zero).
- **Pas de Redis.** Fider n'a pas besoin de Redis (`VALKEY_URL` vide), de sorte que `enable_redis` prend la valeur par défaut `false`.
- **NFS est désactivé par défaut** (`enable_nfs = false`). Fider stocke les pièces jointes dans PostgreSQL et ce module ne le bascule jamais en mode système de fichiers, de sorte qu'un partage NFS ne recevrait rien. Si vous l'activez, App_GKE déploie le pod avec la stratégie `Recreate` plutôt que `RollingUpdate`.
- **Le conteneur écoute sur le port 3000.** Sur GKE, la variable d'environnement `PORT` n'est **pas** injectée automatiquement, de sorte que le point d'entrée exporte `PORT = 3000` ; `container_port` et les sondes Kubernetes doivent toutes deux pointer vers le port 3000, faute de quoi le pod ne passe jamais à l'état Ready bien que l'application soit saine.
- **Les migrations de schéma s'exécutent au démarrage.** Le point d'entrée personnalisé exécute `./fider migrate` avant de lancer le serveur.
- **L'administrateur est créé pour vous.** Le job `fider-first-admin` crée le site et son administrateur (`admin_email`) avant que le site ne devienne public. La page d'inscription publique est fermée, de sorte qu'un premier visiteur ne peut pas s'approprier le site. Le lien de première connexion de l'administrateur se trouve dans Secret Manager (sortie `admin_sign_in_link_secret`).
- **La messagerie électronique est désactivée pour la démo, et Fider en a besoin.** Des valeurs SMTP fictives permettent à l'application de démarrer, mais aucun e-mail n'est envoyé. Fider n'utilise pas de mots de passe : chaque connexion après la première connexion de l'administrateur utilise un lien envoyé par e-mail. Configurez un vrai serveur SMTP via `environment_variables` avant d'utiliser le site en production.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définies. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Fider {#a-gke-autopilot--the-fider-workload}

Les pods Fider sont planifiés sur Autopilot, qui facture le processeur et la mémoire réellement demandés par les pods. L'autoscaling horizontal (Horizontal Pod Autoscaling) dimensionne le déploiement entre le nombre minimum et maximum de réplicas.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Fider pour afficher les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment vs StatefulSet) sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Fider stocke toutes les données applicatives (publications, votes, commentaires, utilisateurs, paramètres) dans une instance gérée Cloud SQL for PostgreSQL 15. Les pods y accèdent de manière privée via le conteneur secondaire (sidecar) **Cloud SQL Auth Proxy** sur la boucle locale `127.0.0.1` ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, le Job `db-init` crée le rôle applicatif et la base de données ; Fider exécute ensuite ses propres migrations au démarrage.

- **Console :** SQL → sélectionnez l'instance pour consulter les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe sont tous affichés dans les [Sorties](#5-outputs). Pour le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe, consultez [App_GKE](App_GKE.md).

### C. Cloud Storage {#c-cloud-storage}

Un bucket **Cloud Storage** dédié (suffixe `storage`) est provisionné automatiquement. Le compte de service de la charge de travail se voit accorder l'accès. Des buckets supplémentaires peuvent être déclarés via `storage_buckets`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/          # bucket name is in the Outputs
  ```

Consultez [App_GKE](App_GKE.md) pour connaître les options CMEK et les montages GCS Fuse.

### D. Cloud Filestore (NFS) {#d-cloud-filestore-nfs}

Le service NFS est **désactivé par défaut** (`enable_nfs = false`) : Fider conserve les pièces jointes dans PostgreSQL, de sorte que le montage n'est pas utilisé. Si vous l'activez, la machine virtuelle du serveur NFS partagé (gérée par `Services_GCP`) doit être `RUNNING` avant le déploiement de l'application, et les pods s'appuyant sur NFS utilisent la stratégie de mise à jour `Recreate`.

- **Console :** Filestore → Instances.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl get pvc,pv -n "$NAMESPACE"
  ```

Fider n'utilise **pas** Redis — n'attendez pas de point de terminaison Memorystore ou Redis.

### E. Secret Manager {#e-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager : `JWT_SECRET` (qui signe les jetons d'authentification et de session), transmis au pod via l'intégration Secret Store CSI, et le lien de première connexion de l'administrateur (sortie `admin_sign_in_link_secret` ; voir [Fider Application Behaviour](#3-fider-application-behaviour)). Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~fider"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Le nom du secret contenant le mot de passe de la base de données se trouve dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour l'intégration Secret Store CSI et la rotation.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe Cloud Load Balancing (`service_type = LoadBalancer`). Un domaine personnalisé doté d'un certificat géré par Google peut être activé, et une adresse IP statique peut être réservée afin que l'adresse persiste lors des redéploiements. Définissez `BASE_URL` (via `environment_variables`) sur l'URL externe une fois que l'adresse IP est connue.

- **Console :** Network services (Services réseau) → Load balancing ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les détails concernant les domaines personnalisés, Cloud CDN et les adresses IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les flux de sortie standard (stdout/stderr) des pods sont acheminés vers Cloud Logging ; les métriques GKE et Cloud SQL sont acheminées vers Cloud Monitoring. Des tests de disponibilité (uptime checks) et des règles d'alerte optionnels sont disponibles.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Fider {#3-fider-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le Job `db-init` exécute `db-init.sh` en utilisant `postgres:15-alpine`. Il se connecte via Cloud SQL Auth Proxy et crée de manière idempotente le rôle et la base de données `fider`, accorde les privilèges, réattribue la propriété du schéma `public` au rôle applicatif, et signale au sidecar du proxy de s'arrêter pour que le pod Job se termine. Le job peut être réexécuté sans risque.
- **Migrations de schéma au démarrage.** Le point d'entrée personnalisé exécute `./fider migrate` avant de lancer le serveur (la commande `CMD` de l'image est remplacée uniquement par `./fider`). Les migrations sont idempotentes, de sorte que la mise à niveau de la version de l'application applique les modifications de schéma au prochain démarrage sans nécessiter d'étape de migration séparée.
- **`JWT_SECRET` est immuable après le premier démarrage.** Il est généré une seule fois et écrit dans Secret Manager. Le modifier invalide toutes les sessions utilisateur actives ainsi que tous les liens de connexion envoyés par e-mail en attente. Ne procédez au renouvellement qu'au cours d'une fenêtre de maintenance planifiée.
- **L'administrateur est créé avant que le site ne soit public.** Il n'y a pas d'identifiants par défaut ni d'inscription au premier lancement. Le job `fider-first-admin` s'exécute pendant le déploiement. Sur un nouveau site, il crée le site, nommé d'après `application_display_name`, ainsi que l'administrateur associé à l'adresse figurant dans `admin_email`. La page d'inscription publique (`/signup`) est fermée : elle redirige vers la page d'accueil. Un site possédant déjà des utilisateurs n'est pas modifié. Un site issu d'une version antérieure de ce module où quelqu'un avait entamé l'inscription sans jamais la terminer (le site possède un nom mais aucun utilisateur) est réparé : l'inscription inachevée est supprimée et l'administrateur est créé. Fider refuse de démarrer tant que le site ne compte aucun utilisateur, garantissant ainsi qu'un site n'est jamais servi sans propriétaire.
- **Première connexion.** Fider n'utilise pas de mots de passe : il connecte les utilisateurs à l'aide d'un lien envoyé par e-mail. Le premier lien de l'administrateur est stocké dans Secret Manager ; la sortie `admin_sign_in_link_secret` nomme ce secret. Lisez-le :
  ```bash
  gcloud secrets versions access latest --secret=<admin_sign_in_link_secret> --project "$PROJECT"
  ```
  Le secret contient un chemin, `/signin/verify?k=…`. Ouvrez l'adresse du site suivie de ce chemin.
  L'adresse du site correspond à l'adresse IP externe / l'URL du LoadBalancer :
  ```bash
  kubectl get svc -n "$NAMESPACE" -o wide
  ```
  Le lien fonctionne une seule fois (Fider l'accepte à nouveau pendant cinq minutes après la première utilisation). S'il n'est pas utilisé, il expire au bout de sept jours.
  Pour rendre ce même lien valide pour sept jours supplémentaires, réexécutez le job `fider-first-admin`.

  Un apply sans modification ne relance pas un Job déjà terminé. Exécutez une copie de celui-ci (`NS` est l'espace de noms, qui porte le nom du service) :

  ```bash
  kubectl -n "$NS" get job "$NS-fider-first-admin" -o json \
    | jq 'del(.status, .metadata.uid, .metadata.resourceVersion, .metadata.creationTimestamp,
             .metadata.managedFields, .metadata.ownerReferences, .metadata.annotations,
             .spec.selector, .spec.template.metadata.labels)
          | .metadata.name += "-again"
          | .metadata.labels |= with_entries(select(.key | test("controller-uid|job-name") | not))' \
    | kubectl -n "$NS" create -f -
  kubectl -n "$NS" wait --for=condition=complete "job/$NS-fider-first-admin-again" --timeout=240s
  kubectl -n "$NS" delete job "$NS-fider-first-admin-again"
  ```

  La copie rend le même lien valide pour sept jours supplémentaires et ne modifie rien d'autre ; un administrateur déjà connecté le reste.
- **Chaque connexion ultérieure nécessite un serveur de messagerie fonctionnel.** Fider envoie chaque lien de connexion par e-mail, et les paramètres de messagerie par défaut sont des espaces réservés. Configurez le protocole SMTP (élément suivant) avant d'utiliser le site en production. Jusqu'à ce que cela soit fait, le seul moyen pour l'administrateur d'accéder au site est d'utiliser le lien fourni par le job.
- **La messagerie électronique est désactivée par défaut.** Des valeurs SMTP fictives permettent à Fider de démarrer avec `EMAIL_NOEMAIL = true` ; aucun e-mail n'est envoyé. Pour envoyer de vrais e-mails, configurez les variables SMTP de Fider via `environment_variables` et supprimez `EMAIL_NOEMAIL`.
- **Chemin de santé (Health path).** Les sondes de démarrage et de vivacité ciblent `/_health` — un point de terminaison non authentifié renvoyant `200`. Le port `container_port` et le port de la sonde doivent tous deux être configurés sur **3000** (le point d'entrée exporte `PORT = 3000` ; GKE ne l'injecte pas automatiquement).
- **Les mises à jour s'appuyant sur NFS utilisent `Recreate`** (uniquement lorsque `enable_nfs = true`). Une mise à jour par roulement (rolling update) exécuterait brièvement deux pods sur le même volume NFS et la même base de données partagée ; App_GKE définit par conséquent la stratégie sur `Recreate` pour les applications utilisant NFS.
- **Inspection de l'exécution des jobs :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<job-name>
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Fider sont répertoriés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `fider` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Version (release) de Fider à exécuter, sous la forme d'un tag exact de son image. `latest` désigne la version testée `v0.42.0`, ce qui évite qu'un site ne change de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez les modifications. Un tag mobile tel que `stable` suit chaque nouvelle version sans test préalable et n'est pas recommandé. |
| `admin_email` | `admin@example.com` | Adresse e-mail de l'administrateur du site. Fider n'utilise pas de mots de passe : les utilisateurs se connectent via un lien envoyé par e-mail. Sur un site ne comportant aucun utilisateur, le module crée cet administrateur ainsi qu'un premier lien de connexion (Secret Manager, sortie `admin_sign_in_link_secret` : ajoutez sa valeur à l'adresse du site ; ce lien fonctionne une seule fois, dans un délai de sept jours). Chaque connexion ultérieure requiert un serveur de messagerie. (ex. : `you@example.com`) |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `min_instance_count` | `1` | Nombre minimal de réplicas ; GKE ne prend pas en charge le scale-to-zero. |
| `max_instance_count` | `5` | Nombre maximal de réplicas. |
| `container_port` | `3000` | Fider écoute sur le port 3000 ; les sondes doivent correspondre. |
| `container_resources` | 2 vCPU / 4 GiB | Limites et requêtes de processeur (CPU) et de mémoire pour le conteneur Fider. |
| `enable_cloudsql_volume` | `true` | Conteneur secondaire Cloud SQL Auth Proxy pour les connexions. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Fider dans Artifact Registry avant le déploiement. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. Configurez ici un véritable serveur SMTP (`EMAIL_SMTP_*`, `EMAIL_NOREPLY`) ou l'élément externe `BASE_URL`. Ne définissez pas `DATABASE_URL`, `JWT_SECRET` ou `PORT`. |
| `secret_environment_variables` | `{}` | Correspondance entre variable d'environnement et nom de secret Secret Manager. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Mode d'exposition du service Kubernetes. |
| `workload_type` | `null` | Résout vers `Deployment` (logique intégrée du module) ; Fider est sans état (l'état réside dans PostgreSQL). |
| `session_affinity` | `ClientIP` | Routage avec affinité (par défaut). |
| `container_protocol` | `http1` | Fider sert du trafic HTTP/1.1 standard. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Utilise par défaut la logique intégrée du module. Fider stocke son état dans PostgreSQL, de sorte que des PVC par pod ne sont pas requis. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Laisser désactivé : Fider stocke les pièces jointes dans PostgreSQL et n'écrit jamais sur le point de montage. Les pods s'appuyant sur NFS se déploient avec `Recreate`. |
| `nfs_mount_path` | `/opt/fider/storage` | Chemin de montage à l'intérieur du conteneur. |

### Groupe 15 — Cache et file d'attente Redis {#group-15--redis-cache--queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Fider s'appuie sur Postgres ; laissez désactivé sauf si vous déportez ces éléments vers Redis. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | Pertinent uniquement si Redis est activé. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe — Fider nécessite PostgreSQL 15+. |
| `application_database_name` | `fider` | Nom de la base de données PostgreSQL. Immuable après le premier déploiement. |
| `application_database_user` | `fider` | Utilisateur de la base de données applicative. Immuable après le premier déploiement. |

Toutes les autres entrées suivent le comportement standard de [App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées en cas de déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Correspondance des ClusterIP pour les services spécifiques à chaque étape. |
| `service_external_ip` | Adresse IP externe du LoadBalancer (lorsqu'une adresse IP statique est réservée). |
| `service_url` | URL pour accéder à Fider. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données applicative. |
| `database_user` | Utilisateur de la base de données applicative. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de la surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration et d'importation (optionnel). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |
| `admin_sign_in_link_secret` | Secret Secret Manager contenant le premier lien de connexion de l'administrateur : ajoutez sa valeur à l'adresse du site. Il fonctionne une seule fois, dans les sept jours suivant le job `fider-first-admin`. |

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur du socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — une réplique de lecture sans saignant primaire, IAP sans identités autorisées, un runtime `gen1` avec des montages NFS/GCS, un `database_type` qui ne correspond pas à une extension activée, un `redis_port`/`backup_retention_days` hors limites. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant la création de toute la ressource, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment d'un apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `JWT_SECRET` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | Sa rotation invalide toutes les sessions actives et les liens de connexion envoyés par e-mail en attente. |
| `application_database_name` / `application_database_user` | À définir une seule fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données ou le rôle et détruit toutes les données. |
| `database_type` | `POSTGRES_15` | Critique | Tout moteur autre que PostgreSQL empêche le démarrage — Fider est exclusivement compatible avec Postgres. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | Activer cette option sans source de sauvegarde valide fait échouer le job d'importation. |
| `container_port` | `3000` | Élevé | GKE n'injecte pas automatiquement `PORT` ; un port non concordant amène les sondes à cibler un port mort et le pod ne devient jamais Ready. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy est requis pour la connectivité PostgreSQL sur GKE. |
| `application_version` | `latest` (`v0.42.0`) ou un tag exact | Élevé | Version de Fider à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `v0.42.0`, de sorte qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. Un tag mobile tel que `stable` suit chaque nouvelle version sans test et n'est pas recommandé. |
| `min_instance_count` | `1` | Élevé | GKE exige un minimum ≥ 1 ; la règle de validation rejette les valeurs non valides. |
| `enable_nfs` | `false` (défaut) | Moyen | Fider n'utilise pas le point de montage. Si cette option est activée, la VM NFS partagée doit être `RUNNING` avant le déploiement, et les pods s'appuyant sur NFS utilisent `Recreate`, de sorte qu'un déploiement progressif (rollout) interrompt brièvement le pod. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Des entiers bruts correspondent à des octets et bloquent toute planification de pod dans l'espace de noms. |
| SMTP (`EMAIL_SMTP_*`) | Configurer pour du vrai courrier | Élevé | Laissés comme espaces réservés, aucun e-mail n'est envoyé. Fider authentifie les utilisateurs via un lien envoyé par e-mail, de sorte que personne ne peut se connecter à l'exception de l'administrateur avec le premier lien de connexion. |
| `admin_email` | Votre propre adresse | Élevé | L'administrateur est créé avec cette adresse sur un site qui ne comporte aucun utilisateur. Avec la valeur par défaut `admin@example.com`, les liens de connexion envoyés par e-mail par la suite aboutissent à une adresse que vous ne lisez pas. |
| `enable_iap` | uniquement lorsque l'accès public n'est pas requis | Élevé | IAP bloque toutes les requêtes non authentifiées, y compris la consultation anonyme du tableau d'affichage. |

---

Pour tout ce qui concerne le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique (autoscaling), ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à Fider et partagée avec la variante Cloud Run est décrite dans **[Fider_Common](Fider_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Fider sur GKE Autopilot](../labs/Fider_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Fider sur Google Cloud Run](Fider_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Fider Common — Shared Application Configuration](Fider_Common.md) — la configuration partagée par les deux cibles de déploiement.
