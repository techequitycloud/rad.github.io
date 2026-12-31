---
title: "Gitea sur Google Cloud Run"
description: "Référence de configuration pour déployer Gitea sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Gitea_CloudRun.md @ 3ab7d334 sha256:e804adf2492d -->

# Gitea sur Google Cloud Run {#gitea-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Gitea_CloudRun.png" alt="Gitea sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Gitea est un service Git léger auto-hébergé et une forge logicielle (un fork communautaire de Gogs, avec plus de 45 000 étoiles sur GitHub) qui fournit l'hébergement de dépôts, le suivi des tickets, les pull requests, la revue de code, un registre de paquets et un système CI/CD Actions intégré à partir d'un unique binaire Go. Ce module déploie Gitea sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Gitea, ainsi que sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toute application Cloud Run — identité de service, trafic entrant et répartition de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, référez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Coût de Gitea sur RAD et comparaison {#what-gitea-costs-on-rad-and-how-that-compares}

**L'exécution de Gitea dans votre propre projet Google Cloud coûte environ 83,61 $ US/mois en frais Google Cloud, en plus d'un coût unique de 110 crédits pour le module RAD** (99 crédits — 10 % de moins — dans un projet géré par RAD). Gitea est un service Git léger et auto-hébergé, ainsi qu'une plateforme d'hébergement de code source (un fork communautaire de Gogs) avec plus de 45 000 étoiles GitHub. Si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement et reprendre plus tard — voir « Mettre en pause gratuitement » ci-dessous.

*Gitea est également disponible sur GKE — consultez le [guide GKE](Gitea_GKE.md) si vous avez besoin d'une orchestration basée sur Kubernetes ; ce guide couvre l'option Cloud Run, moins coûteuse.*

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | **110 crédits** (une fois) | **99 crédits** (une fois, 10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | ~83,61 $ US/mois, facturé à votre propre compte de facturation Google au prix catalogue | ~67 crédits/jour (~6,70 $ US/jour), mesuré à l'heure au prix catalogue plus la marge de RAD |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | $/mois (prix catalogue Google, us-central1) |
|---|---|
| Cloud Run, 1 vCPU / 2 Gio (scaleToZero) | 13,16 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **83,61 $ US** |

### Comparaison {#how-it-compares}

- Le niveau Enterprise de **Gitea Cloud** commence à 9,50 $ US/utilisateur/mois (engagement d'un an requis en ligne ; SAML SSO, journaux d'audit, support prioritaire) — vérifié sur [https://about.gitea.com/pricing](https://about.gitea.com/pricing). Pour une équipe de cinq personnes, cela représente environ 47,50 $ US/mois et augmente avec les effectifs ; le coût d'exécution de RAD dans votre propre projet est un forfait d'environ 83,61 $ US/mois (Cloud Run) quel que soit le nombre d'utilisateurs, sur une instance open source que vous contrôlez entièrement.
- Le véritable compromis ici est entre le plafond et le contrôle, pas le prix : un plan SaaS géré est moins cher à cette échelle, et le coût d'exécution de RAD est ce que coûtent réellement Cloud SQL, le calcul et le réseau au prix catalogue de Google, sans rien de caché dans un prix par siège groupé.
- RAD ne prétend pas être moins cher qu'un VPS nu en termes d'argent — ce n'est généralement pas le cas. L'intérêt de RAD est ce qui est géré pour vous.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Gitea s'exécute dans un **projet géré par RAD**, vous pouvez cesser totalement de payer pour celui-ci sans le détruire. La suppression de ce projet dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — conformément à la suppression douce (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression du module Gitea de manière autonome, cela ne démonte pas Cloud SQL, une machine virtuelle ou la ressource de calcul une par une : l'ensemble du projet s'arrête simplement et rien n'est facturé pendant son attente, car la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions d'utilisation de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. Par conséquent, on ne peut pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de procéder à la suppression, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google de rétablir le projet et de rattacher son compte de facturation, puis vous invite à exécuter un Update sur chaque déploiement pour confirmer que tout est revenu en ordre. Étant donné qu'aucun élément n'a été détruit individuellement, cet Update retrouve les mêmes ressources déjà présentes : il s'agit d'une vérification et non d'une reconstruction, et un Update ne facture jamais à nouveau les frais de module. Les updates sont inclus dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit. Les frais de module de 99 crédits ne sont pas facturés à nouveau.

Ce que cela implique : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement —, et la restauration est assimilée à la création d'un nouveau projet. Par conséquent, votre solde de crédits achetés doit toujours atteindre le seuil minimal du palier (100 crédits pour le palier sandbox, utilisé pour la plupart des études ou des démos, conviennent). Google indique que la plupart des services fonctionnent de nouveau pleinement dans les 36 heures suivant une restauration.

Une lacune concrète : les sauvegardes nocturnes sont écrites dans un bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce de Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Gitea et que vous souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un bucket hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Si Gitea se trouve dans votre propre projet (ou si plus de 30 jours se sont écoulés sur un projet géré par RAD), la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer plus tard lorsque vous en aurez à nouveau besoin.

Un redéploiement coûte à nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $ US) dans votre propre projet, ou **99 crédits** sur un projet géré par RAD.

La suppression ne permet d'économiser de l'argent que si Gitea reste inutilisé suffisamment longtemps pour que le coût de redéploiement soit compensé par son propre coût d'exécution : environ **5 jours ou plus** d'inactivité dans votre propre projet (par rapport à sa facture Google Cloud d'environ 83,61 $ US/mois), ou **environ 4 jours ou plus** d'inactivité dans un projet géré par RAD (par rapport à ses ~67 crédits/jour).

La majeure partie du coût d'exécution de Gitea est due à la base de données et à la VM de fichiers/cache partagés. Ils ne s'arrêtent que si rien d'autre dans le projet ne les utilise, donc la suppression de cette application alors que quelque chose d'autre partage le projet n'économise que la part de calcul de cette application sur le total ci-dessus.

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec celui-ci, alors copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les propres frais de RAD et les estimations de crédits quotidiens ; [documentation de Google sur la suppression/restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration ; [tarification de Gitea Cloud](https://about.gitea.com/pricing) pour les chiffres de Gitea Cloud.

## 1. Vue d'ensemble {#1-overview}

Gitea s'exécute sous la forme d'un conteneur binaire Go unique sur Cloud Run v2. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | 1 vCPU / 2 GiB par défaut, facturation par requête, passage à zéro |
| Base de données | Cloud SQL pour PostgreSQL 15 | Métadonnées de dépôts, utilisateurs, tickets, PR — `GITEA__database__DB_TYPE = "postgres"` |
| Fichiers partagés | Filestore / NFS | Dépôts, objets LFS et pièces jointes sur le volume partagé `/mnt/nfs` (gen2 requis) |
| Stockage d'objets | Cloud Storage | Un bucket `data` provisionné par le socle, ainsi que le bucket de sauvegarde automatisée |
| Secrets | Secret Manager | `SECRET_KEY`, `INTERNAL_TOKEN` et le mot de passe de la base de données gérés automatiquement |
| Image de conteneur | Artifact Registry + Cloud Build | Build personnalisé léger par rapport à l'image officielle `gitea/gitea` |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut, équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est le moteur configuré.** `Gitea_Common` définit `GITEA__database__DB_TYPE = "postgres"` ; ne basculez pas `database_type` sur MySQL.
- **L'image est un build personnalisé quasi standard.** Cloud Build produit `FROM gitea/gitea:<version>` ainsi qu'un petit point d'entrée pour la plateforme. Ce point d'entrée existe parce que Cloud Run n'interpole **pas** les références de variables d'environnement `$(VAR)` — il compose `GITEA__database__{HOST,NAME,USER,SSL_MODE}` à partir des valeurs `DB_*` injectées par le socle au démarrage du conteneur et choisit le mode SSL Postgres adapté à chaque tronçon de connexion.
- **Le nom d'utilisateur et de base de données comportent un préfixe locataire.** Le socle crée le rôle et la base de données sous la forme `gitea<tenant><hex>` et les injecte sous `DB_USER` / `DB_NAME` ; le point d'entrée les mappe dans Gitea. Ne codez jamais `gitea` en dur dans les paramètres de la base de données.
- **TCP par défaut.** `enable_cloudsql_volume = false` — Gitea se connecte à l'IP privée de Cloud SQL en TCP avec `SSL_MODE = require` (le point d'entrée bascule automatiquement sur `disable` sur les chemins de socket Unix ou de boucle de rétroaction du proxy).
- **Toutes les données de dépôt résident sur NFS.** `GITEA__server__APP_DATA_PATH` est défini sur le point de montage NFS (`/mnt/nfs`), de sorte que les dépôts, les fichiers LFS et les pièces jointes survivent aux redémarrages et sont partagés entre les instances.
- **L'assistant d'installation Web du premier lancement est ignoré.** Tous les paramètres proviennent de variables d'environnement.
- **Le premier administrateur est créé avant que le site ne soit public.** Sur un site sans aucun compte, `scripts/first-admin.sh` crée `admin_username` (par défaut `siteadmin`) avec le mot de passe provenant du secret Secret Manager se terminant par `-admin-password`. Il ne modifie jamais un compte existant. Si les comptes ne peuvent pas être lus, le serveur Web ne démarre pas.
- **L'inscription est fermée sur un nouveau site** ; un administrateur ajoute des comptes. Un site existant conserve son paramètre. L'entrée `registration` décide : `auto`, `open` ou `closed`. Avec `container_image_source = "prebuilt"`, le script est absent : la première personne à s'inscrire devient administrateur.
- Un **job `db-init` s'exécute à chaque apply** pour créer de manière idempotente le rôle Gitea PostgreSQL et la base de données.
- **Les sondes de santé ciblent `/api/healthz`** — le point de terminaison de santé non authentifié de Gitea.
- **Facturation par requête, passage à zéro.** `min_instance_count = 0`, `max_instance_count = 1`, `cpu_always_allocated = false`. Ne définissez `cpu_always_allocated = true` que si vous dépendez d'une synchronisation planifiée de miroirs, d'une tâche cron de santé des dépôts ou d'une distribution chronométrée de webhooks.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Gitea {#a-cloud-run--the-gitea-service}

Gitea s'exécute en tant que service Cloud Run v2 qui s'adapte automatiquement en fonction de la charge des requêtes entre le nombre minimal et maximal d'instances. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements sûrs.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Gitea stocke toutes les données relationnelles (utilisateurs, métadonnées des dépôts, tickets, pull requests, état des Actions) dans une instance gérée Cloud SQL for PostgreSQL 15, accessible via l'**IP privée du VPC** (aucun point de terminaison public). Lors du premier déploiement, un job `db-init` crée le rôle applicatif et la base de données préfixés par le tenant.

- **Console :** SQL → sélectionner l'instance pour les connexions, les sauvegardes, les indicateurs (flags), les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Filestore (NFS) et Cloud Storage {#c-filestore-nfs-and-cloud-storage}

Les données des dépôts (dépôts Git bruts, objets LFS et pièces jointes des tickets) sont écrites sous `GITEA__server__APP_DATA_PATH` sur un partage **NFS** monté dans le service, ce qui garantit leur persistance entre les redémarrages et les révisions. Un bucket **Cloud Storage** `data` est également provisionné, et les sauvegardes planifiées atterrissent dans le bucket de sauvegarde du socle. L'environnement d'exécution gen2 est requis pour les montages NFS.

- **Console :** Filestore → Instances (ou Compute Engine → Instances de VM pour le serveur NFS autogéré) ; Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/        # bucket name is in the Outputs
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour le montage NFS, GCS Fuse et CMEK.

### D. Secret Manager {#d-secret-manager}

Trois secrets sont gérés automatiquement : le mot de passe de la base de données (injecté sous le nom `GITEA__database__PASSWD`), le `SECRET_KEY` de Gitea (chiffre les données sensibles stockées telles que les jetons 2FA et OAuth2), et son `INTERNAL_TOKEN` (authentifie les propres appels d'API internes de Gitea). Tous sont générés une seule fois et injectés au moment de l'exécution ; le texte en clair n'apparaît jamais dans la configuration.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~gitea"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### E. Artifact Registry et Cloud Build {#e-artifact-registry--cloud-build}

Le déploiement construit une image personnalisée légère (`FROM gitea/gitea:<application_version>` + le point d'entrée de la plateforme) via Cloud Build et la stocke dans Artifact Registry. L'incrémentation de `application_version` déclenche une reconstruction par rapport à la balise amont correspondante.

- **Console :** Artifact Registry → Dépôts ; Cloud Build → Historique.
- **CLI :**
  ```bash
  gcloud artifacts repositories list --project "$PROJECT" --location "$REGION"
  gcloud builds list --project "$PROJECT" --limit 5
  ```

### F. Réseau et ingress {#f-networking--ingress}

Le service est accessible par son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peuvent être superposés ; les paramètres d'ingress et le contrôle d'egress VPC contrôlent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les journaux des conteneurs sont acheminés vers Cloud Logging ; les métriques Cloud Run et Cloud SQL sont acheminées vers Cloud Monitoring, avec des vérifications de disponibilité et des stratégies d'alerte facultatives.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Gitea {#3-gitea-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job `db-init` (`postgres:15-alpine`) attend l'instance Cloud SQL, puis crée de manière idempotente le rôle d'application préfixé par le tenant (avec `CREATEDB`), crée la base de données Gitea possédée par ce rôle et accorde les privilèges. Le job s'exécute à chaque apply (`execute_on_apply = true`, jusqu'à 3 nouvelles tentatives) et peut être relancé en toute sécurité.
- **Routage de la base de données au moment de l'exécution.** Le point d'entrée de la plateforme journalise une ligne telle que `Gitea DB wired: host=… sslmode=… name=… user=…` à chaque démarrage, puis passe le relais au point d'entrée standard de Gitea (qui écrit toutes les variables d'environnement `GITEA__*` dans `app.ini` et lance le serveur sous s6). Lorsque `DB_HOST` démarre avec `/`, il est traité comme le répertoire de sockets du Cloud SQL Auth Proxy (`SSL_MODE=disable`) ; un hôte de boucle locale (loopback) désigne un sidecar proxy (`disable`) ; toute autre valeur correspond à l'IP privée sur TCP (`SSL_MODE=require`).
- **Installateur ignoré.** `INSTALL_LOCK=true` ; le premier administrateur est créé par le script de démarrage (section 1).
- **Les URL de clonage proviennent de `public_domain` / `public_url`.** Celles-ci alimentent `GITEA__server__DOMAIN` et `GITEA__server__ROOT_URL`. Les valeurs par défaut (`localhost` / dérivées) génèrent des URL de clonage et des redirections incorrectes — définissez-les sur l'hôte `run.app` du service ou sur votre domaine personnalisé.
- **Clonage HTTPS uniquement.** Cloud Run achemine uniquement le port HTTP `container_port` (3000). Le démon SSH fourni avec l'image n'est pas accessible, utilisez donc des remotes HTTPS (avec un jeton d'accès ou un mot de passe Gitea) ; le clonage basé sur SSH `git clone` n'est pas disponible sur cette plateforme.
- **Gitea Actions.** Le serveur CI/CD Actions intégré est fourni avec Gitea, mais l'exécution des jobs nécessite une instance de calcul `act_runner` séparée que ce module ne provisionne pas.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/api/healthz`, qui renvoie un code HTTP 200 sans authentification une fois que Gitea est opérationnel.
- **CLI de vérification :**
  ```bash
  SERVICE_URL=$(gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)')
  curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/healthz"
  ```

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Gitea sont listés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Libellés appliqués à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `gitea` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `Gitea` | Nom convivial affiché dans la console. |
| `application_version` | `1` | Balise d'image `gitea/gitea` amont sur laquelle est basée la build personnalisée ; incrémenter (par exemple `1.24`) pour mettre à niveau. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | `custom` construit l'image wrapper légère (requise) ; `prebuilt` déploie l'image standard, qui **ne fonctionne pas sur Cloud Run** (pas d'interpolation d'environnement `$(VAR)` pour le câblage de la base de données). |
| `cpu_limit` | `1000m` | CPU par instance. |
| `memory_limit` | `2Gi` | Mémoire par instance. |
| `container_port` | `3000` | Port HTTP de Gitea (`GITEA__server__HTTP_PORT`). |
| `min_instance_count` | `0` | Mise à l'échelle à zéro par défaut ; définir `1` pour éliminer les démarrages à froid. |
| `max_instance_count` | `1` | Plafond de coût. |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes. Définir `true` si vous comptez sur la synchronisation miroir planifiée, le cron de santé du dépôt ou la livraison de webhook temporisée. |
| `enable_cloudsql_volume` | `false` | TCP vers l'IP privée de Cloud SQL (SSL requis par le point d'entrée). Définir `true` pour le chemin du proxy d'authentification de socket Unix. |
| `execution_environment` | `gen2` | Requis pour le montage NFS. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image de base dans Artifact Registry pour éviter les limites de débit de Docker Hub. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 5 — Contrôle d'accès et d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Quels réseaux peuvent atteindre le service. |
| `enable_iap` | `false` | Exiger la connexion Google via Identity-Aware Proxy — notez que IAP devant Gitea filtre également les clients HTTP `git`. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 6 — Variables d'environnement, secrets et URL publique {#group-6--environment-variables-secrets--public-url}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Variables d'environnement supplémentaires fusionnées avec les valeurs par défaut du module. Gitea lui-même se configure via des noms `GITEA__<section>__<KEY>` (par exemple `GITEA__mailer__SMTP_ADDR`, `GITEA__service__DISABLE_REGISTRATION`) |
| `registration` | `auto` | Qui peut créer un compte. `auto` : fermé sur un nouveau site, inchangé sur un site existant. `closed` : seul un administrateur ajoute des comptes. `open` : toute personne connaissant l'adresse. |
| `admin_username` | `siteadmin` | Nom du premier administrateur. Utilisé une seule fois, sur un site sans aucun compte. |
| `admin_email` | `admin@example.com` | Adresse du premier administrateur. Utilisée une seule fois ; définissez la vôtre. |
| `public_domain` | `localhost` | Définit `GITEA__server__DOMAIN` — pilote les URL de clonage. Définissez sur votre hôte réel. |
| `public_url` | `""` | Définit `GITEA__server__ROOT_URL` ; vide, dérive `http://<public_domain>/`. Définir sur `https://<host>/` en production. |
| `secret_environment_variables` | `{}` | Correspondance variable d'environnement → nom de secret Secret Manager. |

Tous les autres inputs suivent le comportement standard d'App_CloudRun.

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée base de données/NFS (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmentez pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (l'output `data_key_secrets` la nomme) — `GITEA__security__SECRET_KEY` : les secrets à double facteur, les identifiants des miroirs et des sources de connexion, ainsi que les secrets Actions conservés dans Gitea. Gitea écrit également cette clé dans son fichier de paramètres (`gitea/conf/app.ini` parmi ses données), et ce fichier se trouve dans la sauvegarde, car il contient une clé et des paramètres qui n'existent nulle part ailleurs. **Par conséquent, quiconque peut lire une sauvegarde peut lire ce que la clé protège** : limitez l'accès au bucket de sauvegardes et à chaque copie. Une restauration ne prend pas la clé à partir de ce fichier. Chaque sauvegarde en consigne une empreinte, et une restauration dans un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la valeur là où vous gardez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { GITEA__security__SECRET_KEY = "..." }`. Une clé n'est prise en compte que lors de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_CloudRun, « Clés après une restauration ».

### Groupes 8-11 — CI/CD, SQL personnalisé, Domaine/CDN/WAF, Stockage {#groups-811--cicd-custom-sql-domaincdnwaf-storage}

Comportement standard d'App_CloudRun — voir [App_CloudRun](App_CloudRun.md). Entrées notables pour Gitea :

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | **Maintenir activé** — les dépôts, LFS et les pièces jointes résident sur le partage NFS. |
| `nfs_mount_path` | `/data` | Chemin de montage ; devient également `GITEA__server__APP_DATA_PATH`. |
| `storage_buckets` | un bucket `data` | Bucket GCS provisionné par la fondation. |
| `application_domains` | `[]` | Noms d'hôtes personnalisés pour l'équilibreur de charge externe — maintenir synchronisé avec `public_domain`. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Gitea est configuré pour PostgreSQL — ne pas modifier. |
| `db_name` | `gitea` | Nom de base de la base de données ; le socle (foundation) lui ajoute un préfixe de locataire et l'injecte sous forme de `DB_NAME`. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `gitea` | Utilisateur applicatif de base ; doté d'un préfixe de locataire et injecté sous forme de `DB_USER`. Le mot de passe est injecté sous forme de `GITEA__database__PASSWD`. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` | `false` | Rotation automatisée du mot de passe de la base de données. |

Tous les autres inputs suivent le comportement standard de App_CloudRun.

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré (`postgres:15-alpine`). |
| `cron_jobs` | `[]` | Jobs récurrents déclenchés par Cloud Scheduler. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/healthz`, délai de 30 s, 10 échecs | Sonde de démarrage vers le point de terminaison de santé de Gitea. |
| `liveness_probe` | HTTP `/api/healthz`, délai de 15 s | Sonde de vivacité. |
| `uptime_check_config` | désactivé, chemin `/` | Vérification de disponibilité de Cloud Monitoring — activer pour la production. |
| `alert_policies` | `[]` | Stratégies d'alerte métrique. |

### Groupe 21 — Cache Redis {#group-21--redis-cache}

Les entrées Redis (`enable_redis`, `redis_host`, `redis_port`, `redis_auth`) sont déclarées pour la convention de la plateforme mais **ne sont pas transmises** par ce module — Gitea n'utilise pas Redis ici ; les définir n'a aucun effet.

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC. |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Renvoyées en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région où s'exécute le service. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du balanceur de charge HTTPS externe (si activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données / utilisateur de l'application préfixé par le tenant. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (sensible) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | État de la surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | État de la journalisation d'audit et CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin_username, siteadmin par défaut). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_15` | Critique | Le module connecte `GITEA__database__DB_TYPE=postgres` ; un autre moteur empêche le démarrage. |
| `db_name` / `db_user` | Never | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_nfs` | `true` | Critique | Sans le partage NFS, les dépôts / LFS / pièces jointes résident sur un disque éphémère et disparaissent au redémarrage ou en cas de mise à l'échelle à zéro. |
| `container_image_source` | `custom` | Critique | L'image de base n'a pas de point d'entrée de plateforme ; Gitea essaie d'appeler un hôte nommé littéralement `$(DB_HOST)` et ne démarre jamais. |
| `container_port` | `3000` | Critique | Faire correspondre incorrectement le port HTTP de Gitea fait échouer toutes les sondes. |
| Paramètres de base de données via env | ne jamais coder en dur `gitea` | Critique | Les véritables `DB_USER`/`DB_NAME` sont préfixés par le tenant ; coder en dur provoque l'échec avec `password authentication failed`. |
| `registration` | `closed` sur une forge privée | Élevé | Un site provenant d'une version de module plus ancienne maintient l'inscription ouverte tant que vous ne définissez pas ceci. Vérifiez d'abord sa liste d'utilisateurs : la première personne inscrite est administrateur. |
| `public_domain` / `public_url` | hôte réel | Élevé | Les valeurs par défaut (`localhost`) génèrent des URL de clone et des redirections incorrectes dans l'interface utilisateur. |
| `execution_environment` | `gen2` | Élevé | Les montages NFS nécessitent gen2. |
| `enable_cloudsql_volume` | `false` (TCP) | Élevé | En cas de basculement vers le mode socket, le point d'entrée s'adapte — mais les surcharges manuelles non concordantes de `GITEA__database__HOST` cassent la sélection du mode SSL. |
| `cpu_always_allocated` | `false`, ou `true` pour les miroirs/cron | Moyen | La facturation basée sur les requêtes bride le travail en arrière-plan ; la synchronisation planifiée des miroirs et les webhooks minutés se figent en cas d'inactivité. |
| `min_instance_count` | `0` (ou `1` pour les équipes) | Moyen | La mise à l'échelle à zéro ajoute un démarrage à froid à la première opération `git` après une inactivité. |
| `uptime_check_config` | activer pour la production | Moyen | Désactivé par défaut ; aucun signal de disponibilité externe. |
| `backup_retention_days` | `7` (augmenter pour la prod) | Moyen | Trop court pour la conservation exigée par la conformité. |

---

Pour le comportement du socle référencé tout au long de ce document — identité du service, mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à Gitea partagée avec la variante GKE est décrite dans **[Gitea_Common](Gitea_Common.md)**.

<!-- related-guides -->

## Guides connexes {#related-guides}

- [Lab pratique : Gitea sur Cloud Run](../labs/Gitea_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Gitea sur GKE Autopilot](Gitea_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Gitea Common — Configuration d'application partagée](Gitea_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé avec [Woodpecker CI sur GKE Autopilot](Woodpecker_GKE.md), [Hoppscotch sur Google Cloud Run](Hoppscotch_CloudRun.md), [GlitchTip sur Google Cloud Run](GlitchTip_CloudRun.md) dans la solution **Contrôle de code source et CI/CD**.
