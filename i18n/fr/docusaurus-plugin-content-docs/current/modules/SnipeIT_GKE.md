---
title: "Snipe-IT sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de Snipe-IT sur GKE Autopilot avec le module RAD — variables, architecture, mise en réseau et opérations."
---

<!-- translated-from: docs/modules/SnipeIT_GKE.md @ 2ea88681 sha256:ac9c462fae9d -->

# Snipe-IT sur GKE Autopilot {#snipe-it-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/SnipeIT_GKE.png" alt="Snipe-IT sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Snipe-IT est un système de gestion d'inventaire et de parc informatique gratuit et open source, utilisé pour suivre le matériel, les licences logicielles, les accessoires et les consommables. Il prend en charge l'attribution et la restitution (check-in/out) de matériel, les journaux d'audit, l'amortissement et propose une API REST complète. Construit sur Laravel/PHP, il s'exécute derrière Apache. Ce module déploie Snipe-IT sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Snipe-IT ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Snipe-IT sur RAD et comment cela se compare {#what-snipe-it-costs-on-rad-and-how-that-compares}

**L'exécution de Snipe-IT dans votre propre projet GCP coûte environ 110,13 $/mois en frais Google Cloud ; les frais de module RAD correspondent à un montant unique de 110 crédits (ou 99 crédits dans un projet géré par RAD), couvrant l'installation et le support — et non la facture cloud courante, que Google vous facture directement dans votre propre projet ou que RAD facture à l'heure en crédits dans un projet géré par RAD.**
Si un coût de fonctionnement inférieur prime sur la cible de déploiement, consultez le guide Cloud Run pour l'option la moins coûteuse ; sinon, si vous déployez dans un projet géré par RAD, vous pouvez suspendre l'ensemble gratuitement lorsque vous ne l'utilisez pas — voir [Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 110 crédits, une seule fois | 99 crédits, une seule fois (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, aucun frais pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | ~110,13 $/mois, facturé sur votre propre compte de facturation au tarif public de Google | ~129 crédits/jour, comptabilisés heure par heure par RAD au tarif public majoré d'une marge |

**Pourquoi les deux colonnes diffèrent.** Le montant pour le projet géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) ainsi que le socle partagé du projet. Dans votre propre projet, le niveau gratuit (free tier) de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre estimé pour votre propre projet. Ce montant est estimé à partir des tarifs publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer précisément ; par conséquent, la confirmation de déploiement ne l'affiche pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et ajoute uniquement ses propres pods.

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans le cadre d'une solution, les frais d'une application : la première à réussir ; jamais pour une session de lab ou un projet client).

**Coût de fonctionnement par défaut dans votre propre projet**

| Ressource | US$/mois (Tarif public Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 2 Go | 39,68 $ |
| Cloud SQL for MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et mise en réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon environ 73 $ |
| **Total** | **110,13 $** |

### Comment cela se compare {#how-it-compares}

- Les offres hébergées officielles de Snipe-IT commencent à **39,99 $/mois** (Basic Hosting, utilisateurs et actifs illimités ; source : https://snipeitapp.com/pricing) — une alternative proche et directement comparable à une auto-exécution.
- L'exécuter vous-même sur un VPS nu reste l'option la moins chère en termes de décaissement — un Hetzner CPX22 (2 vCPU / 4 Go) coûte environ **24 $/mois**, un Droplet DigitalOcean 2 vCPU / 4 Go coûte également **24 $/mois**, et une instance Compute Engine e2-standard-2 (2 vCPU / 8 Go) de GCP coûte environ **49 $/mois** — auxquels s'ajoute le temps passé par l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau, que Cloud SQL, Secret Manager et la surveillance gérés par RAD prennent en charge pour vous. Cependant, le prix de RAD n'a jamais pour vocation de concurrencer un VPS, mais de remplacer le temps d'administration qu'un VPS requiert toujours.
- Un registre d'actifs est consulté et mis à jour occasionnellement au cours de la journée de travail, et non interrogé en continu. Par conséquent, le coût de fonctionnement ci-dessous est principalement dicté par la base de données et le serveur de fichiers partagé, et non par le volume de requêtes.

### Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

**C'est l'argument phare pour un projet géré par RAD.** La suppression d'un projet géré par RAD commence par dissocier sa facturation, puis demande à Google de supprimer purement et simplement le projet — en utilisant la suppression douce (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression d'un seul module, cela ne détruit pas Cloud SQL, une machine virtuelle ou une ressource de calcul une par une : l'ensemble du projet s'arrête simplement et aucun frais n'est facturé pendant son inactivité, puisque la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera utilisable après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de procéder à une suppression, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou de dysfonctionnement du projet restauré, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à exécuter Update sur chaque déploiement pour confirmer que tout est revenu en l'état. Étant donné qu'aucun élément n'a été individuellement détruit, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Conditions requises : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez effectuer vous-même la restauration dans les 30 jours — passé ce délai, Google supprime définitivement le projet — et la restauration est assimilée à la création d'un nouveau projet. Par conséquent, le solde de vos crédits achetés doit toujours atteindre le seuil minimum du palier (le palier sandbox utilisé pour la plupart des études et démos, fixé à 100 crédits, convient). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

**Une lacune réelle :** les sauvegardes nocturnes sont écrites dans un bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce de Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois que vous avez supprimé le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé l'application et souhaitez conserver ce travail, copiez une sauvegarde vers l'extérieur (sur Google Drive ou dans un bucket hors du projet) avant de procéder à la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payer uniquement pendant l'utilisation, autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet (ou une fois dépassée la fenêtre de restauration de 30 jours mentionnée ci-dessus), l'alternative consiste à supprimer purement et simplement Snipe-IT et à le redéployer plus tard. Un redéploiement entraîne à nouveau la facturation des frais de module (les builds sont inclus) — soit 110 crédits.

La suppression ne génère des économies que si Snipe-IT devait autrement rester inutilisé assez longtemps pour que le coût du redéploiement soit amorti par rapport à son coût de fonctionnement journalier. Au regard du total indiqué ci-dessus pour votre propre projet, cela représente environ 3 jours ou plus. La majeure partie du coût de fonctionnement provient généralement de la base de données et de la machine virtuelle NFS/cache ; celles-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise. Par conséquent, supprimer cette application alors qu'une autre partage le projet ne permet d'économiser que la partie calcul propre à cette application.

**Conservez d'abord les données :** les sauvegardes nocturnes sont envoyées vers un bucket situé à l'intérieur du déploiement et sont supprimées avec lui. Veillez donc à copier la dernière sauvegarde vers l'extérieur avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance l'ensemble des accès, soit chaque participant paie pour son propre compte.
  Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour les cabinets de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle directement avec le client. Si le solde du portefeuille devient insuffisant, la facturation se met en pause et les données sont conservées, évitant ainsi à quiconque de recevoir une facture inattendue. À la fin, le partenaire transfère le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les frais propres à RAD et les estimations de crédits journaliers ; https://cloud.google.com/resource-manager/docs/delete-restore-projects pour les mécanismes de mise en pause et de restauration ; https://snipeitapp.com/pricing pour le prix du concurrent mentionné.

## 1. Vue d'ensemble {#1-overview}

Snipe-IT s'exécute sous la forme d'une charge de travail web PHP/Apache unique, tirée directement de l'image officielle sur Docker Hub. Le déploiement orchestre un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pods PHP/Apache préconstruits `snipe/snipe-it` sur le port 80, 1 vCPU / 2 Go par défaut |
| Base de données | Cloud SQL for MySQL 8.0 | Obligatoire — le moteur est figé à `MYSQL_8_0` |
| Persistance des fichiers | Cloud Filestore (NFS) | Les images d'actifs importées, signatures, codes-barres et le magasin de clés d'exécution persistent sous `/var/lib/snipeit`, partagés entre les pods |
| Stockage d'objets | Cloud Storage | Un bucket `snipeit-uploads` provisionné automatiquement |
| Secrets | Secret Manager | Clé Laravel auto-générée `APP_KEY` ; mot de passe de la base de données géré par le socle |
| Ingress | Cloud Load Balancing | LoadBalancer externe doté d'une IP statique réservée ; domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Image officielle préconstruite, aucun build personnalisé.** `container_image_source =
  "prebuilt"` déploie `snipe/snipe-it:<application_version>` (tag par défaut `v8.8.7`) directement depuis Docker Hub, mis en miroir dans Artifact Registry lorsque `enable_image_mirroring = true`. Aucune étape Cloud Build/Dockerfile n'est requise.
- **MySQL 8.0 est obligatoire.** `SnipeIT_Common` fixe `database_type =
  "MYSQL_8_0"` ; aucun autre moteur n'est pris en charge.
- **Cloud SQL est atteint via le sidecar Auth Proxy sur l'interface de boucle locale (loopback).** La variante définit `enable_cloudsql_volume = true` et la configuration fusionnée force `DB_HOST =
  127.0.0.1` ; `main.tf` code en dur `db_user_env_var_name = "DB_USERNAME"`, `db_name_env_var_name = "DB_DATABASE"` et `db_password_env_var_name =
  "DB_PASSWORD"` — les noms de variables d'environnement natifs de Laravel, et non les valeurs par défaut génériques `DB_*` du socle.
- **Réplica unique par défaut.** `min_instance_count = 1`, `max_instance_count = 1`. `enable_pod_disruption_budget` définit par défaut `false` pour correspondre. L'état de session utilise `SESSION_DRIVER = "database"` afin que les sessions survivent aux redémarrages, même avec un seul réplica.
- **NFS est activé par défaut** (`enable_nfs = true`, monté sur `/var/lib/snipeit`) afin que les images d'actifs importées, les signatures et les codes-barres persistent et soient partagés entre les pods. `network_tags = ["nfsserver"]` est requis pour la connectivité NFS.
- **L'affinité de session est fixée à `ClientIP`** afin que les requêtes d'un client atteignent le même pod.
- **Deux jobs d'initialisation ordonnés s'exécutent à chaque apply.** `db-init` (crée la base de données/l'utilisateur via `mysql:8.0-debian`) s'exécute en premier, suivi de `migrate` (`php
  artisan migrate --force` sur l'image `snipe/snipe-it`) — tous deux `execute_on_apply = true`, pouvant être réexécutés en toute sécurité.
- **Une clé Laravel `APP_KEY` est générée automatiquement** et stockée dans Secret Manager, injectée en tant que variable d'environnement secrète `APP_KEY`. Sa suppression ou sa recréation invalide les sessions ainsi que toutes les données chiffrées par Snipe-IT avec l'ancienne clé.
- **Redis est activé par défaut** (`enable_redis = true`) ; lorsque `redis_host` est vide, `REDIS_HOST` se résout vers l'IP du serveur NFS.

---

## 2. Services Google Cloud et méthodes d'exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties du déploiement](#5-outputs).

### A. GKE Autopilot — la charge de travail Snipe-IT {#a-gke-autopilot--the-snipe-it-workload}

Les pods Snipe-IT sont planifiés sur Autopilot, qui facture le processeur et la mémoire réellement demandés par les pods. La charge de travail est déployée sous forme de `Deployment` (et non `StatefulSet`), lisant et écrivant son état sur le volume NFS partagé et Cloud SQL.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Snipe-IT pour consulter les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à échelle et le type de charge de travail (Deployment vs StatefulSet) sont gérés.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

Snipe-IT stocke toutes les données de l'application (actifs, licences, accessoires, consommables, utilisateurs, journal d'audit) dans une instance gérée Cloud SQL for MySQL 8.0. Les pods y accèdent via le sidecar **Cloud SQL Auth Proxy** sur `127.0.0.1:3306` ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, le job `db-init` crée la base de données de l'application, l'utilisateur et les privilèges ; le job `migrate` exécute ensuite la commande Laravel `artisan migrate --force` pour créer le schéma.

- **Console :** SQL → sélectionnez l'instance pour consulter les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe se trouvent tous dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour connaître le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe.

### C. Cloud Storage et persistance des fichiers {#c-cloud-storage--file-persistence}

Un bucket **Cloud Storage** dédié (portant le suffixe `snipeit-uploads`) est provisionné automatiquement et l'accès y est accordé au compte de service de la charge de travail. Parallèlement, l'arborescence des données d'exécution de Snipe-IT (images d'actifs importées, signatures, codes-barres, magasin de clés) réside sur **NFS (Cloud Filestore)** à l'emplacement `/var/lib/snipeit`, partagé entre les pods.

- **Console :** Cloud Storage → Buckets ; Filestore → Instances.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~snipeit-uploads"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl get pvc -n "$NAMESPACE"
  ```

Consultez [App_GKE](App_GKE.md) pour connaître les options CMEK et les montages GCS Fuse.

### D. Secret Manager {#d-secret-manager}

Un secret Snipe-IT unique est généré automatiquement et stocké dans Secret Manager : la clé Laravel `APP_KEY` (`base64:<...>`, 32 octets aléatoires encodés en base64). Le mot de passe de la base de données est géré séparément par le socle. Sur GKE, les secrets sont projetés dans les pods via le pilote Secret Store CSI.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~snipeit"
  gcloud secrets versions access latest --secret=<app-key-secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation avec Secret Store CSI.

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe Cloud Load Balancing (`service_type = LoadBalancer`, `reserve_static_ip = true` afin que l'adresse survive aux redéploiements). `enable_custom_domain = true` provisionne un Ingress Kubernetes ; ajoutez des noms d'hôtes via `application_domains` pour obtenir un certificat géré par Google.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails relatifs aux IP statiques.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les flux stdout/stderr des pods sont acheminés vers Cloud Logging ; les métriques GKE et Cloud SQL sont acheminées vers Cloud Monitoring. Des tests de disponibilité (uptime checks) et des règles d'alerte facultatifs sont disponibles (`uptime_check_config.enabled = false` par défaut).

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards (Tableaux de bord) / Alerting (Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Snipe-IT {#3-snipe-it-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job `db-init` s'exécute sur `mysql:8.0-debian`, créant de manière idempotente la base de données de l'application, l'utilisateur et les privilèges (peut être réexécuté en toute sécurité — `execute_on_apply = true`, `max_retries = 3`).
- **Job de migration explicite, pas d'auto-migration au démarrage.** Contrairement à certaines applications Laravel qui effectuent des migrations au démarrage du conteneur, Snipe-IT exécute ici un job d'initialisation explicite `migrate` (`php /var/www/html/artisan migrate --force`, dépendant de `db-init`, `max_retries = 2`) afin que le schéma soit prêt avant que la première révision de l'application ne serve du trafic. Le comportement éventuel d'auto-migration au démarrage de l'image officielle constitue un filet de sécurité secondaire.
- **Mappage des variables d'environnement de base de données vers les noms Laravel.** `main.tf` code en dur `db_user_env_var_name = "DB_USERNAME"`, `db_name_env_var_name =
  "DB_DATABASE"` et `db_password_env_var_name = "DB_PASSWORD"` de sorte que le socle injecte les identifiants de base de données spécifiques au tenant directement sous les noms attendus par la configuration Laravel de Snipe-IT — aucun alias de point d'entrée (entrypoint) n'est requis. `DB_HOST` est forcé à `127.0.0.1` (le sidecar Auth Proxy) et `DB_PORT =
  "3306"` est défini par `SnipeIT_Common`.
- **Persistance des sessions, du cache et des files d'attente.** `SnipeIT_Common` définit `SESSION_DRIVER = "database"`, `CACHE_DRIVER = "file"` et `QUEUE_DRIVER =
  "database"` pour que les sessions et les jobs en file d'attente survivent aux redémarrages de pods.
- **La propre sauvegarde de Snipe-IT** (Admin > Backups, et chaque dimanche) échouait auparavant ici, car son outil de dump refusait le certificat de la base de données Google. Le module définit désormais `DB_DUMP_SKIP_SSL`, de sorte que le dump transite par le réseau privé, tout comme la propre connexion de la base de données du site.
- **`APP_URL` est dérivé automatiquement.** `SnipeIT_Common` définit `APP_URL` à partir de l'URL de service GKE prédite lorsqu'elle est connue ; surchargez-la via `environment_variables` si vous attribuez un domaine personnalisé après le déploiement.
- **Chemin de santé.** La sonde de démarrage (startup probe) par défaut est de type **TCP** (délai initial de 30 s, période de 15 s, seuil d'échec de 20 — généreux pour permettre la configuration de la base de données au premier démarrage). La sonde de vivacité (liveness probe) par défaut est de type **HTTP** `GET /` (délai initial de 300 s, période de 60 s, seuil d'échec de 3) — Snipe-IT sert sa page de connexion sur `/` sans authentification, confirmant que l'application PHP et la connexion à la base de données sont opérationnelles.
- **Inspection des jobs d'initialisation et de la configuration active :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  kubectl logs -n "$NAMESPACE" job/<migrate-job-name>
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep DB_
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Snipe-IT sont répertoriés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `snipeit` | Nom de base pour les ressources. Ne le modifiez pas après le premier déploiement. |
| `application_version` | `v8.8.7` | Version (release) de Snipe-IT à exécuter, sous la forme d'un tag exact de son image. `latest` indique la version testée `v8.8.7`, afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez. Un tag évolutif tel que `v8-latest` suit chaque nouvelle version sans test préalable et n'est pas recommandé. |
| `php_memory_limit` | `512M` | PHP `memory_limit`. Accepté mais non appliqué par `SnipeIT_Common` — l'image préconstruite conserve sa propre configuration PHP. |
| `upload_max_filesize` / `post_max_size` | `64M` / `64M` | Taille maximale des uploads / requêtes POST PHP. `upload_max_filesize` ne doit pas dépasser `post_max_size` (vérification au moment de la planification) ; aucun des deux n'est appliqué à l'image préconstruite. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_image_source` | `prebuilt` | Déploie l'image officielle directement ; `"custom"` effectuerait un build via Cloud Build. |
| `cpu_limit` / `memory_limit` | `1000m` / `2Gi` | Limites de processeur / mémoire par pod. |
| `container_port` | `80` | Snipe-IT (Apache) écoute sur le port 80. |
| `min_instance_count` / `max_instance_count` | `1` / `1` | Limites de réplicas pour le HPA (Horizontal Pod Autoscaler). |
| `enable_cloudsql_volume` | `true` | Sidecar Auth Proxy (boucle locale) — requis sur GKE ; la vérification au moment de la planification le rejette lorsque `database_type = "NONE"`. |

### Groupe 6 — Back-end GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Adresse IP externe pour l'interface utilisateur de Snipe-IT. |
| `workload_type` | `null` → `Deployment` | Déploiement (basé sur NFS). |
| `session_affinity` | `ClientIP` | Routage avec affinité (sticky routing) pour qu'un client atteigne le même pod. |

### Groupe 13 — NFS {#group-13--nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | NFS est activé par défaut pour que les images d'actifs, signatures et codes-barres importés persistent et soient partagés. Conservez l'activation. |
| `nfs_mount_path` | `/var/lib/snipeit` | Emplacement où Snipe-IT stocke les fichiers importés et les données d'exécution. |

### Groupe 15 — Redis {#group-15--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Injecte `REDIS_HOST`/`REDIS_PORT`. La vérification au moment de la planification exige soit que `redis_host` soit défini, soit `enable_nfs = true` (l'IP du serveur NFS sert de hôte Redis de repli). |
| `redis_host` | `""` | Laissez vide pour utiliser l'IP du serveur NFS. |

### Groupe 16 — Base de données {#group-16--database}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `null` → `MYSQL_8_0` | Figé par `SnipeIT_Common` ; aucun autre moteur n'est pris en charge. |
| `application_database_name` | `snipeit` | Nom de la base de données. Immuable après le premier déploiement. |
| `application_database_user` | `snipeit` | Utilisateur de la base de données de l'application ; mot de passe généré automatiquement dans Secret Manager. |

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionne un Ingress Kubernetes pour les noms d'hôtes personnalisés. |
| `reserve_static_ip` | `true` | Adresse IP externe stable d'un redéploiement à l'autre. |
| `network_tags` | `["nfsserver"]` | Requis pour la connectivité NFS — ne pas supprimer sauf si NFS est désactivé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |

Toutes les autres entrées suivent le comportement standard de [App_GKE](App_GKE.md).

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `APP_KEY` : champs personnalisés chiffrés, mot de passe de l'annuaire (LDAP) et secrets d'authentification à deux facteurs des comptes Snipe-IT. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde consigne son empreinte (fingerprint), et une restauration dans un site doté d'une autre clé s'interrompt avant de modifier quoi que ce soit tout en indiquant la marche à suivre. Conservez la valeur là où vous stockez vos copies de sauvegardes (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { APP_KEY = "..." }`. Une clé n'est créée que lors de la génération du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_GKE, section « Clés après une restauration ».

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms (namespace) dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques à chaque étape. |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une adresse IP statique est réservée). |
| `service_url` | URL pour accéder à Snipe-IT. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration (`db-init`, `migrate`) et d'importation (facultatif). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | Statut CI/CD et détails (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (nom d'utilisateur admin) |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment de la planification.** Ce module transmet sa configuration au moteur du socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment de la planification (plan) — par exemple, un paramètre `StatefulSet` forcé en même temps qu'un paramètre sans état, IAP sans identités autorisées, `quota_memory_*` fourni sous forme d'entiers bruts, ou une valeur hors limites pour `container_port` / `backup_retention_days`. `SnipeIT_GKE` ajoute ses propres règles de validation (`upload_max_filesize ≤ post_max_size`, `min_instance_count ≤
> max_instance_count`, Redis nécessite `redis_host` ou NFS, IAP nécessite les deux valeurs OAuth, `enable_cloudsql_volume` nécessite `database_type != "NONE"`). Une configuration invalide fait échouer la **planification** (plan) en affichant une erreur claire et explicite avant qu'aucune ressource ne soit créée. Par conséquent, la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment du déploiement (apply) ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | **La restauration s'effectue uniquement dans une base de données vide.** Restaurez donc dans un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans le journal du job indique l'autorisation ponctuelle qui permet de remplacer intentionnellement les données. |
| `database_type` | `null` (→ `MYSQL_8_0`) | Critique | Snipe-IT requiert MySQL ; aucun autre moteur n'est pris en charge par `SnipeIT_Common`. |
| `application_database_name` / `application_database_user` | Dééfini une seule fois | Critique | Immuable après le premier déploiement ; renommer recrée la base de données / l'utilisateur et rend orphelines toutes les données. |
| `APP_KEY` (auto-généré) | Ne jamais modifier | Critique | Régénérer la clé Laravel après le premier démarrage invalide les sessions ainsi que toutes les données chiffrées avec l'ancienne clé (par exemple, les identifiants LDAP stockés). |
| `enable_nfs` | `true` | Élevé | Sa désactivation rend éphémères les images d'actifs, signatures et codes-barres importés — isolés par pod et perdus lors d'un redémarrage. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy sur `127.0.0.1:3306` est requis pour la connectivité à la base de données sur GKE. |
| `max_instance_count` | `1` | Élevé | Mettre à l'échelle au-delà de 1 sans comportement de stockage partagé / verrouillage vérifié expose à des sessions partagées et à des conflits de verrouillage NFS/DB. |
| `session_affinity` | `ClientIP` | Élevé | Sans affinité, les requêtes basculent d'un pod à l'autre et perturbent les sessions authentifiées. |
| `network_tags` | `["nfsserver"]` | Élevé | Supprimer le tag alors que NFS est activé rompt la connectivité entre les pods et Filestore. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |
| `memory_limit` | `2Gi` | Élevé | En dessous de 512 Mio, le pod PHP/Apache est victime d'une erreur OOM (Out Of Memory) sous charge. |
| `upload_max_filesize` / `post_max_size` | `upload_max_filesize ≤ post_max_size` | Moyen | Un ordre incorrect tronque silencieusement les imports au niveau de la couche PHP ; la règle de validation à la planification le bloque, mais uniquement pour ces deux variables. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Des entiers bruts sont traités comme des octets et bloquent la planification de tous les pods dans l'espace de noms. |
| `reserve_static_ip` | `true` | Moyen | Sans cela, l'IP externe peut changer d'un redéploiement à l'autre, brisant le DNS ainsi que toute URL mise en signet ou intégrée à une API. |
| `backup_retention_days` | `7` (à augmenter pour la production) | Moyen | Trop court pour répondre aux exigences de conservation de la conformité. |

---

Pour tout ce qui concerne le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir d'images — reportez-vous à **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à Snipe-IT partagée avec la variante Cloud Run (image, secret `APP_KEY`, jobs d'initialisation) est décrite dans `modules/SnipeIT_Common/README.md` — aucun guide autonome `docs/modules/
SnipeIT_Common.md` n'existe pour l'instant.

<!-- related-guides -->

---
title: Guide de référence Snipe_IT_GKE
description: Référence du module RAD Snipe_IT_GKE pour déployer Snipe-IT sur GKE.
---

## Guides associés {#related-guides}

- [Lab pratique : SnipeIT sur GKE Autopilot](../labs/SnipeIT_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Snipe-IT sur Google Cloud Run](SnipeIT_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Snipe-IT Common — Configuration d'application partagée](SnipeIT_Common.md) — la configuration partagée par les deux cibles de déploiement.
