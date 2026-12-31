---
title: "n8n sur Google Cloud Run"
description: "Référence de configuration pour le déploiement de n8n sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/N8N_CloudRun.md @ cd6b5825 sha256:cea22b6bb334 -->

# n8n sur Google Cloud Run {#n8n-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/N8N_CloudRun.png" alt="n8n on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

n8n est une plateforme d'automatisation de flux de travail "fair-code" qui connecte des API, des bases de données et des services avec un éditeur de nœuds visuel. Ce module déploie n8n sur **Cloud Run v2** sur la base de la fondation [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par n8n et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, entrée et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide de la fondation App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Coût de N8N sur RAD et comparaison {#what-n8n-costs-on-rad-and-how-that-compares}

**L'exécution de N8N dans votre propre projet GCP coûte environ 117,79 $/mois en frais Google Cloud ; les frais de module de RAD sont de 110 crédits uniques (ou 99 crédits dans un projet géré par RAD), couvrant la configuration et le support — pas la facture cloud continue, que Google vous facture directement dans votre propre projet ou que RAD facture à l'heure en crédits dans un projet géré par RAD.**
Ou consultez le guide GKE pour la cible de déploiement alternative ; dans tous les cas, si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement lorsque vous ne l'utilisez pas — voir [Mettre en pause gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 110 crédits, une fois | 99 crédits, une fois (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | ~117,79 $/mois, facturé à votre propre compte de facturation au prix catalogue de Google | ~85 crédits/jour, facturé à l'heure par RAD au prix catalogue plus marge |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 1 GiB (toujours actif) | 47,34 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| **Total** | **117,79 $** |

### Comparaison {#how-it-compares}

- Le cloud géré officiel de n8n (n8n Cloud) commence à **20 €/mois** facturé annuellement pour le plan Starter (2 500 exécutions de flux de travail) (source : https://n8n.io/pricing), géré par le projet lui-même sans infrastructure à exploiter — la comparaison qui importe ici est moins le prix affiché que de savoir si vous voulez le cloud du fournisseur ou votre propre projet GCP avec RAD qui le gère.
- L'exécuter vous-même sur un VPS nu dimensionné pour cette charge de travail (une machine plus petite suffit — Hetzner CX11 ou un Droplet DigitalOcean 1 vCPU/1-2 Go coûte **6-12 $/mois** — mais il faut toujours quelqu'un pour le patcher, le sauvegarder et le surveiller, ce que le Cloud SQL géré par RAD, Secret Manager et la surveillance couvrent pour vous) est l'option la moins chère en termes d'argent, car l'empreinte de ce module est faible — mais vous êtes de nouveau responsable de la mise à jour et de la sauvegarde.
- Dans tous les cas, il s'agit de l'épine dorsale de l'automatisation des flux de travail d'une équipe, de sorte que le coût d'exécution ci-dessus est ce qui génère réellement la facture, pas les frais de module — et ce coût d'exécution est celui que vous pouvez mettre en pause (voir ci-dessous).

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

**C'est le point clé pour un projet géré par RAD.** La suppression d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — la suppression logicielle récupérable de 30 jours de Google. Contrairement à la suppression d'un module, cela ne détruit pas Cloud SQL, une VM ou la ressource de calcul une par une : l'ensemble du projet s'arrête simplement, et rien n'est facturé pendant qu'il attend, car la facturation est déjà déliée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans les 30 jours et uniquement par le propriétaire du projet, demande à Google de récupérer le projet et de rattacher son compte de facturation, puis vous demande d'exécuter une mise à jour sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.

Ce dont cela a besoin : vous devez être propriétaire du projet (pas un projet que RAD gère uniquement pour la facturation), vous devez le restaurer vous-même dans les 30 jours — après cela, Google le supprime définitivement — et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours dépasser le seuil du niveau (100 crédits pour le niveau sandbox que la plupart des utilisations d'étude/démo conviennent). Google indique que la plupart des services sont à nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.

**Une lacune réelle :** les sauvegardes nocturnes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé l'application et souhaitez conserver ce travail, copiez une sauvegarde vers l'extérieur (sur Google Drive ou dans un seau hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet (ou une fois que vous avez dépassé la fenêtre de restauration de 30 jours ci-dessus), l'alternative est de supprimer N8N purement et simplement et de le redéployer plus tard. Un redéploiement coûte à nouveau les frais de module (les builds sont inclus) — 110 crédits.

La suppression ne permet d'économiser de l'argent que si N8N reste inutilisé suffisamment longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution quotidien — par rapport au total du projet ci-dessus, cela représente environ 3 jours ou plus. La majeure partie du coût d'exécution ici est généralement la base de données et la VM de fichier/cache partagée ; elles ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, donc la suppression de cette application pendant que quelque chose d'autre partage le projet n'économise que la partie calcul de cette application.

**Conserver les données d'abord :** les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de la supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les frais propres à RAD et les estimations de crédits quotidiens ; https://cloud.google.com/resource-manager/docs/delete-restore-projects pour les mécanismes de pause/restauration ; https://n8n.io/pricing pour le prix du concurrent nommé.

## 1. Vue d'ensemble {#1-overview}

n8n s'exécute en tant que conteneur Node.js sur Cloud Run v2. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service Node.js, 1 vCPU / 1 GiB par défaut, toujours actif (facturation basée sur l'instance, `min_instance_count = 1`) afin que les déclencheurs cron/planifiés et l'exécution de la file d'attente se déclenchent sans requête entrante |
| Base de données | Cloud SQL pour PostgreSQL 15 | Requis — n8n utilise PostgreSQL pour toutes les données de flux de travail et d'informations d'identification |
| Fichiers partagés | Filestore (NFS) | Données de fichiers binaires partagées entre toutes les instances ; sert également de point de terminaison Redis par défaut |
| Stockage d'objets | Cloud Storage | Un bucket de données dédié |
| Queue & coordination | Redis | Adresse transmise à n8n ; utilisée uniquement si vous configurez vous-même le mode file d'attente (queue) |
| Secrets | Secret Manager | Clé de chiffrement générée automatiquement, mot de passe du premier propriétaire et espace réservé pour le mot de passe SMTP |
| Entrée | URL Cloud Run / Équilibrage de charge Cloud | URL `run.app` par défaut, équilibreur de charge HTTPS externe facultatif + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est fixe ; la sélection de tout autre moteur ou `NONE` entraîne un échec au démarrage.
- **Une seule copie de n8n s'exécute.** Sans le mode file d'attente (queue), plusieurs copies peuvent exécuter le même déclencheur
  plus d'une fois : avec deux copies, n8n 2.4.7 exécutait chaque planification deux fois. Le module exécute par conséquent une seule
  instance, sauf si `environment_variables` définit `EXECUTIONS_MODE = "queue"`.
- **Le premier propriétaire est créé pour vous.** Le job `n8n-prepare` le crée à partir de `admin_email`
  et d'un mot de passe généré avant que le site ne soit public. Lisez le mot de passe dans le secret nommé dans
  la sortie `admin_password_secret`. Un site qui possède déjà un propriétaire n'est pas modifié.
- **`/metrics` est désactivé.** Le module ne disposant pas de connexion, il serait public. Définissez `N8N_METRICS = "true"` dans
  `environment_variables` uniquement si le site n'est pas accessible depuis Internet.
- **La clé de chiffrement est irremplaçable.** `N8N_ENCRYPTION_KEY` est générée une seule fois et stockée dans Secret Manager. Toutes les informations d'identification de flux de travail sont chiffrées avec elle. Si la clé est modifiée ou supprimée, toutes les informations d'identification enregistrées deviennent définitivement illisibles.
- **`min_instance_count` est défini par défaut sur `1`.** n8n maintient une instance chaude afin que les webhooks et le déclencheur de planification/file d'attente se déclenchent sans délai de démarrage à froid. Ne le définissez sur `0` que si une latence occasionnelle des webhooks au démarrage à froid est acceptable.
- **`WEBHOOK_URL` et `N8N_EDITOR_BASE_URL` sont prédéfinis** sur l'URL de service Cloud Run prévue afin que les webhooks se résolvent correctement dès le premier démarrage. Si un domaine personnalisé est ajouté ultérieurement, redéployez pour mettre à jour ces valeurs.
- **L'environnement d'exécution Gen2 est requis** pour les montages NFS. `execution_environment` est défini par défaut sur `"gen2"`.
- Le secret du **mot de passe SMTP** est initialisé avec une valeur factice ; mettez-le à jour dans Secret Manager avant de configurer l'envoi d'e-mails.

---


**Ses propres bases de données Redis.** Sur le Redis partagé du tenant, ce site utilise son propre bloc de dix bases de données ; la plateforme attribue la première en tant que `RAD_REDIS_DATABASE`. Jusqu'au 2026-12-26, il utilisait la base de données 0, que tous les autres sites de cette application au sein du tenant utilisaient également, de sorte qu'un site pouvait lire le cache d'un autre et récupérer ses jobs en attente. Lors de la première mise à jour suivant cette date, le site bascule vers ses propres bases de données, et le contenu de l'ancienne est abandonné, une seule fois : les utilisateurs peuvent avoir à se reconnecter, et un job qui était en attente à ce moment-là ne s'exécute pas. Si `redis_host` est défini (un serveur Redis qui vous est propre), rien ne change.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont signalés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service n8n {#a-cloud-run--the-n8n-service}

n8n s'exécute en tant que service Cloud Run v2 qui s'adapte automatiquement à la charge de requêtes entre le nombre minimum et maximum d'instances. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements sûrs.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

n8n stocke toutes les définitions de flux de travail, l'historique d'exécution et les informations d'identification chiffrées dans une instance Cloud SQL pour PostgreSQL 15 gérée. Le service se connecte en privé via le **proxy d'authentification Cloud SQL** via un socket Unix (pas d'adresse IP publique). Le script `entrypoint.sh` traduit les variables `DB_*` injectées par la plateforme en variables `DB_POSTGRESDB_*` natives de n8n au moment de l'exécution. Lors du premier déploiement, un job d'initialisation crée la base de données et l'utilisateur de l'application.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs, les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Voir [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Filestore (NFS) et Cloud Storage {#c-filestore-nfs-and-cloud-storage}

Les fichiers binaires téléchargés ou produits par les flux de travail sont écrits dans un partage **Filestore (NFS)** monté dans le service afin que toutes les instances partagent les mêmes données (`N8N_DEFAULT_BINARY_DATA_MODE=filesystem`). L'adresse IP de l'hôte NFS sert également de point de terminaison Redis par défaut lorsqu'aucun `redis_host` explicite n'est configuré. Un bucket **Cloud Storage** dédié est provisionné pour une persistance des données plus large.

- **Console :** Filestore → Instances ; Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/        # bucket name is in the Outputs
  ```

Voir [App_CloudRun](App_CloudRun.md) pour le montage NFS, GCS Fuse et CMEK.

### D. Redis {#d-redis}

Le module transmet une adresse Redis à n8n, mais n8n n'utilise Redis qu'en **mode file d'attente (queue mode)**. Ce
module ne configure pas le mode file d'attente : il ne définit aucune `EXECUTIONS_MODE` et ne lance aucun worker, de sorte que n8n
s'exécute dans son mode par défaut et n'utilise pas Redis. Pour configurer vous-même le mode file d'attente, définissez
`EXECUTIONS_MODE = "queue"` dans `environment_variables` et exécutez les workers n8n ; cela n'a
pas été testé avec ce module. Lorsqu'aucun hôte Redis n'est défini et que NFS est activé, l'adresse est l'IP
du serveur NFS.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager {#e-secret-manager}

La clé de chiffrement n8n et l'espace réservé au mot de passe SMTP sont stockés dans Secret Manager et injectés dans le service au moment de l'exécution.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  # Update the SMTP password with the real credential:
  echo -n "my-real-smtp-password" | \
    gcloud secrets versions add <smtp-secret-name> --data-file=- --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Réseau et entrée {#f-networking--ingress}

Le service est accessible par son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peut être superposé ; les paramètres d'entrée et de sortie VPC contrôlent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les journaux des conteneurs sont envoyés à Cloud Logging ; les métriques Cloud Run et Cloud SQL sont envoyées à Cloud Monitoring, avec des tests de disponibilité et des stratégies d'alerte facultatifs.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application n8n {#3-n8n-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation (`db-init`) utilise `postgres:15-alpine` pour créer la base de données et l'utilisateur n8n avant le démarrage du service. Il est idempotent.
- **Traduction des variables d'environnement.** `entrypoint.sh` mappe `DB_HOST`, `DB_NAME`, `DB_USER` et `DB_PASSWORD` (injectées par la plateforme) aux équivalents `DB_POSTGRESDB_*` natifs de n8n au démarrage du conteneur.
- **Compte propriétaire.** `n8n-prepare` s'exécute après `db-init` et crée le premier propriétaire si le site
  n'en a pas. Ensuite, n8n gère le mot de passe ; modifier le secret ne le modifie pas.
- **Mises à jour de version.** Modifier `application_version` builde une image avec cette version de n8n, et
  n8n met à niveau sa base de données au premier démarrage. Sauvegardez d'abord la base de données : n8n ne prend pas en charge
  le retour à une version antérieure sur une base de données mise à niveau.
- **Stabilité de l'URL du webhook.** `WEBHOOK_URL` et `N8N_EDITOR_BASE_URL` sont définis sur l'URL de service Cloud Run prévue avant le déploiement. L'ajout ultérieur d'un domaine personnalisé nécessite un redéploiement pour mettre à jour ces valeurs.
- **Mise à l'échelle à zéro et webhooks.** `min_instance_count` est défini par défaut sur `1`, ce qui maintient une instance chaude pour les charges de travail de webhook. Le définir sur `0` signifie qu'aucune instance n'est en cours d'exécution au repos — les services externes appelant des webhooks subiront une latence de démarrage à froid et des délais d'attente si le service appelant a un délai d'attente court.
- **Stockage des données binaires.** `N8N_DEFAULT_BINARY_DATA_MODE=filesystem` indique à n8n d'écrire les fichiers binaires sur le système de fichiers monté NFS plutôt que sur la base de données, ce qui est requis pour les déploiements multi-instances.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent la racine n8n (`/`), qui renvoie HTTP 200 uniquement une fois l'application entièrement initialisée. La sonde de démarrage utilise un délai initial de 120 secondes pour la configuration du premier démarrage.
- **Criticité de la clé de chiffrement.** `N8N_ENCRYPTION_KEY` chiffre toutes les informations d'identification de flux de travail. Si elle change, toutes les informations d'identification enregistrées deviennent définitivement illisibles.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour n8n sont listés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `n8n` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `N8N Workflow Automation` | Nom convivial affiché dans la console. |
| `description` | _(défini)_ | Description du service Cloud Run. |
| `application_version` | `2.49.9` | La version de n8n à installer : une version exacte, 2.4.7 ou plus récente. `latest` installe la version 2.49.9. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner l'infrastructure uniquement sans déployer le conteneur. |
| `cpu_limit` | `1000m` | CPU par instance. |
| `memory_limit` | `1Gi` | Mémoire par instance. |
| `min_instance_count` | `1` | Instances minimales. Maintient une instance chaude pour les charges de travail de webhook par défaut ; définissez `0` pour une mise à l'échelle à zéro. |
| `cpu_always_allocated` | `true` | CPU alloué en permanence (facturation basée sur l'instance) — les déclencheurs cron/planifiés de n8n et l'exécution de la file d'attente se déclenchent sans requête entrante. |
| `max_instance_count` | `1` | Utilisé uniquement avec `EXECUTIONS_MODE = "queue"` ; sinon, une seule copie s'exécute. |
| `container_port` | `5678` | n8n écoute sur le port 5678. |
| `execution_environment` | `gen2` | Génération d'exécution Cloud Run. Gen2 requise pour les montages NFS. |
| `timeout_seconds` | `300` | Durée maximale de la requête en secondes. |
| `enable_cloudsql_volume` | `true` | Proxy d'authentification Cloud SQL pour les connexions socket. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image n8n dans Artifact Registry. |
| `traffic_split` | `[]` | Répartir le trafic entre les révisions pour des déploiements échelonnés. |
| `max_revisions_to_retain` | `7` | Nombre d'anciennes révisions Cloud Run à conserver. |

### Groupe 5 — Accès et contrôle d'entrée {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Quels réseaux peuvent atteindre le service (`all` / `internal` / `internal-and-cloud-load-balancing`). |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Comment le trafic sortant est acheminé via le connecteur VPC. |
| `enable_iap` | `false` | Exiger la connexion Google via Identity-Aware Proxy. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | Valeurs par défaut de l'espace réservé SMTP | Paramètres supplémentaires non secrets. Les valeurs principales `N8N_*` et `DB_TYPE` sont définies automatiquement. La carte par défaut inclut `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SSL` et `EMAIL_FROM` prêts à être remplacés. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |
| `secret_propagation_delay` / `secret_rotation_period` | _(défini)_ | Attente de réplication / cadence de rotation. |

**Courrier.** Remplissez `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_SSL` et `EMAIL_FROM` dans `environment_variables` ; le script
de démarrage les transmet à n8n sous les noms propres de n8n (`N8N_SMTP_*`). `SMTP_SSL` est `true` pour le port 465 et `false` pour le port 587,
où n8n active le chiffrement de lui-même. `EMAIL_FROM` est nécessaire lorsque le nom d'utilisateur n'est pas une adresse e-mail (SendGrid : `apikey`). Google Cloud bloque le port 25 vers les serveurs externes. Le mot de passe est `SMTP_PASSWORD`
(sous forme de référence dans `secret_environment_variables`) ou une nouvelle version du secret derrière `N8N_SMTP_PASS`. Quiconque définit
`N8N_SMTP_HOST` utilise les noms propres de n8n pour tous ces éléments, et les noms ci-dessus sont alors ignorés.

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

**Clés après un restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `N8N_ENCRYPTION_KEY` : tous les identifiants enregistrés dans n8n. Elle ne figure pas dans une sauvegarde effectuée depuis cette version ; les plus anciennes la contiennent, voir ci-dessous. Chaque sauvegarde consigne son empreinte, et une restauration sur un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la valeur là où vous conservez des copies de vos sauvegardes (`gcloud secrets versions access latest --secret=NAME`) et transmettez-la au site sur lequel vous effectuez la restauration lors de son premier déploiement : `restore_data_keys = { N8N_ENCRYPTION_KEY = "..." }`. Une clé n'est générée que lors de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_CloudRun, "Keys after a restore".

**Les sauvegardes plus anciennes contiennent la clé.** n8n écrit sa clé en clair dans son propre dossier sur le disque partagé, et les sauvegardes effectuées
avant cette version copiaient ce dossier. La clé se trouve dans une telle archive sous le nom `nfs_files/n8n/.n8n/config`, à côté de la
base de données : quiconque peut lire l'archive peut ouvrir tous les identifiants enregistrés dans n8n. Les sauvegardes effectuées depuis omettent
ce fichier unique, et le journal du job de sauvegarde l'indique ; n8n recrée le fichier à son prochain démarrage. Pour les plus anciennes :

- Vérifiez quelles archives la contiennent : `gcloud storage cat gs://BUCKET/backups/backup-TIME.tar.gz | tar -tz | grep n8n/.n8n/config`
- Restreignez l'accès au bucket de sauvegardes, ainsi qu'à tout emplacement où vous avez copié une archive.
- Effectuez d'abord une nouvelle sauvegarde. Supprimez ensuite les anciennes archives dont vous n'avez plus besoin :
  `gcloud storage rm gs://BUCKET/backups/backup-TIME.tar.gz`. Une archive supprimée peut encore être récupérée pendant un certain temps,
  car le bucket conserve les fichiers supprimés. Le job de sauvegarde supprime également les archives de plus de `backup_retention_days`,
  mais il conserve toujours les trois plus récentes.
- Si une personne qui n'aurait pas dû lire une archive a pu le faire, modifiez les mots de passe et les jetons des comptes
  enregistrés dans n8n. Ne modifiez pas `N8N_ENCRYPTION_KEY` elle-même : ce qui y est enregistré ne pourrait plus être lu.

### Groupe 8 — CI/CD et autorisation binaire {#group-8--cicd--binary-authorization}

Intégration standard de Cloud Build / Cloud Deploy d'App_CloudRun — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — SQL personnalisé {#group-9--custom-sql}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_sql_scripts` / `custom_sql_scripts_bucket` / `custom_sql_scripts_path` / `custom_sql_scripts_use_root` | désactivé | Exécuter SQL à partir d'un bucket GCS après le provisionnement. |

### Groupe 10 — Domaine, CDN, Cloud Armor et rétention d'images {#group-10--domain-cdn-cloud-armor--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_domains` | `[]` | Noms d'hôtes personnalisés pour l'équilibreur de charge externe. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'équilibreur de charge. |
| `enable_cloud_armor` / `admin_ip_ranges` | désactivé | Attacher une politique WAF / restreindre l'accès privilégié. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Volume Filestore partagé pour les données de fichiers binaires. Nécessite `gen2`. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |
| `nfs_instance_name` / `nfs_instance_base_name` | _(set)_ | Instance NFS existante / nom de base pour une instance intégrée (inline). Parmi celles-ci, `nfs_instance_base_name` n'a aucun effet et n'apparaît pas dans le formulaire. |
| `create_cloud_storage` / `storage_buckets` / `gcs_volumes` | _(défini)_ | Bucket de données / buckets supplémentaires / montages GCS Fuse. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe — ne pas modifier. |
| `db_name` | `n8n_db` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `n8n_user` | Utilisateur de l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16-64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | désactivé | Rotation du mot de passe de la base de données. |
| `db_host_env_var_name` / `db_name_env_var_name` / `db_user_env_var_name` / `db_port_env_var_name` / `service_url_env_var_name` | _(défini)_ | Noms sous lesquels les détails de connexion sont injectés. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Vos propres jobs de configuration. Ils s'exécutent en plus de `db-init` et `n8n-prepare` ; un job portant l'un de ces noms remplace le job existant. |
| `cron_jobs` | `[]` | Jobs récurrents déclenchés par Cloud Scheduler. Le planificateur intégré de n8n gère les déclencheurs de flux de travail ; utilisez-les pour les opérations externes. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `startup_probe_config` | HTTP `GET /`, délai initial de 120s | La sonde de démarrage cible la racine n8n. |
| `liveness_probe` / `health_check_config` | HTTP `GET /`, délai initial de 30s | Sonde de vivacité. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Test de disponibilité Cloud Monitoring facultatif. |
| `alert_policies` | `[]` | Politiques d'alerte métrique. |

### Groupe 21 — File d'attente Redis {#group-21--redis-queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Transmettre une adresse Redis à n8n. Utilisé uniquement en mode file d'attente (queue mode), que le module ne configure pas. |
| `redis_host` | `""` | Point de terminaison Redis. Laisser vide pour utiliser l'adresse IP de l'hôte NFS. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Retourné lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `admin_password_secret` | Secret contenant le mot de passe généré du premier propriétaire. |
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données / utilisateur de l'application. |
| `database_password_secret` | Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | État de la surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence si incorrect |
|---|---|---|---|
| `N8N_ENCRYPTION_KEY` | _(généré automatiquement, ne jamais faire pivoter)_ | Critique | La rotation ou la suppression de cette clé détruit définitivement toutes les informations d'identification de flux de travail enregistrées. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_nfs` | `true` | Critique | Sans stockage partagé, les fichiers binaires ne sont pas partagés entre les instances et le mode binaire `filesystem` échoue. |
| `enable_backup_import` | `false` sauf restauration | Critique | L'activation sans un `backup_file` valide fait échouer le job d'importation. |
| `max_instance_count` | `1` | Élevé | Davantage de copies sans mode file d'attente peuvent exécuter le même déclencheur plus d'une fois ; le module l'empêche. |
| `redis_host` | `""` (NFS) ou explicite | Élevé | Pas de point de terminaison valide si Redis est activé mais NFS est désactivé et aucun hôte n'est défini. |
| `min_instance_count` | `1` (par défaut) pour les charges de travail de webhook | Élevé | La définition de `0` entraîne des délais d'attente de démarrage à froid sur les appels de webhook provenant de services avec des délais d'attente courts. |
| `execution_environment` | `gen2` (par défaut) | Élevé | Les montages NFS nécessitent Gen2 ; les instances Gen1 ne peuvent pas monter de volumes NFS. |
| `memory_limit` | `4Gi` | Élevé | Trop peu de mémoire provoque des OOM lors de grands lots d'exécution de flux de travail. |
| `enable_iap` / `enable_cloud_armor` | activer pour la production | Moyen | L'éditeur n8n est autrement accessible publiquement et expose toutes les informations d'identification enregistrées. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |

---

Pour le comportement de la fondation référencé tout au long — identité de service, mise à l'échelle et concurrence, entrée et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir d'images — voir
**[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à n8n partagée avec la variante GKE est décrite dans **[N8N_Common](N8N_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : N8N sur Cloud Run](../labs/N8N_CloudRun.md) — déployez-le étape par étape, avec les écrans de console et les commandes à chaque étape.
- [n8n sur GKE Autopilot](N8N_GKE.md) — la même application sur Kubernetes, pour quand vous avez besoin de l'autre cible de déploiement.
- [N8N Common — Configuration d'application partagée](N8N_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé avec [Mautic sur Google Cloud Run](Mautic_CloudRun.md), [Listmonk sur Google Cloud Run](Listmonk_CloudRun.md), [Matomo sur Google Cloud Run](Matomo_CloudRun.md), [Shlink sur Google Cloud Run](Shlink_CloudRun.md) dans la solution **Marketing Automation Suite**.
