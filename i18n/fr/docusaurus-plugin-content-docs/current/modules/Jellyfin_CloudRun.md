---
title: "Jellyfin sur Google Cloud Run"
description: "Référence de configuration pour déployer Jellyfin sur Google Cloud Run avec le module RAD — variables, architecture, mise en réseau et exploitation."
---

<!-- translated-from: docs/modules/Jellyfin_CloudRun.md @ 3ab7d334 sha256:402b6299e038 -->

# Jellyfin sur Google Cloud Run {#jellyfin-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Jellyfin_CloudRun.png" alt="Jellyfin on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Jellyfin est un serveur multimédia autohébergé, libre et open source (GPLv2),
destiné à diffuser vos films, séries TV, musiques, photos et chaînes en direct.
Écrit en .NET/C# et maintenu comme fork communautaire d'Emby, il ne comporte ni
suivi, ni publicité, ni palier payant. Ce module déploie Jellyfin sur
**Cloud Run v2** par-dessus le module socle [App_CloudRun](App_CloudRun.md), qui
provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Jellyfin et sur la
manière de les explorer et de les exploiter depuis la console Google Cloud et la
ligne de commande. Pour les mécanismes communs à toute application Cloud Run —
identité du service, trafic entrant et équilibrage de charge, mise à l'échelle et
concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service
Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide
du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Jellyfin sur RAD et comment cela se compare {#what-jellyfin-costs-on-rad-and-how-that-compares}

**Jellyfin sur le module Cloud Run de RAD coûte environ 33 $ US par mois dans votre propre projet, plus des frais de module de 40 crédits (4 $ US) une fois par déploiement, sans niveau premium à mettre à niveau.** Si vous n'en avez besoin qu'une partie de l'année, consultez la section "Mettez-le en pause gratuitement" ci-dessous pour arrêter de payer sans perdre votre médiathèque. Jellyfin est également livré en tant que module GKE, qui coûte plus cher ici (environ 42 $ US/mois) en raison des frais de gestion du cluster — Cloud Run est le choix le moins cher, sauf si vous utilisez déjà GKE Autopilot pour d'autres applications.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4,00 $ US) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites, puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : le temps de build est toujours facturé à la minute | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google à votre propre compte de facturation, environ **32,57 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **23 crédits par jour**, soit environ 690 par mois (environ 69 $ US au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant des frais : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge unique, moins sur un abonnement. Dans un projet géré par RAD, la
base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième
application n'ajoute pas une deuxième base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 1 GiB (chaud) | 13,14 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5,00 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ US |
| **Total** | **environ 32,57 $ US** |

### Comment cela se compare {#how-it-compares}

- Le projet Jellyfin lui-même n'exécute aucun SaaS hébergé et n'a pas l'intention de le faire — il est construit explicitement comme l'alternative gratuite et sans suivi aux produits de serveur multimédia payants, il n'y a donc pas de "Jellyfin Cloud" à comparer.
- L'empreinte de Jellyfin (1 vCPU, 1 GiB) est légère ; un Hetzner CPX22 ou un droplet DigitalOcean de 2 vCPU/4 Go (environ 24 $/mois) est plus que suffisant, et un GCP Compute Engine e2-standard-2 (environ 49 $/mois) est confortablement surdimensionné — mais vous gérez alors vous-même le système d'exploitation, le stockage et les correctifs de sécurité.
- Ce que RAD ajoute par rapport à un VPS nu ici, c'est principalement le partage NFS pour votre médiathèque et la gestion du réseau et de la surveillance ; Jellyfin lui-même n'a pas besoin de base de données, il n'y a donc pas d'administration de base de données à décharger.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Jellyfin tourne dans un projet géré pour vous par RAD et que vous prévoyez d'y revenir (une pause entre deux cours, un creux saisonnier ou tout simplement l'incertitude quant à votre besoin le mois prochain), c'est la meilleure option, et elle ne coûte presque rien.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet : c'est la suppression logique (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression de Jellyfin en tant que module unique, cela ne détruit pas un par un le service Cloud Run/GKE, le serveur de fichiers NFS et le réseau — tout le projet s'arrête simplement, et rien n'est facturé pendant l'attente, la facturation étant déjà dissociée.

La restauration, dans un délai de 30 jours et réalisable uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter un Update sur chaque déploiement pour confirmer que tout est bien revenu. Comme rien n'a été individuellement détruit, cet Update retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et un Update ne facture plus jamais les frais de module. Les updates sont inclus dans le prix (5 par mois pour chaque déploiement), une restauration ne coûte donc normalement aucun crédit.

Ce que cela nécessite : vous devez être propriétaire du projet (et non d'un projet dont RAD gère seulement la facturation), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement — et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours respecter le seuil minimal du palier (100 crédits pour le palier sandbox que la plupart utilisent conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Une véritable lacune : les sauvegardes nocturnes sont écrites dans un bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module) ; ne comptez donc pas dessus une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours. L'export nocturne de Jellyfin couvre sa configuration, et non vos fichiers multimédias qui résident sur le partage NFS et ne sont pas détruits individuellement par cette méthode — copiez tout de même tout ce qui est irremplaçable avant la suppression.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que la fenêtre de 30 jours ci-dessus est passée, la solution de repli consiste à supprimer
Jellyfin purement et simplement et à le redéployer plus tard.

- **Ce que coûte un redéploiement :** les frais de module à nouveau (les builds sont inclus) — les frais de module indiqués ci-dessus.
- **Quand cela en vaut la peine :** la suppression ne permet d'économiser de l'argent que si Jellyfin devait autrement rester inutilisé
  pendant environ 4 jours ou plus dans votre propre projet (environ 3 jours ou plus dans un projet géré par RAD). Le serveur de fichiers NFS représente la majeure partie des coûts de fonctionnement ici, donc la suppression de Jellyfin seul permet d'économiser la totalité de la facture ci-dessus, sauf si quelque chose d'autre dans le projet le partage.
- **Conservez d'abord les données.** Les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du déploiement, et
  ce bucket est supprimé avec lui — copiez la dernière sauvegarde (vers Google Drive, ou un bucket
  que vous conservez) avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient
  l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation
  définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie pour la sienne.
  Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un
  portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible,
  la facturation est interrompue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le
  partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR,
  par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Google Cloud : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de pause/restauration. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

---

## 1. Vue d'ensemble {#1-overview}

Jellyfin s'exécute sous la forme d'un conteneur .NET unique sur Cloud Run v2. Le déploiement associe un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Serveur multimédia .NET, 1 vCPU / 1 Go par défaut, épinglé sur une seule instance active (warm) |
| Persistance | Cloud Filestore (NFS) | Le répertoire `/config` (bases de données SQLite, métadonnées, plugins) se trouve sur le partage NFS par défaut ; GCS FUSE uniquement si NFS est désactivé |
| Base de données | SQLite interne (intégrée) | Pas de Cloud SQL — Jellyfin conserve tout son état dans des fichiers SQLite sous `/config` |
| Secrets | Secret Manager | Mot de passe généré du premier administrateur, `admin` ; clé API optionnelle |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | `internal` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |
| Distribution d'images | Artifact Registry | L'image `jellyfin/jellyfin` est mise en miroir avant le déploiement |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Il n'y a pas de base de données externe.** Jellyfin stocke l'intégralité de sa bibliothèque — bases de données SQLite, XML de configuration, métadonnées, illustrations, plugins, cache de transcodage et journaux — dans un répertoire unique `/config`. Aucune instance Cloud SQL, aucun job `db-init` et aucun Redis ne sont provisionnés (`database_type = NONE`).
- **`/config` doit persister entre les révisions.** Sur Cloud Run, le chemin `/config` s'appuie sur le volume **NFS** partagé (`enable_nfs = true`, `nfs_mount_path = /config`). Conservez NFS activé : s'il est désactivé, `/config` bascule sur un compartiment GCS FUSE, qui ne peut pas héberger SQLite (absence de verrouillage POSIX). Sans `/config` persistant, chaque nouvelle révision démarre comme un nouveau serveur vide doté d'un nouveau compte `admin`.
- **Le conteneur écoute sur le port 8096.** Cloud Run achemine le trafic HTTP vers le port Web/API par défaut de Jellyfin. L'interface utilisateur Web est accessible sur `/web` (et `/`) ; `GET /health` renvoie `Healthy` (200, non authentifié).
- **L'administrateur existe avant que le site ne soit accessible.** Un nouveau site démarre avec l'administrateur `admin` et un mot de passe généré dans Secret Manager (sortie `admin_password_secret`), afin qu'aucun visiteur ne puisse se l'approprier. Un site existant conserve ses comptes et ses mots de passe ; pour lui, ce secret n'est pas utilisé.
- **Une seule instance active est définie par défaut.** `min_instance_count = 1` maintient le serveur multimédia actif (évitant la latence de démarrage à froid en plein flux) et `max_instance_count = 1` conserve une bibliothèque SQLite partagée unique sur un seul volume. **N'exécutez pas plusieurs réplicas** : des écritures simultanées sur un même fichier SQLite corrompraient la bibliothèque.
- **Cloud Run convient mieux à un usage léger ou de démonstration.** La latence du stockage réseau et le modèle d'exécution sans état (stateless) avec délai d'expiration des requêtes de Cloud Run rendent cette variante bien adaptée à l'évaluation et à un usage personnel léger, mais **pas** au transcodage intensif ou aux flux simultanés multiples. Pour une véritable bibliothèque multimédia, déployez [Jellyfin_GKE](Jellyfin_GKE.md) avec un PVC en mode bloc.
- **L'authentification par clé API est optionnelle et désactivée par défaut.** `enable_api_key = false`. L'authentification principale repose sur le compte utilisateur et le mot de passe ; les clés API par application sont créées dans l'application sous **Dashboard → API Keys**.
- **Un seul conteneur utilise les données à la fois.** L'application conserve ses données dans un fichier que deux conteneurs ne doivent pas utiliser simultanément. Un petit conteneur supplémentaire (`rad-one-owner`) s'en charge. Lors d'une mise à jour, le nouveau conteneur attend que l'ancien se soit arrêté, de sorte que le site reste brièvement inaccessible (environ 20 à 45 secondes dans les applications mesurées). Au plus un conteneur s'exécute, également avec un `max_instance_count` plus élevé. Si une mise à jour échoue, l'ancienne version continue de s'exécuter ou récupère les données. La **première** mise à jour d'un site antérieur à ce changement est plus longue : environ 7 minutes, le site étant inaccessible pendant environ 2 minutes, en deux étapes. Ne définissez pas manuellement la mise à l'échelle à plus d'un conteneur, ne répartissez pas les visiteurs entre deux versions et ne revenez pas à une version dépourvue du conteneur supplémentaire. Avec `min_instance_count = 0`, le site peut mettre jusqu'à environ 4 minutes à répondre après une sortie de veille (environ 1 fois sur 3) ; consultez le guide App_CloudRun.

> **Cloud Run ou GKE — choisissez la bonne infrastructure pour votre bibliothèque.**
> **Cloud Run (ce module)** monte `/config` à partir du volume NFS partagé. Il est simple, passe à une seule instance active et s'avère idéal pour une démonstration ou une petite bibliothèque personnelle avec un streaming de lecture directe occasionnel. La latence du stockage réseau et le modèle de délai d'expiration par requête en font un choix inadapté pour le transcodage en direct ou le streaming multi-utilisateur intensif. **[Jellyfin_GKE](Jellyfin_GKE.md)** s'exécute sous forme de StatefulSet avec un véritable **PVC en mode bloc** sur `/config`, offrant des sémantiques de système de fichiers correctes pour SQLite et le cache de transcodage — le choix recommandé pour un serveur multimédia de production, avec NFS en option pour les grandes bibliothèques multimédias.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de service et de ressource sont
signalés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Jellyfin {#a-cloud-run--the-jellyfin-service}

Jellyfin s'exécute en tant que service Cloud Run v2. Étant donné que la bibliothèque est un seul magasin SQLite
sur un seul volume, le service est épinglé à une seule instance plutôt que d'être mis à l'échelle
automatiquement. Chaque déploiement crée une révision immuable ; le trafic peut être réparti
entre les révisions pour des déploiements sûrs.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et
  les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Stockage de configuration persistant (SQLite sur `/config`) {#b-persistent-configuration-store-sqlite-on-config}

Jellyfin n'a **pas de base de données externe**. Tout son état — la bibliothèque SQLite et
les bases de données de lecture, la configuration XML, les métadonnées et les illustrations mises en cache, les
plugins installés, le cache de transcodage et les journaux — se trouve sous `/config`
(`JELLYFIN_CONFIG_DIR = /config`). Il n'y a pas d'instance Cloud SQL, pas de proxy d'authentification,
et pas de job d'initialisation pour créer un schéma ; Jellyfin crée et migre ses propres
bases de données SQLite au premier démarrage.

Parce que tout ce qui est important est un fichier sous `/config`, la persistance de ce répertoire
**est** la persistance de l'ensemble du serveur. Sur Cloud Run, il est sauvegardé par le partage NFS
(`enable_nfs = true`, la valeur par défaut).

- **Inspecter la configuration montée sur la révision en cours d'exécution :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].volumeMounts)'
  ```

### C. Cloud Storage — le bucket `/config` {#c-cloud-storage--the-config-bucket}

Un bucket **Cloud Storage** dédié (suffixe de nom `storage`) est provisionné
automatiquement. Il est monté à `/config` via **GCS FUSE** uniquement lorsque `enable_nfs = false`
— avec NFS activé (la valeur par défaut), le partage NFS contient `/config` à la place, car deux volumes
ne peuvent pas partager un chemin de montage et GCS FUSE ne peut pas héberger SQLite. Le bucket est de
classe `STANDARD`, `force_destroy = true`, la gestion des versions est désactivée, avec
`public_access_prevention = enforced`. Des buckets supplémentaires peuvent être déclarés via
`storage_buckets`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/        # bucket name is in the Outputs
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les options de montage GCS FUSE et CMEK.

### D. Première connexion et médiathèque {#d-first-sign-in--the-media-library}

L'assistant de configuration est déjà terminé à l'ouverture de Jellyfin. Connectez-vous sur `/web` (ou `/`) en tant que
`admin` avec le mot de passe du secret indiqué dans la sortie `admin_password_secret`, modifiez-le et ajoutez
les bibliothèques de médias (Films, Séries, Musique, Photos) dans le **Dashboard** (tableau de bord).

Les bibliothèques de médias pointent vers des chemins situés à l'intérieur du conteneur. Sur Cloud Run, les médias sont servis
depuis le volume monté `/config` ou depuis des montages GCS FUSE supplémentaires ; pour les grandes bibliothèques de médias, préférez la variante GKE avec un stockage par blocs ou NFS.

- **Accéder à l'interface web :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(status.url)'
  # open <url>/web in a browser (requires ingress=all or an LB/IAP path)
  ```

### E. Secret Manager et la clé API facultative {#e-secret-manager--the-optional-api-key}

Le module génère toujours un secret : le mot de passe du premier administrateur
(`secret-<prefix>-<app>-admin-password`, sortie `admin_password_secret`). Il n'est lu
que tant que le site n'a pas d'administrateur : modifier le secret ne change pas le
mot de passe dans Jellyfin, et un mot de passe modifié dans Jellyfin n'est pas réécrit. Il n'y a pas
de clé de chiffrement ou de JWT à gérer. Lorsque `enable_api_key = true`, le module
génère une valeur aléatoire de 32 caractères et la stocke dans Secret Manager sous le nom
`secret-<prefix>-<app>-api-key`. **Bug connu :** la sortie `secret_ids` de `Jellyfin_Common`
associe cette valeur à la clé de variable d'environnement `QDRANT__SERVICE__API_KEY` — un
reste de copier-coller issu du module Qdrant_Common à partir duquel le module Jellyfin a été cloné — et `Jellyfin_CloudRun` la transmet sans modification via `module_secret_env_vars`.
Jellyfin ne dispose d'aucun mécanisme pour lire une clé d'API à partir d'une variable d'environnement (le
script de point d'entrée du module n'en utilise pas non plus), de sorte qu'aujourd'hui `enable_api_key = true` crée uniquement un secret Secret Manager orphelin — cela ne
permet **pas** aux appelants externes de s'authentifier. La seule façon d'obtenir une
clé d'API utilisable est de le faire dans l'application sous **Dashboard → API Keys** (Tableau de bord → Clés d'API) ; l'authentification principale reste assurée par
les comptes d'utilisateurs.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour plus de détails sur l'injection et la rotation.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut `ingress_settings = "internal"`, le service n'est donc accessible que depuis
l'intérieur du VPC — ce qui est approprié pour un serveur multimédia privé. Définissez `ingress_settings = "all"`
pour une URL `run.app` publique, ou superposez un équilibreur de charge HTTPS externe avec un
domaine personnalisé, Cloud CDN et Cloud Armor. Le contrôle d'égression VPC régit la
connectivité sortante.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les journaux de conteneur sont envoyés à Cloud Logging ; les métriques Cloud Run sont envoyées à Cloud Monitoring,
avec des tests de disponibilité et des stratégies d'alerte facultatifs.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Jellyfin {#3-jellyfin-application-behaviour}

- **Pas de job d'initialisation.** Jellyfin n'a pas besoin d'étape `db-init` — il crée et
  migre ses propres bases de données SQLite sous `/config` lors de son premier démarrage. Laissez
  `initialization_jobs` vide, sauf si vous avez des tâches de chargement de données personnalisées.
- **Première connexion.** Connectez-vous en tant que `admin` avec le mot de passe généré, modifiez-le et ajoutez
  les médiathèques. Si le conteneur ne parvient pas à déterminer s'il existe un administrateur, il s'arrête
  et redémarre au lieu d'ouvrir le site.
- **`/config` est la source de vérité unique — conservez-la.** Tout l'état des médiathèques se trouve sur
  le volume `/config` monté via NFS. Désactiver NFS déplace `/config` vers GCS FUSE,
  qui ne peut pas héberger SQLite ; la suppression du partage efface la médiathèque, les plugins et les utilisateurs.
  Réservez Cloud Run à un usage léger ou de démonstration et migrez une véritable médiathèque vers la variante
  GKE avec PVC en mode bloc.
- **L'image personnalisée est une enveloppe légère.** Le Dockerfile est
  `ARG JELLYFIN_VERSION=10.10.7` / `FROM jellyfin/jellyfin:${JELLYFIN_VERSION}`, de sorte que
  `image_source = "custom"` et le module socle le mettent en miroir dans Artifact Registry
  (`enable_image_mirroring = true`). `application_version = "latest"` pointe vers la version
  figée `10.10.7` via l'argument de build spécifique à l'application `JELLYFIN_VERSION` — il n'est **pas**
  écrasé par l'injection générique `APP_VERSION` du module socle.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `GET /health`, qui renvoie
  `Healthy` (200) sans authentification une fois que le serveur est prêt. La sonde de démarrage
  autorise un délai initial de 15 secondes avec une fenêtre de nouvelles tentatives généreuse ; la sonde de vivacité
  interroge le service toutes les 30 secondes.
- **Le transcodage sollicite fortement le CPU et s'effectue sans GPU.** Cloud Run ne dispose d'aucun GPU, privilégiez donc
  les clients de lecture directe. Dimensionnez `cpu_limit` en conséquence pour le transcodage en direct et `memory_limit`
  pour les grandes médiathèques.
- **Inspectez l'image et les points de montage de la révision en cours d'exécution :**
  ```bash
  gcloud run services describe <service-name> \
    --region "$REGION" --project "$PROJECT" \
    --format='value(spec.template.spec.containers[0].image)'
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls
les paramètres spécifiques ou notables pour Jellyfin sont listés ; toute autre entrée est
héritée de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(obligatoire)_ | Projet Google Cloud cible. |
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
| `application_name` | `jellyfin` | Nom de base des ressources. Ne le modifiez pas après le premier apply. |
| `application_display_name` | `Jellyfin Media Server` | Nom lisible affiché dans la Console. |
| `description` | _(set)_ | Description du service. |
| `application_version` | `latest` | Tag de l'image Jellyfin ; `latest` épingle sur `10.10.7` via l'argument de build `JELLYFIN_VERSION`. |
| `enable_api_key` | `false` | Générer une clé API aléatoire dans Secret Manager. Recommandé pour tout déploiement accessible en dehors du VPC. |

> **Avant la mise à jour vers 10.10.7.** Avec `application_version = "latest"`, un site effectue cette étape lors de sa prochaine
> mise à jour. Effectuez d'abord une sauvegarde : la nouvelle version modifie les données du site, et la version 10.10.3 pourrait ne pas être en mesure
> de les lire par la suite. Pour faire un retour arrière, installez un nouveau site avec `application_version = "10.10.3"` et restaurez
> cette sauvegarde dedans. Ce chemin de retour arrière n'a pas été testé.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par instance ; augmenter pour le transcodage en direct. |
| `memory_limit` | `1Gi` | Mémoire par instance ; augmenter pour les grandes bibliothèques. |
| `min_instance_count` | `1` | Garder 1 pour rester chaud et éviter les démarrages à froid en milieu de flux. |
| `max_instance_count` | `1` | **Garder à 1.** Une seule bibliothèque SQLite partagée sur un seul volume — ne jamais exécuter plusieurs réplicas. |
| `container_port` | `8096` | Port web/API de Jellyfin. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages GCS FUSE et NFS. |
| `timeout_seconds` | `300` | Durée maximale de la requête (0 à 3600 secondes). |
| `enable_cloudsql_volume` | `false` | Jellyfin n'a pas de Cloud SQL — laisser `false`. |
| `container_protocol` | `http1` | HTTP/1.1 ; `h2c` uniquement pour HTTP/2 en clair. |
| `enable_image_mirroring` | `true` | Mettre en miroir `jellyfin/jellyfin` dans Artifact Registry. |
| `traffic_split` | `[]` | Répartir le trafic entre les révisions pour des déploiements échelonnés. |
| `max_revisions_to_retain` | `7` | Inerte dans ce module ; la fondation gère la rétention des révisions. |

### Groupe 5 — Contrôle d'accès et d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `internal` | `internal` maintient le serveur privé au VPC ; définir `all` pour une URL publique. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via le VPC. |
| `enable_iap` | `false` | Exiger la connexion Google devant Jellyfin. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets injectés dans la révision. |
| `secret_environment_variables` | `{}` | Mappage de la variable d'environnement → nom du secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisé (UTC) : lance le job `SERVICE-files-export`, qui archive le dossier `/config` sur le disque partagé (avec une copie vérifiée de chaque fichier SQLite) vers `backups/backup-<time>.tar.gz` dans le bucket de sauvegardes. |
| `backup_retention_days` | `7` | Rétention ; à augmenter pour la production. |
| `enable_backup_import` / `backup_source` / `backup_format` | options de restauration | Restaure une archive des fichiers de sauvegarde dans un **nouveau** site dont le dossier `/config` ne contient aucun fichier (`backup_source = "gcs"`, archive nommée par `backup_file`) ; voir [App_CloudRun](App_CloudRun.md). |

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard Cloud Build / Cloud Deploy de App_CloudRun — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — Initialisation personnalisée et SQL {#group-9--custom-initialization--sql}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — **non applicable à Jellyfin** (pas de base de données SQL) ;
conservé pour la compatibilité de la fondation. Héberge également `nfs_instance_name` /
`nfs_instance_base_name` pour la découverte NFS.

### Groupe 10 — Équilibreur de charge, CDN et rétention d'images {#group-10--load-balancer-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner un équilibreur de charge HTTPS global + Cloud Armor WAF. |
| `admin_ip_ranges` | `[]` | Plages CIDR exemptées des règles WAF. |
| `application_domains` | `[]` | Noms de domaine personnalisés pour l'équilibreur de charge HTTPS. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'équilibreur de charge HTTPS. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner le bucket Jellyfin `/config` (créé automatiquement) et tout autre extra. |
| `storage_buckets` | `[]` | Buckets GCS supplémentaires au-delà du bucket `storage` auto-provisionné. |
| `enable_nfs` | `true` | Monte le volume NFS partagé à `/config`, qui contient les bases de données SQLite de Jellyfin. Gardez-le activé — s'il est désactivé, `/config` revient à GCS FUSE, qui ne peut pas héberger SQLite. |
| `nfs_mount_path` | `/config` | Chemin de montage à l'intérieur du conteneur. |
| `gcs_volumes` | `[]` | Montages de volume GCS FUSE supplémentaires (le bucket `/config` est ajouté automatiquement lorsque `enable_nfs = false`). |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixé à `NONE` par Jellyfin_Common — Jellyfin utilise SQLite embarqué, pas Cloud SQL. |
| `database_password_length` | `32` | Inerte ; transmis pour la compatibilité de la fondation. |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | désactivé | Non applicable — pas de base de données SQL. |
| `db_*_env_var_name` / `service_url_env_var_name` | `""` | Alias de variables d'environnement supplémentaires facultatifs ; laisser vide pour Jellyfin. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Jellyfin n'a pas besoin de job d'initialisation ; fournir uniquement pour les tâches de chargement de données personnalisées. |
| `cron_jobs` | `[]` | Jobs Cloud Run facultatifs pour les tâches de maintenance. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/health` délai de 15s | Sonde de démarrage ; `/health` renvoie 200 une fois prêt. |
| `liveness_probe` | HTTP `/health` délai de 30s | Sonde de vivacité. |
| `startup_probe_config` | HTTP `/health` | Sonde de démarrage structurée alternative. |
| `health_check_config` | HTTP `/health` | Sonde de vivacité structurée alternative. |
| `uptime_check_config` | `{ enabled=false, path="/health" }` | Test de disponibilité Cloud Monitoring. |
| `alert_policies` | `[]` | Stratégies d'alerte métrique. |

### Groupe 23 — VPC Service Controls et journalisation d'audit {#group-23--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | `[]` / `true` | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Renvoyées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `jellyfin_url` | URL du service pour l'interface web / API de Jellyfin (interne au VPC lorsque `ingress_settings = internal`). |
| `service_location` | Région où s'exécute le service. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du balanceur de charge HTTPS externe (lorsqu'il est activé). |
| `storage_buckets` | Buckets Cloud Storage créés (y compris le bucket `/config`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des éventuels jobs d'installation (vide pour un déploiement Jellyfin par défaut). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (`admin`). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — un `gen1` runtime avec des montages NFS/GCS, l'IAP sans identité autorisée, un `container_port`/`backup_retention_days`/`timeout_seconds` hors limites. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_nfs` | `true` (la valeur par défaut) | Critique | Le partage NFS héberge `/config` — la bibliothèque SQLite, les utilisateurs et les métadonnées. Le désactiver déplace `/config` vers GCS FUSE, qui ne peut pas héberger SQLite ; supprimer le partage efface tout le serveur. |
| `max_instance_count` | `1` | Critique | Plusieurs réplicas écrivent dans un seul fichier SQLite et corrompent la bibliothèque. |
| `enable_backup_import` | `false` sauf en cas de restauration sur un nouveau site | Critique | Sur un site dont le dossier `/config` contient déjà des fichiers, ou sans archive valide dans `backup_file`, le job d'importation échoue et la mise à jour avec lui ; rien n'est modifié. |
| `execution_environment` | `gen2` | Élevé | Gen1 ne peut pas monter NFS ou GCS FUSE, donc `/config` ne persiste jamais. |
| `min_instance_count` | `1` | Élevé | Les démarrages à froid avec mise à l'échelle à zéro interrompent les flux en cours et rechargent la bibliothèque. |
| `memory_limit` | `1Gi` (à augmenter pour les grandes bibliothèques) | Élevé | Une mémoire insuffisante provoque l'arrêt du serveur par le mécanisme OOM (Out Of Memory) lors de l'analyse ou du transcodage d'une grande bibliothèque. |
| `cpu_limit` | `1000m` (à augmenter pour le transcodage) | Élevé | Le transcodage en direct sur Cloud Run (sans GPU) sature le CPU ; préférez la lecture directe (direct-play). |
| Transcodage lourd / nombreux flux | Utiliser [Jellyfin_GKE](Jellyfin_GKE.md) | Élevé | La latence du stockage réseau et les délais d'attente des requêtes Cloud Run font de Cloud Run un choix inadapté pour du streaming intensif. |
| `enable_api_key` | Laisser `false` ; actuellement non fonctionnel | Moyen | Le secret généré est injecté en tant que `QDRANT__SERVICE__API_KEY` (un reste de copier-coller de Qdrant_Common) — Jellyfin ne le lit jamais, il crée donc simplement un secret Secret Manager orphelin. Créez des clés d'API dans l'application sous Dashboard → API Keys à la place. |
| `ingress_settings` | `internal` sauf si public | Moyen | `all` expose le serveur multimédia à Internet — à associer avec l'IAP ou Cloud Armor. |
| `backup_retention_days` | `7` (à augmenter pour la prod) | Moyen | Trop court pour récupérer un ancien instantané de bibliothèque. |
| Premier administrateur | Se connecter en tant que `admin` et modifier le mot de passe généré | Moyen | Le mot de passe reste lisible dans Secret Manager pour toute personne ayant accès aux secrets du projet tant qu'il n'est pas modifié dans Jellyfin. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle et concurrence, trafic entrant et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à Jellyfin partagée avec la variante GKE est décrite dans **[Jellyfin_Common](Jellyfin_Common.md)**. Pour un parcours guidé, consultez le [lab Jellyfin_CloudRun](../labs/Jellyfin_CloudRun.md).

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Jellyfin sur Cloud Run](../labs/Jellyfin_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Jellyfin sur GKE Autopilot](Jellyfin_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Jellyfin Common — Configuration d'application partagée](Jellyfin_Common.md) — la configuration partagée par les deux cibles de déploiement.
