---
title: "EvolutionAPI sur Google Cloud Run"
description: "Référence de configuration pour le déploiement d'EvolutionAPI sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/EvolutionAPI_CloudRun.md @ 2ea88681 sha256:1a85d9e3cc04 -->

# EvolutionAPI sur Google Cloud Run {#evolutionapi-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/EvolutionAPI_CloudRun.png" alt="EvolutionAPI sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Evolution API est une passerelle d'API WhatsApp Business open-source en Node.js (basée sur la bibliothèque
Baileys) qui provisionne des instances WhatsApp, envoie et reçoit des messages, et
expose une API REST ainsi qu'une interface de gestion pour intégrer WhatsApp à d'autres systèmes. Ce
module déploie Evolution API sur **Cloud Run v2** au-dessus du
socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure
Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Evolution API ainsi que sur la manière de les explorer et
de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes
communs à toutes les applications Cloud Run — identité du service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au
[guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce qu'Evolution API coûte sur RAD et comment cela se compare {#what-evolution-api-costs-on-rad-and-how-that-compares}

**Dans un projet Google Cloud dont vous êtes propriétaire, Evolution API sur le module Cloud Run de RAD coûte environ 181 $ par mois, plus 30 $ une fois par déploiement, sans licence par utilisateur.** GKE Autopilot est l'alternative pour les charges de travail qui doivent rester opérationnelles en continu ou s'exécuter aux côtés d'autres applications Kubernetes ; consultez le [guide GKE](EvolutionAPI_GKE.md), environ 150 $ par mois. Evolution API est une passerelle d'API WhatsApp Business open-source utilisée pour envoyer et recevoir des messages et gérer plusieurs instances par programmation. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si cette application s'exécute dans un projet géré par RAD pour vous, elle peut être supprimée et restaurée dans un délai de 30 jours sans frais supplémentaires au lieu de tourner en permanence — un déploiement à usage occasionnel ne coûte donc que quelques dollars par mois, et non les 339 $ par mois nécessaires pour le maintenir actif. Voir **Faites une pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 300 crédits (30 $ au prix de la recharge) | 270 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, rien pour la suppression ou en cas d'échec de build, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **181 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD affiche **113 crédits par jour**, soit environ 3 390 par mois (environ 339 $ au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez l'accès à la console et un solde minimum acheté est maintenu en réserve |

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de seconde base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 2 vCPU / 4 GiB, toujours actif | 110 $ |
| Cloud SQL for PostgreSQL, 1 vCPU / 3,75 Go, zonal, SSD de 10 Go | 51 $ |
| Serveur de fichiers NFS/cache : une petite VM | 13 $ |
| Passerelle Cloud NAT et adresse IP | 5 $ |
| Cloud Storage pour les composants additionnels et les sauvegardes | 1 $ |
| **Total** | **environ 181 $** |


### Comment cela se compare {#how-it-compares}

Nous n'avons pas trouvé de formule managée/SaaS commerciale spécifique pour Evolution API elle-même au 8 octobre 2026, la comparaison honnête consiste donc à l'exécuter vous-même :

| Option | Par mois | Qui l'exécute |
|---|---|---|
| Hetzner CPX22 (2 vCPU/4Go) | ~24 $ | Vous : système d'exploitation, mises à jour, sauvegardes, correctifs de sécurité |
| DigitalOcean Droplet 2 vCPU/4Go | 24 $ | Vous : système d'exploitation, mises à jour, sauvegardes, correctifs de sécurité |
| GCP Compute Engine e2-standard-2 (2 vCPU/8Go) | ~49 $ | Vous : système d'exploitation, mises à jour, sauvegardes, correctifs de sécurité |
| **RAD, Cloud Run, votre propre projet** | **181 $**, plus 30 $ en une fois | L'automatisation de RAD, dans votre projet |
| RAD, GKE Autopilot | environ 150 $ ; consultez le [guide GKE Autopilot](EvolutionAPI_GKE.md) | RAD |



- **RAD n'est généralement pas moins cher en espèces qu'un VPS nu — la différence réside dans ce qui est géré pour vous.** Le prix d'un VPS n'inclut pas le temps passé par l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau du système d'exploitation ; le service Cloud SQL géré de RAD (où cette application utilise une base de données), Secret Manager et la surveillance s'en chargent à la place.
- **Evolution API est une passerelle d'API WhatsApp Business open-source utilisée pour envoyer et recevoir des messages et gérer plusieurs instances par programmation.** Cela détermine quelle colonne compte le plus : pour la plupart des équipes qui exécutent ce type d'outil, un fonctionnement prévisible et sans intervention vaut plus que d'économiser quelques dollars sur la facture mensuelle.

### Faites une pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Evolution API s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une option allant au-delà de la réduction d'échelle : **supprimer l'entièreté du projet et le restaurer dans les 30 jours pour quasi rien.** Cette solution convient beaucoup mieux à un déploiement dont vous n'avez besoin qu'occasionnellement (préparation d'une certification, démonstration, besoin saisonnier) que de le laisser tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne le supprime pas immédiatement : il le conserve, récupérable, pendant 30 jours, et comme la facturation est déjà dissociée, aucun frais n'est généré pendant cette attente. Contrairement à la suppression d'un seul module, cela ne démonte pas Cloud SQL, la machine virtuelle ou Cloud Run un par un — tout le projet et son contenu s'arrêtent simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été individuellement détruit, cet Update retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification, pas d'une reconstruction, et un Update ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, au lieu des 339 $ par mois nécessaires pour le maintenir actif.** Déployez Evolution API, utilisez-la pour une session, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous payez uniquement les frais de module une seule fois et les heures où il a réellement été en ligne.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet personnel où RAD gère uniquement la facturation), et vous devez effectuer la restauration vous-même dans les 30 jours — passé ce délai, Google supprime définitivement le projet. La restauration est admise de la même manière que la création d'un nouveau projet : votre solde de crédits achetés doit toujours dépasser le plancher du palier (100 crédits pour le palier bac à sable utilisé pour la plupart des études et démos). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une véritable lacune : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression douce de Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé ce déploiement et souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un seau hors du projet) avant la suppression. Pour une installation par défaut sans éléments irremplaçables, cela n'a pas d'importance.

### Ne payez que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Ce module fait tourner Cloud Run en continu (`alwaysOn`) plutôt que de réduire son échelle à zéro, de sorte que son coût de calcul ne s'arrête pas de lui-même entre les sessions. L'option ci-dessus s'applique uniquement à un projet géré par RAD ; **dans votre propre projet, ou une fois le délai de 30 jours écoulé, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 300 crédits (30,00 $). La suppression permet d'économiser de l'argent si Evolution API devait autrement rester inutilisée pendant environ 6 jours ou plus dans votre propre projet (environ 6,03 $ par jour), ou environ 3 jours ou plus dans un projet géré par RAD (113 crédits par jour).
- **Supprimez tout ce qu'Evolution API utilise.** La majeure partie du coût d'exécution provient généralement de la base de données et de toute machine virtuelle de fichiers/cache partagée. Celles-ci ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, de sorte que la suppression de cette application alors que d'autres partagent le projet n'économise que la partie de calcul propre à cette application.
- **Conservez les données en premier.** Les sauvegardes nocturnes vont dans un seau à l'intérieur du déploiement et sont supprimées avec lui ; copiez donc la dernière sauvegarde avant la suppression si vous souhaitez la conserver.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous ressaisissez les paramètres lors du déploiement.

### Sessions de lab et environnements managés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient Evolution API dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés reviennent au formateur.
- **Environnements managés, pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le solde du portefeuille faibli, la facturation s'interrompt et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; tarifs propres à RAD et estimation des crédits quotidiens issus de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de pause/restauration. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Evolution API s'exécute sous forme de conteneur Node.js sur Cloud Run v2. Le déploiement relie
un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Service Node.js, 2 vCPU / 4 GiB par défaut ; **épinglé à une seule instance toujours active (always-warm)** |
| Base de données | Cloud SQL for PostgreSQL 15 | Obligatoire — Evolution API utilise Prisma exclusivement avec PostgreSQL |
| Cache | Redis | **Activé par défaut** (`CACHE_REDIS_URI`) ; met en cache l'état des instances/messages |
| Stockage d'objets | Cloud Storage | Un seau de données dédié provisionné automatiquement |
| Secrets | Secret Manager | Généré automatiquement (`AUTHENTICATION_API_KEY`) ; mot de passe de la base de données |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | URL par défaut (`run.app`) (publique) ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître dès le départ :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est fixé par la couche
  d'application partagée ; Evolution API utilise Prisma et ne prend pas en charge d'autres moteurs.
- **Le service est épinglé à une seule instance** (`min_instance_count = 1`,
  `max_instance_count = 1`). Evolution API maintient en mémoire des sessions de socket WhatsApp (Baileys) actives, par instance ; ces sessions ne sont **pas** partagées entre réplicas, de sorte qu'une mise à l'échelle horizontale (scaling out) fragmente les connexions actives et qu'une seule instance doit rester active. N'augmentez pas `max_instance_count`.
- **`AUTHENTICATION_API_KEY` est généré automatiquement** et stocké dans Secret
  Manager. Il s'agit de la clé d'administration globale d'Evolution API qui ne doit **jamais être pivotée après le premier démarrage** — la pivoter rendrait les instances WhatsApp déjà provisionnées injoignables et renverrait `401` à chaque client détenant encore l'ancienne clé.
- **Redis est activé par défaut** (`enable_redis = true`). Laissez `redis_host` vide pour
  utiliser l'adresse IP de la machine virtuelle du serveur NFS comme point de terminaison Redis (nécessite `enable_nfs = true`), ou
  pointez vers une instance managée explicite.
- **Le trafic entrant public est configuré par défaut** (`ingress_settings = "all"`) afin que les systèmes externes
  puissent atteindre les points de terminaison des webhooks et l'interface de gestion. Activer IAP bloque ces appels externes.
- **La mémoire est définie par défaut à 4 GiB** — Evolution API a besoin d'au moins 2 GiB pour un fonctionnement fiable.
- **`SERVER_URL` prend par défaut la valeur de l'URL réelle du service** au moment de l'exécution par le point d'entrée
  du conteneur, de sorte que les URL des codes QR et des rappels de webhooks reflètent l'adresse Cloud Run réelle.

---


**Ses propres bases de données Redis.** Sur le Redis partagé du client, ce site utilise son propre bloc de dix
bases de données ; la plateforme attribue la première comme `RAD_REDIS_DATABASE`. Jusqu'au 26-12-2026, il utilisait
la base de données 6, que tous les autres sites de cette application chez le client utilisaient également, de sorte qu'un site pouvait
lire le cache d'un autre et prendre ses jobs en attente. Lors de la première mise à jour après cette date, le site
passe sur ses propres bases de données, et le contenu de l'ancienne est abandonné une seule fois : les utilisateurs peuvent avoir à
se reconnecter, et un job qui était en attente à ce moment-là ne s'exécute pas. Si `redis_host` est défini
(un Redis qui vous est propre), rien ne change.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont
indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Evolution API {#a-cloud-run--the-evolution-api-service}

Evolution API s'exécute en tant que service Cloud Run v2 épinglé à une seule instance. Chaque
déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour
des déploiements sécurisés.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les
  métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION" \
    --filter="metadata.name~evolutionapi"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement
d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Evolution API stocke toutes les données applicatives (instances WhatsApp, contacts, discussions,
historique des messages) dans une instance Cloud SQL for PostgreSQL 15 gérée. Le service
se connecte de manière privée via le **Cloud SQL Auth Proxy** sur un socket Unix ; aucune adresse IP
publique n'est exposée. Lors du premier déploiement, un job d'initialisation crée la base de données
de l'application et l'utilisateur ; les migrations Prisma créent ensuite le schéma au démarrage du conteneur.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les
[Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour le
modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage {#c-cloud-storage}

Un seau de données **Cloud Storage** dédié est provisionné automatiquement pour le stockage de fichiers
d'Evolution API. Des seaux supplémentaires peuvent être déclarés via `storage_buckets`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/        # bucket name is in the Outputs
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK.

### D. Redis (cache) {#d-redis-cache}

Redis est **activé par défaut** (`enable_redis = true`). Evolution API l'utilise pour
la mise en cache des instances et des messages (`CACHE_REDIS_URI`, index de base de données Redis `6`). Lorsque `redis_host` est
laissé vide et que `enable_nfs = true`, l'adresse IP de la machine virtuelle du serveur NFS est utilisée comme point de terminaison
Redis ; le point d'entrée du conteneur assemble l'URI au moment de l'exécution.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  # Confirm the cache URI is set in the running revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### E. Secret Manager {#e-secret-manager}

Un secret cryptographique est généré automatiquement et stocké dans Secret Manager :
`AUTHENTICATION_API_KEY` — la clé d'API d'administration globale d'Evolution API, injectée sous forme de variable d'environnement
secrète. Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Sécurité (Security) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~api-key"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Réseau et trafic entrant {#f-networking--ingress}

Le service est accessible par défaut via son URL `run.app`, ce qui autorise l'accès
public requis pour les rappels de webhooks WhatsApp et l'interface de gestion. Un équilibreur de charge HTTPS
externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peut être superposé ;
les paramètres de trafic entrant et le contrôle de sortie VPC gèrent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau (Network services) → Équilibrage de charge (Load balancing).
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et surveillance {#g-cloud-logging--monitoring}

Les journaux des conteneurs affluent vers Cloud Logging ; les métriques de Cloud Run et Cloud SQL affluent vers Cloud
Monitoring, avec des tests de disponibilité optionnels et des politiques d'alerte. Le point d'entrée émet des
marqueurs `[cloud-entrypoint]` qui confirment la configuration résolue de la base de données, de Redis et de l'URL au démarrage.

- **Console :** Logging → Explorateur de journaux (Logs Explorer) ; Monitoring → Tableaux de bord (Dashboards) / Alertes (Alerting).
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application EvolutionAPI {#3-evolutionapi-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute `db-init.sh` en utilisant
  `postgres:15-alpine`. Il se connecte via le Cloud SQL Auth Proxy et
  crée de manière idempotente la base de données `evolution` ainsi que le rôle, accorde les privilèges et fait de l'utilisateur
  de l'application le propriétaire du schéma `public`. Le job peut être relancé en toute sécurité.
- **Migrations Prisma au démarrage.** Evolution API exécute `prisma migrate deploy` à chaque
  démarrage du conteneur (via le script `deploy_database.sh` encapsulé), de sorte que la mise à niveau de la version de l'application
  applique les modifications de schéma sans étape de migration séparée. Le point d'entrée
  attend le socket Cloud SQL avant cette exécution et lance le script de migration en tant
  que sous-processus afin qu'un échec transitoire ne puisse pas empêcher le serveur de démarrer.
- **`AUTHENTICATION_API_KEY` est immuable après le premier démarrage.** La clé d'administration globale est
  générée une seule fois et écrite dans Secret Manager. La pivoter rend toutes les
  instances WhatsApp déjà provisionnées injoignables et renvoie `401` à chaque client
  détenant toujours l'ancienne clé. Ne procédez à une rotation qu'au cours d'une migration planifiée.
- **Conception à instance unique.** Les sessions de socket WhatsApp (Baileys) résident dans la
  mémoire de l'instance et ne sont pas partagées entre réplicas. `min_instance_count = 1` en maintient
  une active ; `max_instance_count = 1` empêche la fragmentation des connexions en direct. N'effectuez pas
  de mise à l'échelle horizontale.
- **Version de WhatsApp Web.** Le module laisse `CONFIG_SESSION_PHONE_VERSION` vide, de sorte qu'Evolution API demande la
  version actuelle de WhatsApp Web à chaque connexion. L'image elle-même indique une version de son jour de sortie, que
  WhatsApp n'accepte plus : aucun code QR n'a été généré. Définissez la variable dans `environment_variables` uniquement si vous avez besoin
  d'une version exacte. Le service a besoin d'un accès à Internet pour cela.
- **URL de webhook / de rappel de QR code.** Le point d'entrée attribue par défaut à `SERVER_URL` la valeur
  `CLOUDRUN_SERVICE_URL` injectée, de sorte que les URL de codes QR et de rappels de webhooks utilisent l'adresse
  réelle du service. Vérifiez l'URL du service en cours d'exécution :
  ```bash
  gcloud run services describe <service-name> \
    --region "$REGION" --project "$PROJECT" --format='value(status.url)'
  ```
- **Configuration au premier lancement.** Après le déploiement, récupérez `AUTHENTICATION_API_KEY` depuis Secret
  Manager et utilisez-le (comme en-tête `apikey`) pour accéder à l'interface de gestion à l'adresse `/manager`,
  créez une instance WhatsApp (`POST /instance/create`), puis scannez le code QR renvoyé
  depuis WhatsApp sur votre téléphone pour connecter le numéro.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent la racine `/` — un point de terminaison
  d'état sans authentification qui répond une fois que le serveur est opérationnel. Prévoyez environ 7 minutes lors du premier démarrage
  (la sonde de démarrage accorde un délai initial de 60 secondes suivi d'une fenêtre de 30 essais pendant que Prisma effectue les migrations).
- **Inspecter l'exécution du job :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls
les paramètres spécifiques ou notables pour Evolution API sont répertoriés ; toutes les autres entrées sont
héritées d'[App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `evolutionapi` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `Evolution API` | Nom explicite affiché dans la console. |
| `application_version` | `v2.1.1` | Tag de l'image Evolution API. `latest` est associé à un `v2.1.1` épinglé dans l'argument de build. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `2000m` | CPU par instance ; 2 vCPU recommandés. |
| `memory_limit` | `4Gi` | Mémoire par instance ; **minimum 2 GiB** pour un fonctionnement fiable. |
| `min_instance_count` | `1` | Maintient une instance active — les sockets WhatsApp sont conservés en mémoire. |
| `max_instance_count` | `1` | **Épinglé à 1.** Ne pas augmenter — les sessions ne sont pas partagées entre réplicas. |
| `container_port` | `8080` | Evolution API écoute sur le port 8080 (`SERVER_PORT`). |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy pour les connexions par socket. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image `evoapicloud/evolution-api` dans Artifact Registry. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 5 — Accès et contrôle du trafic entrant {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | `all` est requis pour les rappels de webhooks publics et l'interface de gestion. |
| `enable_iap` | `false` | Exiger la connexion Google. **Bloque les rappels de webhooks WhatsApp externes.** |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. Les valeurs principales `SERVER_*`, `DATABASE_*`, `CACHE_REDIS_*` et `AUTHENTICATION_*` sont définies automatiquement — ne définissez pas `AUTHENTICATION_API_KEY` ou `DATABASE_CONNECTION_URI` ici. |
| `secret_environment_variables` | `{}` | Correspondance de variable d'environnement vers nom de secret Secret Manager. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Provisionne une instance Filestore NFS ; co-localise également le point de terminaison Redis sur la machine virtuelle du serveur NFS lorsque `redis_host` est laissé vide (voir le groupe 21). |
| `gcs_volumes` | `[]` | Montages de volumes GCS Fuse (nécessite gen2). |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `db_name` | `evolution` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsqu'une application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `evolution` | Utilisateur de la base de données de l'application. Mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsqu'une application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/` délai de 60s, 30 essais | Premier démarrage lent (migrations Prisma) ; prévoyez environ 7 minutes. |
| `liveness_probe` | HTTP `/` délai de 60s | Sonde de vivacité sur le point de terminaison d'état racine. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Active le cache Redis d'Evolution API (`CACHE_REDIS_URI`). |
| `redis_host` | `""` | Point de terminaison Redis. Laissez vide pour utiliser l'adresse IP du serveur NFS (nécessite `enable_nfs = true`). |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis optionnel (sensible). |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

---

## 5. Sorties {#5-outputs}

Renvoyées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les
ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | Détails du service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | Adresse IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (sensible) / port. |
| `storage_buckets` | Seaux Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment de la planification.** Ce module transmet sa configuration via le moteur du socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment de la planification — un paramètre `redis_port`/`backup_retention_days` hors limites, IAP sans identités autorisées, un runtime `gen1` avec des montages NFS/GCS, une mémoire inférieure au plancher gen2. Une configuration invalide fait échouer la **planification** (plan) avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `AUTHENTICATION_API_KEY` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | La pivoter rend chaque instance WhatsApp déjà provisionnée injoignable et renvoie `401` à tous les clients détenant l'ancienne clé. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsqu'une application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `max_instance_count` | `1` | Critique | La mise à échelle horizontale fragmente les sessions de socket WhatsApp en mémoire entre les instances, rompant les connexions actives et dupliquant les livraisons de webhooks. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | Activer sans un `backup_file` valide fait échouer le job d'importation. |
| `enable_redis` | `true` | Élevé | La désactivation supprime le cache d'instances/messages d'Evolution API ; l'application est configurée pour l'attendre (`CACHE_REDIS_ENABLED = true`). |
| `redis_host` | `""` (NFS) ou explicite | Élevé | Lorsque Redis est activé mais que NFS est désactivé et qu'aucun hôte n'est défini, l'URI du cache est vide et la mise en cache est silencieusement désactivée. |
| `memory_limit` | `4Gi` (min `2Gi`) | Élevé | En deçà de 2 GiB, Evolution API est sujette à des arrêts pour manque de mémoire (OOM kills) sous la charge des messages. |
| `ingress_settings` | `all` | Élevé | Définir sur `internal` bloque tous les rappels de webhooks WhatsApp externes. |
| `enable_iap` | uniquement lorsque les webhooks ne sont pas nécessaires | Élevé | IAP bloque toutes les requêtes non authentifiées, y compris les rappels de webhooks externes. |
| `min_instance_count` | `1` | Moyen | La mise à l'échelle à zéro supprime les sessions de socket WhatsApp actives ; un démarrage à froid doit rétablir chaque connexion. |
| `application_version` | Épingler (par ex. `v2.1.1`) | Moyen | `latest` est associé à un tag épinglé, mais l'épinglage explicite évite les mises à niveau surprises qui exécutent de nouvelles migrations Prisma. |
| `startup_probe` (délai) | Par défaut (60s + 30 essais) | Moyen | Une fenêtre trop serrée fait échouer la sonde avant la fin des migrations Prisma du premier démarrage. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle et
concurrence, trafic entrant et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez
**[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à Evolution API
partagée avec la variante GKE est décrite dans
**[EvolutionAPI_Common](EvolutionAPI_Common.md)**.

## Guides associés {#related-guides}

- [Lab pratique : Evolution API sur Cloud Run](../labs/EvolutionAPI_CloudRun.md) — déployez-la étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [EvolutionAPI sur GKE Autopilot](EvolutionAPI_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [EvolutionAPI Common — Configuration d'application partagée](EvolutionAPI_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Chatwoot sur Google Cloud Run](Chatwoot_CloudRun.md), [n8n sur Google Cloud Run](N8N_CloudRun.md), [Listmonk sur Google Cloud Run](Listmonk_CloudRun.md), [Ntfy sur Google Cloud Run](Ntfy_CloudRun.md) dans la solution **Conversational Outreach**.
