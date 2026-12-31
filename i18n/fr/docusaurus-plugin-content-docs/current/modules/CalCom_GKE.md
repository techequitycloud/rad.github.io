---
title: "Cal.com on GKE Autopilot"
description: "Configuration reference for deploying Cal.com on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/CalCom_GKE.md @ 2ea88681 sha256:267698074a74 -->

# Cal.com on GKE Autopilot {#calcom-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/CalCom_GKE.png" alt="Cal.com on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Cal.com est une plateforme de planification open source sous licence AGPL — l'alternative auto-hébergée à Calendly — conçue avec **Next.js** et **Prisma** sur PostgreSQL. Ce module déploie Cal.com sur **GKE Autopilot** au-dessus du module socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Cal.com ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Cal.com sur RAD, et comparaison {#what-calcom-costs-on-rad-and-how-that-compares}

**Cal.com sur le module GKE Autopilot de RAD coûte environ 143 $US par mois dans votre propre projet Google Cloud, sans frais de licence supplémentaires** — Cal.com est open source. Dans un projet géré par RAD pour vous, le même déploiement est facturé **138 crédits par jour** (environ 4 140 par mois, soit environ 414 $US au prix des recharges). Vous pouvez également consulter le [guide Cloud Run](CalCom_CloudRun.md) pour découvrir l'option la moins coûteuse. Si vous n'avez besoin de Cal.com que de manière occasionnelle (études, démo, projet de courte durée), un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui ramène ce montant mensuel à quelques dollars. Voir **Pause it for free**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Cal.com est open source, il n'y a donc pas de frais de licence. Vous payez pour trois éléments :

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, par déploiement | 110 crédits (11 $US au prix des recharges) | 99 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civil UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build en échec, jusqu'à 10 builds en échec par jour (UTC). Les sessions de lab et les projets clients font exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **143 $US par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **138 crédits par jour**, soit environ 4 140 par mois (environ 414 $US au prix des recharges ; estimé à partir des prix publics de Google, frais de cluster inclus) |
| Propriété | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes de budget ; vous avez accès à la console et un solde minimum de crédits achetés est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le montant pour les projets gérés par RAD inclut les frais de gestion du cluster GKE (environ 73 $US par mois) et le socle partagé du projet. Dans votre propre projet, l'offre gratuite de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre estimé pour votre propre projet. Cette estimation se base sur les prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer, de sorte que la confirmation de déploiement ne l'affiche pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une seule fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première qui réussit ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $US lors d'un achat unique de recharge, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, si bien qu'une deuxième application n'ajoute pas de seconde base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2 vCPU / 2 GiB | 72,16 $US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $US |
| Cloud NAT et réseau | 5 $US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 |
| **Total (hors frais de cluster GKE partagés)** | **environ 143 $US** |

La tarification de Cloud SQL et des pods Cloud Run/GKE est identique dans la région africa-south1 (Johannesburg) ; la petite VM y coûte environ 10 % de plus.

- **GKE Autopilot ne passe pas à zéro.** Au moins un pod s'exécute en permanence, le coût ci-dessus s'applique donc que l'application soit utilisée ou non ; des pods supplémentaires ne sont ajoutés qu'en cas de charge.

### Comparaison pour une équipe de dix personnes {#how-it-compares-for-a-team-of-ten}

Cal.com, le projet déployé par ce module, vend ses propres offres hébergées par utilisateur :

| Option | Par mois (10 utilisateurs) | Remarques |
|---|---|---|
| Cal.com Teams | 120 $US (12 $US/utilisateur) | Hébergé par Cal.com |
| Cal.com Organizations | 280 $US (28 $US/utilisateur) | Hébergé par Cal.com, ajoute l'administration globale de l'organisation |
| **RAD, Cloud Run, votre propre projet** | **Environ 84 $US**, plus 7,50 $US par déploiement (une fois) | L'automatisation de RAD, dans votre projet |
| **RAD, Cloud Run, un projet géré par RAD** | **Environ 960 crédits (96 $US)** | RAD |

- **Le prix hébergé de Cal.com augmente avec chaque utilisateur ; le coût de RAD correspond à l'infrastructure**, qu'une équipe en croissance n'approche qu'au moment de nécessiter davantage de capacité. Pour dix utilisateurs, le coût de fonctionnement de RAD sur votre propre projet est déjà inférieur à un seul mois de l'offre Teams.
- **Un serveur bon marché le reste jusqu'à ce qu'un problème survienne.** Sur RAD, la base de données est Cloud SQL avec des sauvegardes automatisées, et les secrets résident dans Secret Manager. Sur votre propre serveur, c'est une tâche de plus à accomplir vous-même.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Cal.com s'exécute dans **un projet géré par RAD pour vous**, la suppression de l'ensemble du projet — plutôt que la suppression de ce seul module — dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google le conserve et le rend récupérable pendant 30 jours et, la facturation étant déjà dissociée, aucun frais n'est appliqué pendant cette attente. Contrairement à la suppression d'un module unique, cela ne supprime pas un à un Cloud SQL, une machine virtuelle ou une ressource de calcul : tout le projet s'arrête simplement.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions générales de Google Cloud ne garantissent pas qu'un projet restauré, ni les ressources qu'il contient, seront utilisables après leur restauration ; il est donc impossible de compter sur la restauration comme moyen infaillible de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Une restauration est une vérification, non un recréation.** Dans un délai de 30 jours, le propriétaire du projet peut demander à Google d'annuler la suppression du projet et de réassocier son compte de facturation, puis d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu en ordre. Rien n'ayant été détruit individuellement, cette mise à jour retrouve les mêmes ressources déjà présentes, et une mise à jour ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement — et satisfaire de nouveau au seuil d'admission du palier (les 100 crédits du palier bac à sable utilisés pour la plupart des études et démos conviennent). Selon Google, la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une véritable lacune : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logicielle Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois le projet supprimé — même si le projet lui-même reste récupérable pendant 30 jours. Copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un bucket hors du projet) avant la suppression s'il s'y trouve des éléments irremplaçables ; pour une installation par défaut sans données irremplaçables, cela n'a pas d'importance.

Source : [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects).

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois la période de restauration de 30 jours écoulée, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.

- **Le coût d'un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $US) au prix des recharges. La suppression ne fait faire des économies que si Cal.com devait autrement rester inutilisé pendant environ **2 jours ou plus** — dans votre projet, cela représente environ 4,75 $US par jour, et dans un projet géré par RAD, cela équivaut à 138 crédits par jour.
- La majeure partie du coût de fonctionnement provient généralement de la base de données et/ou de la machine virtuelle partagée de fichiers/cache ou du cluster. Ceux-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise ; par conséquent, supprimer Cal.com alors qu'une autre application partage le projet ne permet d'économiser que la part de calcul propre à Cal.com.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui ; veillez donc à copier la sauvegarde la plus récente avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour un groupe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Le formateur finance l'ensemble des places, ou chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le solde du portefeuille faibli, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de facturation inattendue. À la fin, le partenaire transmet le projet au client et les déploiements deviennent ceux de ce dernier.

Les crédits peuvent être achetés dans plus de 20 devises, incluant le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits quotidiens tirés de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de pause/restauration et la mise en garde concernant le bucket de sauvegarde ; [Tarification de Cal.com](https://cal.com/pricing) ; les prix sont susceptibles de changer, vérifiez chaque source avant de vous fier à un montant.

## 1. Vue d'ensemble {#1-overview}

Cal.com s'exécute en tant que charge de travail web Next.js. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pods Next.js, 2 vCPU / 2 GiB par défaut, mise à l'échelle horizontale automatique |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — Cal.com (Prisma/`pg`) cible exclusivement PostgreSQL |
| Stockage d'objets | Cloud Storage (aucun par défaut) | Cal.com stocke tout son état dans PostgreSQL ; aucun bucket de téléversement n'est créé |
| Cache | Redis (optionnel) | Désactivé par défaut ; utilisé pour le cache et la limitation du débit (rate limiting) |
| Secrets | Secret Manager | `NEXTAUTH_SECRET` et `CALENDSO_ENCRYPTION_KEY` générés automatiquement ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing | Service LoadBalancer externe, domaine personnalisé en option + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est figé par la couche applicative partagée ; le schéma Prisma de Cal.com cible uniquement PostgreSQL.
- **`NEXTAUTH_SECRET` et `CALENDSO_ENCRYPTION_KEY` sont générés automatiquement** et stockés dans Secret Manager. Ne les faites jamais pivoter après le premier démarrage sans fenêtre de maintenance — faire pivoter `CALENDSO_ENCRYPTION_KEY` rend indéchiffrables tous les identifiants de calendrier/OAuth stockés, et faire pivoter `NEXTAUTH_SECRET` invalide toutes les sessions.
- **L'URL publique est validée au démarrage.** `NEXT_PUBLIC_WEBAPP_URL` / `NEXTAUTH_URL` utilisent par défaut l'URL du service du cluster (définie à partir de `GKE_SERVICE_URL` à l'exécution) ; définissez `webapp_url` sur l'adresse LoadBalancer externe ou le domaine personnalisé une fois connus, sous peine d'obtenir des liens de réservation ou OAuth erronés.
- **Le schéma est créé au démarrage, et non par un job de migration.** Le job `db-init` provisionne uniquement la base de données vide et le rôle ; Cal.com exécute `prisma migrate deploy` à chaque démarrage. Prévoyez plusieurs minutes lors du premier démarrage.
- **Le seuil minimal de mémoire est de 2 GiB.** Cal.com (Next.js 16) plante en cas de dépassement de mémoire (OOM) au démarrage en dessous de 2 GiB.
- **L'affinité de session est fixée à `ClientIP` par défaut**, ce qui maintient les requêtes d'un client sur le même pod pour un comportement cohérent de l'interface et de la session.
- **Le conteneur secondaire Cloud SQL Auth Proxy est utilisé par défaut** (`enable_cloudsql_volume = true`), fournissant à Cal.com un point de terminaison PostgreSQL local (loopback) `127.0.0.1` en texte clair (le proxy termine le mTLS).
- **Redis est désactivé par défaut.** Ne l'activez que pour servir de support au cache ou à la limitation du débit.
- **L'administrateur est créé pour vous.** Sur un nouveau site, le job `cal-prepare` crée le compte à partir de `admin_email` avec un mot de passe généré avant que le site ne soit public. Récupérez le mot de passe depuis le secret nommé dans la sortie `admin_password_secret` :

  ```bash
  gcloud secrets versions access latest --project="$PROJECT" --secret="<admin_password_secret>"
  ```

  Vous pourrez le modifier ultérieurement dans Cal.com si vous le souhaitez ; le module ne le réinitialise jamais. Cal.com n'ouvre ses pages d'administration qu'après l'activation de l'authentification à deux facteurs (**Settings → Security**) et une nouvelle connexion.
- **Les visiteurs ne peuvent pas s'inscrire.** Un nouveau site refuse les inscriptions ; l'administrateur invite les utilisateurs. Sans cela, n'importe qui trouvant l'adresse pourrait créer un compte et publier des pages de réservation sur votre site. Pour ouvrir les inscriptions, ajoutez `NEXT_PUBLIC_DISABLE_SIGNUP = "false"` à `environment_variables`. Un site que vous utilisez déjà est fermé de la même manière lors de sa prochaine mise à jour ; les comptes existants sont conservés.
- **Rappels et e-mails de flux de travail.** Deux jobs planifiés exécutent les tâches temporelles de Cal.com : l'un toutes les 5 minutes (rappels, e-mails de flux de travail, webhooks planifiés, file d'attente des tâches) et l'autre une fois par jour (nettoyage). Un rappel est par conséquent émis avec un retard pouvant aller jusqu'à 5 minutes. Ils nécessitent des paramètres de messagerie fonctionnels : `EMAIL_SERVER_HOST`, `EMAIL_SERVER_PORT`, `EMAIL_SERVER_USER`, `EMAIL_SERVER_PASSWORD` et `EMAIL_FROM` dans `environment_variables`. Les anciens noms `EMAIL_SMTP_*` et `EMAIL_EMAIL_FROM` restent acceptés.
- **Mise à jour d'un site déjà utilisé.** Rien ne change et il n'y a rien à préparer : le job laisse intact un site déjà configuré, et vos comptes et mots de passe sont préservés. Avant cette version, n'importe qui pouvait s'approprier un nouveau site ; vérifiez donc sous **Settings → Admin → Users** s'il y a des comptes que vous ne connaissez pas.
- **La page de configuration ne s'ouvre jamais au public.** Cal.com ne démarre pas tant que le site ne comporte aucun utilisateur. La raison figure dans les journaux (logs). Restaurez la base de données à partir d'une sauvegarde, puis redéployez.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms (namespace) et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Cal.com {#a-gke-autopilot--the-calcom-workload}

Les pods Cal.com sont planifiés sur Autopilot, qui facture le processeur et la mémoire réellement demandés par les pods. L'autoscaling horizontal des pods (HPA) dimensionne le déploiement entre le nombre minimal et maximal de réplicas.

- **Console :** Kubernetes Engine → Workloads → sélectionnez la charge de travail Cal.com pour afficher les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Cal.com stocke toutes les données applicatives (utilisateurs, types d'événements, réservations, identifiants de calendrier connectés) dans une instance gérée Cloud SQL pour PostgreSQL 15. Les pods y accèdent de manière privée via le conteneur secondaire **Cloud SQL Auth Proxy** sur `127.0.0.1` ; aucune IP publique n'est exposée. Lors du premier déploiement, un job d'initialisation crée la base de données et le rôle de l'application, et Cal.com applique son schéma via Prisma au démarrage.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe apparaissent tous dans les [Sorties](#5-outputs). Pour le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe, consultez [App_GKE](App_GKE.md).

### C. Cloud Storage {#c-cloud-storage}

Cal.com conserve tout son état dans PostgreSQL, par conséquent **aucun bucket de données n'est créé par défaut** (`storage_buckets` est vide). Des buckets supplémentaires peuvent toujours être déclarés via `storage_buckets` si nécessaire pour des intégrations personnalisées.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### D. Redis (cache facultatif) {#d-redis-optional-cache}

Redis est **désactivé par défaut** (`enable_redis = false`). Lorsqu'il est activé, Cal.com l'utilise comme backend pour le cache et la limitation du débit. Lorsque `redis_host` est laissé vide et que `enable_nfs` est défini sur true, l'IP de la machine virtuelle du serveur NFS est utilisée comme point de terminaison Redis.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  # Confirm env injected into the running pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -i redis
  ```

### E. Secret Manager {#e-secret-manager}

Deux secrets cryptographiques sont générés automatiquement et stockés dans Secret Manager : `NEXTAUTH_SECRET` (signe les jetons de session NextAuth.js) et `CALENDSO_ENCRYPTION_KEY` (chiffre les identifiants de calendrier/OAuth stockés). Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation avec Secret Store CSI.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe Cloud Load Balancing (`service_type = LoadBalancer`). Un domaine personnalisé avec un certificat géré par Google peut être activé (`enable_custom_domain = true` par défaut), et une adresse IP statique est réservée afin que l'adresse survive aux redéploiements. Définissez `webapp_url` sur l'URL externe résultante afin que les liens de réservation/OAuth générés par Cal.com soient corrects.

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails sur les adresses IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

La sortie standard et les erreurs (stdout/stderr) des pods convergent vers Cloud Logging ; les métriques de GKE et de Cloud SQL vont vers Cloud Monitoring. Des tests de disponibilité (uptime checks) et des politiques d'alerte facultatifs sont disponibles.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Cal.com {#3-calcom-application-behaviour}

- **Configuration de la base de données lors du premier déploiement.** Un job d'initialisation exécute `db-init.sh` en utilisant `postgres:15-alpine`. Il se connecte via le proxy Cloud SQL Auth Proxy et crée de manière idempotente le rôle et la base de données de l'application tout en accordant les privilèges sur le schéma `public`. Il ne crée **pas** le schéma de l'application — c'est le rôle de Cal.com.
- **Migrations de schéma au démarrage.** Le script de démarrage de l'image exécute `prisma migrate deploy` à chaque démarrage, créant le schéma lors du premier démarrage et appliquant les nouvelles migrations lors des mises à niveau de version — aucune étape de migration séparée n'est requise. Prévoyez plusieurs minutes pour le premier démarrage avant que le pod ne devienne Ready.
- **`NEXTAUTH_SECRET` et `CALENDSO_ENCRYPTION_KEY` sont immuables après le premier démarrage.** Modifier `CALENDSO_ENCRYPTION_KEY` rend tous les identifiants de calendrier/OAuth stockés indéchiffrables (chaque intégration doit être réautorisée) ; modifier `NEXTAUTH_SECRET` déconnecte tous les utilisateurs. N'effectuez de rotation que pendant une fenêtre de maintenance planifiée.
- **L'URL publique nécessite l'adresse IP externe.** `NEXT_PUBLIC_WEBAPP_URL` / `NEXTAUTH_URL` sont définis à partir de `GKE_SERVICE_URL` à l'exécution. Une fois l'adresse IP du LoadBalancer (ou le domaine personnalisé) attribuée, définissez `webapp_url` sur cette adresse :
  ```bash
  kubectl get svc <service-name> -n "$NAMESPACE" -o jsonpath='{.status.loadBalancer.ingress[0].ip}'
  ```
  Ou configurez `environment_variables`/`webapp_url` dans la configuration du module avant le déploiement.
- **Configuration lors de la première exécution.** Ouvrez l'URL externe, connectez-vous en tant qu'administrateur (voir la section 1), terminez l'accueil (onboarding) et configurez au moins un calendrier connecté. Les visiteurs ne peuvent pas s'inscrire ; l'administrateur invite les utilisateurs (voir la section 1).
- **Chemin de santé.** La sonde de démarrage (startup probe) cible `/` (une redirection 307, acceptée par le kubelet) ; la sonde de vivacité (liveness probe) cible `/api/auth/providers`, qui renvoie un code 200 littéral. La sonde de vivacité est répercutée dans la vérification de santé de la Gateway, qui exige un code 200 ; par conséquent, la pointer vers `/` amènerait la Gateway à renvoyer des erreurs 503. La généreuse fenêtre de démarrage (délai initial de 0 seconde, jusqu'à une fenêtre de réessai de 30×30s ≈ 15 minutes) permet d'absorber les migrations Prisma du premier démarrage.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Cal.com sont répertoriés ; tous les autres paramètres d'entrée sont hérités de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Par défaut | Description |
|---|---|---|
| `project_id` | _(required)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

Tous les autres paramètres d'entrée suivent le comportement standard d'App_GKE.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Par défaut | Description |
|---|---|---|
| `application_name` | `calcom` | Nom de base pour les ressources. Ne le modifiez pas après le premier déploiement. |
| `application_display_name` | `Cal.com` | Nom explicite affiché dans la console. |
| `application_version` | `latest` | Version (release) de Cal.com à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `v6.2.0`, garantissant qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez les modifications. |
| `admin_email` | `admin@example.com` | E-mail de connexion du premier administrateur. Utilisé uniquement sur un nouveau site. |
| `webapp_url` | `""` | URL publique pour `NEXT_PUBLIC_WEBAPP_URL`/`NEXTAUTH_URL`. Vide → URL du cluster d'exécution ; définissez-la sur l'adresse du LoadBalancer/du domaine personnalisé une fois connue. |

Tous les autres paramètres d'entrée suivent le comportement standard d'App_GKE.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_port` | `3000` | Port sur lequel Cal.com écoute. |
| `cpu_limit` | `2000m` | CPU par pod. |
| `memory_limit` | `2Gi` | **Minimum 2 GiB** — Next.js 16 plante par manque de mémoire (OOM) en deçà. |
| `min_instance_count` | `0` | Nombre minimal de réplicas. |
| `max_instance_count` | `3` | Nombre maximal de réplicas. |
| `enable_cloudsql_volume` | `true` | Conteneur secondaire Auth Proxy pour les connexions par socket/loopback. Conservez `true` pour la connectivité PostgreSQL. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Cal.com dans Artifact Registry avant le déploiement. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le module décide si l'image est copiée. |

Tous les autres paramètres d'entrée suivent le comportement standard d'App_GKE.

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires sans secret. Ne définissez pas `NEXTAUTH_SECRET`, `CALENDSO_ENCRYPTION_KEY` ou `DATABASE_URL` ici — ils sont gérés automatiquement. |
| `secret_environment_variables` | `{}` | Table de correspondance entre variable d'environnement et nom de secret Secret Manager (par ex. identifiants SMTP ou OAuth). |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |

Tous les autres paramètres d'entrée suivent le comportement standard d'App_GKE.

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Mode d'exposition du service Kubernetes. |
| `workload_type` | `Deployment` | `Deployment` (sans état) ou `StatefulSet`. Cal.com est sans état (stateless) — conservez `Deployment`. |
| `session_affinity` | `ClientIP` | Routage avec affinité pour que les requêtes d'un client atteignent le même pod. |
| `termination_grace_period_seconds` | `30` | Secondes à attendre après SIGTERM avant SIGKILL. |

Tous les autres paramètres d'entrée suivent le comportement standard d'App_GKE.

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `false` | Activer les modèles de PVC (PVC templates). Inutile — Cal.com stocke tout son état dans PostgreSQL. |

Tous les autres paramètres d'entrée suivent le comportement standard d'App_GKE.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Volume partagé optionnel ; héberge également le service Redis colocalisé lorsqu'il est activé. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |

Tous les autres paramètres d'entrée suivent le comportement standard d'App_GKE.

### Groupe 15 — Cache Redis {#group-15--redis-cache}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Activer Redis comme backend pour le cache et la limitation du débit. |
| `redis_host` | `""` | Point de terminaison Redis. Laissez vide pour utiliser l'IP du serveur NFS (nécessite `enable_nfs = true`). |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis optionnel (sensible). |

Tous les autres paramètres d'entrée suivent le comportement standard d'App_GKE.

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Par défaut | Description |
|---|---|---|
| `db_name` | `calcom` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsqu'une application dispose d'une base de données, celle-ci et son utilisateur sont nommés d'après le déploiement. |
| `db_user` | `calcom` | Utilisateur de la base de données applicative. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsqu'une application dispose d'une base de données, celle-ci et son utilisateur sont nommés d'après le déploiement. |
| `database_type` | `POSTGRES_15` | Figé sur PostgreSQL 15 ; les autres moteurs ne sont pas pris en charge. |
| `database_password_length` | `32` | Longueur du mot de passe généré. |
| `enable_postgres_extensions` | `true` | **Valeur par défaut propre à GKE** — remplace la valeur par défaut désactivée de `CalCom_Common`. Déclenche le job Kubernetes privilégié `<service>-db-extensions` de `App_GKE`. |
| `postgres_extensions` | `["vector", "uuid-ossp"]` | Extensions que le job `db-extensions` pré-crée. `vector` (pgvector) est requis par le schéma Prisma de Cal.com ; sans lui, le job non privilégié `CREATE EXTENSION IF NOT EXISTS` de l'application échoue avec une erreur d'autorisation refusée. `CalCom_CloudRun` ne transmet pas du tout ces deux variables. |

Tous les autres paramètres d'entrée suivent le comportement standard d'App_GKE.

### Groupe 19 — Domaine personnalisé, adresse IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner un Ingress pour les noms d'hôtes personnalisés + certificat géré. |
| `application_domains` | `[]` | Noms d'hôtes à desservir. |
| `reserve_static_ip` | `true` | Adresse IP externe stable malgré les redéploiements. |

Tous les autres paramètres d'entrée suivent le comportement standard d'App_GKE.

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger une connexion Google en amont de Cal.com. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Utilisateurs autorisés à accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque IAP est activé (sensible). |

Tous les autres paramètres d'entrée suivent le comportement standard d'App_GKE.

> Une personne autorisée à accéder à une application via IAP valide également la connexion Google des autres applications protégées par IAP dans le même projet : n'en prévoyez qu'une par projet, ou les mêmes personnes pour l'ensemble. Pour en savoir plus, consultez [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud (Cloud Audit Logs) détaillés. |

Tous les autres paramètres d'entrée suivent le comportement standard d'App_GKE.

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` le nomme) — `CALENDSO_ENCRYPTION_KEY` : les identifiants des calendriers et applications connectés ainsi que les secrets d'authentification à deux facteurs des utilisateurs. Cette clé ne figure pas dans une sauvegarde. Chaque sauvegarde consigne son empreinte (fingerprint), et une restauration dans un site doté d'une autre clé s'interrompt avant de modifier quoi que ce soit tout en indiquant la marche à suivre. Conservez la valeur là où vous stockez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous effectuez la restauration lors de son premier déploiement : `restore_data_keys = { CALENDSO_ENCRYPTION_KEY = "..." }`. Une clé n'est créée qu'au moment de la génération du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_GKE, section « Clés après une restauration ».

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | Adresse ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques aux environnements (stage). |
| `service_external_ip` | Adresse IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à Cal.com. |
| `admin_password_secret` | Secret contenant le mot de passe généré du premier administrateur. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés (vides par défaut). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms des jobs d'installation et (optionnel) de migration. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails CI/CD GitHub. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut de la journalisation d'audit et de CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et leurs combinaisons* au moment du plan — `min_instance_count > max_instance_count`, IAP sans client OAuth, Redis activé sans `redis_host` ni NFS, `enable_cloudsql_volume` avec `database_type = NONE`, et des valeurs de ResourceQuota exprimées en unités binaires. Une configuration invalide échoue au **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment du apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `CALENDSO_ENCRYPTION_KEY` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | La rotation rend toutes les informations d'identification de calendrier/OAuth stockées indéchiffrables — chaque intégration doit être réautorisée. |
| `NEXTAUTH_SECRET` (généré automatiquement) | Ne faire pivoter que pendant une fenêtre de maintenance | Critique | La rotation invalide toutes les sessions utilisateur actives, forçant une reconnexion immédiate. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_type` | `POSTGRES_15` | Critique | Le schéma Prisma de Cal.com cible exclusivement PostgreSQL ; tout autre moteur empêche le démarrage. |
| `webapp_url` | External LoadBalancer / URL de domaine | Critique | Une URL incorrecte ou non définie est intégrée dans chaque lien de réservation/OAuth ; la valeur par défaut `localhost:3000` de l'image amène le serveur à refuser de démarrer. |
| `enable_redis` + `redis_host`/`enable_nfs` | paire cohérente | Élevé | Activer Redis sans hôte ni NFS échoue à une précondition au moment du plan — `REDIS_URL` serait vide et Cal.com ne pourrait pas se connecter. |
| `memory_limit` | `2Gi` | Élevé | En dessous de 2 Gio, Next.js 16 plante par manque de mémoire (OOM) au démarrage et le pod n'atteint jamais l'état Ready. |
| `session_affinity` | `ClientIP` | Élevé | Sans affinité de session (stickiness), les requêtes d'un client basculent d'un pod à l'autre, perturbant les sessions de l'interface utilisateur. |
| `enable_cloudsql_volume` | `true` | Élevé | Le conteneur d'accompagnement (sidecar) Auth Proxy fournit le point de terminaison de bouclage (loopback) PostgreSQL ; le désactiver avec une vraie base de données est bloqué par une règle de validation au moment du plan. |
| `enable_postgres_extensions` / `postgres_extensions` | `true` / `["vector", "uuid-ossp"]` | Élevé | GKE active ces options par défaut (contrairement au paramètre désactivé par défaut de `CalCom_Common` et contrairement à `CalCom_CloudRun` qui ne les transmet pas du tout) de sorte que le job privilégié `db-extensions` pré-crée `vector` — sans cela, le job non privilégié `CREATE EXTENSION IF NOT EXISTS` de Cal.com déclenche une erreur d'autorisation refusée (permission denied) sur Cloud SQL. |
| `enable_iap` | uniquement pour les instances privées | Élevé | IAP bloque toutes les requêtes non authentifiées — y compris les intégrations (embeds) et les pages de réservation publiques. |
| `NEXT_PUBLIC_DISABLE_SIGNUP` | `"true"` (par défaut) | Élevé | Avec `"false"`, n'importe qui disposant de l'URL peut créer un compte. |
| `min_instance_count` ≤ `max_instance_count` | conserver l'ordre | Moyen | Une plage HPA conflictuelle échoue à une précondition au moment du plan. |
| `startup_probe` timing | conserver la valeur par défaut généreuse | Moyen | Une fenêtre trop stricte fait échouer la sonde lors des migrations Prisma du premier démarrage, bloquant le déploiement. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la conservation exigée par la conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à Cal.com partagée avec la variante Cloud Run est décrite dans **[CalCom_Common](CalCom_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Cal.com sur GKE Autopilot](../labs/CalCom_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Cal.com sur Google Cloud Run](CalCom_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [CalCom Common — Configuration applicative partagée](CalCom_Common.md) — la configuration partagée par les deux cibles de déploiement.
