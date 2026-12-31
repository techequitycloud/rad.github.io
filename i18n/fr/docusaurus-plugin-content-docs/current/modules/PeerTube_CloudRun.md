---
title: "PeerTube sur Google Cloud Run"
description: "Référence de configuration pour déployer PeerTube sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/PeerTube_CloudRun.md @ 3499d464 sha256:1d3b320d06ca -->

# PeerTube sur Google Cloud Run {#peertube-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/PeerTube_CloudRun.png" alt="PeerTube on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

PeerTube est une plateforme d'hébergement vidéo open source fédérée via ActivityPub — une alternative à YouTube autohébergée où des instances indépendantes se suivent et fédèrent vidéos, commentaires et chaînes entre elles (et avec le reste du Fediverse) de la même manière que Mastodon fédère les publications. Ce module déploie PeerTube sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par PeerTube ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toute application Cloud Run — identité de service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, référez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte PeerTube sur RAD, et comment cela se compare {#what-peertube-costs-on-rad-and-how-that-compares}

**Pour une instance unique, PeerTube sur le module Cloud Run de RAD coûte environ 99 $ par mois sans licence par utilisateur.** PeerTube est géré par des opérateurs indépendants plutôt que vendu comme un SaaS commercial ; un serveur autogéré revient moins cher en argent comptant que RAD, mais vous devez alors gérer la croissance du stockage, les sauvegardes, les correctifs de sécurité et les mises à niveau par vous-même. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si vous n'en avez besoin qu'occasionnellement — pour préparer une certification, une démo, une activité saisonnière — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que ces 99 $ US deviennent quelques dollars par mois. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11 $ US au prix de la recharge) | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **67 crédits par jour**, soit environ 2 010 par mois (environ 201 $ US au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge ponctuelle, et moins pour un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 2x vCPU / 2 Gio (scaleToZero) | 28,37 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **environ 99 $ US** |

- Cloud SQL et Cloud Run coûtent le même prix en africa-south1 (Johannesburg) ; la VM coûte environ 10 % de plus.
- **La mise à l'échelle à zéro est la valeur par défaut.** La ligne Cloud Run ci-dessus reflète déjà ce coût ; le réglage `min_instance_count = 1` maintient une instance chaude et augmente cette ligne, en échange de l'absence de démarrages à froid.
- **Évitez Filestore pour un petit déploiement.** Le module utilise par défaut une petite VM NFS/cache. La plus petite instance de Filestore est de 1 Tio, ce qui coûte environ 164 $ US par mois à elle seule.

### Comment cela se compare {#how-it-compares}

- PeerTube est géré par des opérateurs indépendants plutôt que vendu comme un SaaS commercial unique, il n'y a donc pas de prix de fournisseur unique à citer ici ; cela se compare plutôt à un serveur nu.
- Un VPS nu dimensionné près de l'empreinte propre de PeerTube — Hetzner CPX22 ou un Droplet DigitalOcean 2 vCPU/4 Go, tous deux à environ 24 $/mois, ou un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) à environ 49 $/mois — est moins cher en espèces que l'un ou l'autre des chiffres RAD ci-dessus, et le stockage/l'egress vidéo est facturé séparément dans les deux cas.
- Le stockage d'objets de RAD basé sur Cloud Storage, les sauvegardes Cloud SQL et la file d'attente de jobs Redis sont gérés pour vous ; sur un VPS nu, la croissance du stockage, les sauvegardes et la file d'attente de transcodage sont votre propre travail.
- Si PeerTube doit rester actif sans descendre à zéro, ou s'exécuter aux côtés d'autres charges de travail Kubernetes, consultez plutôt le [guide GKE](PeerTube_GKE.md) — environ 143 $ par mois dans votre propre projet, ou 3 240 crédits (environ 259–324 $) par mois dans un projet géré par RAD.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si PeerTube s'exécute dans **un projet géré par RAD pour vous**, vous avez une deuxième option qui va bien au-delà de la mise à l'échelle à zéro : **supprimez l'ensemble du projet et restaurez-le dans les 30 jours pour presque rien.** Cela convient bien mieux à une utilisation occasionnelle — étudier pour une certification, un environnement de démonstration, une activité saisonnière — que de faire fonctionner PeerTube en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment ça marche.** La suppression d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. Comme la facturation est déjà déliée, rien n'est facturé pendant cette attente. Contrairement à la suppression d'un module, cela ne supprime pas Cloud SQL, aucune VM ou Cloud Run un par un — l'ensemble du projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google de récupérer le projet et de rattacher son compte de facturation, puis vous demande d'exécuter **Mettre à jour** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, et non les 201 $ par mois nécessaires pour le maintenir actif en continu.**
  Déployez PeerTube, utilisez-le pendant un certain temps, puis supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et le temps pendant lequel PeerTube a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (pas un projet que vous apportez et dont RAD ne gère que la facturation), et vous le restaurez vous-même dans les 30 jours — après cela, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier sandbox qui convient à la plupart des utilisations d'étude et de démonstration). Google indique que la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.
- **Un vrai manque : le bucket de sauvegarde ne survit pas.** Les sauvegardes de PeerTube sont écrites dans un bucket à l'intérieur du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression douce Cloud Storage, telle que définie par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même est récupérable pendant 30 jours. Si vous avez apporté des modifications à PeerTube que vous souhaitez conserver, copiez une sauvegarde (vers Google Drive ou un bucket en dehors du projet) avant la suppression, de la même manière que pour le workflow de redéploiement ci-dessous. Pour une installation par défaut qui ne contient rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Cloud Run se met déjà à l'échelle à zéro entre les requêtes. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la fenêtre de 30 jours passée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $), car RAD recrée le projet et les services partagés avant PeerTube. La suppression ne fait réaliser des économies qu'à partir du moment où PeerTube serait resté inutilisé pendant environ 4 jours ou plus, que ce soit dans votre propre projet (environ 3,29 $ par jour) ou dans un projet géré par RAD (67 crédits par jour).
- **La majeure partie du coût d'exécution est généralement la base de données et la VM de fichier/cache partagée.** Elles ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, donc la suppression de PeerTube alors que quelque chose d'autre partage le projet n'économise que la partie calcul propre à PeerTube.
- **Conservez d'abord les données.** Les sauvegardes sont écrites dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, donc copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.
- **RAD ne recrée pas un déploiement supprimé pour vous** ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les propres frais de RAD et les estimations de crédits quotidiens ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de pause/restauration et ce qu'elle dit sur les objets Cloud Storage sans suppression logicielle.

---

## 1. Vue d'ensemble {#1-overview}

PeerTube s'exécute sous la forme d'un conteneur Node.js personnalisé sur Cloud Run v2, construit à partir d'un Dockerfile superposé à l'image de base officielle `chocobozzz/peertube` afin qu'un ARG de build dédié `PEERTUBE_VERSION` puisse cibler une version précise. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Serveur Node.js sur le port 9000 ; 2 vCPU / 2 Go par défaut (conservateur — à augmenter pour un transcodage réel) ; `cpu_always_allocated = true` |
| Database | Cloud SQL for PostgreSQL 15 | Requis — extensions `pg_trgm`/`unaccent` précréées ; PeerTube migre son propre schéma |
| Cache et file d'attente | Redis | **Obligatoire, non optionnel** — la file d'attente de jobs BullMQ de PeerTube (transcodage, livraison de fédération, notifications) n'a pas de repli en mémoire |
| Object storage | Cloud Storage | Un compartiment `videos` (compatible S3, identifiants HMAC) avec des dossiers publics pour les fichiers vidéo, de playlist et de sous-titres ; un compartiment privé `data` (GCS FUSE) pour l'état local |
| Secrets | Secret Manager | `PEERTUBE_SECRET`, `PT_INITIAL_ROOT_PASSWORD`, paire de clés d'accès/secrètes S3 HMAC auto-générées ; mot de passe de la base de données |
| Ingress | Cloud Run URL / Cloud Load Balancing | URL `run.app` par défaut — publique requise pour la fédération ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Redis est obligatoire.** Le transcodage, la distribution de la fédération et le pipeline de notification de PeerTube s'exécutent tous via une file d'attente de jobs BullMQ intégrée au processus, sans solution de repli en mémoire — contrairement à la plupart des modules de ce catalogue où Redis est un paramètre optionnel de performance/mise à l'échelle. `enable_redis = true` est la valeur par défaut et ne doit jamais être désactivé.
- **`cpu_always_allocated = true` par défaut.** Le traitement des jobs BullMQ n'est lié à aucune requête HTTP entrante unique — sous la facturation basée sur les requêtes, le processeur ralentit presque à zéro entre les requêtes et un job de transcodage peut se bloquer ou ne jamais se terminer (même logique que le modèle de worker en arrière-plan n8n/Kestra de ce catalogue).
- **Il s'agit d'une variante VOD/transcodage léger, et non d'un déploiement de transcodage de production.** `cpu_limit = "2000m"` / `memory_limit = "2Gi"` sont des valeurs par défaut délibérément conservatrices pour un usage de démonstration ou léger. La FAQ de PeerTube recommande jusqu'à 8 vCPU / 8 Go lorsque le transcodage s'exécute sur la même machine que le serveur — augmentez considérablement pour une charge réelle, ou préférez `PeerTube_GKE`.
- **Le streaming en direct RTMP ne fonctionne pas sur Cloud Run, point final.** `enable_live_streaming`
  n'a aucun effet quelle que soit sa valeur — les services Cloud Run ne routent qu'un seul
  port de conteneur HTTP(S), et l'ingestion RTMP (ports 1935/1936) est un protocole TCP brut.
  Utilisez `PeerTube_GKE` pour le streaming en direct.
- **Les vidéos sont lues directement depuis le bucket `videos`.** L'architecture propre
  de PeerTube permet aux navigateurs de récupérer ces fichiers directement
  depuis le stockage d'objets. Les dossiers de vidéos, playlists, sous-titres,
  images et torrents sont donc publics. Quiconque dispose de l'adresse d'un fichier
  peut le lire, y compris d'une vidéo privée ou non répertoriée ; personne ne peut lister
  les fichiers. Les uploads originaux et les exportations de données des utilisateurs se
  trouvent dans le même bucket et sont privés : PeerTube les distribue via des liens
  signés. Le bucket dispose de `public_access_prevention =
  "inherited"`, ce que ces dossiers publics nécessitent.
- **Les sites installés avant cette règle** avaient l'intégralité du bucket
  publique et listable, y compris les originaux et les exportations de données.
  Leur prochaine mise à jour les ferme.
- **La version 9 avec un module plus ancien ne pouvait accepter aucun upload** :
  elle stockait les miniatures dans un bucket qui n'est pas celui du site. La
  prochaine mise à jour corrige ce problème.
- **`host` (le domaine de fédération ActivityPub) est immuable après une première
  utilisation réelle.** Laissé vide par défaut pour que le point d'entrée le dérive de la
  propre URL de service prédite par Cloud Run — fonctionne immédiatement lors d'un déploiement
  initial. Définissez un véritable domaine personnalisé avant une utilisation en production.
- **Aucun job d'initialisation d'amorçage d'administration n'est nécessaire.** `PT_INITIAL_ROOT_PASSWORD` est lu directement depuis `process.env` par le propre `installer.ts` de PeerTube au premier démarrage lorsqu'aucun utilisateur n'existe encore — le compte `root` est créé automatiquement.
- **La connexion à la base de données utilise TCP avec chiffrement sans vérification, et non un socket Unix.**
  Le mécanisme `db_host_env_var_name` de `App_CloudRun` associe toujours
  l'IP privée brute de Cloud SQL à `PEERTUBE_DB_HOSTNAME` (et non au chemin du socket
  `DB_HOST` vers lequel il se résout par ailleurs), de sorte que `PeerTube_CloudRun` remplace
  `PEERTUBE_DB_SSL=true` par reject-unauthorized `false` — le même modèle
  qui a déjà fait ses preuves pour `GTS_DB_TLS_MODE` de GoToSocial.

---


**Ses propres bases de données Redis.** Sur le Redis partagé du tenant, ce site utilise son propre bloc de dix bases de données ; la plateforme attribue la première en tant que `RAD_REDIS_DATABASE`. Jusqu'au 2026-12-26, il utilisait la base de données 0, que tous les autres sites de cette application au sein du tenant utilisaient également, de sorte qu'un site pouvait lire le cache d'un autre et récupérer ses jobs en attente. Lors de la première mise à jour suivant cette date, le site bascule vers ses propres bases de données, et le contenu de l'ancienne est abandonné, une seule fois : les utilisateurs peuvent avoir à se reconnecter, et un job qui était en attente à ce moment-là ne s'exécute pas. Si `redis_host` est défini (un serveur Redis qui vous est propre), rien ne change.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services
et des ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service PeerTube {#a-cloud-run--the-peertube-service}

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

PeerTube stocke toutes les données applicatives (comptes, métadonnées des vidéos, commentaires,
abonnements, listes de lecture) dans une instance gérée Cloud SQL for PostgreSQL 15. Le
service se connecte via TCP chiffré à l'IP privée de l'instance (voir la section §3 pour
expliquer pourquoi il ne s'agit pas d'une connexion par socket Unix, contrairement à la plupart des applications Cloud Run de ce
catalogue).

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs, les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT" --filter="name~peertube"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour en savoir plus sur le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Redis — la file d'attente de jobs BullMQ {#c-redis--the-bullmq-job-queue}

Redis soutient la file d'attente de jobs de transcodage, de livraison de fédération et de notification de PeerTube. Lorsque `redis_host` est laissé vide, l'IP de la VM du serveur NFS partagé est utilisée comme hôte Redis par défaut.

- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  # Confirm the remapped env vars in the running revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)' | grep -i redis
  ```

### D. Cloud Storage — `videos` (partiellement public) et `data` (privé) {#d-cloud-storage--videos-partly-public-and-data-private}

Deux buckets GCS sont provisionnés :

- **`videos`** — dossiers publics pour les ressources récupérées par les navigateurs (en lecture seule, sans
  listing), le reste étant privé ; compatible CORS, accessible via le client natif
  compatible S3 de PeerTube (SDK AWS) pointant vers l'infrastructure S3-interop XML de GCS, à l'aide
  d'identifiants HMAC provenant d'un compte de service dédié. Contient tous les types de
  fichiers que PeerTube 9 conserve dans le stockage objet, chacun dans son propre dossier.
  Avec Cloud Deploy, chaque stage dispose de son propre bucket doté des mêmes dossiers
  publics, si bien que quiconque connaît l'adresse d'un fichier dans un stage de test peut l'ouvrir.
- **`data`** — privé, monté via GCS FUSE à `/data`. Contient l'état local
  de PeerTube (hors stockage d'objets) : plugins, journaux, tmp/cache, et les paramètres qu'un administrateur modifie
  sur le site web (`/data/config`) — toujours sur un disque local/monté
  quelle que soit la configuration du stockage d'objets vidéo.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~peertube"
  gcloud storage ls gs://<videos-bucket>/
  gcloud storage buckets describe gs://<videos-bucket> --format='value(iamConfiguration.publicAccessPrevention)'
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK.

### E. Secret Manager {#e-secret-manager}

Le conteneur de PeerTube lit `PEERTUBE_SECRET`, `PT_INITIAL_ROOT_PASSWORD`
(consultés uniquement lors du premier démarrage lorsqu'aucun utilisateur n'existe), la paire de clés d'accès/secrète S3 HMAC et — lorsque SMTP est configuré — un mot de passe SMTP, le tout sous forme de
variables d'environnement adossées à des secrets. Le mot de passe de la base de données est géré
séparément par le socle.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~peertube"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation, et
[PeerTube_Common](PeerTube_Common.md) §2 pour la liste complète des secrets.

### F. Réseau et ingress {#f-networking--ingress}

Le service est joignable à son URL `run.app` par défaut (`ingress_settings
= "all"`, requise pour la fédération ActivityPub publique et la diffusion de vidéos). Un
équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN (utile pour
la diffusion de vidéos) et Cloud Armor peuvent être superposés.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les journaux de conteneurs sont acheminés vers Cloud Logging ; les métriques Cloud Run et Cloud SQL sont acheminées vers
Cloud Monitoring, avec des tests de disponibilité et des politiques d'alerte facultatifs.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application PeerTube {#3-peertube-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job `db-init` exécute `scripts/peertube/db-init.sh` en utilisant `postgres:15-alpine`. Il attend que Cloud SQL accepte les connexions, puis crée de manière idempotente le rôle et la base de données de l'application, accorde les privilèges et crée les extensions `pg_trgm` et `unaccent` en tant que superutilisateur postgres — le guide d'installation de PeerTube exige les deux mais ne les crée pas lui-même. Peut être réexécuté en toute sécurité (`execute_on_apply = true`, `max_retries = 3`).
- **Pas de job de migration séparé.** PeerTube crée et migre son propre schéma Sequelize automatiquement à chaque démarrage du serveur.
- **Le compte administrateur s'initialise automatiquement — aucun déclencheur manuel n'est nécessaire.** Contrairement à certaines applications ActivityPub de ce catalogue (GoToSocial nécessite un job CLI manuel), le `installer.ts` de PeerTube lit `PT_INITIAL_ROOT_PASSWORD` directement depuis `process.env` (pas node-config, donc pas de préfixe `PEERTUBE_`) au premier démarrage lorsqu'aucun utilisateur n'existe encore, et crée automatiquement le compte administrateur `root` avec ce mot de passe. Récupérez-le :
  ```bash
  SECRET=$(gcloud secrets list --project "$PROJECT" --filter="name~root-password" --format="value(name)")
  gcloud secrets versions access latest --secret="$SECRET" --project "$PROJECT"
  ```
  Connectez-vous à `$SERVICE_URL/login` avec le nom d'utilisateur `root`.
- **Le domaine de fédération (`host`) est immuable après une utilisation réelle.**
  `PEERTUBE_WEBSERVER_HOSTNAME` est intégré de force dans chaque URI d'acteur/objet
  ActivityPub créée localement lors du premier démarrage du serveur avec de vraies
  données. Lorsque `host` est laissé vide, `docker-entrypoint.sh` le dérive de la
  propre `CLOUDRUN_SERVICE_URL` de Cloud Run au démarrage du conteneur — une valeur par défaut
  fédérée fonctionnelle ne nécessitant aucune décision de domaine préalable au déploiement. Définissez un véritable
  domaine personnalisé via `host` avant une utilisation en production ; le modifier après que de vrais
  comptes ou vidéos existent nécessite le script de maintenance
  `update-host` propre à PeerTube et ne corrige pas rétroactivement les URI déjà fédérées.
- **La règle de substitution de l'accès public du bucket `videos` est essentielle et non
  facultative.** `App_CloudRun`/`App_GKE` configurent par défaut chaque bucket provisionné sur
  `public_access_prevention = "enforced"` sauf substitution explicite.
  Les navigateurs récupèrent les fichiers vidéo, de listes de lecture et de sous-titres directement depuis le
  stockage d'objets. Sans cette substitution, rendre ces dossiers publics échoue lors de l'apply
  avec `Error 412: ... public access prevention is enforced`.
  La sortie `storage_buckets` de `PeerTube_Common` définit
  `public_access_prevention = "inherited"` spécifiquement sur le bucket `videos`
  (et non sur le bucket `data`) pour résoudre ce problème — confirmé en production
  le 2026-07-22.
- **Sur un projet géré par RAD en libre-service, une substitution de politique d'organisation au niveau du projet
  est appliquée en premier, puis le système attend qu'elle prenne effet.** Les projets gérés par RAD héritent d'une politique d'organisation de dossier
  imposant `constraints/storage.publicAccessPrevention`, ce
  qui supplante le paramètre de bucket ci-dessus et réintroduit la même `412`.
  Lorsque `is_self_serve_project = true` (injecté par le serveur — ne le définissez jamais
  à la main ; il vaut `false` pour un projet ordinaire apporté par vos soins, où tout
  ce mécanisme est sans effet), le module supplante cette contrainte au niveau du
  **projet** via le fournisseur guardrails-admin. La substitution est liée
  à l'état de ce module, de sorte que la suppression du déploiement rétablit
  le projet dans sa posture par défaut imposée par le dossier.
  **La substitution nécessite environ 90 secondes pour se propager avant que l'octroi des droits sur le bucket ne
  réussisse.** Terraform signale l'écriture de la politique d'organisation comme terminée en 0 s, mais
  l'application par GCP accuse un décalage : l'étape d'apply suivante rencontre toujours la même `412`,
  même après l'épuisement des tentatives et du backoff IAM intégrés du fournisseur (~30 s, `Too many
  conflicts`). Une attente (`time_sleep.wait_for_org_policy_propagation`)
  de 90 secondes est insérée entre les deux, et l'octroi des droits sur le bucket dépend de cette attente
  plutôt que directement de la substitution — un apply sur un projet en libre-service est donc plus lent d'environ 90 s par conception. Confirmé en production le 2026-08-06.
- **Point délicat : la substitution a une portée au niveau du projet, de sorte que deux variantes de PeerTube dans
  le même projet entrent en collision.** `storage.publicAccessPrevention` n'a pas
  de variante à la portée d'un bucket une fois appliqué à un niveau supérieur. Si le même projet
  exécute un jour à la fois `PeerTube_CloudRun` et `PeerTube_GKE`, l'état de chaque module
  gère indépendamment le *même* objet de politique au niveau du projet, et
  la suppression de l'un supprime la politique sous-jacente de l'autre. `solutions.yaml`
  ne sélectionne jamais qu'une seule variante PeerTube par solution, ce qui rend ce cas rare en
  pratique et non résolu dans le module.
- **Les ACL de téléchargement sont intentionnellement laissées non définies.** L'interopérabilité XML S3 de GCS avec
  l'accès uniformisé au niveau des buckets (Uniform Bucket-Level Access) ne respecte pas les ACL par objet définies via un client S3
  (la même limitation que celle décrite dans la documentation propre de PeerTube pour Backblaze B2),
  de sorte que `object_storage.upload_acl.*` est laissé non configuré et que la lecture publique
  est accordée au niveau du bucket à la place.
- **Chemin de santé.** La sonde de démarrage (startup probe) est de type **TCP** sur le port 9000 — les migrations de base de données/Redis de PeerTube et l'initialisation de l'administrateur au premier démarrage peuvent prendre plus de temps que ne le permet une
  fenêtre de disponibilité (readiness) HTTP classique, et une sonde HTTP ciblant une API
  pas encore prête empêcherait à jamais la création de la révision. La sonde de vivacité (liveness probe) utilise l'URL publique
  et non authentifiée `GET /api/v1/config`.
- **Inspecter le job d'initialisation et la configuration en cours :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <db-init-job-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions describe <revision-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement (en correspondance avec le tag `{{UIMeta group=N}}` de chaque variable dans `variables.tf`). Seuls les paramètres spécifiques ou notables pour PeerTube sont listés ; tous les autres paramètres d'entrée sont hérités de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `peertube` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `PeerTube` | Nom explicite affiché dans la console. |
| `description` | `PeerTube - Federated (ActivityPub) Video Hosting Platform` | Description du service. |
| `application_version` | `latest` | Version de PeerTube à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `v9.0.1`, afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez. Un tag mobile tel que `production` suit chaque nouvelle version sans test et n'est pas recommandé. |
| `host` | `""` | `PEERTUBE_WEBSERVER_HOSTNAME` — le domaine de fédération public. **Immuable après la première utilisation réelle.** Laisser vide le déduit de l'URL Cloud Run prédite. |
| `admin_email` | `admin@example.com` | E-mail attribué au compte administrateur `root` auto-créé. |
| `enable_open_registration` | `false` | Permettre aux nouveaux utilisateurs de s'inscrire eux-mêmes. |
| `enable_live_streaming` | `false` | **Aucun effet sur cette variante Cloud Run** — RTMP requiert un port TCP brut que les services Cloud Run ne peuvent pas exposer. Utilisez `PeerTube_GKE`. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | Construit une image basée sur Dockerfile (base `chocobozzz/peertube:${PEERTUBE_VERSION}`) via Cloud Build. |
| `cpu_limit` | `2000m` | Valeur par défaut prudente pour un usage de type démo/VOD. La FAQ de PeerTube recommande jusqu'à 8 vCPU pour une véritable charge de transcodage. |
| `memory_limit` | `2Gi` | Valeur par défaut conservatrice. La FAQ de PeerTube recommande jusqu'à 8 Gio pour une charge de transcodage réelle. |
| `container_port` | `9000` | Valeur par défaut native `PEERTUBE_LISTEN_PORT` de PeerTube. |
| `cpu_always_allocated` | `true` | Facturation basée sur l'instance — la file d'attente de jobs BullMQ de PeerTube n'est liée à aucune requête HTTP entrante. |
| `min_instance_count` | `0` | `0` active la mise à l'échelle à zéro. |
| `max_instance_count` | `1` | Plafond de coût. |
| `execution_environment` | `gen2` | Requis pour les montages GCS FUSE. |
| `enable_cloudsql_volume` | `true` | Injecte le montage de socket Cloud SQL Auth Proxy ; les variables d'environnement `PEERTUBE_DB_*` propres à PeerTube sont définies indépendamment via l'alias `db_host_env_var_name` (voir la section 3). |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image de base dans Artifact Registry. |

### Group 5 — Access, Networking, SMTP {#group-5--access-networking-smtp}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Requis — la fédération et la diffusion de vidéos nécessitent toutes deux une accessibilité publique. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via VPC. |
| `enable_iap` | `false` | Exige une connexion Google. **Bloque la fédération** — approprié uniquement pour une instance entièrement privée. |
| `smtp_host` | `""` | Nom d'hôte SMTP. Vide désactive l'e-mail ; une valeur non vide provisionne le secret du mot de passe SMTP. |
| `smtp_port` / `smtp_user` / `smtp_password` / `smtp_secure_enabled` / `mail_from` | `587` / `""` / `""` / `false` / `""` | Configuration SMTP standard, utilisée uniquement lorsque `smtp_host` est défini. `mail_from` prend par défaut la valeur `noreply@<host>` lorsqu'il est vide. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Variables d'environnement en texte brut fusionnées dans les valeurs par défaut de `PeerTube_Common`. |
| `secret_environment_variables` | `{}` | Références Secret Manager destinées à l'opérateur. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

Configuration standard de sauvegarde/restauration d'App_CloudRun — voir
[App_CloudRun](App_CloudRun.md).

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard Cloud Build / Cloud Deploy d'App_CloudRun — consultez
[App_CloudRun](App_CloudRun.md).

### Groupe 9 — Scripts SQL personnalisés {#group-9--custom-sql-scripts}

Exécution standard de scripts SQL personnalisés d'App_CloudRun — consultez
[App_CloudRun](App_CloudRun.md).

### Groupe 10 — Équilibreur de charge, CDN et rétention d'images {#group-10--load-balancer-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner un équilibreur de charge HTTPS global + WAF Cloud Armor. |
| `application_domains` | `[]` | Noms de domaine personnalisés — doivent correspondre à `host`. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend du LB HTTPS — utile pour la diffusion de vidéos. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer des buckets GCS — `PeerTube_Common` fournit les vrais buckets `data`/`videos`, remplaçant la valeur par défaut générique `data` de cette variable. |
| `enable_nfs` | `true` (ignoré) | **Codé en dur à `false` dans `main.tf`** — PeerTube utilise GCS FUSE et le stockage d'objets au lieu de NFS. |
| `enable_gcs_storage_volume` | `true` | Monte le bucket `data` via FUSE sur `/data`. Conservez `true` — l'état local de PeerTube y réside toujours, indépendamment de la configuration du stockage d'objets vidéo. |
| `gcs_volumes` | `[]` | Points de montage de volumes GCS Fuse supplémentaires au-delà de `data`. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | PeerTube nécessite PostgreSQL. |
| `db_name` | `peertube` | La base de données réellement créée et injectée sous le nom `PEERTUBE_DB_NAME`. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `peertube` | Le rôle réellement créé et injecté sous le nom `PEERTUBE_DB_USERNAME` ; mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_postgres_extensions` | `true` | Installe `postgres_extensions` après le provisionnement. |
| `postgres_extensions` | `["pg_trgm", "unaccent"]` | Requis par le guide d'installation de PeerTube ; non créé par PeerTube lui-même. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré fourni par `PeerTube_Common`. |
| `cron_jobs` | `[]` | Aucune tâche récurrente planifiée par la plateforme n'est définie pour PeerTube. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | TCP, port 9000 | Confirme que le port est lié ; les propres migrations DB/Redis de PeerTube et l'amorçage de l'administrateur se terminent avant que l'API HTTP ne soit réellement prête. |
| `liveness_probe` | HTTP `/api/v1/config`, délai initial de 60s | Le point de terminaison de configuration public, non authentifié. |
| `uptime_check_config` | `{ enabled=true, path="/" }` | Test de disponibilité Cloud Monitoring. |

### Groupe 21 — Redis {#group-21--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | **Obligatoire** — ne jamais désactiver. PeerTube n'a pas de solution de repli en mémoire pour BullMQ. |
| `redis_host` | `""` | Laisser vide pour utiliser par défaut l'IP du serveur NFS. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis (sensible). |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `PEERTUBE_SECRET` : les secrets à double facteur des comptes PeerTube. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde en consigne une empreinte, et une restauration dans un site doté d'une autre clé s'interrompt avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la valeur là où vous conservez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { PEERTUBE_SECRET = "..." }`. Une clé n'est générée que lors de la création du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_CloudRun, « Clés après une restauration ».

---

## 5. Sorties {#5-outputs}

Retournées lors d'un déploiement réussi — le moyen le plus rapide de localiser
et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (IP privée Cloud SQL sur Cloud Run) / port. |
| `storage_buckets` | Buckets Cloud Storage créés (`data`, `videos`). |
| `network_name` | Nom du réseau VPC. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `uptime_check_names` | Statut de surveillance, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs d'installation (`db-init`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` | Identifiant du projet. |
| `cicd_enabled` / `artifact_registry_repository` | Statut CI/CD et dépôt Artifact Registry. |
| `vpc_sc_enabled` / `audit_logging_enabled` | Statut VPC-SC et journalisation d'audit. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : root). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `host` (`PEERTUBE_WEBSERVER_HOSTNAME`) | Définir votre vrai domaine avant la première utilisation réelle | Critique | Intégré à chaque URI d'acteur/objet ActivityPub au moment de la création ; le modifier après l'existence de comptes/vidéos réels rompt la fédération pour tout ce qui a été créé sous l'ancienne valeur. |
| `enable_redis` | `true` (ne jamais désactiver) | Critique | PeerTube n'a pas de solution de repli en mémoire pour BullMQ — le transcodage, la livraison de fédération et les notifications cessent tous de fonctionner sans Redis. |
| Bucket `videos` `public_access_prevention` | `"inherited"` (défini par `PeerTube_Common`, ne pas remplacer par `"enforced"`) | Critique | L'architecture de PeerTube exige que les navigateurs récupèrent les fichiers vidéo directement depuis le stockage d'objets ; `"enforced"` bloque les dossiers publics avec une erreur `412` au moment de l'apply. |
| `enable_live_streaming` | Laisser `false`, ou passer à `PeerTube_GKE` | Élevé | N'a aucun effet sur Cloud Run quelle que soit la valeur — l'ingestion RTMP nécessite un port TCP brut que les services Cloud Run ne peuvent pas exposer. L'activer ici crée une fausse attente, et non une fonctionnalité opérationnelle. |
| `PEERTUBE_DB_SSL` / rejet de contournement non autorisé | Laisser tel quel (`true` / `false`, défini automatiquement) | Critique | L'élément `db_host_env_var_name` de Cloud Run fait référence à l'IP privée brute de Cloud SQL, ce qui nécessite un chiffrement ; le paramètre « désactiver » simple qui serait correct sur GKE échoue ici avec l'erreur « no encryption », et la vérification complète du certificat échoue face au certificat de Cloud SQL (absence de SAN IP). |
| `cpu_limit` / `memory_limit` | Augmenter substantiellement pour une charge de transcodage réelle | Élevé | Les valeurs par défaut `2000m`/`2Gi` sont délibérément conservatrices pour une utilisation démo/VOD ; la FAQ de PeerTube elle-même recommande jusqu'à 8 vCPU/8Gi pour un transcodage de production réel — des ressources sous-dimensionnées bloquent ou échouent les jobs de transcodage. |
| `cpu_always_allocated` | `true` (par défaut, ne pas désactiver) | Élevé | Le traitement BullMQ de PeerTube n'est lié à aucune requête HTTP entrante ; avec une facturation basée sur les requêtes, le processeur est bridé presque à zéro entre les requêtes et les jobs d'arrière-plan peuvent se bloquer indéfiniment. |
| `database_type` | `POSTGRES_15` | Critique | PeerTube nécessite PostgreSQL ; les extensions `pg_trgm`/`unaccent` et le schéma Sequelize sont spécifiques à Postgres. |
| `startup_probe` | Laisser `type = "TCP"` | Élevé | Les migrations de la base de données/Redis et l'amorçage administrateur de PeerTube prennent plus de temps que ne le permet une fenêtre de disponibilité HTTP classique ; une sonde HTTP ciblant une API pas encore prête peut empêcher la révision de devenir prête. |
| `enable_open_registration` | `false` pour la plupart des déploiements | Moyen | Laisser l'inscription ouverte sur une instance publique permet à quiconque ayant l'URL de créer un compte et de télécharger du contenu vidéo. |
| `enable_iap` | `false` pour une instance publique | Moyen | IAP bloque le trafic de fédération ActivityPub non authentifié et la visualisation publique de vidéos — approprié uniquement pour une instance entièrement privée/de test. |
| `PT_INITIAL_ROOT_PASSWORD` secret | Récupérer et stocker en toute sécurité après le premier déploiement | Moyen | C'est la seule information d'identification pour le compte administrateur `root` ; elle n'est pas régénérée ou réappliquée après que le compte existe déjà. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, trafic entrant et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_CloudRun](App_CloudRun.md)**. La configuration de l'application spécifique à PeerTube est définie dans **[PeerTube_Common](PeerTube_Common.md)** (code source du module : `modules/PeerTube_Common`).

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : PeerTube sur Cloud Run](../labs/PeerTube_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [PeerTube sur GKE Autopilot](PeerTube_GKE.md) — la même application sur Kubernetes, pour les cas où vous avez besoin de l'autre cible de déploiement.
- [PeerTube Common — Configuration d'application partagée](PeerTube_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Ghost sur Google Cloud Run](Ghost_CloudRun.md), [Castopod sur Google Cloud Run](Castopod_CloudRun.md), [WriteFreely sur Google Cloud Run](WriteFreely_CloudRun.md), [GoToSocial sur Google Cloud Run](GoToSocial_CloudRun.md) dans la solution **Creator & Media Publishing**.
