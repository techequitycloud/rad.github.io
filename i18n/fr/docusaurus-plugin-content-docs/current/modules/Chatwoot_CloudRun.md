---
title: "Chatwoot sur Google Cloud Run"
description: "Référence de configuration pour déployer Chatwoot sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Chatwoot_CloudRun.md @ 3ab7d334 sha256:16f650e36f07 -->

# Chatwoot sur Google Cloud Run {#chatwoot-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Chatwoot_CloudRun.png" alt="Chatwoot sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Chatwoot est une plateforme open source multicanal de centre d'assistance et d'engagement client (e-mail, chat en direct, réseaux sociaux et boîtes de réception de messagerie, suivi des SLA et rapports) qui constitue une alternative conforme au RGPD à Zendesk ou Intercom. Ce module déploie Chatwoot sur **Cloud Run v2** par-dessus le module socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Chatwoot ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité du service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

> **Avec les paramètres par défaut, Chatwoot relève ses e-mails et exécute ses background jobs uniquement I'utilisation du site par quelqu'un.** Cloud Run alloue du CPU au conteneur uniquement lorsqu'il répond à une requête, et l'arrête en l'absence de visiteurs. Le worker Sidekiq de Chatwoot (relevé d'e-mails, règles d'automatisation, notifications, campagnes) s'exécute à l'intérieur du conteneur web et se fige entre-temps. Pour qu'ils continuent à tourner, configurez à la fois `min_instance_count = 1` et `cpu_always_allocated = true`. Une instance s'exécute alors en permanence et est facturée en continu : environ 116 $ par mois pour 2 vCPU et 4 Gio (prix tarifaire, calculé, ne provient pas d'une facture). Cela découle du mode de facturation de Cloud Run et de l'emplacement d'exécution du worker dans ce module ; cela a été mesuré sur Zammad le 25 décembre 2026 (un job prévu toutes les 30 secondes ne s'était pas exécuté pendant 11 minutes), et non sur cette application.

## Ce que coûte Chatwoot sur RAD, et comparaison {#what-chatwoot-costs-on-rad-and-how-that-compares}

**Chatwoot sur le module Cloud Run de RAD coûte environ 102 $ US par mois dans votre propre projet Google Cloud, sans frais de licence supplémentaires** — Chatwoot est open source. Dans un projet géré par RAD pour vous, le même déploiement est facturé **67 crédits par jour** (environ 2 010 par mois, soit environ 201 $ US au prix de la recharge). Ou consultez le [guide GKE](Chatwoot_GKE.md) pour une capacité toujours active sur les pods. Si vous n'avez besoin de Chatwoot qu'occasionnellement — pour des études, une démo, un projet de courte durée — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que ce chiffre mensuel ne représente que quelques dollars. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Chatwoot est open source, il n'y a donc pas de frais de licence. Vous payez pour trois choses :

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11 $ US au prix de la recharge) | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites, puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **102 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **67 crédits par jour**, environ 2 010 par mois (environ 201 $ US au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : le premier à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge unique, et moins avec un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (module par défaut) | Par mois |
|---|---|
| Cloud Run, 2x vCPU / 4 Gio (scaleToZero) | 31,53 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **environ 102 $ US** |

Les prix de Cloud SQL et de Cloud Run/pod GKE sont les mêmes en africa-south1 (Johannesburg) ; la petite VM coûte environ 10 % de plus là-bas.

- **La mise à l'échelle à zéro est la valeur par défaut sur Cloud Run.** Le chiffre ci-dessus suppose une utilisation quotidienne modeste ; définissez `min_instance_count ≥ 1` pour le maintenir toujours actif (et éviter les démarrages à froid), ce qui augmente la ligne Cloud Run mais pas le reste du tableau.

### Comparaison pour une équipe de dix agents {#how-it-compares-for-a-team-of-ten-agents}

L'équipe de Chatwoot vend **Chatwoot Cloud** hébergé par agent :

| Option | Par mois (10 agents) | Notes |
|---|---|---|
| Chatwoot Cloud, Hacker | 0 $ US | Niveau gratuit, limité |
| Chatwoot Cloud, Startups | 190 $ US (19 $ US/agent) | Hébergé par Chatwoot |
| Chatwoot Cloud, Business | 390 $ US (39 $ US/agent) | Hébergé par Chatwoot, le plus populaire |
| Chatwoot Cloud, Enterprise | 990 $ US (99 $ US/agent) | Hébergé par Chatwoot |
| **RAD, Cloud Run, votre propre projet** | **Environ 102 $ US**, plus 11 $ US une fois par déploiement | L'automatisation de RAD, dans votre projet |
| **RAD, Cloud Run, un projet géré par RAD** | **Environ 960 crédits (96 $ US)** | RAD |

- **Le prix de Chatwoot Cloud augmente avec chaque siège d'agent ; le coût de RAD est celui de l'infrastructure.** Pour dix agents, le coût d'exécution du projet propre à RAD est déjà inférieur même au niveau payant le moins cher de Chatwoot Cloud.
- **Un serveur bon marché est bon marché jusqu'à ce que quelque chose tombe en panne.** Sur RAD, la base de données est Cloud SQL avec des sauvegardes automatisées, et les secrets vivent dans Secret Manager. Sur votre propre serveur, chacun de ces éléments est un travail que quelqu'un doit faire.

### Pausez-le gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Chatwoot s'exécute dans **un projet géré par RAD pour vous**, la suppression de l'ensemble du projet — plutôt que la suppression de ce seul module — dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google le conserve, récupérable, pendant 30 jours, et comme la facturation est déjà dissociée, aucun frais n'est facturé pendant cette période. Contrairement à la suppression d'un module, cela ne détruit pas Cloud SQL, les machines virtuelles ou les ressources de calcul une par une : l'ensemble du projet s'arrête tout simplement.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de procéder à la suppression, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **La restauration est une vérification, pas un recompilation.** Dans les 30 jours, le propriétaire du projet peut demander à Google d'annuler la suppression du projet et de réassocier son compte de facturation, puis d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cette mise à jour (Update) détecte les mêmes ressources déjà présentes, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce dont cela a besoin.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement — et respecter à nouveau le seuil minimal du palier (100 crédits pour le palier bac à sable (sandbox) que la plupart des environnements d'étude/démo utilisent). Google indique que la plupart des services refonctionnent pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours. Copiez une sauvegarde en dehors du projet (vers Google Drive ou un bucket externe au projet) avant la suppression s'il y a des éléments qui valent la peine d'être conservés. Pour une installation par défaut sans données irremplaçables, cela n'a aucune importance.

Source : [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects).

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que la fenêtre de restauration de 30 jours ci-dessus est passée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) : 110 crédits (11,00 $ US) au prix de la recharge. La suppression ne permet d'économiser de l'argent que si Chatwoot reste inutilisé pendant environ **3 jours ou plus** — dans votre propre projet, cela représente environ 3,40 $ US par jour, et dans un projet géré par RAD, c'est 67 crédits par jour.
- La majeure partie du coût d'exécution ici est généralement la base de données et/ou la VM ou le cluster de fichiers/cache partagé. Ils ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, donc la suppression de Chatwoot pendant qu'une autre application partage le projet n'économise que la partie calcul de Chatwoot.
- **Conservez d'abord les données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant reçoit l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de pause/restauration et la mise en garde sur le bucket de sauvegarde ; [Prix de Chatwoot Cloud](https://www.chatwoot.com/pricing) ; les prix changent, vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Chatwoot s'exécute comme un conteneur Ruby on Rails unique qui combine le
serveur web et un worker Sidekiq en arrière-plan dans une seule arborescence de
processus. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Rails + worker Sidekiq colocalisé sur le port 3000, 2 vCPU / 4 Gio par défaut |
| Base de données | Cloud SQL pour PostgreSQL 15 | Requis — `database_type` est fixé à `POSTGRES_15` ; l'extension `vector` (pgvector) est activée pour les fonctionnalités d'IA/recherche de Chatwoot |
| Cache et file d'attente | Redis (hébergé sur NFS ou externe) | Prend en charge la file d'attente de jobs de Sidekiq et le pub/sub d'ActionCable ; activé par défaut |
| Persistance des fichiers | Cloud Filestore (NFS) | Les pièces jointes persistent sous `/opt/chatwoot/storage`, partagées entre les révisions |
| Stockage d'objets | Cloud Storage | Un bucket suffixé `storage` provisionné automatiquement par le module Common, plus un bucket `data` par défaut déclaré dans `storage_buckets` |
| Secrets | Secret Manager | `SECRET_KEY_BASE` Rails auto-généré ; mot de passe de la base de données |
| Entrée | URL Cloud Run / Équilibrage de charge Cloud | URL `run.app` par défaut ; équilibreur de charge HTTPS externe facultatif + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** `database_type` est codé en dur à `POSTGRES_15`
  par la sortie `config` du module Common ; le schéma de Chatwoot et les
  fonctionnalités de recherche basées sur pgvector l'exigent.
- **Image personnalisée.** `container_image_source = "custom"` — le module Common
  construit `FROM chatwoot/chatwoot:${APP_VERSION}` et superpose un
  `cloud-entrypoint.sh` qui mappe les variables d'environnement `DB_*`/`REDIS_*` de la
  Fondation sur la convention `POSTGRES_*`/`REDIS_URL` de Chatwoot et lance Sidekiq en
  arrière-plan avant d'exécuter le serveur Rails. L'image s'exécute **en tant que root**
  — correspondant à l'image amont, dont les `/app`/`/app/tmp` sont détenus par root et non
  inscriptibles par le groupe, de sorte que l'étape `create_tmp_directories` de Rails a besoin de root pour
  réussir.
- **Cloud SQL est atteint via un socket Unix, pas un bouclage TCP.** Avec
  `enable_cloudsql_volume = true`, Cloud Run monte le socket du proxy d'authentification Cloud SQL
  à `/cloudsql/<instance>` ; le point d'entrée transmet le
  `DB_HOST` injecté directement en tant que `POSTGRES_HOST` (le pilote Ruby `pg` accepte un
  chemin de répertoire comme hôte de socket Unix). Cela diffère de la variante GKE,
  où un proxy sidecar écoute sur `127.0.0.1:5432`.
- **Deux jobs d'initialisation s'exécutent en séquence.** `db-init` (crée la
  base de données, le rôle et les autorisations — y compris une autorisation `cloudsqlsuperuser` afin
  que Chatwoot puisse créer lui-même des extensions Postgres) s'exécute en premier, puis
  `chatwoot-prepare` (`bundle exec rails db:chatwoot_prepare`) crée/met à niveau
  le schéma et initialise les valeurs par défaut, en utilisant l'**image d'application Chatwoot construite**. Il
  n'y a pas d'étape de migration intra-conteneur ; la configuration du schéma se fait entièrement dans ces
  deux jobs avant que le conteneur d'application n'ait besoin de servir le trafic.
- **Redis est activé par défaut** (`enable_redis = true`). Laissez `redis_host` vide pour
  utiliser l'adresse IP Redis partagée hébergée sur le serveur NFS que la Fondation injecte
  automatiquement.
- **`SECRET_KEY_BASE` est généré une fois et partagé** entre le processus web Rails
  et le worker Sidekiq (colocalisés dans le même conteneur) — il doit
  rester stable lors des redémarrages/redéploiements, car Rails l'utilise pour signer les sessions
  et chiffrer les colonnes chiffrées d'ActiveRecord.
- **NFS est activé par défaut** (`enable_nfs = true`) afin que les pièces jointes téléchargées
  persistent et soient partagées entre les révisions à `/opt/chatwoot/storage`.
- **`cpu_always_allocated` est par défaut `false`** (facturation basée sur les requêtes,
  démarrage à froid). Sidekiq (notifications, webhooks, attribution automatique) et
  les mises à jour de l'interface utilisateur en temps réel d'ActionCable ne s'exécutent que pendant qu'une requête est servie
  ou pendant la fenêtre de maintien au chaud après la requête ; définissez `cpu_always_allocated =
  true` avec `min_instance_count >= 1` pour maintenir la livraison en arrière-plan
  continue.
- **`ENABLE_ACCOUNT_SIGNUP` est par défaut `"false"`** — l'inscription
  libre-service administrateur/agent est désactivée sur un helpdesk fraîchement déployé ; activez-la via
  `environment_variables` si vous souhaitez une inscription publique.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources
sont signalés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Chatwoot {#a-cloud-run--the-chatwoot-service}

Chatwoot s'exécute en tant que service Cloud Run v2 qui s'adapte automatiquement en fonction de la charge de requêtes
entre le nombre minimal et maximal d'instances. Chaque révision équivalente à un pod
exécute à la fois le serveur web Rails et un processus worker Sidekiq en arrière-plan dans le
même conteneur, de sorte que le service ne devrait pas passer de longues périodes à zéro
instance si la livraison rapide des messages/notifications est importante.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Chatwoot stocke toutes les données applicatives (conversations, contacts, boîtes de réception, agents, rapports) dans une instance gérée Cloud SQL for PostgreSQL 15, incluant l'extension `vector` utilisée par ses fonctionnalités d'IA/recherche. Le service se connecte de manière privée via le **Cloud SQL Auth Proxy** sur un socket Unix à l'emplacement `/cloudsql/<instance>` ; aucune IP publique n'est exposée. Lors du premier déploiement, le job `db-init` crée la base de données applicative, le rôle et les privilèges (notamment un privilège `cloudsqlsuperuser` pour que les appels de création d'extension de Chatwoot réussissent), puis le job `chatwoot-prepare` exécute `rails db:chatwoot_prepare` pour générer le schéma.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags), les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour en savoir plus sur le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage {#c-cloud-storage}

Un bucket **Cloud Storage** dédié suffixé `storage` est provisionné
automatiquement par le module Common, en plus du bucket `data` par défaut
déclaré dans `storage_buckets`. Des buckets supplémentaires peuvent être déclarés de la même
manière.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~chatwoot"
  gcloud storage ls gs://<bucket-name>/
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK.

### D. Redis (queue, cache, and pub/sub) {#d-redis-queue-cache-and-pubsub}

Sidekiq (la file d'attente de jobs d'arrière-plan de Chatwoot) et ActionCable (mises à jour de l'interface utilisateur en temps réel) nécessitent tous deux Redis. `enable_redis = true` par défaut ; lorsque `redis_host` est laissé vide, le module socle injecte l'IP du Redis partagé hébergé sur le serveur NFS, et le point d'entrée du conteneur construit `REDIS_URL` à partir de `REDIS_HOST`/`REDIS_PORT`/`REDIS_AUTH` au démarrage – cette configuration est auto-cicatrisante, que `redis_host` ait été défini explicitement ou laissé vide.

> **Les jobs d'arrière-plan nécessitent Redis 6.2 ou une version ultérieure.** Le Redis partagé sur la machine virtuelle NFS est en version 7.0 une fois que `Services_GCP` a été mis à jour. Un tenant dont le `Services_GCP` n'a pas été mis à jour exécute toujours la version 6.0.16 : Sidekiq 7 refuse de démarrer avec, l'interface Web continue de répondre et aucun job d'arrière-plan ne s'exécute. Mettez d'abord à jour `Services_GCP`, ou pointez `redis_host` vers une autre instance Redis 6.2+.

- **Console :** Memorystore → Redis (si vous utilisez une instance dédiée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### E. Secret Manager {#e-secret-manager}

Un secret spécifique à Chatwoot est généré automatiquement et stocké dans Secret
Manager : `SECRET_KEY_BASE` (clé de signature de session / de chiffrement ActiveRecord de Rails,
partagée de manière identique entre les processus web et Sidekiq, et également
injectée dans le job d'initialisation `chatwoot-prepare`). Le mot de passe de la base de données est
géré séparément par la fondation.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~chatwoot"
  gcloud secrets versions access latest --secret=secret-<resource-prefix>-chatwoot-secret-key-base --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Réseau et entrée {#f-networking--ingress}

Le service est accessible par son URL `run.app` par défaut (`ingress_settings =
"all"`), ce qui permet aux intégrations de canaux externes (webhooks, intégrations de widgets de chat en direct) de l'atteindre. Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peuvent être superposés.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

La sortie standard/erreur du conteneur (les processus Rails et Sidekiq, puisqu'ils
partagent un conteneur) est acheminée vers Cloud Logging ; les métriques Cloud Run et Cloud SQL
sont acheminées vers Cloud Monitoring, avec des vérifications de disponibilité et des politiques d'alerte facultatives.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Chatwoot {#3-chatwoot-application-behaviour}

- **First-deploy database setup runs as two chained Jobs.** `db-init` (image
  `postgres:15-alpine`) se connecte via le socket Cloud SQL, crée de manière
  idempotente le rôle et la base de données, accorde les privilèges, accorde
  `cloudsqlsuperuser` au rôle de l'application (requis car l'utilisateur applicatif Cloud SQL n'est
  pas un superutilisateur Postgres réel et que l'extension `schema.rb` de `db:chatwoot_prepare` appelle
  `enable_extension` pour plusieurs extensions), et pré-crée `vector`,
  `pg_stat_statements`, `pg_trgm` et `pgcrypto` par précaution. `chatwoot-prepare`
  dépend de `db-init` (`depends_on_jobs = ["db-init"]`) et exécute `bundle exec
  rails db:chatwoot_prepare` en utilisant l'image de l'application Chatwoot construite, et non une image client générique. Les deux Jobs disposent de `execute_on_apply = true`.
- **No in-container migrations.** La création et la mise à jour du schéma sont entièrement gérées
  par le job d'initialisation `chatwoot-prepare` avant que le conteneur de l'application ne soit
  prêt à traiter du trafic — le point d'entrée du runtime n'exécute pas `rails
  db:migrate`.
- **`chatwoot-prepare` prefers TCP over the socket when both are available.**
  Son script vérifie explicitement si `DB_HOST` est un chemin de socket (commençant par
  `/`) ; si c'est le cas **et** que `DB_IP` (l'IP privée de l'instance) est également présente, il
  se connecte plutôt via `DB_IP` avec `PGSSLMODE=require`, car le socket Unix Cloud
  SQL ne se matérialise pas toujours à temps dans un job Cloud Run.
  Il ne se rabat sur le chemin de socket littéral que lorsque `DB_IP` n'est pas défini. Le
  point d'entrée du conteneur d'application persistant ne possède pas un tel mécanisme de secours — il
  transmet `DB_HOST` tel quel en tant que `POSTGRES_HOST`, en s'appuyant sur la
  présence du socket pour le service lui-même.
- **DB env-var aliasing.** La plateforme injecte `DB_HOST` (le répertoire
  des sockets Cloud SQL sur Cloud Run), `DB_PORT`, `DB_NAME`, `DB_USER`,
  `DB_PASSWORD` ; `cloud-entrypoint.sh` (intégré dans l'image) mappe ces éléments sur
  la convention de Chatwoot `POSTGRES_HOST`/`POSTGRES_PORT`/`POSTGRES_DATABASE`/
  `POSTGRES_USERNAME`/`POSTGRES_PASSWORD`.
- **Redis URL is self-healing.** Si `REDIS_URL` n'est pas déjà défini, le
  point d'entrée le construit à partir des variables injectées `REDIS_HOST`/`REDIS_PORT`/
  `REDIS_AUTH` — couvrant à la fois le cas explicite `redis_host` et le cas par
  défaut de repli NFS.
- **Sidekiq runs co-located, in the background.** `cloud-entrypoint.sh`
  démarre `bundle exec sidekiq -C config/sidekiq.yml &` avant d'exécuter par la commande exec le
  serveur Rails ; un `trap` sur `TERM`/`INT` arrête Sidekiq en même temps que le
  conteneur. Étant donné que Sidekiq traite les jobs d'arrière-plan (distribution de canaux,
  notifications, rapports) uniquement lorsque le conteneur est en cours d'exécution, conservez
  `min_instance_count >= 1` (et envisagez `cpu_always_allocated = true`) si
  la rapidité de livraison importe plus que le coût d'inactivité.
- **`ENABLE_ACCOUNT_SIGNUP` is off by default.** Le module Common injecte
  `ENABLE_ACCOUNT_SIGNUP = "false"` en même temps que `RAILS_ENV=production`,
  `RAILS_LOG_TO_STDOUT=true` et `RAILS_MAX_THREADS=5` (dimensionnés au-dessus de la concurrence par
  défaut de Cloud Run pour éviter l'erreur « could not obtain a connection from the
  pool »). Pour la connexion, le premier superadministrateur est
  créé lors du déploiement, avec `admin_email` et un mot de passe généré (Secret Manager, sortie
  `admin_password_secret`), et la page de configuration publique `/installation/onboarding` est fermée. Un site
  qui possède déjà un superadministrateur conserve ses utilisateurs et ses mots de passe.
- **Health path.** Les sondes de démarrage et de vivacité sont des requêtes **HTTP** `GET /` — la
  page de connexion/d'intégration (onboarding) renvoie 200 sans authentification. La valeur par défaut `startup_probe`
  permet un délai initial de 60 secondes plus jusqu'à 30 tentatives à un intervalle de 15 secondes
  (~8 minutes) avant d'échouer, afin d'absorber l'exécution de `chatwoot-prepare`
  avant le conteneur de l'application.
- **Cloud SQL proxy shutdown signal.** Les jobs d'initialisation signalent au conteneur secondaire (sidecar) du proxy d'authentification Cloud SQL de s'arrêter à la fin afin que le pod du job se termine au lieu de rester bloqué sur un sidecar actif.
- **Inspect job execution and running config:**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <db-init-job-name> --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <chatwoot-prepare-job-name> --project "$PROJECT" --region "$REGION"
  ```

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Chatwoot sont listés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 1 — Projet, identité et intégration de recherche {#group-1--project-identity--search-integration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |
| `elasticsearch_url` | `""` | Point de terminaison Elasticsearch facultatif (par exemple, de `Elasticsearch_GKE`) pour la recherche en texte intégral de Chatwoot. Laissez vide pour désactiver. |
| `elasticsearch_username` | `""` | Nom d'utilisateur Elasticsearch ; laissez vide lorsque `xpack.security.enabled` est faux. |
| `elasticsearch_password_secret` | `""` | ID du secret Secret Manager contenant le mot de passe Elasticsearch ; lorsqu'il est défini, injecté en tant que `ELASTICSEARCH_PASSWORD` et le compte de service de la charge de travail se voit accorder `secretAccessor`. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Court suffixe qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `chatwoot` | Nom de base des ressources. Ne le modifiez pas après le premier déploiement. |
| `display_name` | `Chatwoot Helpdesk` | Nom explicite affiché dans la Console. |
| `description` | `Chatwoot - Open-source helpdesk and customer support platform` | Description du service. |
| `application_version` | `v4.21.0` | Tag de l'image `chatwoot/chatwoot` utilisé comme base du build personnalisé. Incrémentez-le pour déclencher un nouveau build. |
| `admin_email` | `admin@example.com` | Adresse e-mail de connexion du premier administrateur. Utilisé uniquement tant que le site ne compte aucun super-administrateur. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | Construit sur mesure à partir de `chatwoot/chatwoot` ; ne pas définir à `prebuilt` — cela ignore le wrapper `cloud-entrypoint.sh`. |
| `cpu_limit` | `2000m` | 2 vCPU — Rails + worker Sidekiq colocalisé. |
| `memory_limit` | `4Gi` | 4 Gio recommandés ; les deux processus partagent le conteneur. |
| `cpu_always_allocated` | `false` | Coût-premier démarrage à froid par défaut ; le travail de Sidekiq/ActionCable est mis en pause entre les requêtes. Définissez `true` (avec `min_instance_count >= 1`) pour restaurer la livraison continue en arrière-plan. |
| `min_instance_count` | `0` | `0` active la mise à l'échelle à zéro ; définissez `1` pour maintenir le worker Sidekiq actif. |
| `max_instance_count` | `5` | Plafond de mise à l'échelle horizontale standard. |
| `container_port` | `3000` | Port du serveur Rails de Chatwoot. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages NFS et GCS Fuse. |
| `enable_cloudsql_volume` | `true` | Socket Unix du proxy d'authentification Cloud SQL pour les connexions Postgres. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Chatwoot dans Artifact Registry. |
| `traffic_split` | `[]` | Répartir le trafic entre les révisions pour les déploiements progressifs. |

### Groupe 5 — Contrôle d'accès et d'entrée {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | `all` est la valeur par défaut afin que les intégrations de canaux externes et le widget de chat en direct puissent atteindre le service. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via VPC. |
| `enable_iap` | `false` | Exiger la connexion Google. **Bloque les webhooks de canaux publics et le widget de chat en direct.** |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets, par exemple `{ ENABLE_ACCOUNT_SIGNUP = "true" }` pour ouvrir l'inscription en libre-service. Les valeurs de base `RAILS_*`/`POSTGRES_*`/`REDIS_*` sont définies automatiquement. |
| `secret_environment_variables` | `{}` | Mappe de variable d'environnement → nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Conservation ; à augmenter pour la production ou la conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restauration à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site sur lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que cette application conserve dépend d'une clé que ce module génère et conserve dans un secret du site (l'output `data_key_secrets` la nomme) — `SECRET_KEY_BASE` : les adresses des images dans les articles du centre d'aide sont signées avec celle-ci, de sorte que ces images ne s'affichent pas sous une autre clé. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde la mentionne dans son journal. Une restauration ne s'interrompt pas pour autant : avec une autre clé, tout le reste est présent, seule cette partie manque. Conservez la valeur là où vous stockez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { SECRET_KEY_BASE = "..." }`. Une clé n'est prise en compte que lors de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_CloudRun, section « Clés après une restauration ».

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard Cloud Build / Cloud Deploy d'App_CloudRun — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses buckets et ses fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — Initialisation personnalisée et scripts SQL {#group-9--custom-initialization--sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`,
`custom_sql_scripts_path`, `custom_sql_scripts_use_root` — exécuter du SQL à partir d'un bucket GCS
après le provisionnement. Voir [App_CloudRun](App_CloudRun.md).

### Groupe 10 — Équilibreur de charge, CDN et rétention d'images {#group-10--load-balancer-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner l'équilibreur de charge HTTPS global + WAF Cloud Armor. |
| `admin_ip_ranges` | `[]` | Plages CIDR exemptées des règles WAF. |
| `application_domains` | `[]` | Noms de domaine personnalisés pour l'équilibreur de charge HTTPS. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'équilibreur de charge HTTPS. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Crée les buckets GCS définis dans `storage_buckets`. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Buckets GCS supplémentaires au-delà du bucket avec le suffixe `storage` provisionné automatiquement par le module Common. |
| `enable_nfs` | `true` | NFS est activé par défaut afin que les pièces jointes persistent et soient partagées entre les réplicas (revisions). |
| `nfs_mount_path` | `/opt/chatwoot/storage` | Emplacement où le disque partagé est monté. Les fichiers sont stockés sur le disque partagé ; `entrypoint.sh` lie le dossier propre de Chatwoot `/app/storage` à ce chemin. |
| `gcs_volumes` | `[]` | Montages de volumes GCS Fuse (nécessite gen2). |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Remplacé par une valeur fixe via la sortie `config` du module Common, peu importe ce qui est défini ici ; Chatwoot nécessite PostgreSQL 15+ avec pgvector. |
| `db_name` | `chatwoot` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `chatwoot` | Utilisateur de la base de données de l'application. Mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `application_database_name` / `application_database_user` | `crappdb` / `crappuser` | Déclarations de mise en miroir Foundation inertes (répondent uniquement à la convention de mise en miroir) — le `chatwoot.tf` de Chatwoot connecte plutôt `db_name`/`db_user`, de sorte que celles-ci ne sont jamais transmises à `main.tf`. |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off | Rotation du mot de passe de la base de données. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser la chaîne de jobs `db-init` → `chatwoot-prepare` intégrée du module Common. |
| `cron_jobs` | `[]` | Non utilisé — Chatwoot n'a pas de tâches récurrentes planifiées par la plateforme ; Sidekiq gère sa propre planification en cours de processus. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/` , délai initial de 60s, période de 15s, 30 tentatives | Sonde de démarrage ; dimensionnée pour absorber `chatwoot-prepare` se terminant avant le conteneur de l'application. |
| `liveness_probe` | HTTP `/` , délai initial de 60s, période de 30s, 3 tentatives | Sonde de vivacité. |
| `startup_probe_config` / `health_check_config` | HTTP `/` | Sondes structurées alternatives (au niveau du service) ; `startup_probe`/`liveness_probe` prennent effet par défaut. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Vérification de disponibilité Cloud Monitoring ; désactivée par défaut. |
| `alert_policies` | `[]` | Politiques d'alerte métrique. |

### Groupe 21 — Cache et file d'attente Redis {#group-21--redis-cache--queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Requis pour la mise en file d'attente Sidekiq et le pub/sub ActionCable ; transmis à la fondation sans condition. |
| `redis_host` | `""` | Vide utilise l'adresse IP Redis partagée hébergée sur le serveur NFS que la Fondation injecte. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 22 — Contrôles de service VPC et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode de simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

Toutes les autres entrées (y compris les `application_display_name`,
`application_description`, `container_build_config`, `additional_services`,
`additional_containers`, et les remplacements de réseau/instance SQL) suivent
le comportement standard de [App_CloudRun](App_CloudRun.md) et sont inertes à moins d'être
explicitement câblées — le `chatwoot.tf` de Chatwoot ne les transmet pas.

---

## 5. Sorties {#5-outputs}

Renvoyées en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région où s'exécute le service. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du répartiteur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données / utilisateur de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (répertoire de sockets Cloud SQL) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | État de la surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs d'installation (`db-init`, `chatwoot-prepare`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | État de la journalisation d'audit et de CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (admin_email) |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service
> dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration
> au moteur de socle [App_CloudRun](App_CloudRun.md), qui
> valide les valeurs *et les combinaisons* au moment du plan — un runtime `gen1`
> avec des montages NFS/GCS, un `redis_port`/`backup_retention_days` hors plage,
> un `database_type` invalide. Une configuration non valide fait échouer le
> **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée,
> de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt
> qu'au moment du apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_15` (corrigé par Common) | Critique | Le schéma de Chatwoot et la recherche propulsée par pgvector nécessitent Postgres 15+ ; tout autre moteur rend `chatwoot-prepare` inutilisable. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `SECRET_KEY_BASE` (généré automatiquement) | Ne jamais modifier | Critique | Le renouvellement invalide chaque session/cookie signé et rend les colonnes chiffrées par ActiveRecord définitivement illisibles ; Sidekiq ne pourra pas non plus déchiffrer les jobs en cours. |
| `enable_redis` | `true` (transmis sans condition) | Critique | Sidekiq (jobs d'arrière-plan, distribution des canaux) et ActionCable (UI en temps réel) nécessitent tous deux Redis ; le désactiver interrompt silencieusement la distribution des messages alors que l'interface Web se charge. |
| `container_image_source` | `custom` | Élevé | Chatwoot est une image pré-construite Docker Hub encapsulée dans un point d'entrée personnalisé (mappage des variables d'environnement + lancement de Sidekiq) ; passer à `prebuilt` ignore ce wrapper et le conteneur ne mappe pas correctement `DB_*`/`REDIS_*`. |
| Ordre des jobs `chatwoot-prepare` | S'exécute après `db-init` (`depends_on_jobs = ["db-init"]`) | Élevé | Exécuter la préparation du schéma avant l'existence des octrois de base de données, de rôle ou d'extension fait échouer le job (`must be superuser` sur `CREATE EXTENSION`, ou absence totale de la base de données/du rôle). |
| `enable_cloudsql_volume` | `true` | Élevé | Le socket Unix Cloud SQL Auth Proxy est requis pour la connectivité à la base de données du conteneur d'application longue durée sur Cloud Run. |
| `enable_nfs` | `true` | Élevé | Le désactiver rend les pièces jointes téléchargées éphémères — perdues lors de la révision suivante. |
| `min_instance_count` | `1` pour la production | Élevé | En deçà de 1, le worker Sidekiq colocalisé ne s'exécute pas entre les requêtes, de sorte que les jobs d'arrière-plan (interrogation des canaux, notifications, rapports) se bloquent. |
| `cpu_always_allocated` | `true` pour la production (avec `min_instance_count >= 1`) | Moyen/Élevé | La valeur par défaut axée sur les coûts `false` n'alloue de l'CPU que lors du traitement d'une requête ; le travail de Sidekiq et ActionCable s'interrompt en dehors de cette fenêtre et de la période de maintien à chaud (keep-warm). |
| `ingress_settings` | `all` | Élevé | Définir sur `internal` bloque les webhooks des canaux externes et le widget de chat en direct public. |
| `enable_iap` | uniquement lorsque les canaux publics ne sont pas nécessaires | Élevé | IAP bloque toutes les requêtes non authentifiées, y compris les webhooks des canaux et le widget de chat en direct. |
| `ENABLE_ACCOUNT_SIGNUP` (par défaut `"false"`) | Laisser `false`, activer brièvement pour le premier admin si nécessaire | Moyen | Laisser l'inscription publique en libre-service activée sur un centre d'assistance accessible sur Internet permet à n'importe qui d'enregistrer un compte d'agent/administrateur. |
| `backup_retention_days` | `7` (augmenter pour la prod) | Moyen | Trop court pour la conservation de conformité des données de conversation/client. |
| `enable_cloud_armor` | activer pour la production | Moyen | La console des agents et les points de terminaison des canaux publics sont accessibles sans protection WAF. |

---

Pour le comportement du socle référencé partout — identité du service,
mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP,
Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — voir
**[App_CloudRun](App_CloudRun.md)**. La configuration de l'application spécifique à Chatwoot
partagée avec la variante GKE se trouve dans le module `Chatwoot_Common`
(`modules/Chatwoot_Common`) ; voir
**[Chatwoot_Common](Chatwoot_Common.md)** pour les secrets, l'amorçage de la base de données,
l'image/le point d'entrée du conteneur, les sondes de santé et le stockage d'objets, et
[Chatwoot_GKE](Chatwoot_GKE.md) pour les notes de câblage parallèles côté GKE.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Chatwoot sur Cloud Run](../labs/Chatwoot_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Chatwoot sur GKE Autopilot](Chatwoot_GKE.md) — la même application sur Kubernetes, pour quand vous avez besoin de l'autre cible de déploiement.
- [Chatwoot Common — Configuration d'application partagée](Chatwoot_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Twenty CRM sur Google Cloud Run](Twenty_CloudRun.md), [Cal.com sur Google Cloud Run](CalCom_CloudRun.md), [Listmonk sur Google Cloud Run](Listmonk_CloudRun.md), [Metabase sur Google Cloud Run](Metabase_CloudRun.md) dans la solution **CRM & Opérations de vente**.
