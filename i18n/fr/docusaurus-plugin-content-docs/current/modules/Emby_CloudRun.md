---
title: "Emby sur Google Cloud Run"
description: "Référence de configuration pour déployer Emby sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Emby_CloudRun.md @ 3ab7d334 sha256:41c5b923b41a -->

# Emby sur Google Cloud Run {#emby-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Emby_CloudRun.png" alt="Emby sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Emby est un serveur multimédia auto-hébergé permettant d'organiser et de diffuser vos propres films, émissions de télévision, musiques et photos, avec des applications clientes pour la plupart des téléviseurs, téléphones et navigateurs. La lecture de base, la diffusion sans transcodage et l'assistant de configuration sont gratuits — aucune clé de licence ni aucun compte emby.media ne sont requis pour démarrer ou naviguer. Emby Premiere, un module complémentaire payant acheté séparément dans l'application, restreint le transcodage matériel, les applications mobiles/TV complètes, les fonctions DVR/télévision en direct et la synchronisation hors ligne. Cela diffère de Jellyfin (également présent dans ce catalogue), un fork communautaire du code source d'origine d'Emby Server entièrement open-source, sans palier restreint équivalent. Ce module déploie Emby sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Emby et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Emby sur RAD, et comment cela se compare {#what-emby-costs-on-rad-and-how-that-compares}

**Le module Cloud Run d'Emby sur RAD coûte environ 19,14 US$ par mois.** Un
serveur autogéré est moins cher en espèces, mais vous gérez alors le système
d'exploitation, les correctifs de sécurité et les mises à niveau vous-même. GKE
Autopilot convient à Emby qui doit rester opérationnel en continu ou s'étendre
sur plusieurs pods ; pour le coût le plus bas, ce module Cloud Run vous offre
déjà l'option la moins chère — consultez le [guide GKE](Emby_GKE.md) si vous
avez besoin de l'autre. Les chiffres sont au 8 octobre 2026 ; les sources sont
listées à la fin de cette section.

Si vous n'en avez besoin qu'occasionnellement — études, démo, activité
saisonnière — un projet géré par RAD peut être supprimé et restauré dans les 30
jours sans frais supplémentaires, de sorte que 19,14 US$ deviennent quelques
dollars par mois. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet que RAD gère pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4 US$ au prix de la recharge) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **19,14 US$ par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **17 crédits par jour**, environ 510 par mois (environ 51 US$ au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde acheté minimum est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt des frais de module, quel
que soit le montant : une fois par compte, pour un module que vous déployez et
payez vous-même (dans une solution, les frais d'une application : la première à
réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 US$ pour une recharge unique, et moins avec un plan
mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers
et le réseau sont partagés par chaque application du projet, de sorte qu'une
deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix
catalogue Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 1 GiB (chaud) | 13,14 US$ |
| Cloud NAT et réseau | 5 US$ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 US$ |
| **Total** | **environ 19,14 US$** |

### Comment cela se compare {#how-it-compares}

- Emby ne vend pas d'hébergement — il n'y a pas de "Cloud Emby" à comparer —
  donc la comparaison d'hébergement honnête est un VPS nu : la valeur par
  défaut d'Emby est plus légère que la classe 2 vCPU à ~24 US$/mois que ces
  fournisseurs citent, donc un niveau plus petit et moins cher des mêmes
  fournisseurs est suffisant.
- Séparément, et sur **n'importe quel** hôte, y compris RAD : la lecture
  principale d'Emby est gratuite, mais **Emby Premiere** — transcodage
  accéléré par le matériel, applications mobiles/TV complètes, DVR/TV en direct,
  synchronisation hors ligne — est un module complémentaire payant à 4,99 US$
  par mois, 54 US$ par an, ou 119 US$ une fois pour une licence à vie. Ce coût
  est le même qu'Emby fonctionne sur RAD, un VPS ou une machine de rechange à la
  maison.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Emby fonctionne dans **un projet que RAD gère pour vous**, vous avez une
deuxième option qui va bien au-delà de la mise à l'échelle à zéro : **supprimez
tout le projet et restaurez-le dans les 30 jours pour presque rien.** Cela
convient bien mieux à Emby dont vous n'avez besoin qu'occasionnellement —
études, démo, activité saisonnière — que de le faire fonctionner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.**
> Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou
> les ressources qu'il contient, sera utilisable après sa restauration, de sorte
> que la restauration ne peut pas être considérée comme un moyen fiable de
> récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir
> effectué des sauvegardes appropriées des données et de la configuration de
> l'application et de les avoir stockées en dehors du projet. Si une
> restauration échoue, ou si le projet restauré ne fonctionne pas, la solution
> de repli consiste à redéployer l'application (voir la section suivante) et à
> restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment ça marche.** La suppression d'un projet géré par RAD délie d'abord
  sa facturation, puis demande à Google de supprimer le projet. Google ne
  supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30
  jours. Comme la facturation est déjà déliée, rien n'est facturé pendant
  l'attente. Contrairement à la suppression d'un seul module, cela ne démantèle
  pas Cloud Run ou son réseau un par un — tout le projet, et tout ce qu'il
  contient, s'arrête simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30
  jours, le propriétaire du projet peut le restaurer. RAD demande à Google de
  réactiver le projet et de rattacher son compte de facturation, puis vous
  demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout
  est revenu. Comme rien n'a été détruit individuellement, cette mise à jour
  trouve les mêmes ressources déjà présentes — c'est une vérification, pas une
  reconstruction, et une mise à jour ne facture jamais les frais de module à
  nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque
  déploiement), donc une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et
  non les 51 US$ par mois pour le maintenir en fonctionnement.** Déployez Emby,
  utilisez-le pendant un certain temps, supprimez le projet. Restaurez-le la
  prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le
  à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une
  fois et les heures pendant lesquelles Emby était réellement en ligne.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (pas un
  projet que vous apportez et que RAD ne gère que pour la facturation), et vous
  le restaurez vous-même dans les 30 jours — après cela, Google le supprime
  définitivement. La restauration est admise comme la création d'un nouveau
  projet : votre solde de crédits achetés doit toujours dépasser le seuil du
  niveau (100 crédits pour le niveau sandbox que la plupart des utilisations
  d'étude et de démo conviennent). Google indique que la plupart des services
  sont à nouveau pleinement fonctionnels dans les 36 heures suivant une
  restauration.
- **Un véritable écart à vérifier.** Quoi que vous ayez indiqué à Emby pour
  votre bibliothèque multimédia — si elle se trouve dans le propre stockage de
  ce déploiement plutôt que dans une bibliothèque externe — suivez la même
  règle qu'ailleurs : copiez tout ce qui est irremplaçable avant de supprimer,
  car les objets Cloud Storage sans suppression logicielle activée ne
  survivent pas de manière fiable à la suppression d'un projet, même si le
  projet lui-même le fait.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

La configuration par défaut de Cloud Run d'Emby maintient une instance chaude
plutôt que de la mettre à l'échelle à zéro, afin d'éviter les délais de
démarrage à froid lorsque vous ouvrez l'application. L'option ci-dessus ne
s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois
que la fenêtre de 30 jours est passée, la façon d'arrêter de payer est de
supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds
  sont inclus) : 40 crédits (4,00 US$), et environ une heure, car RAD recrée le
  projet et les services partagés avant Emby. La suppression permet d'économiser
  de l'argent une fois qu'Emby resterait inutilisé pendant environ **7 jours ou
  plus** dans votre propre projet (environ 0,64 US$ par jour), ou environ **3
  jours ou plus** dans un projet géré par RAD (17 crédits par jour).
- **Supprimez tout ce qu'Emby utilise.** La configuration par défaut d'Emby ne
  comporte pas de base de données ou de VM séparée, donc sa suppression arrête
  essentiellement tous ses propres coûts d'exécution immédiatement.
- **Conservez d'abord vos données.** Vérifiez tout stockage que vous avez
  attaché pour votre bibliothèque multimédia et la propre configuration d'Emby
  avant de supprimer — le module lui-même ne contient aucune base de données
  nécessitant une exportation séparée.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous
  ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour
  une classe. Chaque participant dispose d'Emby dans son propre projet Google
  Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie
  par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque
  participant paie la sienne. Tout est supprimé à la fin de la session et les
  crédits non utilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute
  Emby pour un client à partir d'un portefeuille cloisonné qu'il finance, et
  règle directement avec le client. Si le portefeuille est faible, la
  facturation est suspendue et les données sont conservées, de sorte que
  personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le
  projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF,
NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud
Billing Catalog ; frais propres à RAD et estimations de crédits quotidiens de
[radmodules.dev/pricing](https://radmodules.dev/pricing) ;
[Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects)
pour les mécanismes et la fenêtre de pause/restauration.
[Tarification Emby Premiere](https://emby.media/premiere.html) pour les chiffres
de licence du module complémentaire ;

## 1. Vue d'ensemble {#1-overview}

Emby s'exécute sous la forme d'un conteneur unique sur Cloud Run v2. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Serveur multimédia, 1 vCPU / 1 Go par défaut, épinglé à une seule instance chaude |
| Persistance | Disque partagé (NFS) | Le répertoire `/config` (bases de données SQLite, métadonnées, plugins) se trouve sur le disque partagé du projet. Les sites créés avant que cela ne devienne la valeur par défaut le conservent dans un bucket Cloud Storage |
| Base de données | SQLite interne (intégré) | Pas de Cloud SQL — Emby conserve tout son état dans des fichiers SQLite sous `/config` |
| Secrets | Secret Manager | Mot de passe généré du premier administrateur, `admin` ; clé API optionnelle |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | `internal` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |
| Distribution des images | Artifact Registry | L'image `emby/embyserver` est mise en miroir avant le déploiement |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Il n'y a pas de base de données externe.** Emby stocke l'intégralité de sa bibliothèque — les bases de données SQLite, la configuration, les métadonnées, les illustrations, les plugins, le cache de transcodage et les journaux — sous un répertoire unique `/config`. Aucune instance Cloud SQL, aucun job `db-init` et aucun Redis ne sont provisionnés (`database_type = NONE`).
- **`/config` doit persister entre les révisions.** Un nouveau site conserve `/config` sur le disque partagé (`enable_nfs = true`), le projet en a donc besoin d'un : `Services_GCP` avec `create_network_filesystem = true`. Sans un `/config` persistant, chaque nouvelle révision démarre comme un nouveau serveur vide avec un nouveau compte `admin`.
- **Un site dont la bibliothèque se trouve dans le bucket y reste.** Une mise à jour ne déplace pas les fichiers, quoi qu'en dise `enable_nfs`. Reportez-vous à la section C pour savoir comment en déplacer un.
- **Le conteneur écoute sur le port 8096.** Cloud Run achemine le trafic HTTP vers le port Web/API par défaut d'Emby. L'interface utilisateur Web est accessible sur `/web` (et `/`). Contrairement à Jellyfin, Emby n'a **pas de point de terminaison de santé HTTP sans authentification confirmé et documenté** — un test sur un conteneur en direct a révélé que `/health` renvoie `404` tandis que `/` répond `302` à l'interface utilisateur Web —, de sorte que les deux sondes utilisent par défaut une vérification **TCP** sur le port 8096 au lieu d'un chemin HTTP supposé.
- **L'administrateur existe avant que le site ne soit accessible.** Un nouveau site démarre avec l'administrateur `admin` et un mot de passe généré dans Secret Manager (sortie `admin_password_secret`), afin qu'aucun visiteur ne puisse le revendiquer. Un site existant conserve ses comptes et ses mots de passe ; pour lui, ce secret n'est pas utilisé. Un serveur existant dont la configuration n'a jamais été achevée constitue l'exception : ouvrez-le dès maintenant et créez vous-même l'administrateur. Le conteneur enregistre un avertissement pour un tel serveur.
- **Une seule instance chaude est la valeur par défaut.** `min_instance_count = 1` maintient le serveur multimédia chaud (évitant la latence de démarrage à froid au milieu d'un flux) et `max_instance_count = 1` conserve une bibliothèque SQLite partagée unique sur un seul volume. **N'exécutez pas de réplicas multiples** — des écritures simultanées sur un même fichier SQLite corrompraient la bibliothèque.
- **Cloud Run est idéal pour une utilisation légère ou de démonstration.** La latence de GCS FUSE combinée au modèle d'exécution sans état et avec délai d'attente par requête de Cloud Run rend cette variante bien adaptée à l'évaluation et à un usage personnel léger — mais **pas** au transcodage intensif ou à de nombreux flux simultanés. Pour une bibliothèque multimédia réelle, déployez [Emby_GKE](Emby_GKE.md) avec un PVC en mode bloc.
- **L'authentification par clé API est optionnelle et désactivée par défaut.** `enable_api_key = false`. L'authentification principale s'effectue par compte utilisateur et mot de passe ; les clés API par application sont créées dans l'application sous **Dashboard → API Keys**. La valeur générée par Secret Manager est injectée en tant que `EMBY_API_KEY` — pour les administrateurs qui souhaitent un identifiant stable à fournir aux clients API externes, et non un élément qu'Emby lit lui-même au démarrage.
- **Emby Premiere est un niveau payant distinct et optionnel.** Il n'a aucune incidence sur la réussite du déploiement de ce module ou sur le fonctionnement de la diffusion en continu de base — il restreint uniquement les fonctionnalités optionnelles de client, de DVR ou de transcodage matériel que l'administrateur pourra débloquer ultérieurement.
- **Un seul conteneur utilise les données à la fois.** L'application conserve ses données dans un fichier que deux conteneurs ne doivent pas utiliser simultanément. Un petit conteneur supplémentaire (`rad-one-owner`) s'en charge. Lors d'une mise à jour, le nouveau conteneur attend que l'ancien se soit arrêté, de sorte que le site est inaccessible pendant une courte période (environ 20 à 45 secondes dans les applications mesurées). Au plus un conteneur s'exécute, également avec un `max_instance_count` plus élevé. Si une mise à jour échoue, l'ancienne version continue de s'exécuter ou récupère les données. La **première** mise à jour d'un site antérieur à cette modification est plus longue : environ 7 minutes, le site étant inaccessible pendant environ 2 minutes, en deux étapes. Ne définissez pas manuellement le dimensionnement à plus d'un conteneur, ne divisez pas les visiteurs entre deux versions et ne revenez pas à une version dépourvue du conteneur supplémentaire. Avec `min_instance_count = 0`, le site peut mettre jusqu'à environ 4 minutes pour répondre après une sortie de veille, environ 1 fois sur 3 ; consultez le guide App_CloudRun.

> **Cloud Run vs GKE — choisissez la bonne infrastructure pour votre bibliothèque.**
> **Cloud Run (ce module)** monte `/config` depuis le disque partagé. C'est simple, cela se dimensionne à une seule instance chaude et c'est idéal pour une démonstration ou une petite bibliothèque personnelle avec un streaming de lecture directe occasionnel. La latence d'un disque réseau et le modèle de délai d'attente par requête en font un choix peu judicieux pour le transcodage en direct ou le streaming multi-utilisateur intensif. **[Emby_GKE](Emby_GKE.md)** s'exécute sous la forme d'un StatefulSet avec un véritable **PVC en mode bloc** à `/config`, offrant des sémantiques de système de fichiers correctes pour SQLite et le cache de transcodage — le choix recommandé pour un serveur multimédia de production, avec NFS en option pour les grandes bibliothèques multimédias.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de
services et de ressources sont rapportés dans les [Sorties](#5-outputs) du
déploiement.

### A. Cloud Run — le service Emby {#a-cloud-run--the-emby-service}

Emby s'exécute en tant que service Cloud Run v2. Comme la bibliothèque est un
stockage SQLite unique sur un seul volume, le service est épinglé à une
instance plutôt que d'être mis à l'échelle automatiquement. Chaque déploiement
crée une révision immuable ; le trafic peut être réparti entre les révisions
pour des déploiements sûrs.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le
  trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence,
l'environnement d'exécution et la répartition du trafic.

### B. Persistent configuration store (SQLite on `/config`) {#b-persistent-configuration-store-sqlite-on-config}

Emby n'a **pas de base de données externe**. Tout son état — la médiathèque SQLite et
les bases de données de lecture, la configuration, les métadonnées et illustrations en cache,
les plugins installés, le cache de transcodage et les journaux — réside sous `/config`
(`EMBY_CONFIG_DIR = /config`). Il n'y a pas d'instance Cloud SQL, pas d'Auth Proxy,
et pas de job d'initialisation pour créer un schéma ; Emby crée et migre ses propres
bases de données SQLite au premier démarrage.

Puisque tout ce qui importe est un fichier sous `/config`, persister ce répertoire
revient **à** persister l'ensemble du serveur. Sur Cloud Run, il se trouve sur le disque partagé, et sur
les anciens sites, dans un bucket Cloud Storage (voir ci-dessous).

- **Inspecter la configuration montée sur la révision en cours d'exécution :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].volumeMounts)'
  ```

### C. Where `/config` lies — shared disk or bucket {#c-where-config-lies--shared-disk-or-bucket}

| Site | `/config` |
|---|---|
| Nouveau | Le disque partagé, dossier `/share/<service-name>` |
| Nouveau, avec `enable_nfs = false` | Le bucket |
| Existant, bibliothèque dans le bucket | Le bucket, quel que soit le paramètre |
| Existant, bibliothèque sur le disque partagé | Le disque partagé. `enable_nfs = false` est refusé : cela supprimerait le dossier |

Chaque plan vérifie cela dans le service en cours d'exécution, ou dans le bucket lorsqu'il n'y a pas de service. S'il ne peut pas
être lu, le plan s'arrête et rien n'est modifié.

**Déplacer un site du bucket vers le disque partagé** passe par une sauvegarde et un nouveau site :

1. Redémarrez l'ancien site, puis exécutez son job `SERVICE-files-export`.
2. Créez un nouveau site (un autre nom de locataire ou d'application) avec `deploy_application = false`.
3. Copiez le dossier `files/` de l'ancien bucket de sauvegardes dans le bucket de sauvegardes du nouveau site.
4. Définissez `deploy_application = true` et `enable_backup_import = true`, et mettez à jour le nouveau site. Laissez le paramètre de
   fichier de sauvegarde sur sa valeur par défaut. Les fichiers vont sur le disque partagé, et les utilisateurs se connectent avec leurs anciens mots de passe.
5. Définissez `enable_backup_import = false`. Supprimez l'ancien site uniquement lorsque le nouveau affiche tout.

Un bucket **Cloud Storage** (suffixe de nom `storage`) est créé pour chaque site. Sur un site qui utilise le disque
partagé, il reste vide : laissez-le tel quel. Le bucket est de classe
`STANDARD`, `force_destroy = true`, versioning désactivé, avec
`public_access_prevention = enforced`. Des buckets supplémentaires peuvent être déclarés via
`storage_buckets`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/        # bucket name is in the Outputs
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les options de montage GCS FUSE et CMEK.

### D. Première connexion et médiathèque {#d-first-sign-in--the-media-library}

L'assistant de configuration est déjà terminé lorsqu'Emby s'ouvre. Connectez-vous à `/web` (ou `/`) en tant que
`admin` avec le mot de passe provenant du secret nommé dans la sortie `admin_password_secret`, changez-le et ajoutez
les médiathèques (Films, Séries, Musique, Photos) dans le **Dashboard** (Tableau de bord).

Les médiathèques pointent vers des chemins à l'intérieur du conteneur. Sur Cloud Run, les médias sont servis
à partir de montages GCS FUSE supplémentaires (`gcs_volumes`) ; pour les grandes médiathèques,
préférez la variante GKE avec un stockage par blocs ou NFS.

- **Accéder à l'interface web :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(status.url)'
  # open <url>/web in a browser (requires ingress=all or an LB/IAP path)
  ```

### E. Secret Manager et la clé API facultative {#e-secret-manager--the-optional-api-key}

Le module génère toujours un secret : le mot de passe du premier administrateur
(`secret-<prefix>-<app>-admin-password`, sortie `admin_password_secret`). Il est lu
uniquement tant que le site n'a pas d'administrateur : modifier le secret ne modifie pas le
mot de passe dans Emby, et un mot de passe modifié dans Emby n'est pas réécrit. Il n'y a pas
de clé de chiffrement ou de JWT à gérer. Lorsque `enable_api_key = true`, le module
génère une valeur aléatoire de 32 caractères et la stocke dans Secret Manager sous le nom
`secret-<prefix>-<app>-api-key`, injectée dans le conteneur en tant que `EMBY_API_KEY`.
Emby lui-même n'a pas de variable d'environnement qui consomme cela au démarrage — la seule façon d'obtenir une
clé API utilisable dans Emby est de le faire dans l'application sous **Dashboard → API Keys** (Tableau de bord → Clés API) ; ce secret
existe en tant que cran stable, adossé à Secret Manager, que les opérateurs peuvent référencer
de l'extérieur. L'authentification principale reste celle des
comptes utilisateurs.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut `ingress_settings = "internal"`, le service n'est donc accessible que depuis le VPC —
approprié pour un serveur multimédia privé. Définissez `ingress_settings = "all"` pour une URL
publique `run.app`, ou superposez un équilibreur de charge HTTPS externe avec un
domaine personnalisé, Cloud CDN et Cloud Armor. Le contrôle d'égression VPC
gouverne la connectivité sortante.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de
  charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les journaux de conteneur sont acheminés vers Cloud Logging ; les métriques
Cloud Run sont acheminées vers Cloud Monitoring, avec des tests de
disponibilité et des politiques d'alerte facultatifs.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de
  bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Emby {#3-emby-application-behaviour}

> **Un site qui conserve `/config` dans le bucket : des modifications récentes peuvent manquer après un crash ou dans une sauvegarde.** La base de
> données active, avec sa bibliothèque, ses utilisateurs et son historique de lecture, réside alors dans un bucket Cloud Storage, et le bucket reçoit les modifications après que l'application les a
> effectuées. Mesuré : un nouvel utilisateur n'était toujours pas dans le bucket après une demi-heure, et un site restauré à partir d'une sauvegarde de
> ce moment-là n'avait pas cet utilisateur. Un redémarrage normal a conservé un utilisateur créé quelques secondes avant, et a intégré les modifications
> dans le bucket. Redémarrez donc le site avant une sauvegarde importante, et déplacez-le vers le disque partagé (section 2 C).

- **Pas de job d'initialisation.** Emby n'a pas besoin d'étape `db-init` — il crée et
  migre ses propres bases de données SQLite sous `/config` lors de son premier démarrage. Laissez
  `initialization_jobs` vide, sauf si vous avez des tâches de chargement de données personnalisées.
- **Première connexion.** Connectez-vous en tant que `admin` avec le mot de passe généré, modifiez-le et ajoutez
  les bibliothèques. Si le conteneur ne peut pas déterminer s'il existe un administrateur, il s'arrête
  et redémarre au lieu d'ouvrir le site.
- **`/config` est la source de vérité unique — conservez-le.** Tout l'état de la bibliothèque se trouve sur
  le volume `/config`. La suppression de ce dossier ou de ce bucket efface
  la bibliothèque, les plugins et les utilisateurs. Réservez Cloud Run à un usage léger ou de démonstration et confiez
  une grande bibliothèque à la variante GKE avec bloc-PVC.
- **L'image personnalisée est un wrapper léger.** Le Dockerfile est
  `ARG EMBY_VERSION=4.10.0.15` / `FROM emby/embyserver:${EMBY_VERSION}`, plus un script
  de point d'entrée qui crée l'administrateur d'un nouveau site, de sorte que
  `image_source = "custom"` et le module socle la répliquent dans Artifact Registry
  (`enable_image_mirroring = true`). `application_version = "latest"` résout vers la
  `4.10.0.15` épinglée via l'argument de build `EMBY_VERSION` spécifique à l'application — elle n'est **pas**
  écrasée par l'injection générique `APP_VERSION` du module socle. Une vérification locale
  `docker build` + `docker run` a confirmé que l'image démarre proprement sur
  seulement `EMBY_CONFIG_DIR` et atteint la logique de démarrage réelle d'Emby Server.
- **Pas de chemin de santé dédié — sondes TCP.** Les sondes de démarrage et de vivacité utilisent toutes deux une
  vérification **TCP** sur le port 8096, qui réussit dès que l'écouteur d'Emby se lie.
  Un test en direct a confirmé que `/health` renvoie `404` (aucun point de terminaison de ce type) tandis que `/`
  répond `302` à l'interface utilisateur web — excluant un chemin HTTP comme cible de sonde,
  contrairement à Jellyfin qui documente un `/health` fonctionnel.
- **Le transcodage est gourmand en CPU et sans GPU.** Cloud Run ne disposant pas de GPU, privilégiez
  les clients de lecture directe. Dimensionnez `cpu_limit` à la hausse pour le transcodage en direct et `memory_limit`
  pour les bibliothèques volumineuses.
- **Inspectez l'image et les montages de la révision en cours d'exécution :**
  ```bash
  gcloud run services describe <service-name> \
    --region "$REGION" --project "$PROJECT" \
    --format='value(spec.template.spec.containers[0].image)'
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la
plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour
Emby sont listés ; toutes les autres entrées sont héritées de
[App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(obligatoire)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails auxquels sont accordés l'accès au projet et les alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `emby` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Emby Media Server` | Nom lisible par l'homme affiché dans la console. |
| `description` | _(défini)_ | Description du service, y compris la note de licence Premiere. |
| `application_version` | `latest` | Tag de l'image Emby ; `latest` épingle à `4.10.0.15` via l'argument de build `EMBY_VERSION`. |
| `enable_api_key` | `false` | Générer une clé API aléatoire dans Secret Manager (`EMBY_API_KEY`). Recommandé pour tout déploiement accessible en dehors du VPC. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par instance ; augmentez pour le transcodage en direct. |
| `memory_limit` | `1Gi` | Mémoire par instance ; augmentez pour les grandes bibliothèques. |
| `min_instance_count` | `1` | Gardez 1 pour rester chaud et éviter les démarrages à froid en milieu de flux. |
| `max_instance_count` | `1` | **Gardez à 1.** Une bibliothèque SQLite partagée sur un seul volume — ne jamais exécuter plusieurs réplicas. |
| `container_port` | `8096` | Port web/API d'Emby. |
| `execution_environment` | `gen2` | Gen2 requis pour GCS FUSE et les montages NFS. |
| `timeout_seconds` | `300` | Durée maximale de la requête (0 à 3600 secondes). |
| `enable_cloudsql_volume` | `false` | Emby n'a pas de Cloud SQL — laissez `false`. |
| `container_protocol` | `http1` | HTTP/1.1 ; `h2c` uniquement pour HTTP/2 en clair. |
| `enable_image_mirroring` | `true` | Mettre en miroir `emby/embyserver` dans Artifact Registry. |
| `traffic_split` | `[]` | Répartir le trafic entre les révisions pour des déploiements échelonnés. |
| `max_revisions_to_retain` | `7` | Inerte dans ce module ; la fondation gère la rétention des révisions. |

### Groupe 5 — Contrôle d'accès et d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `internal` | `internal` maintient le serveur privé au niveau du VPC ; définissez `all` pour une URL publique. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via le VPC. |
| `enable_iap` | `false` | Exiger la connexion Google devant Emby. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets injectés dans la révision. |
| `secret_environment_variables` | `{}` | Mappage de la variable d'environnement → nom du secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC) : lance le job `SERVICE-files-export`. Il écrit `/config` du disque partagé dans une archive, `backups/backup-<time>.tar.gz`, avec une copie vérifiée de chaque base de données SQLite. Sur un site qui conserve `/config` dans le bucket, il copie à la place les fichiers du bucket vers `files/storage/` du bucket de sauvegardes (pas d'archive). |
| `backup_retention_days` | `7` | Conservation ; à augmenter pour la production. |
| `enable_backup_import` / `backup_source` / `backup_uri` / `backup_format` | options de restauration | Restauration au déploiement, uniquement sur un site **neuf** : le job `SERVICE-files-import` replace l'archive sur le disque partagé, et uniquement dans un dossier ne contenant aucun fichier (sur un site en cours d'exécution, il s'arrête avec une erreur et ne modifie rien). La sauvegarde d'un site qui conservait `/config` dans le bucket n'a pas d'archive : copiez son dossier `files/` dans le nouveau bucket de sauvegardes, laissez le paramètre du fichier de sauvegarde sur sa valeur par défaut, et ses fichiers iront sur le disque partagé. Voir *A site that has only buckets* dans [App_CloudRun](App_CloudRun.md). *Lu à partir du code ; non exécuté en direct.* |

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard Cloud Build / Cloud Deploy d'App_CloudRun — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — Initialisation personnalisée et SQL {#group-9--custom-initialization--sql}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`, `custom_sql_scripts_use_root` — **non applicable à Emby** (pas de base de
données SQL) ; conservé pour la compatibilité de la fondation. Héberge également
`nfs_instance_name` / `nfs_instance_base_name` pour la découverte NFS.

### Groupe 10 — Équilibreur de charge, CDN et rétention d'images {#group-10--load-balancer-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner le LB HTTPS global + Cloud Armor WAF. |
| `admin_ip_ranges` | `[]` | Plages CIDR exemptées des règles WAF. |
| `application_domains` | `[]` | Noms de domaine personnalisés pour le LB HTTPS. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend du LB HTTPS. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner le bucket Emby `storage` (créé automatiquement) et d'autres éventuels. |
| `storage_buckets` | `[]` | Buckets GCS supplémentaires au-delà du bucket `storage` provisionné automatiquement. |
| `enable_nfs` | `true` | Conserver `/config` d'un **nouveau** site sur le disque partagé. Un site existant reste là où se trouve sa bibliothèque (section 2 C). |
| `nfs_mount_path` | `/config` | Toujours `/config` lorsque le disque partagé contient les données d'Emby. Un autre chemin ne compte que pour un site de type bucket qui utilise le disque partagé pour les médias. |
| `gcs_volumes` | `[]` | montages de volumes GCS FUSE supplémentaires, par exemple pour les médias. Le bucket `/config` d'un site de type bucket est ajouté automatiquement. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixé à `NONE` par Emby_Common — Emby utilise SQLite embarqué, pas Cloud SQL. |
| `database_password_length` | `32` | Inerte ; transféré pour la compatibilité de la fondation. |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | désactivé | Non applicable — pas de base de données SQL. |
| `db_*_env_var_name` / `service_url_env_var_name` | `""` | Alias de variables d'environnement supplémentaires facultatifs ; laisser vide pour Emby. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Emby n'a pas besoin de job d'initialisation ; fournir uniquement pour les tâches de chargement de données personnalisées. |
| `cron_jobs` | `[]` | Jobs Cloud Run facultatifs pour les tâches de maintenance. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | TCP 8096, délai 15s | Sonde de démarrage ; TCP car Emby n'a pas de chemin de santé confirmé. |
| `liveness_probe` | TCP 8096, délai 30s | Sonde de vivacité. |
| `startup_probe_config` | `{ enabled = true }` | Sonde de démarrage structurée alternative. |
| `health_check_config` | `{ enabled = true }` | Sonde de vivacité structurée alternative. |
| `uptime_check_config` | `{ enabled=false }` | Test de disponibilité Cloud Monitoring. |
| `alert_policies` | `[]` | Politiques d'alerte métrique. |

### Groupe 23 — VPC Service Controls et journalisation d'audit {#group-23--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | `[]` / `true` | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Renvoyés en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `emby_url` | URL du service pour l'interface web / API Emby (interne au VPC lorsque `ingress_settings = internal`). |
| `service_location` | Région où s'exécute le service. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du balanceur de charge HTTPS externe (lorsqu'il est activé). |
| `storage_buckets` | Buckets Cloud Storage créés (y compris le bucket `storage`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms de tous les jobs d'installation (vide pour un déploiement Emby par défaut). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (`admin`). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — un `gen1` runtime avec des montages NFS/GCS, l'IAP sans identités autorisées, un `container_port`/`backup_retention_days`/`timeout_seconds` hors plage. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur par défaut judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| Le dossier sur le disque partagé, ou le bucket `/config` | Ne jamais supprimer | Critique | Il contient la bibliothèque SQLite, les utilisateurs et les métadonnées ; le supprimer efface l'intégralité du serveur. |
| `max_instance_count` | `1` | Critique | Plusieurs réplicas écrivent dans un seul fichier SQLite et corrompent la bibliothèque. |
| `enable_backup_import` | `false` sauf en cas de restauration sur un nouveau site | Critique | Sur un site en cours d'exécution, qui contient déjà des fichiers, le job d'importation `SERVICE-files-import` s'arrête avec une erreur et la mise à jour échoue ; rien n'est modifié. Il ne se restaure que sur un nouveau site. |
| `execution_environment` | `gen2` | Élevé | Gen1 ne peut monter ni le disque partagé ni un bucket, donc `/config` ne persiste jamais. |
| `min_instance_count` | `1` | Élevé | Les démarrages à froid avec mise à l'échelle à zéro interrompent les flux en cours et rechargent la bibliothèque. |
| `memory_limit` | `1Gi` (à augmenter pour les grandes bibliothèques) | Élevé | Trop peu de mémoire provoque une erreur OOM-kill du serveur lors de l'analyse ou du transcodage d'une grande bibliothèque. |
| `cpu_limit` | `1000m` (à augmenter pour le transcodage) | Élevé | Le transcodage en direct sur Cloud Run (sans GPU) sature le CPU ; préférez la lecture directe. |
| Transcodage lourd / nombreux flux | Utiliser [Emby_GKE](Emby_GKE.md) | Élevé | La latence de GCS FUSE et les délais d'attente des requêtes Cloud Run font de Cloud Run un choix inadapté pour le streaming intensif. |
| Type `startup_probe`/`liveness_probe` | `TCP` (par défaut) | Élevé | Un chemin HTTP `/health` supposé renvoie une erreur 404 sur Emby (vérifié en direct) — une sonde HTTP ici ne passerait jamais. |
| `ingress_settings` | `internal` sauf s'il est public | Moyen | `all` expose le serveur multimédia à Internet — associez-le à IAP ou Cloud Armor. |
| `backup_retention_days` | `7` (à augmenter pour la prod) | Moyen | Trop court pour récupérer un instantané de bibliothèque plus ancien. |
| Premier administrateur | Se connecter en tant que `admin` et changer le mot de passe généré | Moyen | Le mot de passe reste lisible dans Secret Manager pour toute personne ayant accès aux secrets du projet tant qu'il n'est pas modifié dans Emby. |
| `enable_api_key` | Comprendre qu'il est réservé à l'opérateur | Faible | Emby ne lit jamais `EMBY_API_KEY` au démarrage — créez des clés d'API intégrées à l'application sous Dashboard → API Keys pour l'authentification REST réelle d'Emby. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à Emby partagée avec la variante GKE est décrite dans **[Emby_Common](Emby_Common.md)**. Pour un guide pratique, consultez le [lab Emby_CloudRun](../labs/Emby_CloudRun.md).

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Emby sur Cloud Run](../labs/Emby_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Emby sur GKE Autopilot](Emby_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Emby Common — Configuration d'application partagée](Emby_Common.md) — la configuration partagée par les deux cibles de déploiement.
