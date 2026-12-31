---
title: "Dify sur GKE Autopilot"
description: "Référence de configuration pour déployer Dify sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Dify_GKE.md @ 3ab7d334 sha256:ab1191310032 -->

# Dify sur GKE Autopilot {#dify-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Dify_GKE.png" alt="Dify sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Dify est une plateforme de développement d'applications LLM open source pour créer des applications d'IA de qualité production, dotée d'un constructeur de flux de travail visuel, d'un pipeline RAG, d'un framework d'agents, d'une gestion multi-modèle et d'une observabilité intégrée. Ce module déploie Dify sur **GKE Autopilot** au-dessus de la fondation [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Dify et sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide de la fondation App_GKE](App_GKE.md) plutôt que de les répéter ici.

> **Les étapes de code et de template dans les flux de travail ne fonctionnent pas.** Dify les exécute dans un service de bac à sable (sandbox) séparé, et ce module ne l'installe pas. Un flux de travail comportant une telle étape échoue à cette étape avec le message "Failed to execute code, which is likely a network issue, please check if the sandbox service is running". Cela a été mesuré sur la variante Cloud Run (Dify 1.19.0, 25 décembre 2026) ; la variante GKE omet le même service et n'a pas été testée. Tous les autres types d'étapes, bases de connaissances et applications de chat ne sont pas affectés.

---

## Ce que coûte Dify sur RAD et comment cela se compare {#what-dify-costs-on-rad-and-how-that-compares}

**Dify sur le module GKE Autopilot de RAD coûte environ 149,81 $ US par mois dans un projet Google Cloud qui vous appartient, plus des frais de module uniques de 300 crédits (30 $ US).** Dify est un constructeur visuel pour applications LLM de production, doté d'un pipeline RAG, d'un framework d'agents et d'une observabilité intégrée. Pour un coût minimal, le [guide Cloud Run](Dify_CloudRun.md) exécute le même Dify pour environ 102 $ US par mois ; choisissez GKE ici uniquement si Dify doit rester opérationnel en continu, s'étendre sur plusieurs pods ou s'exécuter à côté d'autres charges de travail Kubernetes.

Si Dify n'est nécessaire que de temps en temps — une démo, un essai, une charge de travail saisonnière ou d'étude —, un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que ces 149,81 $ US se réduisent à quelques dollars par mois. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 300 crédits (30 $ US au prix de la recharge) | 270 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés pour le temps de build à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **149,81 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD publie **180 crédits par jour**, soit environ 5 400 par mois (environ 540 $ US au prix de la recharge ; estimé à partir des prix publics de Google, et incluant les frais de cluster) |
| Propriété | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez un accès à la console et un solde acheté minimal est maintenu en réserve |

10 crédits coûtent 1 $ US lors d'une recharge ponctuelle, moins sur une formule. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2 vCPU / 4 Go | 79,35 $ US |
| Cloud SQL for PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (add-ons, sauvegardes) | 1 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 |
| **Total** | **environ 149,81 $ US** |

### Comment cela se compare {#how-it-compares}

- L'offre gérée propre au projet, **Dify Cloud**, propose un plan Sandbox gratuit, puis 590 $ par espace de travail et par an (environ 49 $ par mois) sur le plan Professional et 1 590 $ par espace de travail et par an (environ 133 $ par mois) sur le plan Team.
- Exécutez-le vous-même : un VPS faisant tourner l'API, le worker et les conteneurs web de Dify ainsi que PostgreSQL par vos propres moyens coûte moins cher en argent : dimensionné à environ 2 vCPU / 4 Go, un VPS comparable (Hetzner ou DigitalOcean) coûte environ 24 à 48 $ par mois, ou une VM GCP de classe `e2-standard-2` environ 49 $ — plus votre propre temps pour les sauvegardes, les correctifs de sécurité et les mises à niveau, que le Cloud SQL géré, Secret Manager et la surveillance de RAD prennent en charge pour vous.
- RAD ne prétend jamais être moins cher que l'infrastructure nue en termes financiers — ce n'est généralement pas le cas. La différence réside dans ce que RAD gère pour vous : les correctifs, les sauvegardes, les secrets et la surveillance, ainsi que la possibilité de mettre en pause Dify gratuitement au lieu de payer pour de la capacité inactive (voir ci-dessous).
- La majeure partie du coût d'exécution ci-dessus provient de la base de données PostgreSQL gérée (et, le cas échéant, du serveur de fichiers partagé) — la partie qu'une comparaison avec un VPS nu oblige à faire fonctionner et à sauvegarder manuellement.

### Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Dify s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer le projet entier et le restaurer dans les 30 jours pour un coût quasi nul.** Cela convient bien mieux à un Dify dont vous n'avez besoin que occasionnellement qu'à une exécution en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, on ne peut pas compter sur la restauration comme moyen infaillible pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir pris des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est facturé pendant cette attente. Contrairement à la suppression d'un seul module, cela ne détruit pas Cloud SQL, la VM ou les ressources GKE Autopilot une par une — c'est le projet tout entier, et tout ce qu'il contient, qui s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été détruit individuellement, cet Update retrouve les mêmes ressources déjà présentes — c'est une vérification, pas un rebuild, et un Update ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 438 $ US par mois nécessaires pour le maintenir en fonctionnement.** Déployez Dify, utilisez-le, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et le nombre d'heures où il a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (pas un projet "apportez votre propre projet" pour lequel RAD gère uniquement la facturation), et vous le restaurez vous-même dans les 30 jours — après quoi Google le supprime définitivement. La restauration est admise de la même manière que la création d'un nouveau projet : votre solde de crédits achetés doit toujours atteindre le seuil plancher du palier (100 crédits pour le palier sandbox que la plupart des études et démos utilisent suffisent). Google indique que la plupart des services fonctionnent de nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : le bucket de sauvegarde ne survit pas.** Les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logicielle Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même est récupérable pendant 30 jours. Si vous avez personnalisé Dify et souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un bucket hors du projet) avant de supprimer. Pour une installation par défaut sans élément irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE Autopilot conserve au moins un pod en cours d'exécution, de sorte qu'il ne descend jamais à zéro de lui-même. L'option ci-dessus s'applique uniquement à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la solution pour arrêter de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) : 300 crédits (30,00 US$) dans votre propre projet. La suppression ne fait économiser de l'argent que si Dify resterait par ailleurs inutilisé pendant environ 7 jours ou plus dans votre propre projet (5 $ par jour), ou environ 2 jours ou plus dans un projet géré par RAD (180 crédits par jour).
- **La majeure partie du coût d'exécution provient généralement de la base de données et du serveur de fichiers ou de cache partagé.** Ils ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, de sorte que la suppression de Dify alors que d'autres éléments partagent le projet ne permet d'économiser que la partie calcul propre à cette application.
- **Conservez vos données en premier.** Des sauvegardes nocturnes sont écrites dans un bucket au sein du déploiement et sont supprimées avec celui-ci. Veillez donc à copier la sauvegarde la plus récente avant la suppression si vous souhaitez la conserver.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous saisissez à nouveau les paramètres lorsque vous effectuez le déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (pour la formation).** Un formateur lance une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie pour le sien. Tout est supprimé à la fin de la session et les crédits non utilisés sont reversés au formateur.
- **Environnements gérés (pour les cabinets de conseil).** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le solde du portefeuille baisse, la facturation s'interrompt et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud provenant de l'API Cloud Billing Catalog ; frais propres de RAD et estimations de crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'il indique concernant les objets Cloud Storage sans suppression différée (soft delete) ; [Dify Cloud](https://dify.ai/pricing). Les prix changent ; consultez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Dify s'exécute sous la forme d'un conteneur d'API Python/Flask (avec un worker Celery intégré et un planificateur Celery beat sous supervisord) plus
un frontend web Next.js séparé. Le déploiement relie un ensemble ciblé de services
Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pod API + worker (2 vCPU / 4 Go par défaut) + pod frontend web, mise à l'échelle horizontale automatique |
| Base de données | Cloud SQL for PostgreSQL 15 | Requis — extension pgvector activée pour le stockage vectoriel |
| Stockage vectoriel | pgvector (dans la base de données) | Réutilise l'instance Cloud SQL ; aucune base de données vectorielle séparée n'est nécessaire |
| Fichiers partagés | Filestore (NFS) | Colocalisation d'un hôte Redis partagé ; machine virtuelle NFS également utilisée pour l'état des tâches |
| Stockage d'objets | Cloud Storage | Un bucket `gcs-dify<resource-prefix>-storage` dédié pour les fichiers et ressources importés |
| Cache et file d'attente de tâches | Redis | Requis pour le broker/backend Celery et le streaming LLM SSE/WebSocket |
| Secrets | Secret Manager | SECRET_KEY et mot de passe de base de données générés automatiquement |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé facultatif + certificat géré |

**Valeurs par défaut judicieuses qu'il est bon de connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** MySQL et `NONE` ne sont pas pris en charge ; Dify requiert PostgreSQL
  pour toutes les métadonnées, l'état des workflows et les comptes d'utilisateurs.
- **pgvector est toujours activé.** L'extension `vector` est installée sur l'instance Cloud SQL
  de manière automatique, faisant de la même instance de base de données le stockage vectoriel — aucun service supplémentaire requis.
- **Redis est requis.** Celery (exécution des workflows, indexation des documents, appels LLM asynchrones) et le
  bus d'événements SSE/WebSocket dépendent tous deux de Redis. Sa désactivation perturbe tout le traitement en arrière-plan.
- **NFS est activé par défaut.** La machine virtuelle du serveur NFS héberge le processus Redis lorsqu'aucun hôte Redis externe
  n'est configuré.
- **Un frontend web est déployé automatiquement.** Un Deployment `langgenius/dify-web` est relié à
  l'URL du service d'API — vous n'avez pas besoin de le configurer séparément.
- **SECRET_KEY est générée automatiquement** et stockée dans Secret Manager ; elle signe les sessions Dify et ne doit
  jamais être modifiée après le premier déploiement.
- **Les migrations de base de données s'exécutent à chaque démarrage de pod** (via `MIGRATION_ENABLED=true`), de sorte que les mises à niveau
  de version appliquent automatiquement les modifications de schéma.
- **L'administrateur est créé pour vous.** Sur un nouveau site, le job `dify-prepare` crée le compte à partir de `admin_email` avec un mot de passe généré
  avant que le site ne soit public. Lisez le mot de passe dans le secret nommé dans la sortie `admin_password_secret` :

  ```bash
  gcloud secrets versions access latest --project="$PROJECT" --secret="<admin_password_secret>"
  ```

  Modifiez-le ensuite dans Dify si vous le souhaitez ; le module ne le réinitialise jamais.
- **Mise à jour d'un site que vous utilisez déjà.** Rien ne change et il n'y a rien à préparer : le job laisse tranquille un site déjà configuré,
  et vos comptes et mots de passe sont conservés. Avant cette version, n'importe qui pouvait s'approprier un nouveau site ; vérifiez donc sous **Settings → Members** (Paramètres → Membres) les
  comptes que vous ne connaissez pas.
- **La page de configuration est fermée.** Si la base de données est un jour vide, Dify demande le mot de passe généré avant que quiconque ne puisse la configurer
  à nouveau. Restaurez plutôt la base de données à partir d'une sauvegarde.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Dify {#a-gke-autopilot--the-dify-workload}

Dify exécute deux Deployments Autopilot : le pod API+worker (Flask/gunicorn + Celery via supervisord)
et le frontend web (Next.js). L'autoscaling horizontal (Horizontal Pod Autoscaling) dimensionne chaque Deployment entre le
nombre minimal et maximal de réplicas (tous deux fixés à 1 par défaut).

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail de l'API Dify ou du web pour afficher
  les pods, les événements et l'utilisation des ressources. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de
charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Dify stocke toutes les données de l'application (workflows, bases de connaissances, comptes utilisateurs, clés d'API) dans une
instance gérée Cloud SQL for PostgreSQL 15. Les pods se connectent de manière privée via le sidecar **Cloud SQL
Auth Proxy** sur un socket Unix — aucune IP publique n'est exposée. Lors du premier déploiement, un
job d'initialisation crée la base de données de l'application et l'utilisateur. L'extension `pgvector` est
installée automatiquement afin que la même instance serve de stockage vectoriel.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe sont
tous affichés dans les [Sorties](#5-outputs). Pour le modèle de connexion, les sauvegardes automatisées et
la rotation des mots de passe, consultez [App_GKE](App_GKE.md).

### C. Filestore (NFS) et Cloud Storage {#c-filestore-nfs-and-cloud-storage}

Un partage **Filestore (NFS)** est monté dans chaque pod. La machine virtuelle du serveur NFS exécute également le processus Redis utilisé comme broker Celery lorsqu'aucun hôte Redis externe n'est configuré. Un bucket **Cloud Storage** dédié (`gcs-dify<resource-prefix>-storage`) est provisionné pour les fichiers et assets importés ; le pilote `google-storage` de Dify y accède via Workload Identity — aucun fichier de clé de compte de service n'est nécessaire.

- **Console :** Filestore → Instances pour le partage NFS ; Cloud Storage → Buckets (Buckets).
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<dify-storage-bucket>/
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- df -h | grep -i nfs
  ```

Consultez [App_GKE](App_GKE.md) pour le provisionnement NFS, GCS Fuse et les options CMEK.

### D. Redis — Celery et event bus {#d-redis--celery-and-event-bus}

Redis est requis pour trois fonctions dans Dify :

| Rôle | Base de données Redis | Objectif |
|---|---|---|
| Broker & backend Celery | db 1 | Met en file d'attente et suit toutes les tâches de fond (inférence LLM, indexation de documents) |
| Event bus | db 0 | Streaming SSE/WebSocket pour la sortie LLM en temps réel |
| Cache général | db 0 | Cache de l'application |

Lorsqu'aucun hôte Redis externe n'est configuré, l'adresse IP de la machine virtuelle du serveur NFS est utilisée comme point de terminaison Redis. Pour la production, pointez `redis_host` vers une instance Memorystore for Redis dédiée.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager {#e-secret-manager}

Le `SECRET_KEY` de Dify (utilisé pour la signature JWT et le chiffrement des sessions) et le mot de passe de la base de données sont stockés en tant que secrets Secret Manager et injectés dans les pods au moment de l'exécution ; aucun texte en clair n'apparaît dans les spécifications des pods. Le `SECRET_KEY` est généré une seule fois et ne doit pas être permuté pendant que le déploiement est en cours — tous les pods doivent partager la même valeur.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Le nom du secret contenant le mot de passe de la base de données se trouve dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation CSI Secret Store.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, le service Dify est exposé via une adresse IP externe Cloud Load Balancing. Un domaine personnalisé avec un certificat géré par Google peut être activé, et une adresse IP statique peut être réservée afin que l'adresse persiste lors des redéploiements.

- **Console :** Network services (Services réseau) → Load balancing ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails sur les IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

La sortie standard et l'erreur standard (stdout/stderr) des pods sont acheminées vers Cloud Logging ; les métriques de GKE et de Cloud SQL vont vers Cloud Monitoring. Des tests de disponibilité et des politiques d'alerte facultatifs sont disponibles.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Dify {#3-dify-application-behaviour}

- **Configuration initiale de la base de données lors du premier déploiement.** Un job d'initialisation (`db-init`) se connecte à Cloud SQL via l'Auth Proxy et crée de manière idempotente l'utilisateur et la base de données Dify. Il s'exécute automatiquement et peut être relancé sans risque.
- **Migrations au démarrage.** Chaque pod exécute les migrations de base de données Flask-Migrate de Dify au démarrage (`MIGRATION_ENABLED=true`), de sorte que la mise à niveau de la version de l'application applique automatiquement les modifications de schéma. Aucun job de migration séparé n'est nécessaire.
- **API, worker et scheduler dans un seul pod.** Le conteneur personnalisé encapsule `langgenius/dify-api` avec supervisord. Le serveur API gunicorn, le worker Celery et Celery beat s'exécutent dans le même pod — ils partagent l'allocation de CPU et de mémoire. Dimensionnez en conséquence : 2 vCPU et 4 Go constituent le minimum recommandé. Beat est le planificateur des tâches périodiques de Dify (déclenchements planifiés de workflows, nettoyage, maintenance des jeux de données). Chaque pod en exécute un, de sorte que `max_instance_count` a pour valeur par défaut 1 : avec un plus grand nombre de pods, chaque tâche périodique s'exécute une fois par pod.
- **Front-end web.** Un déploiement `langgenius/dify-web` est déployé automatiquement et relié à l'URL du service API. Ouvrez la sortie `service_url`.
- **Le site passe en https.** Le Gateway dessert les pages et l'API sur une seule adresse https. Un site démarre sur du http simple et bascule lors de la première mise à jour une fois son certificat prêt ; l'ancienne adresse ne fait alors que rediriger. Un site plus ancien nécessite deux mises à jour pour cela. La sortie `https_status` indique pourquoi un site est, ou n'est pas encore, en https. Ne vous connectez pas tant que le site est en http. Changer le domaine d'un site en https l'interrompt pendant la mise à jour et le place en http jusqu'à ce que le nouveau certificat soit prêt et qu'une mise à jour supplémentaire ait eu lieu. Jusqu'à ce déplacement, l'adresse http dessert les pages et l'API ensemble, sans chiffrement.
- **Sans le Gateway** (`enable_custom_domain = false`) le site reste en http simple : les mots de passe transitent sur Internet sans chiffrement, réservez-le donc aux tests. Les pages et l'API partagent également une seule adresse ici, car un navigateur ne conserve aucune connexion pour une API située sur une autre adresse. Un site antérieur à cela nécessite deux mises à jour pour que les utilisateurs puissent se connecter.
- **Avec `enable_cloud_deploy = true`** le Gateway mène uniquement au backend et les pages conservent leur propre adresse http, de sorte qu'une connexion avec un navigateur ne devrait pas fonctionner. Cela se lit dans le code, sans être testé.
- **Clés API des fournisseurs de LLM.** Les clés des fournisseurs (OpenAI, Anthropic, etc.) sont configurées par espace de travail via la console web de Dify et stockées dans la base de données de l'application. Utilisez `secret_environment_variables` uniquement pour la configuration au niveau de l'environnement qui ne peut pas être définie dans l'interface utilisateur.
- **CORS.** `WEB_API_CORS_ALLOW_ORIGINS` et `CONSOLE_CORS_ALLOW_ORIGINS` ont pour valeur par défaut `"*"`. Restreignez l'accès à votre domaine via `environment_variables` en production.
- **Chemin de santé.** Les sondes de disponibilité (readiness) et de vivacité ciblent `/health` avec un délai initial de 30 secondes pour permettre au serveur API et aux migrations de base de données de se terminer lors du premier démarrage.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Dify sont répertoriés ; chaque autre entrée est héritée de [App_GKE](App_GKE.md) avec son comportement standard et ses valeurs par défaut.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail disposant d'un accès au projet et recevant les alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources pour le suivi des coûts et de la propriété. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `dify` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `Dify - LLM Application Platform` | Nom convivial affiché dans la Console. |
| `description` | _(défini)_ | Annotation de description de la charge de travail. |
| `application_version` | `0.15.0` | Tag de version de l'image Dify ; s'applique aux conteneurs API et web. Fixez une version spécifique en production. |
| `admin_email` | `admin@example.com` | E-mail de connexion du premier administrateur. Utilisé uniquement sur un nouveau site. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définit `false` pour provisionner l'infrastructure uniquement. |
| `cpu_limit` | `2000m` | CPU par réplica (pod) ; 2 vCPU minimum — gunicorn et Celery se partagent cette allocation. |
| `memory_limit` | `4Gi` | Mémoire par réplica (pod) ; 4 Gio recommandés pour la mise en cache des flux LLM et le traitement des documents. |
| `min_instance_count` | `1` | Réplicas minimum. Conservez ≥ 1 pour que le worker Celery maintienne sa connexion au broker Redis. |
| `max_instance_count` | `1` | Réplicas maximum (plafond de l'autoscaler). Par défaut 1 : chaque réplica (pod) exécute le planificateur de tâches périodiques (beat) de Dify, de sorte qu'avec plusieurs réplicas, chaque tâche périodique s'exécute une fois par réplica. |
| `container_port` | `5001` | Le serveur API Dify écoute sur le port 5001. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy pour les connexions par socket Unix. Requis pour la connectivité à la base de données. |
| `enable_vertical_pod_autoscaling` | `false` | Le VPA ajuste automatiquement les demandes de ressources ; son activation désactive le HPA. |
| `enable_pod_disruption_budget` | `false` | Crée un PodDisruptionBudget pour assurer une disponibilité minimale lors de la maintenance des nœuds. |
| `pdb_min_available` | `1` | Nombre minimal de réplicas (pods) disponibles en cas de perturbation. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. À utiliser pour surcharger `WEB_API_CORS_ALLOW_ORIGINS`, `LOG_LEVEL`, etc. |
| `secret_environment_variables` | `{}` | Correspondance entre variable d'environnement et nom de secret Secret Manager. À utiliser pour les clés d'API des fournisseurs de LLM. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Mode d'exposition du Service. |
| `session_affinity` | `ClientIP` | Routage persistant (sticky routing) — recommandé pour l'état de session de Dify. |
| `workload_type` | `null` | Se résout automatiquement en `StatefulSet` lorsque le stockage par réplica (pod) est activé. |
| `network_tags` | `['nfsserver']` | Tags des nœuds/réplicas (pods) ; `nfsserver` est requis pour la connectivité NFS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `gke_cluster_name` | `""` | Nom du cluster GKE. Laissez vide pour une découverte automatique. |
| `namespace_name` | `""` | Espace de noms (namespace) Kubernetes. Généré automatiquement s'il est vide. |
| `termination_grace_period_seconds` | `60` | Secondes d'attente par Kubernetes après SIGTERM avant un arrêt forcé. |

### Groupe 7 — Configuration du StatefulSet {#group-7--statefulset-configuration}

| Variable | Par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Activer les PVC par réplica (pod). Le paramètre `true` sélectionne automatiquement le type de charge de travail `StatefulSet`. |
| `stateful_pvc_size` | `10Gi` | Taille de stockage pour chaque PVC. |
| `stateful_pvc_mount_path` | `/data` | Chemin du conteneur où le PVC par réplica (pod) est monté. |
| `stateful_pvc_storage_class` | `standard-rwo` | StorageClass Kubernetes pour le provisionnement des PVC. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Par défaut | Description |
|---|---|---|
| `startup_probe_config` / `startup_probe` | HTTP `/health`, 30 s de délai | Sonde de démarrage (startup) — le conteneur ne reçoit aucun trafic tant que `/health` ne renvoie pas 200. |
| `health_check_config` / `liveness_probe` | HTTP `/health` | Sonde de vivacité. |
| `uptime_check_config` | désactivé | Test de disponibilité Cloud Monitoring optionnel. |
| `alert_policies` | `[]` | Politiques d'alerte sur métriques optionnelles. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser le job `db-init` intégré. Les jobs que vous ajoutez s'exécutent en parallèle des jobs intégrés ; un job portant le même nom remplace le job intégré. |
| `cron_jobs` | `[]` | CronJobs Kubernetes planifiés. |
| `additional_services` | `[]` | Deployments Kubernetes supplémentaires aux côtés de Dify (le front-end Web est configuré automatiquement). |

### Groupe 12 — CI/CD et intégration GitHub {#group-12--cicd--github-integration}

Intégration standard Cloud Build / Cloud Deploy pour App_GKE — voir
[App_GKE](App_GKE.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et fichiers, et démarre vide : le contenu actuel du site reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Volume Filestore partagé ; fournit également l'hôte Redis par défaut lorsqu'aucun Redis externe n'est défini. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |
| `nfs_instance_name` | `""` | Nom d'une VM GCE NFS existante. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `app-nfs` | Nom de base pour une VM GCE NFS intégrée (inline) lorsqu'aucune n'existe. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner des buckets GCS supplémentaires. Le bucket `gcs-dify<resource-prefix>-storage` est toujours provisionné par Dify_Common. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Buckets supplémentaires au-delà du bucket de stockage provisionné automatiquement. |
| `gcs_volumes` | `[]` | Montages GCS Fuse via le pilote CSI. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Par défaut | Description |
|---|---|---|
| `db_name` | `dify_db` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `dify_user` | Utilisateur de l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` | `false` | Rotation du mot de passe de la base de données sans interruption de service (zero-downtime). |

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmentez à 30–90 pour la production ou la conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site sur lequel vous restaurez : les clés du site ayant effectué la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que conserve cette application dépend d'une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `SECRET_KEY` : dans les versions récentes de Dify, les clients OAuth configurés pour l'ensemble du système (la version installée par défaut n'y stocke rien). Elle ne figure pas dans une sauvegarde. Chaque sauvegarde la nomme dans son journal. Une restauration ne s'interrompt pas à cause d'elle : avec une autre clé, tout le reste est présent, seule cette clé manque. Conservez la valeur là où vous gardez vos copies de sauvegardes (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous effectuez la restauration lors de son premier déploiement : `restore_data_keys = { SECRET_KEY = "..." }`. Une clé n'est prise en compte que lors de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_GKE, section « Clés après une restauration ».

> **La sauvegarde et les plugins de Dify.** La sauvegarde contient également la base de données du démon de plugins (`<database>_plugin`), de sorte qu'un
> site restauré sait quels plugins sont installés. Les plugins eux-mêmes se trouvent dans le bucket de stockage : copiez également le dossier
> `files/` du bucket des anciennes sauvegardes, et pas seulement l'archive, sinon les plugins seront listés mais ne s'exécuteront pas. Les sauvegardes effectuées
> avant cette modification ne contiennent aucune base de données de plugins : réinstallez les plugins après une restauration.

### Groupe 18 — Scripts SQL personnalisés {#group-18--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécutez du SQL à partir d'un bucket GCS après le provisioning. Voir
[App_GKE](App_GKE.md).

### Groupe 19 — Domaine personnalisé, adresse IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | La Gateway avec un certificat géré, pour votre propre domaine ou un nom nip.io gratuit. Avec `false`, le site reste en http simple. |
| `application_domains` | `[]` | Noms d'hôtes à desservir. |
| `reserve_static_ip` | `true` | IP externe stable entre les redéploiements. **Ne définissez pas `false` pour Dify** — voir le piège Critique à la section [§6](#6-configuration-pitfalls--sensible-defaults) : sans cela, les appels API du frontend Web se résolvent vers un nom d'hôte interne inaccessible. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Demande une connexion Google devant les pages et l'API. Nécessite `enable_custom_domain = true` et un client OAuth ; la formule refuse l'activation sans la Gateway. L'ancienne adresse http fait uniquement office de redirection. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Personnes autorisées à accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Obligatoire lorsque IAP est activé (sensible). |

> Une personne autorisée sur une application avec IAP passe également la connexion Google des autres applications avec IAP du même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes sur toutes. Plus d'informations dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | **Obligatoire.** Active Redis pour la file d'attente de jobs Celery et le streaming SSE/WebSocket. |
| `redis_host` | `""` | Laissez vide pour utiliser l'IP du serveur NFS ; définissez explicitement pour une instance Memorystore externe. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis optionnel (sensible). |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | CIDR des niveaux d'accès / mode simulation (dry-run). |
| `enable_audit_logging` | `false` | Cloud Audit Logs détaillés. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de
localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `admin_password_secret` | Secret contenant le mot de passe généré du premier administrateur. |
| `service_name` | Nom du Service Kubernetes (API Dify). |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP interne au cluster du service API. |
| `stage_service_cluster_ips` | Mappage des ClusterIP pour les services spécifiques aux environnements de staging (Cloud Deploy). |
| `service_external_ip` | IP du LoadBalancer externe (lorsqu'une IP statique est réservée). |
| `web_url` | URL du frontend Web de Dify (utilisez-la pour ouvrir l'interface dans le navigateur). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État de la surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration et (optionnel) d'importation. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails de la CI/CD. |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails du dépôt CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster et la charge de travail sont prêts. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État du VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | État des journaux d'audit et de CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur par défaut judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_redis` | `true` (requis) | Critique | Tous les jobs Celery (exécution de workflows, indexation de documents, appels LLM asynchrones) échouent silencieusement sans Redis. |
| `enable_cloudsql_volume` | `true` (requis) | Critique | Le sidecar Auth Proxy est le seul chemin d'accès à PostgreSQL ; le désactiver interrompt toute connectivité à la base de données. |
| `SECRET_KEY` (généré automatiquement) | immuable une fois défini | Critique | Tous les pods doivent partager la même clé ; la faire pivoter déconnecte tous les utilisateurs et invalide les sessions actives. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activer sans `backup_file` valide fait échouer le job d'importation. |
| `enable_redis` + `enable_nfs` | les deux `true` si pas de Redis externe | Critique | Sans NFS, aucun hôte Redis n'est disponible lorsque `redis_host` est vide — Celery ne parvient pas à démarrer. |
| `secret_environment_variables` pour les clés LLM | toujours utiliser des références de secret | Critique | Les variables d'environnement en clair exposent les clés API dans les spécifications de pods visibles via `kubectl describe pod`. |
| `enable_redis` + `redis_host` | hôte correct | Élevé | Un `redis_host` incorrect génère une URL de broker Celery malformée ; tous les jobs asynchrones restent en file d'indéfiniment. |
| `reserve_static_ip` + `service_type` | `true` / `LoadBalancer` — **ne pas modifier pour Dify** | Critique | Les valeurs `CONSOLE_API_URL`/`APP_API_URL` du frontend Web se résolvent via la sentinelle `$(GKE_SERVICE_URL)` en `local.service_url`, ce qui se replie sur le nom d'hôte interne `*.svc.cluster.local` inaccessible si `reserve_static_ip=false` ou `service_type` est remplacé au profit d'une autre valeur que `LoadBalancer`. La page se charge, mais chaque appel API côté navigateur échoue avec l'erreur `net::ERR_NAME_NOT_RESOLVED`. Il s'agit d'une véritable exception à la convention de conservation du quota d'adresses IP `reserve_static_ip=false` applicable à l'ensemble du parc. |
| `memory_limit` | `4Gi` | Élevé | Une mémoire insuffisante provoque des arrêts sur OOM (OOM kills) lors de l'ingestion de documents ou de la mise en cache de workflows LLM. |
| `min_instance_count` | `1` | Élevé | La mise à l'échelle à zéro (scale-to-zero) provoque des démarrages à froid et abandonne les jobs Celery en cours. |
| `timeout_seconds` | `300` (augmenter pour les workflows) | Élevé | Les workflows multi-étapes et l'indexation RAG peuvent dépasser 300 s ; augmentez à `3600` pour les déploiements complexes. |
| `WEB_API_CORS_ALLOW_ORIGINS` | restreindre en production | Élevé | La valeur par défaut `"*"` autorise les requêtes multi-origines (CORS) depuis n'importe quel domaine. |
| `application_version` | fixer à une version spécifique | Moyen | Les versions non épinglées risquent de provoquer des migrations de schéma imprévues qui bloquent l'application lors du redéploiement. |
| `enable_iap` / `enable_cloud_armor` | activer pour la production | Moyen | Sans cela, toute personne disposant de l'adresse voit la page de connexion. Les deux couvrent les pages et l'API. |
| `backup_retention_days` | `7` (augmenter pour la prod) | Moyen | Trop court pour la conservation requise par la conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique,
ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et
mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à Dify partagée
avec la variante Cloud Run est décrite dans **[Dify_Common](Dify_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Dify sur GKE Autopilot](../labs/Dify_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Dify sur Google Cloud Run](Dify_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Dify Common — Shared Application Configuration](Dify_Common.md) — la configuration partagée par les deux cibles de déploiement.
