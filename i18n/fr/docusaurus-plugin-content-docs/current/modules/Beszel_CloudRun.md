---
title: "Beszel on Google Cloud Run"
description: "Configuration reference for deploying Beszel on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Beszel_CloudRun.md @ 3ab7d334 sha256:4078300cc355 -->

# Beszel on Google Cloud Run {#beszel-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Beszel_CloudRun.png" alt="Beszel on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Beszel est une plateforme de surveillance de serveurs open source et légère — métriques de ressources historiques, statistiques de conteneurs Docker et alertes configurables, construite sur PocketBase (Go et une base de données SQLite intégrée). Ce module déploie le hub Beszel sur **Cloud Run v2** en s'appuyant sur le socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Beszel, ainsi que sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité du service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Beszel sur RAD et comment cela se compare {#what-beszel-costs-on-rad-and-how-that-compares}

**Le module Cloud Run de Beszel sur RAD coûte environ 33 US$ par mois dans votre propre projet Google Cloud, sans frais de licence supplémentaires** — Beszel est open source. Dans un projet géré par RAD pour vous, le même déploiement est facturé à **23 crédits par jour** (environ 690 par mois, soit environ 69 US$ au prix de la recharge). Ou consultez le [guide GKE](Beszel_GKE.md) pour une capacité toujours active sur les pods. Si vous n'avez besoin de Beszel qu'occasionnellement — pour des études, une démo, un projet de courte durée — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que ce chiffre mensuel ne représente que quelques dollars. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Beszel est open source, il n'y a donc pas de frais de licence. Vous payez pour trois choses :

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4 US$ au prix de la recharge) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites, puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés au temps de build à la minute | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **33 US$ par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **23 crédits par jour**, environ 690 par mois (environ 69 US$ au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 US$ pour une recharge unique, et moins pour un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 1 GiB (chaud) | 13,14 US$ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 US$ |
| Cloud NAT et réseau | 5 US$ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 US$ |
| **Total** | **environ 33 US$** |

Le prix de Cloud SQL et des pods Cloud Run/GKE est le même en africa-south1 (Johannesburg) ; la petite VM coûte environ 10 % de plus là-bas.

- **Ce module est maintenu chaud par défaut** (`min_instance_count ≥ 1`), de sorte que le chiffre Cloud Run ci-dessus suppose déjà qu'il ne se met jamais à l'échelle zéro.

### Comment cela se compare, pour la surveillance d'une petite flotte de serveurs {#how-it-compares-for-monitoring-a-small-server-fleet}

Beszel n'est livré que sous forme de binaire/image Docker auto-hébergé — le projet ne vend pas de version hébergée, donc la comparaison honnête est un serveur nu :

- Un Hetzner CPX22 ou un droplet DigitalOcean (2 vCPU/4 Go, environ 24 US$/mois) ou un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go, environ 49 US$/mois) ferait fonctionner Beszel confortablement — en fait surdimensionné, puisque l'empreinte de Beszel ici n'est que de 1 vCPU/1 GiB, donc une classe d'instance plus petite et moins chère ferait tout aussi bien l'affaire.
- La différence est ce qui est géré pour vous : sur un VPS nu, vous possédez le système d'exploitation, les correctifs de sécurité et votre propre discipline de sauvegarde. Le module de RAD vous offre le calcul, Secret Manager et Cloud Monitoring déjà câblés, pour les frais de module plus l'utilisation de Google Cloud ci-dessus.

### Pausez-la gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Beszel s'exécute dans **un projet géré par RAD pour vous**, supprimer le projet entier — plutôt que de supprimer
seulement ce module — dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google
le conserve, récupérable, pendant 30 jours, et comme la facturation est déjà dissociée, aucun frais n'est facturé pendant
cette période d'attente. Contrairement à la suppression d'un seul module, cela ne détruit pas Cloud SQL, les machines virtuelles ou la ressource de calcul
un par un : tout le projet s'arrête simplement.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions d'utilisation de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application, et d'avoir stocké celles-ci en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet peut demander à Google d'annuler la suppression
  du projet et de rattacher son compte de facturation, puis d'exécuter **Update** sur chaque déploiement pour confirmer
  que tout est bien revenu. Étant donné qu'aucun élément n'a été individuellement détruit, cet Update constate que les mêmes ressources
  sont déjà présentes, et un Update ne facture plus jamais les frais de module. Les Updates sont inclus dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), le restaurer
  vous-même dans les 30 jours — après quoi Google le supprime définitivement — et franchir de nouveau le seuil d'admission du palier
  (100 crédits pour le palier bac à sable utilisé pour la plupart des cas d'étude et de démonstration). Google indique que la plupart des services refonctionnent pleinement dans les 36 heures suivant une restauration.
- **Une lacune notable : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du
  projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression douce de Cloud Storage, telle que le
  module la configure), ne comptez donc pas dessus une fois le projet supprimé — même si le projet
  lui-même reste récupérable pendant 30 jours. Copiez une sauvegarde en dehors du projet (sur Google Drive ou dans un bucket externe au
  projet) avant de procéder à la suppression s'il s'y trouve des éléments importants à conserver ; pour une installation par défaut
  ne contenant rien d'irremplaçable, cela n'a pas d'importance.

Source : [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects).

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que la fenêtre de restauration de 30 jours ci-dessus est passée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) : 40 crédits (4,00 US$) au prix de la recharge. La suppression ne permet d'économiser de l'argent que si Beszel reste inutilisé pendant environ **3 jours ou plus** — dans votre propre projet, cela représente environ 1,09 US$ par jour, et dans un projet géré par RAD, c'est 23 crédits par jour.
- La majeure partie du coût d'exécution ici est généralement la base de données et/ou la VM ou le cluster de fichiers/cache partagé. Ils ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, donc la suppression de Beszel pendant qu'une autre application partage le projet n'économise que la partie calcul de Beszel.
- **Conserver les données en premier.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec celui-ci, alors copiez la dernière sauvegarde avant de la supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant reçoit l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de pause/restauration et la mise en garde sur le bucket de sauvegarde ; les prix changent, vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Beszel s'exécute en tant que conteneur Go unique sur Cloud Run v2, servant son interface web et son API REST sur le port 8090. Il conserve l'ensemble de son état dans une base de données SQLite intégrée sous `/beszel_data`, qui est montée à partir du volume NFS partagé (Filestore). Le déploiement relie un ensemble délibérément restreint de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Conteneur Go unique, 1 vCPU / 1 Go par défaut, port 8090 |
| Base de données | **Aucune** | Beszel intègre sa propre base de données PocketBase/SQLite — aucun Cloud SQL n'est provisionné |
| Stockage de fichiers | Cloud Filestore (NFS) | Monté sur `/beszel_data` pour toute la persistance ; le volume de données GCS est désactivé pendant que NFS possède ce chemin |
| Cache & file d'attente | **Aucun** | Beszel n'utilise pas Redis ; `enable_redis` est désactivé de force |
| Secrets | Secret Manager | Mot de passe généré du premier administrateur |
| Ingress | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut (`ingress_settings = "all"`) ; LB HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de base de données, pas de Redis.** Beszel est autonome — `database_type = "NONE"`, `enable_cloudsql_volume = false` et `enable_redis = false`. Tout l'état réside dans la base de données SQLite intégrée sous `/beszel_data`.
- **La persistance repose sur NFS, pas sur GCS FUSE.** `enable_nfs = true` monte le partage NFS sur `/beszel_data`, de sorte que la base de données SQLite et les métriques historiques survivent aux remplacements de révision et aux événements de mise à l'échelle. GCS FUSE ne peut pas héberger les bases de données SQLite en mode WAL de Beszel (il lui manque le verrouillage nécessaire à SQLite), de sorte que le volume de données GCS est désactivé chaque fois que NFS est monté sur `/beszel_data`. Conservez `enable_nfs = true`.
- **Une seule instance par choix délibéré.** `min_instance_count = max_instance_count = 1`. Beszel est une application à écriture unique (un seul fichier SQLite) ; exécuter plus d'une instance sur la même base de données risque de provoquer des conflits de verrouillage et de la corruption. N'augmentez **pas** `max_instance_count`.
- **`min_instance_count = 1` (pas de mise à l'échelle à zéro).** Le hub est maintenu chaud afin que la base de données SQLite reste ouverte et que les agents puissent rendre compte en continu ; il s'agit d'un backend de surveillance, pas d'une application à requêtes/réponses par rafales.
- **Port 8090.** Le hub de Beszel écoute sur le port 8090 ; le port du conteneur et les sondes sont configurés en conséquence.
- **Ingress public par défaut.** `ingress_settings = "all"` expose l'URL `run.app` afin que les agents distants et les navigateurs puissent joindre le hub. L'activation de IAP bloquera les rapports des agents provenant de machines qui ne peuvent pas présenter une identité Google.
- **Chemin de santé `/api/health`.** Les sondes de démarrage et de vivacité (liveness) interrogent l'endpoint de santé public et non authentifié du hub (200 lorsque prêt).
- **L'administrateur existe avant que le site ne soit accessible.** Un nouveau site démarre avec un administrateur dont l'e-mail de connexion est `admin_email` (par défaut `admin@example.com`) et un mot de passe généré dans Secret Manager (sortie `admin_password_secret`), afin qu'aucun visiteur ne puisse se l'approprier. Un site configuré antérieurement conserve ses comptes et mots de passe ; pour celui-ci, ce secret n'est pas utilisé.
- **Un seul conteneur utilise les données à la fois.** L'application conserve ses données dans un fichier que deux conteneurs ne doivent pas utiliser ensemble. Un petit conteneur supplémentaire (`rad-one-owner`) s'en charge. Lors d'une mise à jour, le nouveau conteneur attend que l'ancien se soit arrêté, de sorte que le site est inaccessible pendant un court instant (environ 20 à 45 secondes dans les applications mesurées). Au plus un conteneur s'exécute, également avec une valeur `max_instance_count` plus élevée. Si une mise à jour échoue, l'ancienne version continue de s'exécuter ou récupère les données. La **première** mise à jour d'un site antérieur à cette modification est plus longue : environ 7 minutes, le site étant inaccessible pendant environ 2 minutes, en deux étapes. Ne définissez pas manuellement la mise à l'échelle à plus d'un conteneur, ne divisez pas les visiteurs entre deux versions et ne revenez pas à une version dépourvue du conteneur supplémentaire. Avec `min_instance_count = 0`, le site peut mettre jusqu'à environ 4 minutes à répondre après une sortie de veille, environ 1 fois sur 3 ; consultez le guide App_CloudRun.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont
rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Beszel {#a-cloud-run--the-beszel-service}

Beszel s'exécute en tant que service Cloud Run v2. Chaque déploiement crée une
révision immuable ; comme l'application est à un seul rédacteur, le service est
épinglé à une seule instance plutôt que de s'auto-adapter.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et
  les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION" \
    --filter="metadata.name~beszel"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. NFS — le volume `/beszel_data` {#b-nfs--the-beszel_data-volume}

Le volume NFS partagé (Cloud Filestore ou le serveur NFS Services_GCP) contient
l'intégralité de l'état de Beszel (la base de données SQLite, la configuration et
les métriques historiques). Il est monté à `/beszel_data` (nécessite l'environnement
d'exécution `gen2`, qui est la valeur par défaut). Un bucket Cloud Storage est
toujours créé pour le déploiement, mais il n'est pas monté à `/beszel_data` tant que
NFS possède ce chemin — GCS FUSE ne peut pas fournir le verrouillage dont le mode
WAL de SQLite a besoin.

- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" \
    --format="yaml(spec.template.spec.volumes)"
  ```

> **Attention :** Ce volume **est** la base de données. Ne le videz pas — cela
> effacerait tout l'historique de surveillance et le compte administrateur. Voir
> [App_CloudRun](App_CloudRun.md) pour les options NFS.

### C. Secret Manager {#c-secret-manager}

Le mot de passe généré du premier administrateur est stocké sous la forme de
`secret-<prefix>-<app>-admin-password` ; la sortie `admin_password_secret` indique le nom du
secret. Il est lu uniquement tant que le site ne compte aucun utilisateur : un mot de passe modifié ultérieurement dans Beszel n'est pas réécrit, et modifier le secret ne modifie pas Beszel. Il n'y a pas de clé de chiffrement, de secret JWT ou de mot de passe de base de données à gérer (la base de données est SQLite intégrée).

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~beszel"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour savoir comment les variables d'environnement secrètes sont injectées si vous en ajoutez via `secret_environment_variables`.

### D. Réseau et ingress {#d-networking--ingress}

Le service est accessible à son URL `run.app` par défaut (`ingress_settings = "all"`),
ce qui permet aux agents distants de POSTer leurs métriques au hub. Un
équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et
Cloud Armor peut être superposé.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

Les journaux des conteneurs sont envoyés à Cloud Logging ; les métriques Cloud Run
sont envoyées à Cloud Monitoring, avec des vérifications de disponibilité et des
stratégies d'alerte optionnelles. (Notez que Beszel lui-même est un produit de
surveillance — la surveillance GCP ici observe le *hub*, pas les machines que
Beszel surveille.)

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Beszel {#3-beszel-application-behaviour}

- **Pas de job d'initialisation ; le schéma est géré de manière autonome.** Beszel crée et migre sa base de données embarquée PocketBase/SQLite automatiquement au premier démarrage (et à chaque mise à niveau de version). Il n'y a pas de job `db-init` car il n'y a pas de base de données externe.
- **L'état réside sur le volume NFS.** Tout ce qui se trouve sous `/beszel_data` — la base de données SQLite, la configuration et les métriques historiques — est persistant sur le partage NFS. Les révisions et les redémarrages réutilisent le même partage, de sorte que l'historique est conservé.
- **Première connexion.** Ouvrez l'URL du service, connectez-vous avec `admin_email` et le mot de passe du secret nommé par la sortie `admin_password_secret`, puis modifiez le mot de passe. Si le conteneur ne peut pas déterminer si le site dispose d'un administrateur, il s'arrête et est redémarré au lieu d'ouvrir le site. Après vous être connecté, ajoutez les systèmes que vous souhaitez surveiller et installez l'agent Beszel sur chacun d'eux (le hub affiche la commande d'installation de l'agent et la clé publique).
- **Écrivain unique — ne pas faire de mise à l'échelle horizontale.** Avec un seul fichier SQLite sur un montage partagé, une seule instance peut écrire. `min = max = 1` est imposé par conception ; une vérification au moment du plan rejette également `min_instance_count > max_instance_count`.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/api/health`, qui renvoie `200` une fois que le hub est prêt. Inspectez la révision en cours d'exécution et ses variables d'environnement/montages :
  ```bash
  gcloud run services describe <service-name> \
    --region "$REGION" --project "$PROJECT" \
    --format='value(status.url)'
  ```
- **Maintenu au chaud.** `min_instance_count = 1` évite les démarrages à froid afin que les agents signalent en continu et que la base de données SQLite reste ouverte.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Beszel sont listés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `beszel` | Nom de base des ressources. Ne le modifiez pas après le premier apply. |
| `application_version` | `latest` | Tag de l'image Beszel. `latest` résout l'image de base vers la version épinglée `0.21.2` ; définissez un tag explicite (par exemple `0.21.2`) pour contrôler les mises à niveau. |
| `admin_email` | `admin@example.com` | Adresse e-mail de connexion du premier administrateur. Utilisé uniquement tant que le site ne compte encore aucun utilisateur. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par instance ; Beszel est léger, 1 vCPU est amplement suffisant. |
| `memory_limit` | `1Gi` | Mémoire par instance ; 512 Mi-1 Gi est typique (le plancher gen2 est 512 Mi). |
| `min_instance_count` | `1` | Maintenu à 1 — un seul rédacteur SQLite, pas de mise à l'échelle zéro. |
| `max_instance_count` | `1` | **Ne pas augmenter.** Plus d'une instance corrompt la base de données SQLite partagée. |
| `container_port` | `8090` | Le hub de Beszel écoute sur le port 8090. |
| `execution_environment` | `gen2` | Requis pour le montage NFS `/beszel_data`. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Beszel dans Artifact Registry. |

### Groupe 5 — Contrôle d'accès et d'entrée {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | `all` permet aux agents distants d'atteindre le hub. `internal` bloque le signalement des agents hors VPC. |
| `enable_iap` | `false` | Exiger la connexion Google. **Bloque les agents qui ne peuvent pas présenter une identité Google.** |

### Groupe — Stockage et système de fichiers {#group--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Garder activé : NFS contient `/beszel_data` (la base de données SQLite). GCS FUSE ne peut pas l'héberger. |
| `gcs_volumes` | `[]` | Montages GCS Fuse supplémentaires (nécessite gen2). Ne pas en monter un à `/beszel_data`. |
| `create_cloud_storage` | `true` | Provisionner le(s) bucket(s) de stockage déclaré(s). |

### Groupe — Backend de base de données {#group--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Beszel n'a pas de base de données externe — laisser comme `NONE`. |
| `enable_cloudsql_volume` | `false` | Pas de proxy d'authentification Cloud SQL ; Beszel utilise SQLite intégré. |

### Groupe — Cache et file d'attente Redis {#group--redis-cache--queue}

Beszel n'utilise pas Redis. `enable_redis` n'est pas exposé comme une variable sur ce
module — le `main.tf` du wrapper code en dur `enable_redis = false` dans son appel à
`App_CloudRun` (dont la valeur par défaut est `true`), il n'y a donc rien à
configurer ici.

### Groupe — Observabilité et santé {#group--observability--health}

| Variable | Par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/health` 15s delay | Sonde de démarrage (startup) ; fenêtre de 55 essais pour la création du schéma au premier démarrage. |
| `liveness_probe` | HTTP `/api/health` 30s delay | Sonde de vivacité. |
| `uptime_check_config` | `{ enabled=false, path="/api/health" }` | Test de disponibilité Cloud Monitoring facultatif ciblant le hub. |

Tous les autres paramètres suivent le comportement standard de [App_CloudRun](App_CloudRun.md).

---

## 5. Sorties {#5-outputs}

Renvoyés lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `beszel_url` | URL du service pour l'UI/API du hub Beszel. |
| `service_location` | Région où s'exécute le service. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du répartiteurs de charge HTTPS externe (lorsqu'il est activé). |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des éventuels jobs d'installation (aucun par défaut). |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (`admin_email`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et statut CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — IAP sans identités autorisées, runtime `gen1` avec montages GCS, `backup_retention_days` hors plage, `min_instance_count > max_instance_count`. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| Partage NFS sur `/beszel_data` | Ne jamais effacer ; conserver `enable_nfs = true` | Critique | Le partage **est** la base de données SQLite — l'effacer supprime tout l'historique de surveillance et le compte administrateur. |
| `max_instance_count` | `1` | Critique | Exécuter plus d'une instance sur la base de données SQLite partagée provoque des conflits de verrouillage et la corruption de la base de données. |
| `enable_cloudsql_volume` / `database_type` | `false` / `NONE` | Élevé | Beszel n'a pas de base de données externe ; activer Cloud SQL provisionne une instance inutilisée et configure mal le démarrage. |
| `execution_environment` | `gen2` | Élevé | `gen1` ne peut pas monter le volume NFS `/beszel_data`, l'état n'est donc pas persisté. |
| `ingress_settings` | `all` | Élevé | `internal` empêche les agents situés hors du VPC de communiquer avec le hub. |
| `enable_iap` | uniquement pour l'UI, jamais avec des agents hors de Google | Élevé | IAP bloque toutes les requêtes non authentifiées, y compris la remontée des métriques par les agents. |
| `min_instance_count` | `1` | Moyen | La mise à l'échelle à zéro (`0`) supprime l'écrivain SQLite chaud et interrompt la communication continue des agents ; également bloqué par la limite min/max lorsqu'elle est définie au-dessus de `max`. |
| `container_port` | `8090` | Moyen | Le hub n'écoute que sur le port 8090 ; le modifier sans l'accorder dans l'image perturbe les sondes et l'ingress. |
| `application_version` | épingler explicitement | Moyen | `latest` résout l'image de base vers le tag épinglé `0.21.2` ; épinglez un vrai tag pour contrôler les mises à niveau et éviter les migrations de schéma imprévues. |
| Premier administrateur | Se connecter avec `admin_email` et modifier le mot de passe généré | Moyen | Le mot de passe reste lisible dans Secret Manager pour toute personne ayant accès aux secrets du projet tant qu'il n'est pas modifié dans l'UI. |

---

Pour en savoir plus sur le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, ingress et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à Beszel partagée avec la variante GKE est décrite dans **[Beszel_Common](Beszel_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Beszel sur Cloud Run](../labs/Beszel_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Beszel sur GKE Autopilot](Beszel_GKE.md) — la même application sur Kubernetes, pour quand vous avez besoin de l'autre cible de déploiement.
- [Beszel Common — Configuration d'application partagée](Beszel_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Uptime Kuma sur Google Cloud Run](UptimeKuma_CloudRun.md), [Gatus sur Google Cloud Run](Gatus_CloudRun.md), [Healthchecks sur Google Cloud Run](Healthchecks_CloudRun.md), [Netdata sur Google Cloud Run](Netdata_CloudRun.md) dans la solution **Monitoring & NOC**.
