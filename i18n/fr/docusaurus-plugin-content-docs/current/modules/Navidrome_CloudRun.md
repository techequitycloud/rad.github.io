---
title: "Navidrome sur Google Cloud Run"
description: "Documentation de configuration pour déployer Navidrome sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Navidrome_CloudRun.md @ cd6b5825 sha256:d875ad0ab51f -->

# Navidrome sur Google Cloud Run {#navidrome-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Navidrome_CloudRun.png" alt="Navidrome on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Navidrome est un serveur de streaming musical gratuit, open source (GPLv3), auto-hébergé et compatible Subsonic, écrit en Go. Il analyse une bibliothèque musicale, la dessert via une interface web rapide et implémente l'API Subsonic/OpenSubsonic afin que tout client mobile ou de bureau compatible puisse diffuser de la musique à partir de celui-ci. Ce module déploie Navidrome sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Navidrome et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toute application Cloud Run — identité de service, trafic entrant et répartition de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, référez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Navidrome sur RAD, et comment cela se compare {#what-navidrome-costs-on-rad-and-how-that-compares}

**Navidrome sur le module Cloud Run de RAD coûte environ 33 $ par mois, les frais de module étant prélevés une seule fois en crédits RAD.** Vous avez besoin que Navidrome reste disponible en continu, qu'il s'étende sur plusieurs pods ou qu'il s'exécute à côté d'autres charges de travail Kubernetes ? Consultez plutôt le [guide GKE](Navidrome_GKE.md). Si vous n'en avez besoin que ponctuellement — une démo, un projet saisonnier, un outil en cours d'évaluation —, un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, au lieu de payer pour qu'il reste inactif. Consultez la section **Suspendre gratuitement** ci-dessous. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

RAD déploie **Navidrome**, qui est open source, il n'y a donc pas de frais de licence par utilisateur. Vous payez pour
trois choses :

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4 $ US au prix de la recharge) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **33 US$ par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **23 crédits par jour**, environ 690 par mois (environ 69 US$ au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge unique, et moins pour un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas un deuxième ensemble de ces éléments.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 1 Gio (chaud) | 13,14 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **environ 33 US$** |

### Comment cela se compare {#how-it-compares}

- **Aucun SaaS managé clé en main n'a été vérifié pour Navidrome lui-même**, la comparaison honnête est donc un serveur auto-géré : un Hetzner CPX22 (2 vCPU / 4 Go) coûte environ 24 $/mois, un DigitalOcean 2 vCPU / 4 Go Droplet environ 24 $/mois, et un GCP Compute Engine e2-standard-2 (2 vCPU / 8 Go) environ 49 $/mois.
- Il s'agit d'une charge de travail légère — une classe de VPS moins chère et plus petite que les boîtes de référence ci-dessous ferait également l'affaire ; les chiffres sont présentés pour une comparaison comparable.
- Il s'agit d'un serveur de musique personnel, pas d'un produit d'équipe avec un concurrent SaaS sous licence — la comparaison qui compte est l'auto-hébergement par vous-même versus la gestion du projet par RAD, et non RAD par rapport à un abonnement de streaming (un service de streaming n'héberge pas *votre propre* bibliothèque).
- **Le prix du VPS ne représente pas le coût total.** Sur un VPS nu, c'est également vous qui appliquez les correctifs au système d'exploitation, effectuez les rotations de sauvegardes et maintenez la base de données (le cas échéant) en bonne santé. Le Cloud SQL managé, Secret Manager et la surveillance de RAD s'en chargent pour vous, ce qui constitue le véritable argument en faveur de RAD par rapport à une machine moins chère — et non le prix affiché.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Navidrome s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien
au-delà de la mise à l'échelle à zéro : **supprimer l'ensemble du projet et le restaurer dans les 30 jours pour presque
rien.** Cela convient beaucoup mieux à un Navidrome dont vous n'avez besoin qu'occasionnellement — une démo, une évaluation, un projet
saisonnier — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Fonctionnement.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas immédiatement le projet : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est appliqué pendant cette période. Contrairement à la suppression d'un module unique, cela ne détruit pas la machine virtuelle ou la ressource de calcul une par une : l'ensemble du projet, et tout ce qu'il contient, s'arrête tout simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le
  restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter
  **Update** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été
  détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes — c'est une vérification, pas un
  rebuild, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 69 $ par mois nécessaires pour le maintenir actif en permanence.** Déployez Navidrome, utilisez-le pendant un moment, puis supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin, confirmez avec Update et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et le temps pendant lequel Navidrome a réellement fonctionné.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet personnel où RAD gère uniquement
  la facturation), et vous le restaurez vous-même dans les 30 jours — après quoi, Google le supprime définitivement.
  La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours couvrir
  le plan minimal (100 crédits pour le palier bac à sable utilisé pour la plupart des études et démos). Google indique que la plupart
  des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une vraie lacune : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du
  projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce de Cloud Storage, telle que configurée par
  le module), alors ne comptez pas dessus une fois que vous avez supprimé le projet — même si le projet
  lui-même est récupérable pendant 30 jours. Si vous avez personnalisé Navidrome et que vous souhaitez conserver ce travail, copiez
  une sauvegarde hors du projet (sur Google Drive ou dans un bucket externe) avant de procéder à la suppression. Pour une
  installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la fenêtre de 30 jours
passée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous
en avez besoin.**

- **Le coût d'un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 40 crédits (4,00 $) dans votre propre projet, ou 36 crédits dans un projet géré par RAD. La suppression permet d'économiser de l'argent dès lors que Navidrome serait autrement resté inutilisé pendant environ 4 jours ou plus dans votre propre projet (environ 1,09 $ par jour), ou environ 2 jours ou plus dans un projet géré par RAD (23 crédits par jour).
- **La majeure partie du coût d'exécution provient généralement de la base de données et de toute machine virtuelle de fichiers/cache partagée.** Elles ne s'arrêtent
  que lorsque rien d'autre dans le projet ne les utilise ; par conséquent, supprimer Navidrome alors que d'autres éléments partagent le
  projet n'économise que la partie de calcul propre à cette application.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées
  avec lui, donc copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient
  Navidrome dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'un quota défini par
  le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte.
  Tout est supprimé à la fin de la session et les crédits inutilisés sont restitués au formateur.
- **Environnements managés, pour les cabinets de conseil.** Un partenaire exécute Navidrome pour un client à partir d'un
  portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le solde du portefeuille faibli, la facturation
  se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet
  le projet au client et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par
  carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'elle dit sur les objets Cloud Storage sans suppression logicielle ; frais RAD et estimations de crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing). Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Navidrome s'exécute sous la forme d'un conteneur Go unique sur Cloud Run v2. Le déploiement connecte un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Serveur de musique Go, 1 vCPU / 1 GiB par défaut, épinglé à une seule instance chaude |
| Persistance | Cloud Filestore (NFS) | Le répertoire `/data` (base de données SQLite, cache de métadonnées, index de recherche) est un partage NFS |
| Base de données | SQLite interne (intégrée) | Pas de Cloud SQL — Navidrome conserve tout son état dans un fichier SQLite sous `/data` |
| Secrets | Secret Manager | Mot de passe `admin` généré (`ND_DEVAUTOCREATEADMINPASSWORD`) lorsque `enable_admin_password = true` |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | `internal` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |
| Distribution d'images | Artifact Registry | L'image `deluan/navidrome` est mise en miroir avant le déploiement |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Il n'y a pas de base de données externe.** Navidrome stocke l'intégralité de son état — la base de données SQLite, le cache de métadonnées et l'index de recherche — dans un unique répertoire `/data`. Aucune instance Cloud SQL, aucun job `db-init` et aucun Redis ne sont provisionnés (`database_type = NONE` ; `enable_redis = false`).
- **`/data` doit persister d'une révision à l'autre, sur NFS.** Cloud Run ne dispose d'aucun périphérique de bloc, et GCS FUSE ne peut pas héberger de base de données SQLite (pas de verrouillage POSIX ; il rejette les écritures désordonnées de SQLite). Par conséquent, `enable_nfs = true` (par défaut) monte le volume NFS partagé sur `/data` (`nfs_mount_path`), et le montage GCS FUSE du bucket `storage` à cet endroit est désactivé lorsque le NFS est actif. Sans `/data` persistant, chaque nouvelle révision démarre avec une bibliothèque vide et réexécute l'analyse et la configuration du premier démarrage.
- **Le conteneur écoute sur le port 4533.** Cloud Run achemine le trafic HTTP vers le port Web/API par défaut de Navidrome. `GET /ping` renvoie `{"status":"ok"}` (200, non authentifié) une fois que le serveur est opérationnel.
- **Un compte administrateur généré par défaut.** `enable_admin_password = true` génère un mot de passe aléatoire de 24 caractères, le stocke dans Secret Manager et l'injecte en tant que `ND_DEVAUTOCREATEADMINPASSWORD` afin que l'utilisateur `admin` soit créé automatiquement au premier démarrage. Récupérez-le dans Secret Manager et modifiez-le après votre première connexion. Définissez `enable_admin_password = false` pour créer plutôt le premier administrateur via l'assistant Web.
- **Une seule instance chaude est configurée par défaut.** `min_instance_count = 1` maintient le serveur chaud (ce qui évite la latence de démarrage à froid en cours de lecture) et `max_instance_count = 1` conserve une seule bibliothèque SQLite partagée sur un seul volume. **N'exécutez pas plusieurs réplicas** — Navidrome est un serveur à écrivain unique ; des écritures simultanées sur un même fichier SQLite corrompures la bibliothèque.
- **La bibliothèque musicale n'est pas montée automatiquement.** `ND_MUSICFOLDER = /music` est défini, mais le module n'y monte rien — fournissez la collection de musique via un montage `gcs_volumes` (ou NFS) sur `/music`.
- **L'ingress public nécessite le mot de passe administrateur généré.** Une règle de validation au moment du plan (plan-time guard) rejette `ingress_settings = "all"` sauf si `enable_admin_password = true` — sinon, l'assistant de première configuration est accessible à quiconque accède l'URL en premier.
- **Un seul conteneur utilise les données à la fois.** L'application conserve ses données dans un fichier que deux conteneurs ne doivent pas utiliser simultanément. Un petit conteneur supplémentaire (`rad-one-owner`) s'en charge. Lors d'une mise à jour, le nouveau conteneur attend que l'ancien se soit arrêté, de sorte que le site est injoignable pendant un court instant (environ 20 à 45 secondes dans les applications mesurées). Au plus un conteneur s'exécute, également avec une valeur `max_instance_count` plus élevée. Si une mise à jour échoue, l'ancienne version continue de tourner ou récupère les données. La **première** mise à jour d'un site antérieur à cette modification est plus longue : environ 7 minutes, le site étant injoignable pendant environ 2 minutes, en deux parties. Ne définissez pas manuellement le dimensionnement à plus d'un conteneur, ne divisez pas les visiteurs entre deux versions et ne revenez pas à une version dépourvue du conteneur supplémentaire. Avec `min_instance_count = 0`, le site peut prendre jusqu'à environ 4 minutes pour répondre après une sortie de veille, environ une fois sur trois ; consultez le guide App_CloudRun.

> **Cloud Run ou GKE : choisissez le bon hébergement pour votre bibliothèque.**
> **Cloud Run (ce module)** monte `/data` depuis le volume NFS partagé. C'est simple, exécute une seule instance chaude et convient à une démo ou à une petite bibliothèque personnelle ; le stockage réseau est plus lent qu'un périphérique de bloc pour le répertoire `/data`, très sollicité par SQLite. **[Navidrome_GKE](Navidrome_GKE.md)** s'exécute sous la forme d'un StatefulSet doté d'un véritable **PVC de type bloc** sur `/data`, offrant les sémantiques de système de fichiers correctes dont la base de données SQLite intégrée a besoin — c'est le choix recommandé pour une bibliothèque plus grande ou plus active, avec un NFS optionnel pour une grande collection musicale.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont
rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Navidrome {#a-cloud-run--the-navidrome-service}

Navidrome s'exécute en tant que service Cloud Run v2. La bibliothèque étant un magasin SQLite unique sur un seul volume, le service est épinglé à une seule instance plutôt que mis à l'échelle automatiquement. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements en douceur (rollouts).

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Magasin de données persistantes (SQLite sur `/data`) {#b-persistent-data-store-sqlite-on-data}

Navidrome ne possède **aucune base de données externe**. L'intégralité de son état (la base de données SQLite, le cache de métadonnées et l'index de recherche) réside sous `/data` (`ND_DATAFOLDER = /data`). Aucune instance Cloud SQL, aucun Auth Proxy et aucun Job d'initialisation ne sont nécessaires pour créer un schéma ; Navidrome crée et migre sa propre base de données SQLite lors de son premier démarrage.

Puisque tout ce qui est important est un fichier sous `/data`, faire persister ce répertoire **revient à** faire persister l'ensemble du serveur. Sur Cloud Run, il s'agit du partage NFS monté sur `/data` (`enable_nfs = true`, `nfs_mount_path = "/data"`).

- **Inspecter le volume monté sur la révision en cours d'exécution :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].volumeMounts)'
  ```

### C. Cloud Storage — le bucket `/data` (et bibliothèque musicale) {#c-cloud-storage--the-data-bucket-and-music-library}

Un bucket **Cloud Storage** dédié (suffixe de nom `storage`) est provisionné
automatiquement. Il est monté sur `/data` via **GCS FUSE** uniquement lorsque NFS est désactivé
(`enable_gcs_storage_volume = !enable_nfs`) — ce qui n'est pas recommandé, dans la mesure où SQLite ne peut pas s'exécuter
en toute sécurité sur GCS FUSE. Le bucket est de
classe `STANDARD`, `force_destroy = true`, avec le versioning désactivé et
`public_access_prevention = enforced`. La **bibliothèque musicale** sur `/music` n'est pas
montée automatiquement — déclarez un volume GCS FUSE supplémentaire via `gcs_volumes` (ou
activez NFS) pointant vers votre collection de musique.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/        # bucket name is in the Outputs
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les options de montage GCS FUSE et CMEK.

### D. Secret Manager & the admin password {#d-secret-manager--the-admin-password}

Lorsque `enable_admin_password = true` (valeur par défaut), la couche Commune génère un
mot de passe aléatoire de 24 caractères, le stocke dans Secret Manager sous le nom
`secret-<prefix>-navidrome-admin-password`, et l'injecte sous forme de
`ND_DEVAUTOCREATEADMINPASSWORD` afin que Navidrome crée automatiquement l'utilisateur `admin` lors du premier
démarrage. Il n'y a pas de clé de chiffrement ni de secret JWT à gérer.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~navidrome-admin-password"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### E. Réseau et ingress {#e-networking--ingress}

Par défaut `ingress_settings = "internal"`, le service est donc accessible uniquement depuis
le VPC — ce qui convient pour un serveur de musique privé. Définissez `ingress_settings = "all"`
pour obtenir une URL `run.app` publique (nécessite `enable_admin_password = true`, appliqué au moment
du plan), ou superposez un équilibreur de charge HTTPS externe doté d'un domaine personnalisé,
de Cloud CDN et de Cloud Armor. Le contrôle de l'égresse (egress) du VPC régit la connectivité sortante.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les journaux des conteneurs sont acheminés vers Cloud Logging ; les métriques Cloud Run sont acheminées vers Cloud Monitoring,
avec des tests de disponibilité (uptime checks) et des politiques d'alerte optionnels.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Navidrome {#3-navidrome-application-behaviour}

- **Aucun job d'initialisation.** Navidrome ne nécessite aucune étape `db-init` — il crée et
  migre sa propre base de données SQLite sous `/data` lors de son premier démarrage. Laissez
  `initialization_jobs` vide, sauf si vous avez des tâches de chargement de données personnalisées.
- **Création automatique de l'administrateur au premier démarrage.** Avec `enable_admin_password = true`,
  `ND_DEVAUTOCREATEADMINPASSWORD` est injecté et Navidrome crée l'utilisateur `admin`
  avec le mot de passe généré au premier démarrage. Connectez-vous en tant que `admin`, récupérez le
  mot de passe dans Secret Manager et modifiez-le. Avec `enable_admin_password = false`,
  le premier accès affiche plutôt un **assistant de création d'administrateur** — terminez-le immédiatement
  pour qu'aucun tiers ne puisse s'emparer du compte administrateur.
- **L'analyse de la bibliothèque s'exécute au démarrage.** Navidrome analyse `ND_MUSICFOLDER` (`/music`) au
  démarrage et périodiquement ; une grande collection prend du temps à être indexée dans la base de données
  SQLite et l'index de recherche sous `/data`.
- **`/data` est la source unique de vérité — conservez-la.** Tout l'état de la bibliothèque se trouve sur le
  volume `/data` basé sur NFS. Modifier `nfs_mount_path` ou désactiver NFS rend orphelins la
  base de données, les utilisateurs, les playlists et les compteurs de lecture. Réservez Cloud Run à un usage léger/personnel
  et migrez une bibliothèque plus volumineuse vers la variante PVC bloc de GKE.
- **L'image personnalisée est un wrapper léger.** Le Dockerfile est
  `ARG NAVIDROME_VERSION=0.54.5` / `FROM deluan/navidrome:${NAVIDROME_VERSION}`, de sorte que
  `image_source = "custom"` et le module socle le répliquent dans Artifact Registry
  (`enable_image_mirroring = true`). `application_version = "latest"` résout vers le
  tag épinglé `0.54.5` via l'argument de build `NAVIDROME_VERSION` spécifique à l'application — il n'est **pas**
  écrasé par l'injection générique `APP_VERSION` du socle.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `GET /ping`, qui renvoie
  `{"status":"ok"}` (200) sans authentification une fois que le serveur est prêt. La
  sonde de démarrage autorise un délai initial de 15 secondes avec une large fenêtre de réessais ; la
  sonde de vivacité effectue un polling toutes les 30 secondes.
- **Inspectez l'image et les variables d'environnement de la révision en cours :**
  ```bash
  gcloud run services describe <service-name> \
    --region "$REGION" --project "$PROJECT" \
    --format='value(spec.template.spec.containers[0].image)'
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls
les paramètres spécifiques ou notables pour Navidrome sont répertoriés ; tous les autres paramètres d'entrée sont
hérités de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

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
| `application_name` | `navidrome` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Navidrome Music Server` | Nom explicite affiché dans la console. |
| `description` | `Navidrome — self-hosted, Subsonic-compatible music streaming server` | Description du service. |
| `application_version` | `latest` | Tag de l'image Navidrome ; `latest` épingle sur `0.54.5` via l'argument de build `NAVIDROME_VERSION`. |
| `enable_admin_password` | `true` | Générer un mot de passe `admin` aléatoire dans Secret Manager et injecter `ND_DEVAUTOCREATEADMINPASSWORD`. Requis pour l'ingress public. |

> **Avant la mise à jour vers la version 0.54.5.** Avec `application_version = "latest"`, un site effectue cette étape lors de sa prochaine
> mise à jour. Effectuez d'abord une sauvegarde : la nouvelle version modifie les données du site, et la version 0.54.3 pourrait ne pas être
> en mesure de les lire par la suite. Pour revenir en arrière, installez un nouveau site avec `application_version = "0.54.3"` et restaurez
> cette sauvegarde dedans. Cette méthode de retour arrière n'a pas été testée.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | Processeur (CPU) par instance ; à augmenter pour l'analyse de grandes bibliothèques. |
| `memory_limit` | `1Gi` | Mémoire par instance ; Navidrome conserve son index de recherche en mémoire — dimensionnez-le en fonction de la bibliothèque. |
| `min_instance_count` | `1` | Gardez 1 pour rester chaud et éviter les démarrages à froid en milieu de flux. |
| `max_instance_count` | `1` | **Maintenir à 1.** Une bibliothèque SQLite partagée sur un volume — ne jamais exécuter plusieurs réplicas. |
| `container_port` | `4533` | Port web/API de Navidrome. |
| `execution_environment` | `gen2` | Gen2 requis pour GCS FUSE et les montages NFS. |
| `timeout_seconds` | `300` | Durée maximale de la requête (0–3600 secondes). |
| `enable_cloudsql_volume` | `false` | Navidrome n'utilise pas Cloud SQL — laissez `false`. |
| `enable_image_mirroring` | `true` | Mettre en miroir `deluan/navidrome` dans Artifact Registry. |
| `traffic_split` | `[]` | Répartir le trafic entre les révisions pour des déploiements échelonnés. |

### Groupe 5 — Contrôle d'accès et d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | `internal` maintient le serveur privé dans le VPC ; `all` (public) nécessite `enable_admin_password = true`. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via VPC. |
| `enable_iap` | `false` | Exiger une connexion Google en amont de Navidrome. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres `ND_*` supplémentaires ; remplacez `ND_MUSICFOLDER` / `ND_DATAFOLDER` ici si vous redéfinissez le mappage des volumes. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). En l'absence de base de données SQL, le job `SERVICE-files-export` archive `/data` sur le disque partagé et copie le bucket `storage` — voir [App_CloudRun](App_CloudRun.md). |
| `backup_retention_days` | `7` | Rétention ; augmenter pour la production. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restaurer `/data` à partir d'une archive du job de sauvegarde (sur `backup_source = "gcs"` uniquement) dans un **nouveau** site, avant que Navidrome ne démarre ; un site dont le dossier contient déjà des fichiers sera refusé. Voir [App_CloudRun](App_CloudRun.md). |

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard App_CloudRun Cloud Build / Cloud Deploy — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — Initialisation personnalisée et SQL {#group-9--custom-initialization--sql}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — **non applicables à Navidrome** (pas de base de données SQL) ;
conservés pour assurer la compatibilité avec le socle. Hébergent également `nfs_instance_name` /
`nfs_instance_base_name` pour la découverte NFS.

### Groupe 10 — Équilibreur de charge, CDN et rétention d'images {#group-10--load-balancer-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner un équilibreur de charge HTTPS global + WAF Cloud Armor. |
| `admin_ip_ranges` | `[]` | Plages CIDR exemptées des règles WAF. |
| `application_domains` | `[]` | Noms de domaine personnalisés pour l'équilibreur de charge HTTPS. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'équilibreur de charge HTTPS. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner le bucket `/data` de Navidrome (créé automatiquement) ainsi que tous les éléments supplémentaires. |
| `storage_buckets` | `[]` | Buckets GCS supplémentaires au-delà du bucket `storage` provisionné automatiquement. |
| `enable_nfs` | `true` | Monte le volume NFS partagé sur `/data` pour la base de données SQLite. À conserver activé — GCS FUSE ne peut pas héberger SQLite. |
| `nfs_mount_path` | `/data` | Chemin de montage à l'intérieur du conteneur. |
| `gcs_volumes` | `[]` | Montages GCS FUSE supplémentaires — à utiliser pour monter la bibliothèque musicale sur `/music`. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixé à `NONE` par Navidrome_Common — Navidrome utilise SQLite intégré, pas de Cloud SQL. |
| `database_password_length` | `32` | Inerte ; transféré pour la compatibilité de la fondation. |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | désactivé | Non applicable — pas de base de données SQL. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Navidrome ne nécessite aucun job d'initialisation ; à n'utiliser que pour des tâches de chargement de données personnalisées. |
| `cron_jobs` | `[]` | Jobs Cloud Run facultatifs pour les tâches de maintenance. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/ping` 15s delay | Sonde de démarrage ; `/ping` renvoie `{"status":"ok"}` (200) une fois prêt. |
| `liveness_probe` | HTTP `/ping` 30s delay | Sonde de vivacité. |
| `startup_probe_config` | HTTP `/ping` | Sonde de démarrage structurée alternative. |
| `health_check_config` | HTTP `/ping` | Sonde de vivacité structurée alternative. |
| `uptime_check_config` | `{ path="/ping" }` | Test de disponibilité Cloud Monitoring. |
| `alert_policies` | `[]` | Politiques d'alerte métrique. |

### Group 21 — Redis (forwarded for foundation compatibility) {#group-21--redis-forwarded-for-foundation-compatibility}

`enable_redis` est défini sur `false` par ce module et Navidrome n'utilise aucun cache ni file d'attente ;
`redis_host` / `redis_port` / `redis_auth` sont inertes. Conserver les valeurs par défaut.

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | `[]` / `true` | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Retourné lors d'un déploiement réussi — le moyen le plus rapide de localiser et
d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `navidrome_url` | URL de service pour l'interface web de Navidrome / l'API Subsonic (interne au VPC lorsque `ingress_settings = internal`). |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `storage_buckets` | Buckets Cloud Storage créés (y compris le bucket `/data`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms de tous les jobs de configuration (vide pour un déploiement Navidrome par défaut). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin). Vide lorsque enable_admin_password est false. |

Le mot de passe administrateur généré n'est pas renvoyé en sortie ; récupérez-le depuis Secret Manager (`secret-<prefix>-navidrome-admin-password`, voir §2 / §4.D).

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration par le biais du moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — `gen1` runtime avec montages NFS/GCS, IAP sans identités autorisées, ou un `container_port`/`backup_retention_days`/`timeout_seconds` hors plage. Une règle de protection spécifique à Navidrome rejette en outre `ingress_settings = "all"` sauf si `enable_admin_password = true`, et `min_instance_count > max_instance_count`. Une configuration non valide échoue lors du **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou du runtime.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_nfs` / `nfs_mount_path` | `true` / `/data` | Critique | Le partage NFS sur `/data` héberge la base de données SQLite, les utilisateurs et les listes de lecture ; désactiver NFS place la base de données sur GCS FUSE, ce qui corrompt les écritures SQLite. |
| `max_instance_count` | `1` | Critique | Plusieurs réplicas écrivent dans un seul fichier SQLite et corrompent la bibliothèque. |
| `enable_backup_import` | `false` sauf restauration | Critique | L'activation sans un `backup_file` valide fait échouer le job d'importation. |
| `ingress_settings = "all"` sans `enable_admin_password` | keep admin password on | Critique | Bloqué au moment du plan — une URL publique avec un assistant de première configuration ouvert permet à un inconnu de s'approprier le compte `admin`. |
| `execution_environment` | `gen2` | Élevé | La Gen1 ne pouvant pas monter de NFS, `/data` ne persiste jamais. |
| `min_instance_count` | `1` | Élevé | Les démarrages à froid par réduction à zéro interrompent les flux en cours et réouvrent la bibliothèque. |
| `memory_limit` | `1Gi` (à augmenter pour les grandes bibliothèques) | Élevé | Navidrome conserve son index de recherche en mémoire ; une valeur trop faible entraîne l'arrêt du serveur par OOM lors de l'analyse. |
| Montage `ND_MUSICFOLDER` | Fournir de la musique sur `/music` | Élevé | Sans montage `gcs_volumes`/NFS sur `/music`, la bibliothèque est vide — aucun contenu à diffuser en streaming. |
| `enable_admin_password` | `true` | Moyen | Désactivé, cela laisse un assistant de création d'administrateur ouvert lors du premier accès ; terminez-le immédiatement ou restreignez les entrées. |
| `ingress_settings` | `internal` sauf si public | Moyen | `all` expose le serveur de musique à Internet — à associer à IAP ou Cloud Armor. |
| `backup_retention_days` | `7` (à augmenter pour la prod) | Moyen | Trop court pour récupérer un instantané de bibliothèque plus ancien. |
| Mot de passe administrateur généré | À modifier après la première connexion | Moyen | Le mot de passe de amorçage se trouve dans Secret Manager ; changez-le dans l'application pour les vrais utilisateurs. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez le guide **[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à Navidrome partagée avec la variante GKE est décrite dans **[Navidrome_Common](Navidrome_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Navidrome sur Cloud Run](../labs/Navidrome_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Navidrome sur GKE Autopilot](Navidrome_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Navidrome Common — Configuration d'application partagée](Navidrome_Common.md) — la configuration partagée par les deux cibles de déploiement.
