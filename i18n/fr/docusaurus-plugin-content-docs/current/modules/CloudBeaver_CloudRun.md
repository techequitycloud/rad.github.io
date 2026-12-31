---
title: "CloudBeaver sur Google Cloud Run"
description: "Référence de configuration pour déployer CloudBeaver sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/CloudBeaver_CloudRun.md @ 3ab7d334 sha256:e6b11b57ef07 -->

# CloudBeaver sur Google Cloud Run {#cloudbeaver-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/CloudBeaver_CloudRun.png" alt="CloudBeaver sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

CloudBeaver est un gestionnaire de bases de données web accessible depuis un navigateur, issu du projet DBeaver. Il s'agit d'une console d'administration unique pour se connecter et exécuter des requêtes sur PostgreSQL, MySQL, SQL Server, Oracle, SQLite et bien d'autres moteurs. Ce module déploie CloudBeaver sur **Cloud Run v2** par-dessus le module socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par CloudBeaver et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour ce qui est des mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte CloudBeaver sur RAD, et comment cela se compare {#what-cloudbeaver-costs-on-rad-and-how-that-compares}

**Le module Cloud Run de CloudBeaver sur RAD coûte environ 19,14 $ US par mois dans un projet Google Cloud que vous possédez, plus des frais de module uniques de 40 crédits (4 $ US).** CloudBeaver est un gestionnaire de bases de données basé sur navigateur pour PostgreSQL, MySQL, SQL Server, Oracle, SQLite et plus encore. GKE Autopilot convient aux CloudBeaver qui doivent rester actifs, s'adapter à plusieurs pods ou fonctionner aux côtés d'autres charges de travail Kubernetes ; pour le coût le plus bas, ce module Cloud Run est généralement le bon choix — consultez le [guide GKE](CloudBeaver_GKE.md) si vous avez besoin de l'autre.

Si CloudBeaver n'est nécessaire qu'occasionnellement — une démo, un essai, une charge de travail saisonnière ou d'étude — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que les 19,14 $ US deviennent quelques dollars par mois à la place. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4 $ US au prix de la recharge) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés pour le temps de build à la minute | Idem |
| Coût de fonctionnement Google Cloud | Facturé par Google à votre propre compte de facturation, environ **19,14 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **17 crédits par jour**, environ 510 par mois (environ 51 $ US au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant des frais : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge ponctuelle, moins sur un plan. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de deuxième base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 1 Gio (chaud) | 13,14 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **environ 19,14 $ US** |

### Comment cela se compare {#how-it-compares}

- Si vous l'exécutez vous-même, un petit VPS exécutant le propre conteneur de CloudBeaver coûte moins cher en espèces : une machine Hetzner CPX22 ou DigitalOcean 2 vCPU/4 Go coûte environ 24 $ par mois, ou une GCP `e2-standard-2` environ 49 $ par mois — plus votre propre temps pour les sauvegardes, les correctifs de sécurité et les mises à niveau, que Cloud SQL géré, Secret Manager et la surveillance de RAD couvrent pour vous.
- RAD ne prétend jamais être moins cher que l'infrastructure nue en termes monétaires — ce n'est généralement pas le cas. La différence est ce que RAD gère pour vous : les correctifs, les sauvegardes, les secrets et la surveillance, plus la possibilité de mettre CloudBeaver en pause gratuitement plutôt que de payer pour une capacité inactive (voir ci-dessous).

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si CloudBeaver s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'ensemble du projet et le restaurer dans les 30 jours pour un coût quasi nul.** Cette méthode convient bien mieux à CloudBeaver dont vous n'avez besoin que de temps en temps qu'à une exécution en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de procéder à la suppression, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application, et d'avoir stocké celles-ci en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est facturé pendant cette période d'attente. Contrairement à la suppression d'un seul module, cette opération ne supprime pas les ressources Cloud Run une par une : l'ensemble du projet et tout ce qu'il contient s'arrête tout simplement.
- **La restauration est une vérification, pas un recompilation.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattaché son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est bien revenu. Étant donné qu'aucun élément n'a été individuellement détruit, cet Update retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'une recompilation, et un Update ne refacture jamais les frais de module. Les updates sont inclus dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 51 $ par mois nécessaires pour le maintenir en marche.** Déployez CloudBeaver, utilisez-le, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, puis supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et les heures où il a réellement été actif.
- **Ce dont vous avez besoin.** Vous devez être propriétaire du projet (et non d'un projet "apportez votre propre projet" pour lequel RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est soumise aux mêmes conditions que la création d'un nouveau projet : le solde de vos crédits achetés doit toujours atteindre le plancher du palier (100 crédits pour le palier sandbox que la plupart des études et des démos utilisent conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : le bucket de sauvegarde ne survit pas.** Les sauvegardes nocturnes sont écrites dans un bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logicielle Cloud Storage, telle que le module la configure), ne comptez donc pas sur lui une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé CloudBeaver et que vous souhaitez conserver ce travail, copiez une sauvegarde en dehors (sur Google Drive ou dans un bucket hors du projet) avant de procéder à la suppression. Pour une installation par défaut qui ne contient rien d'irremplaçable, cela n'a aucune importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Cloud Run conserve une instance chaude, il ne s'adapte donc pas entièrement à zéro par lui-même. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la fenêtre de 30 jours passée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) : 40 crédits (4,00 $ US) dans votre propre projet. La suppression ne permet d'économiser de l'argent que si CloudBeaver restait inutilisé pendant environ 8 jours ou plus dans votre propre projet (0,64 $ US par jour), ou environ 3 jours ou plus dans un projet géré par RAD (17 crédits par jour).
- **Conservez d'abord vos données.** Les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du déploiement et sont supprimées avec celui-ci, donc copiez la dernière sauvegarde avant de la supprimer si vous souhaitez la conserver.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous saisissez à nouveau les paramètres lorsque vous déployez.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant reçoit l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés retournent au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais propres à RAD et estimations de crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'il dit sur les objets Cloud Storage sans suppression logicielle. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

CloudBeaver s'exécute sous la forme d'un conteneur JVM unique sur Cloud Run v2. Étant donné que CloudBeaver conserve
tout son état dans un espace de travail persistant et ne provisionne aucune base de données applicative,
le déploiement associe un ensemble délibérément restreint de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Service JVM unique, 1 vCPU / 1 GiB par défaut, port 8978 |
| Espace de travail persistant | Cloud Storage (GCS FUSE) | Un bucket dédié monté sur `/opt/cloudbeaver/workspace` contient tout l'état de CloudBeaver |
| Base de données | **Aucune provisionnée** | `database_type = "NONE"` — CloudBeaver stocke son propre état ; il *se connecte* aux bases de données que vous configurez dans l'interface utilisateur |
| Cache & file d'attente | **Aucun** | CloudBeaver n'utilise pas Redis ; `enable_redis` est désactivé de force |
| Secrets | Secret Manager | Mot de passe généré du premier administrateur, `cbadmin` |
| Ingress | URL Cloud Run / Cloud Load Balancing | **`all` par défaut** (internet public) ; définissez `ingress_settings = "internal"` pour restreindre au VPC, ou placez-le derrière un LB HTTPS externe |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Aucune base de données applicative n'est provisionnée.** `database_type = "NONE"`. CloudBeaver
  conserve ses métadonnées dans un magasin H2 intégré au sein du volume de l'espace de travail. Les
  bases de données qu'il *gère* sont ajoutées par un opérateur dans l'interface utilisateur après le déploiement.
- **Tout l'état réside dans un espace de travail basé sur GCS.** Le bucket `storage` est monté via
  GCS FUSE sur `/opt/cloudbeaver/workspace`. Si vous perdez ou remplacez ce bucket, vous perdez
  toutes les connexions, tous les utilisateurs et tous les paramètres enregistrés.
- **Instance unique par conception.** `min_instance_count = 1` (évite les démarrages à froid lents de la JVM)
  et `max_instance_count = 1` (l'espace de travail est un magasin à écriture unique). Ne
  **pas** augmenter `max_instance_count` — des écritures concurrentes corrompent la base de données H2 intégrée.
- **L'ingress est réglé sur `all` par défaut.** Le service est accessible depuis l'internet public
  dès sa mise en service — un point important à prendre en compte pour une console d'administration de base de données. Pour restreindre
  l'accès au sein du VPC, définissez `ingress_settings = "internal"`, ou placez-le derrière un
  équilibreur de charge HTTPS externe (et IAP) pour un accès public contrôlé.
- **L'administrateur existe avant que le site ne soit accessible.** Un nouveau site démarre avec
  l'administrateur `cbadmin` et un mot de passe généré dans Secret Manager (sortie
  `admin_password_secret`), afin qu'aucun visiteur ne puisse se l'approprier. Un site configuré
  au préalable conserve ses comptes et mots de passe ; pour celui-ci, ce secret n'est pas utilisé.
- **`application_version = "latest"` désigne la version testée `26.3.1`.** L'image est construite à partir de
  `dbeaver/cloudbeaver:<version>` via un build ARG `CLOUDBEAVER_VERSION` spécifique à l'application ;
  pour passer à une version plus récente, définissez son tag exact.

---

**Un seul conteneur utilise les données à la fois.** Lors d'une mise à jour, Cloud Run démarre la nouvelle version alors que
l'ancienne s'exécute encore, et toutes deux écriraient dans les mêmes fichiers du bucket. Les enregistrements
écrits pendant cette période ont été perdus lors d'un test. Un petit conteneur supplémentaire (`rad-one-owner`) évite
cela : le nouveau conteneur attend que l'ancien se soit arrêté, de sorte que le site n'est pas accessible pendant une courte
période lors d'une mise à jour (environ 30 à 90 secondes mesurées). Au plus un conteneur s'exécute, également avec un
`max_instance_count` plus élevé. La **première** mise à jour d'un site antérieur à cette modification est plus longue
(environ 3 minutes mesurées). Ne définissez pas manuellement le scaling à plus d'un conteneur et ne divisez pas
les visiteurs entre deux versions ; consultez le guide App_CloudRun.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de
services et de ressources sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service CloudBeaver {#a-cloud-run--the-cloudbeaver-service}

CloudBeaver s'exécute comme un service Cloud Run v2 écoutant sur le port **8978**.
Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre
les révisions pour des déploiements sûrs. Comme l'espace de travail est à écrivain
unique, maintenez le service à une seule instance.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic,
  les logs et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  # Confirm the container port and image:
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION" \
    --format='value(spec.template.spec.containers[0].ports[0].containerPort, spec.template.spec.containers[0].image)'
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence,
l'environnement d'exécution et la répartition du trafic.

### B. Cloud Storage — le volume de l'espace de travail {#b-cloud-storage--the-workspace-volume}

L'état entier de CloudBeaver — sa base de données de métadonnées H2 embarquée, les
connexions enregistrées, les utilisateurs et la configuration — persiste sous
`/opt/cloudbeaver/workspace`, qui est un montage **GCS FUSE** d'un bucket Cloud Storage
dédié (le bucket `storage` déclaré par CloudBeaver_Common). Ce bucket
est le cœur durable du déploiement.

- **Console :** Cloud Storage → Buckets → le bucket CloudBeaver `storage`.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<workspace-bucket>/          # bucket name is in the Outputs
  gcloud storage ls -r gs://<workspace-bucket>/       # inspect workspace contents
  ```

Voir [App_CloudRun](App_CloudRun.md) pour GCS FUSE (nécessite l'environnement
d'exécution gen2) et les options CMEK.

### C. Connectivité de la base de données (pas d'instance gérée) {#c-database-connectivity-no-managed-instance}

Ce module ne provisionne **aucune instance Cloud SQL** — `gcloud sql instances list` n'en
affichera aucune créée par CloudBeaver. Au lieu de cela, CloudBeaver se connecte
aux bases de données que vous enregistrez dans son interface utilisateur. Pour
atteindre le Cloud SQL partagé du déploiement (ou toute base de données privée),
le service doit avoir une sortie VPC configurée (gérée par le socle) et la
cible doit être accessible sur le VPC.

- **CLI (vérifier que le chemin de sortie existe, puis tester depuis le VPC) :**
  ```bash
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION" \
    --format='value(spec.template.metadata.annotations)'   # VPC connector / egress annotations
  ```

### D. Secret Manager {#d-secret-manager}

Le mot de passe généré du premier administrateur (`cbadmin`) est stocké dans Secret Manager ; la sortie `admin_password_secret` nomme le secret. CloudBeaver ne le lit que lors du premier démarrage d'un nouvel espace de travail vide : un mot de passe modifié ultérieurement dans l'interface utilisateur n'est pas réécrit. Il n'y a pas de clé de chiffrement, de secret JWT ou de mot de passe de base de données à gérer, et tout l'état réside dans l'espace de travail.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  ```

### E. Réseau et ingress {#e-networking--ingress}

Le service est par défaut **`ingress_settings = "all"`** — accessible depuis l'internet
public sur l'URL `run.app` dès la sortie de la boîte, une
considération réelle pour une console d'administration de base de données. La
sortie `cloudbeaver_url` est cette URL de service public dans ce mode. Pour
restreindre l'accès à l'intérieur du VPC, définissez `ingress_settings = "internal"`, ou
placez le service derrière un équilibreur de charge HTTPS externe (éventuellement
avec un domaine personnalisé, Cloud CDN, Cloud Armor et IAP) pour un accès public
contrôlé.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION" \
    --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour l'équilibrage de charge, les domaines
personnalisés et IAP.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les logs des conteneurs sont envoyés à Cloud Logging ; les métriques Cloud Run
sont envoyées à Cloud Monitoring, avec des tests de disponibilité et des
stratégies d'alerte facultatifs (`uptime_check_config.enabled` est par défaut
`false`, donc aucun n'est créé par défaut). Si vous l'activez,
notez qu'un test de disponibilité Cloud Monitoring n'est provisionné que lorsque
le point de terminaison est publiquement accessible — l'ingress par défaut
`all` qualifie l'URL `run.app` ; la définition de
`ingress_settings = "internal"` supprime le point de terminaison public et, avec lui, la
possibilité de provisionner un test de disponibilité.

- **Console :** Logging → Explorateur de logs ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application CloudBeaver {#3-cloudbeaver-application-behaviour}

> **Jusqu'à 15 minutes de modifications peuvent manquer après un crash ou lors d'une sauvegarde.** La base de données en direct, avec ses
> utilisateurs et ses connexions enregistrées, se trouve dans un bucket Cloud Storage. La base de données demande rarement elle-même que ses modifications
> y soient stockées, c'est donc le conteneur qui s'en charge. Entre deux sauvegardes, il attend 15 secondes par Mo entamé du
> fichier, au maximum 15 minutes. Ainsi, un nouveau site avec un petit fichier est sauvegardé toutes les 15 à 30 secondes, et un fichier
> de plus de 60 Mo toutes les 15 minutes. Un démarrage compte comme une sauvegarde. Une sauvegarde copie le bucket, elle rate donc ce qui n'a
> pas encore été sauvegardé. Lors de notre test, une mise au point au milieu d'un travail régulier n'a rien perdu. Pour du travail que vous ne pouvez pas répéter,
> utilisez [CloudBeaver_GKE](CloudBeaver_GKE.md), qui conserve par défaut la base de données sur son propre disque.
>
> Le fichier grossit à chaque session de visiteur et ne diminue pas lors des périodes calmes ou d'un redémarrage : plus de 10 000
> sessions ont généré 106 Mo. Chaque sauvegarde stocke l'intégralité du fichier à nouveau, et le bucket conserve les copies remplacées pendant
> 30 jours. À raison de huit heures chargées par jour, cela représente environ 1 $ par mois pour les fichiers jusqu'à 60 Mo, et davantage au-delà.

- **Aucune configuration de base de données au premier déploiement.** Il n'y a pas de job d'initialisation de base de données (db-init) ni de base de données
  d'application. CloudBeaver initialise son propre magasin de métadonnées intégré au sein de
  l'espace de travail au premier démarrage.
- **L'état réside entièrement dans le volume de l'espace de travail.** La base de données H2 intégrée, les connexions enregistrées, les utilisateurs gérés et la configuration se trouvent tous sous
  `/opt/cloudbeaver/workspace`, sauvegardés par le bucket GCS `storage`. Conservez ce
  bucket d'un redéploiement à l'autre pour préserver l'intégralité de l'état de CloudBeaver.
- **Première connexion.** Il n'y a pas d'assistant de configuration à terminer. Connectez-vous en tant que `cbadmin` avec le mot de passe
  provenant du secret désigné par la sortie `admin_password_secret`, puis modifiez le mot de passe dans l'interface utilisateur.
  Les visiteurs qui ne sont pas connectés voient tout de même l'interface mais aucune connexion, ce qui
  correspond au comportement par défaut de CloudBeaver ; désactivez l'accès anonyme dans la page d'administration si vous ne
  le souhaitez pas.
- **Ajout de bases de données à gérer.** Après vous être connecté en tant qu'administrateur, ajoutez des connexions dans
  l'interface utilisateur (New Connection → choisissez le pilote → fournissez l'hôte, le port et les identifiants). Pour atteindre
  les bases de données privées sur le VPC, assurez-vous que l'accès sortant (egress) du VPC est configuré (géré par le socle).
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/` (l'interface web CloudBeaver),
  laquelle renvoie HTTP 200 une fois que la JVM a terminé de démarrer. La sonde de démarrage par défaut
  permet un délai initial de 15 secondes ainsi qu'une fenêtre de réessai de 10 échecs — le démarrage de la JVM de CloudBeaver
  est rapide mais pas instantané.
- **Mise à l'échelle à écriture unique (single-writer).** Maintenez `max_instance_count = 1`. Le stockage de l'espace de travail ne peut
  pas être partagé en toute sécurité par des instances simultanées.
- **Inspecter la configuration en cours d'exécution :**
  ```bash
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme
de déploiement. Seuls les paramètres spécifiques ou notables pour CloudBeaver sont
listés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md)
avec son comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Emails auxquels sont accordés l'accès au projet et les alertes de surveillance. |
| `resource_labels` | `{}` | Libellés appliqués à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `cloudbeaver` | Nom de base des ressources. Ne le modifiez pas après le premier apply. |
| `application_display_name` | _(set)_ | Nom explicite affiché dans la Console. |
| `description` | _(set)_ | Description du service. |
| `application_version` | `latest` | Version de CloudBeaver à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `26.3.1`, afin qu'un site ne change pas de lui-même. Pour passer à une version ultérieure, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `1000m` | CPU par instance. |
| `memory_limit` | `1Gi` | Mémoire par instance. CloudBeaver s'exécute sur la JVM — ne pas réduire en dessous de 512 Mio. |
| `min_instance_count` | `1` | Garder 1 instance chaude pour éviter les démarrages à froid lents de la JVM. |
| `max_instance_count` | `1` | **Maintenir à 1.** L'espace de travail est un stockage à écrivain unique ; les instances concurrentes le corrompent. |
| `container_port` | `8978` | Port de l'interface web de CloudBeaver. |

### Groupe 5 — Accès et contrôle d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Internet public par défaut. Définir `internal` pour restreindre une console DB au VPC, ou placer derrière un LB HTTPS + IAP pour un accès externe contrôlé. |
| `vpc_egress_setting` | _(défini)_ | Contrôle quel trafic de sortie est acheminé via le VPC — requis pour atteindre les bases de données privées. |
| `enable_iap` | `false` | Exiger la connexion Google devant le service (nécessite un LB externe). |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires passés au conteneur. CloudBeaver n'en a pas besoin pour le premier démarrage. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. Aucun secret d'application n'est généré par défaut. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner les buckets GCS, y compris le bucket de l'espace de travail CloudBeaver. |
| `storage_buckets` | `[]` | Buckets GCS supplémentaires au-delà du bucket d'espace de travail auto-provisionné. |
| `enable_nfs` | `false` | NFS est désactivé — l'espace de travail de CloudBeaver est sur GCS, pas sur NFS. |
| `gcs_volumes` | `[]` | Montages de volume GCS FUSE supplémentaires (le montage de l'espace de travail est ajouté automatiquement). |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Vide — CloudBeaver n'a pas besoin de job de bootstrap (pas de base de données d'application). |
| `cron_jobs` | `[]` | Pas de tâches récurrentes planifiées par la plateforme. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/` 15s de délai, 10 échecs | Sonde de démarrage contre l'interface utilisateur de CloudBeaver. |
| `liveness_probe` | HTTP `/` 30s de délai | Sonde de vivacité contre l'interface utilisateur de CloudBeaver. |
| `uptime_check_config` | _(défini)_ | Test de disponibilité Cloud Monitoring — provisionné uniquement lorsque le point de terminaison est publiquement accessible. |

Toutes les autres entrées suivent le comportement standard de [App_CloudRun](App_CloudRun.md).
Notez que `enable_redis` est forcé à `false` et `database_type` est
`NONE` par ce module et ne sont pas destinés à être outrepassés.

---

## 5. Sorties {#5-outputs}

Renvoyées en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `cloudbeaver_url` | URL du service pour l'interface web CloudBeaver (port 8978). URL `run.app` publique sous le paramètre par défaut `ingress_settings = "all"` ; URL VPC interne lorsqu'elle est définie sur `"internal"`. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | Détails du service spécifiques au stage (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du balanceur de charge HTTPS externe (lorsqu'il est activé). |
| `storage_buckets` | Buckets Cloud Storage créés (y compris le bucket d'espace de travail). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms de tous les jobs d'initialisation (vides par défaut). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (`cbadmin`). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — un runtime `gen1` avec des montages GCS FUSE, l'IAP sans identités autorisées, une valeur de mémoire hors limites inférieure au plancher de 512Mi de la gen2. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| Bucket `storage` d'espace de travail | Conserver entre les redéploiements | Critique | Le bucket contient tout l'état de CloudBeaver (base de données H2 intégrée, connexions, utilisateurs, configuration). Le supprimer ou le remplacer efface tous les paramètres. |
| `max_instance_count` | `1` | Critique | L'espace de travail n'accepte qu'un seul rédacteur ; deux instances écrivant simultanément dans le stockage H2 intégré corrompent ce dernier. |
| Premier administrateur | Se connecter en tant que `cbadmin` et modifier le mot de passe généré | Moyen | Le mot de passe reste lisible dans Secret Manager pour toute personne ayant accès aux secrets du projet tant qu'il n'est pas modifié dans l'interface. |
| `ingress_settings` | `internal` (ou LB+IAP) | Élevé | Défini par défaut sur `all` — une console d'administration de base de données est accessible depuis l'Internet public dès la sortie de la boîte, sauf si vous configurez `internal` ou la protégez par IAP/Cloud Armor. |
| `memory_limit` | `1Gi` (≥ 512Mi) | Élevé | CloudBeaver est basé sur la JVM ; une mémoire insuffisante provoque des arrêts brutaux dus au manque de mémoire (OOM kills). La gen2 rejette les valeurs inférieures à 512Mi au moment du plan. |
| `min_instance_count` | `1` | Moyen | La mise à l'échelle à zéro (`0`) ajoute un délai de démarrage à froid de la JVM sur la première requête après une période d'inactivité. |
| `application_version` | `latest` (`26.3.1`) ou un tag exact | Moyen | Version de CloudBeaver à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `26.3.1`, afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez l'apply. |
| `enable_redis` / `database_type` | Laisser tel quel (off / `NONE`) | Faible | CloudBeaver n'utilise ni l'un ni l'autre ; les remplacer n'apporte aucun avantage et n'est pas pris en charge ici. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service, dimensionnement et concurrence, trafic entrant et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à CloudBeaver partagée avec la variante GKE est décrite dans **[CloudBeaver_Common](CloudBeaver_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : CloudBeaver sur Cloud Run](../labs/CloudBeaver_CloudRun.md) — déployez-le étape par étape, avec les écrans de console et les commandes à chaque étape.
- [CloudBeaver sur GKE Autopilot](CloudBeaver_GKE.md) — la même application sur Kubernetes, pour quand vous avez besoin de l'autre cible de déploiement.
- [CloudBeaver Common — Configuration d'application partagée](CloudBeaver_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Django sur Cloud Run](Django_CloudRun.md), [Gitea sur Google Cloud Run](Gitea_CloudRun.md), [GlitchTip sur Google Cloud Run](GlitchTip_CloudRun.md) dans la solution **Custom Application Starter**.
