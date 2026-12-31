---
title: "Emby sur GKE Autopilot"
description: "Référence de configuration pour déployer Emby sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Emby_GKE.md @ 3ab7d334 sha256:eb6d9328e03f -->

# Emby sur GKE Autopilot {#emby-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Emby_GKE.png" alt="Emby on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Emby est un serveur multimédia auto-hébergé permettant d'organiser et de diffuser vos films, séries TV, musiques et photos, avec des applications clientes pour la plupart des téléviseurs, téléphones et navigateurs. La lecture de base, le streaming sans transcodage et l'assistant de configuration sont gratuits — aucune clé de licence ni aucun compte emby.media ne sont nécessaires pour démarrer ou parcourir le contenu. Emby Premiere, un module complémentaire payant acheté séparément dans l'application, restreint le transcodage accéléré par matériel, les applications mobiles/TV complètes, la fonction DVR/TV en direct et la synchronisation hors ligne. Cela diffère de Jellyfin (également présent dans ce catalogue), un fork communautaire du code source d'origine d'Emby Server qui est entièrement open source sans niveau payant équivalent. Ce module déploie Emby sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Emby et sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Emby sur RAD, et comment cela se compare {#what-emby-costs-on-rad-and-how-that-compares}

**Le module Emby sur GKE Autopilot de RAD coûte environ 42,08 $ US par mois.** Un serveur autogéré est moins cher en espèces, mais vous devez alors gérer le système d'exploitation, les correctifs de sécurité et les mises à niveau vous-même. Pour le coût le plus bas, le [guide Cloud Run](Emby_CloudRun.md) exécute le même Emby pour environ 19,14 $ US par mois. Les chiffres sont valables au 8 octobre 2026 ; les sources sont listées à la fin de cette section.

Si vous n'en avez besoin qu'occasionnellement — études, démo, activité saisonnière — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que les 42,08 $ US deviennent quelques dollars par mois. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet que RAD gère pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 75 crédits (7,50 $ US au prix de la recharge) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **42,08 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **75 crédits par jour**, environ 2 250 par mois (environ 225 $ US au prix de la recharge ; estimé à partir des prix catalogue de Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est détenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ US par mois) et la fondation partagée du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que le chiffre du projet propre suppose. Il est estimé à partir des prix catalogue de Google, car il n'y a pas encore suffisamment d'historique GKE géré par RAD pour le mesurer, de sorte que la confirmation de déploiement ne le cite pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge ponctuelle, et moins pour un forfait mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 1 Gio | 36,08 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **environ 42,08 $ US** |

### Comment cela se compare {#how-it-compares}

- Emby ne vend pas d'hébergement — il n'y a pas de "Emby Cloud" à comparer — donc la comparaison honnête d'hébergement est un VPS nu : la valeur par défaut d'Emby est plus légère que la classe 2 vCPU à ~24 $ US/mois que ces fournisseurs citent, donc un niveau plus petit et moins cher des mêmes fournisseurs est suffisant.
- Séparément, et sur **n'importe quel** hôte, y compris RAD : la lecture de base d'Emby est gratuite, mais **Emby Premiere** — transcodage accéléré par le matériel, applications mobiles/TV complètes, DVR/TV en direct, synchronisation hors ligne — est un module complémentaire payant à 4,99 $ US par mois, 54 $ US par an, ou 119 $ US une fois pour une licence à vie. Ce coût est le même, qu'Emby fonctionne sur RAD, un VPS ou une machine de rechange à la maison.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Emby fonctionne dans **un projet que RAD gère pour vous**, vous avez une deuxième option qui va bien
au-delà de la mise à l'échelle à zéro : **supprimez l'ensemble du projet et restaurez-le dans les 30 jours pour presque
rien.** Cela convient bien mieux à Emby dont vous n'avez besoin qu'occasionnellement — études, démo, activité
saisonnière — que de le faire fonctionner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. La restauration ne peut donc pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment ça marche.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google
  de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable,
  pendant 30 jours. Comme la facturation est déjà dissociée, rien n'est facturé pendant cette attente. Contrairement
  à la suppression d'un module, cela ne supprime pas le pod GKE ou son réseau un par un — l'ensemble du projet,
  et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet
  peut le restaurer. RAD demande à Google de récupérer le projet et de rattacher son compte de facturation,
  puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Parce que
  rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est
  une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 225 $ US par mois pour le maintenir en fonctionnement.** Déployez Emby, utilisez-le
  pendant un certain temps, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et
  supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez les frais de module qu'une seule fois et
  les heures pendant lesquelles Emby était réellement en ligne.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (pas un projet que vous apportez et que RAD ne gère
  que pour la facturation), et vous le restaurez vous-même dans les 30 jours — après cela, Google le supprime
  définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés
  doit toujours dépasser le seuil du niveau (100 crédits pour le niveau sandbox que la plupart des utilisations d'étude et de démo
  conviennent). Google indique que la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.
- **Un véritable point à vérifier.** Tout ce que vous avez pointé Emby pour votre bibliothèque multimédia —
  si elle se trouve dans le propre stockage de ce déploiement plutôt que dans une bibliothèque externe — suivez la
  même règle qu'ailleurs : copiez tout ce qui est irremplaçable avant de supprimer, car les objets Cloud Storage
  sans suppression logicielle activée ne survivent pas de manière fiable à la suppression d'un projet, même si le
  projet lui-même le fait.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE maintient au moins un pod en cours d'exécution, il ne se met donc jamais à l'échelle à zéro de lui-même. L'option ci-dessus
ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la fenêtre de 30 jours passée,
la façon d'arrêter de payer est de supprimer le déploiement et de le déployer à nouveau lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) : 75 crédits (7,50 $ US), et environ une heure, car RAD recrée le projet et les services partagés avant Emby. La suppression permet d'économiser de l'argent une fois qu'Emby resterait inutilisé
  pendant environ **6 jours ou plus** dans votre propre projet (environ 1,40 $ US par jour), ou environ
  **1 jour ou plus** dans un projet géré par RAD (75 crédits par jour).
- **Supprimez tout ce qu'Emby utilise.** La configuration par défaut d'Emby n'inclut pas de base de données ou de VM séparée, donc sa suppression arrête pratiquement tous ses propres coûts d'exécution immédiatement.
- **Conservez d'abord vos données.** Vérifiez tout stockage que vous avez attaché pour votre bibliothèque multimédia et la propre configuration d'Emby avant de supprimer — le module lui-même ne contient aucune base de données nécessitant une exportation séparée.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous entrez les
  paramètres à nouveau lorsque vous déployez.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose
  d'Emby dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie
  par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne.
  Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute Emby pour un client à partir d'un
  portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible,
  la facturation est suspendue et les données sont conservées, afin que personne ne reçoive de frais inattendus. À la fin, le
  partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR,
par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ;
frais propres de RAD et estimations de crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ;
[Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects)
pour les mécanismes et la fenêtre de pause/restauration. [Tarification Emby Premiere](https://emby.media/premiere.html) pour les chiffres de licence du module complémentaire ;

## 1. Vue d'ensemble {#1-overview}

Emby s'exécute en tant que charge de travail avec état (stateful). Sur GKE, c'est **l'emplacement recommandé pour une véritable médiathèque** : un StatefulSet adossé à un véritable **PVC en mode bloc** sur `/config` offre des sémantiques de système de fichiers POSIX correctes pour SQLite et le cache de transcodage. Le déploiement orchestre un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pod de type StatefulSet, 1 vCPU / 1 Go par défaut |
| Persistance | Persistent Disk (PVC en mode bloc) | `/config` sur un PVC par pod — le stockage recommandé pour SQLite + le cache de transcodage |
| Base de données | SQLite interne (intégrée) | Pas de Cloud SQL — Emby conserve tout son état dans des fichiers SQLite sous `/config` |
| Stockage d'objets / de fichiers | Cloud Storage (GCS FUSE) / Filestore (NFS) | Optionnel, pour les grandes médiathèques |
| Secrets | Secret Manager | Mot de passe généré du premier administrateur, `admin` ; clé API optionnelle |
| Ingress | Cloud Load Balancing | `LoadBalancer` par défaut (serveur interactif orienté client) ; domaine personnalisé + certificat géré en option |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Il n'y a pas de base de données externe.** Emby stocke la totalité de son état — la bibliothèque SQLite et les bases de données de lecture, la configuration, les métadonnées et illustrations en cache, les plugins, le cache de transcodage et les journaux — sous `/config`. Aucune instance Cloud SQL, aucun job `db-init` et aucun Redis n'est utilisé (`database_type = NONE` ; les variables Redis du socle sont sans effet pour Emby).
- **Un PVC en mode bloc sur `/config` est configuré par défaut et doit le rester.** `stateful_pvc_enabled = true` (la valeur par défaut) résout la charge de travail en un **StatefulSet** avec un PVC par pod monté sur `/config`, et le volume de stockage GCS se désactive automatiquement pour éviter un double montage. Le stockage par blocs réel offre les sémantiques de système de fichiers correctes dont SQLite et le cache de transcodage ont besoin ; GCS FUSE ne peut pas héberger les bases de données SQLite d'Emby.
- **Le conteneur écoute sur le port 8096.** Le port web/API d'Emby est défini par Emby_Common. L'interface utilisateur web est exposée sur `/web` (et `/`). Contrairement à Jellyfin, Emby **ne dispose d'aucun point de terminaison de santé HTTP non authentifié confirmé et documenté** — un test de conteneur en cours d'exécution a révélé que `/health` renvoie `404` tandis que `/` répond `302` à l'interface utilisateur web —, de sorte que les deux sondes utilisent par défaut une vérification **TCP** sur le port 8096 au lieu d'un chemin HTTP supposé.
- **L'administrateur existe avant que le site ne soit accessible.** Un nouveau site démarre avec l'administrateur `admin` et un mot de passe généré dans Secret Manager (sortie `admin_password_secret`), afin qu'aucun visiteur ne puisse se l'approprier. Un site existant conserve ses comptes et ses mots de passe ; pour celui-ci, ce secret n'est pas utilisé. Un serveur existant dont l'installation n'a jamais été finalisée constitue l'exception : ouvrez-le dès maintenant et créez l'administrateur vous-même. Le conteneur journalise un avertissement pour un tel serveur.
- **Un seul réplica.** `min_instance_count = 1` / `max_instance_count = 1` — une bibliothèque SQLite partagée sur un seul volume. **N'exécutez pas de réplicas multiples** ; des écritures simultanées sur un même fichier SQLite corrompraient la bibliothèque.
- **NFS est optionnel, pour les grandes bibliothèques.** `enable_nfs = false` par défaut. Activez-le pour monter un volume Filestore partagé pour une collection multimédia volumineuse qui dépasse la capacité d'un seul PVC.
- **L'authentification par clé API est optionnelle et désactivée par défaut.** `enable_api_key = false`. L'authentification principale s'effectue par compte utilisateur et mot de passe ; les clés API par application se créent dans l'application sous **Dashboard → API Keys** (Tableau de bord → Clés API). La valeur générée dans Secret Manager est injectée en tant que `EMBY_API_KEY` — pour les opérateurs qui souhaitent disposer d'un identifiant stable à transmettre à des clients API externes, et non d'une valeur lue par Emby au démarrage.
- **Emby Premiere est un palier payant distinct et optionnel.** Il n'a aucune incidence sur la réussite du déploiement de ce module ni sur le bon fonctionnement de la diffusion de flux principale — il sert uniquement à déverrouiller des fonctionnalités optionnelles de client, de DVR ou de transcodage matériel que l'opérateur pourra activer ultérieurement.

> **GKE vs Cloud Run — GKE est le serveur multimédia de production.**
> **GKE (ce module)** exécute Emby sous forme de StatefulSet avec un véritable **PVC en mode bloc** sur `/config`, offrant de véritables sémantiques POSIX pour SQLite et le cache de transcodage, ainsi qu'un stockage **NFS** optionnel pour les grandes médiathèques — le choix recommandé pour un véritable serveur multimédia de transcodage multi-utilisateur. **[Emby_CloudRun](Emby_CloudRun.md)** monte `/config` à partir d'un compartiment GCS via FUSE ; cette solution est plus simple et moins coûteuse pour une démo ou une petite bibliothèque personnelle, mais la latence de FUSE et le modèle de délai d'attente par requête en font un choix inadapté pour le transcodage en direct ou la diffusion en continu intensive.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Emby {#a-gke-autopilot--the-emby-workload}

Les pods Emby sont planifiés sur Autopilot, qui facture le CPU/la mémoire que les pods
demandent réellement. Avec un PVC de bloc, la charge de travail est un StatefulSet avec une identité de pod stable
et des redémarrages ordonnés.

- **Console :** Kubernetes Engine → Charges de travail → sélectionnez la charge de travail Emby pour voir
  les pods, les événements et le StatefulSet. Kubernetes Engine → Services et Ingress affiche
  l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,statefulset,pvc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" <pod-name>
  ```

Voir [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail
(Déploiement vs StatefulSet) sont gérés.

### B. Stockage de configuration persistant (SQLite sur le PVC) {#b-persistent-configuration-store-sqlite-on-the-pvc}

Emby n'a **pas de base de données externe**. Tout son état — la bibliothèque SQLite et
les bases de données de lecture, la configuration, les métadonnées et illustrations mises en cache, les
plugins installés, le cache de transcodage et les journaux — se trouve sous `/config`
(`EMBY_CONFIG_DIR = /config`). Il n'y a pas d'instance Cloud SQL, pas de proxy d'authentification,
et pas de job d'initialisation pour créer un schéma ; Emby crée et migre ses propres
bases de données SQLite au premier démarrage.

Sur GKE, `/config` est sauvegardé par un **PVC de bloc** par pod (`stateful_pvc_enabled = true`,
monté à `/config`), qui est le stockage recommandé car SQLite et le
cache de transcodage nécessitent une véritable sémantique de système de fichiers POSIX que le stockage d'objets ne peut
pas fournir.

- **Inspecter le PVC et son disque lié :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl describe pvc -n "$NAMESPACE" <pvc-name>
  ```

### C. Cloud Storage & NFS (optional, for large libraries) {#c-cloud-storage--nfs-optional-for-large-libraries}

Le bucket **Cloud Storage** provisionné automatiquement (suffixe de nom `storage`, `STANDARD`, `force_destroy = true`, versionnement désactivé, `public_access_prevention = enforced`) est disponible pour des montages GCS FUSE supplémentaires. Lorsqu'un PVC de type bloc est activé, le volume de stockage GCS est automatiquement désactivé pour `/config` afin d'éviter un double montage. Pour les grandes collections de médias, activez **NFS** (`enable_nfs = true`) pour monter un volume Filestore partagé.

- **Console :** Cloud Storage → Buckets ; Filestore → Instances.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK et le pilote CSI GCS FUSE.

### D. Première connexion et médiathèque {#d-first-sign-in--the-media-library}

L'assistant de configuration est déjà terminé à l'ouverture d'Emby. Connectez-vous sur `/web` (ou `/`) en tant que `admin` avec le mot de passe provenant du secret nommé dans la sortie `admin_password_secret`, modifiez-le et ajoutez les bibliothèques de médias (Films, Séries, Musique, Photos) dans le **Dashboard** (tableau de bord).

Les bibliothèques de médias pointent vers des chemins à l'intérieur du conteneur : le PVC de type bloc à `/config`, un montage NFS optionnel pour les grandes collections, ou des volumes GCS FUSE supplémentaires.

- **Accéder à l'interface Web :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"      # external IP / hostname
  kubectl port-forward -n "$NAMESPACE" statefulset/<service-name> 8096:8096
  # then open http://localhost:8096/web
  ```

### E. Secret Manager et la clé API facultative {#e-secret-manager--the-optional-api-key}

Le module génère toujours un secret : le mot de passe du premier administrateur (`secret-<prefix>-<app>-admin-password`, sortie `admin_password_secret`). Il n'est lu que tant que le site n'a pas d'administrateur : modifier le secret ne modifie pas le mot de passe dans Emby, et un mot de passe modifié dans Emby n'est pas réécrit. Il n'y a pas de clé de chiffrement ni de JWT à gérer. Lorsque `enable_api_key = true`, le module génère une valeur aléatoire de 32 caractères et la stocke dans Secret Manager sous le nom `secret-<prefix>-<app>-api-key` (affichée comme la sortie `emby_api_key_secret_id`), injectée en tant que `EMBY_API_KEY` via le chemin normal `module_secret_env_vars`/SecretSync (un nom de variable d'environnement avec un seul underscore, valide comme `targetKey` SecretSync). Emby lui-même n'a pas de variable d'environnement qui consomme cela au démarrage — la seule façon d'obtenir une clé API utilisable dans Emby se fait dans l'application sous **Dashboard → API Keys** (Tableau de bord → Clés API) ; ce secret existe en tant que valeur d'identification stable adossée à Secret Manager que les opérateurs peuvent référencer en externe. L'authentification principale reste assurée par les comptes d'utilisateurs.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration CSI Secret Store et la rotation.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, `service_type = LoadBalancer` (Emby est un serveur multimédia interactif destiné aux clients), ce qui attribue une adresse IP externe au Service. Définissez `service_type = ClusterIP` et `enable_custom_domain = false` si vous prévoyez de le garder strictement en interne, ou activez un domaine personnalisé avec un certificat géré par Google via l'API Kubernetes Gateway. Une adresse IP statique est réservée par défaut afin que l'adresse persiste lors des redéploiements.

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails sur les IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les sorties stdout/stderr des pods sont acheminées vers Cloud Logging ; les métriques GKE sont acheminées vers Cloud Monitoring.
Des tests de disponibilité et des stratégies d'alerte facultatifs sont disponibles.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Emby {#3-emby-application-behaviour}

- **Pas de job d'initialisation.** Emby n'a pas besoin d'étape `db-init` — il crée et
  migre ses propres bases de données SQLite sous `/config` lors de son premier démarrage. Laissez
  `initialization_jobs` vide à moins d'avoir des tâches de chargement de données personnalisées.
- **Première connexion.** Connectez-vous en tant que `admin` avec le mot de passe généré, modifiez-le et ajoutez
  les bibliothèques. Si le conteneur ne parvient pas à déterminer s'il existe un administrateur, il s'arrête
  et redémarre au lieu d'ouvrir le site.
- **`/config` est la source unique de vérité — persistez-le.** Tout l'état de la bibliothèque se trouve sur le PVC bloc.
  Supprimer le PVC efface la bibliothèque, les plugins et les utilisateurs. Le
  StatefulSet maintient le PVC lié à l'identité du pod lors des redémarrages.
- **L'image personnalisée est un wrapper léger.** Le Dockerfile est
  `ARG EMBY_VERSION=4.10.0.15` / `FROM emby/embyserver:${EMBY_VERSION}`, plus un script de point d'entrée qui crée l'administrateur d'un nouveau site, de sorte que
  le module socle (Foundation) la met en miroir dans Artifact Registry (`enable_image_mirroring = true`)
  et définit `imagePullPolicy = Always` pour l'image mise en miroir.
  `application_version = "latest"` se résout vers l'élément épinglé `4.10.0.15` via l'argument de build
  spécifique à l'application `EMBY_VERSION` — il n'est **pas** écrasé par
  l'injection générique `APP_VERSION` du module socle. Une vérification locale `docker build` + `docker
  run` a confirmé que l'image démarre proprement sur seulement `EMBY_CONFIG_DIR`
  et atteint la vraie logique de démarrage d'Emby Server.
- **fsGroup pour un PVC inscriptible par le groupe.** Emby s'exécute sous l'UID 1000 / GID 2000 ;
  `stateful_fs_group = 3000` garantit que le PVC est inscriptible par le groupe.
- **Pas de chemin de santé dédié — sondes TCP.** Les sondes de démarrage et de vivacité utilisent toutes deux une
  vérification **TCP** sur le port 8096, qui réussit dès que l'écouteur d'Emby se lie.
  Un test en direct a confirmé que `/health` renvoie `404` (aucun point de terminaison de ce type) tandis que `/`
  répond `302` à l'interface web — excluant un chemin HTTP comme cible de sonde,
  contrairement à Jellyfin qui documente un `/health` fonctionnel.
- **Le transcodage est gourmand en CPU et sans GPU.** Les pods Autopilot n'ont pas de GPU, préférez donc
  des clients effectuant une lecture directe (direct-play). Dimensionnez `cpu_limit` à la hausse pour le transcodage en direct et `memory_limit`
  pour les grandes bibliothèques.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls
les paramètres spécifiques ou notables pour Emby sont listés ; toutes les autres entrées sont
héritées de [App_GKE](App_GKE.md) avec son comportement et ses valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources pour le suivi des coûts/propriété. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `emby` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Emby Media Server` | Nom lisible par l'homme affiché dans l'interface utilisateur de la plateforme. |
| `application_version` | `latest` | Tag de l'image Emby ; `latest` épingle à `4.10.0.15` via l'argument de build `EMBY_VERSION`. |
| `enable_api_key` | `false` | Générer une clé API aléatoire dans Secret Manager (`EMBY_API_KEY`). Recommandé lorsqu'accessible en dehors de l'espace de noms. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par pod ; augmenter pour le transcodage en direct. |
| `memory_limit` | `1Gi` | Mémoire par pod ; augmenter pour les grandes bibliothèques. |
| `min_instance_count` | `1` | Réplicas minimum ; maintenir à 1 (bibliothèque partagée unique). |
| `max_instance_count` | `1` | **Maintenir à 1.** Une bibliothèque SQLite partagée sur un volume — ne jamais exécuter plusieurs réplicas. |
| `container_port` | `8096` | Port web/API d'Emby (défini par Emby_Common ; non transféré à App_GKE). |
| `timeout_seconds` | `300` | Durée maximale de la requête (0 à 3600 secondes). |
| `enable_cloudsql_volume` | `false` | Emby n'a pas de Cloud SQL — laisser `false`. |
| `enable_image_mirroring` | `true` | Mettre en miroir `emby/embyserver` dans Artifact Registry. |
| `enable_vertical_pod_autoscaling` | `false` | VPA optimise les requêtes ; désactive HPA lorsqu'il est activé. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires pour le conteneur Emby. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Mode d'exposition du Service Kubernetes ; par défaut externe car Emby est interactif / orienté client. |
| `workload_type` | `null` → `StatefulSet` | Résout vers StatefulSet lorsque `stateful_pvc_enabled = true`. |
| `session_affinity` | `None` | Mode d'affinité de session pour le Service. |
| `namespace_name` | `""` | Généré automatiquement à partir de `application_name` + `tenant_id` si vide. |
| `network_tags` | `["nfsserver"]` | `nfsserver` est requis lorsque `enable_nfs = true`. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `termination_grace_period_seconds` | `60` | Secondes après SIGTERM avant SIGKILL — permet l'écriture des données en cours d'acheminement. |
| `enable_network_segmentation` | `false` | Créer des ressources NetworkPolicy Kubernetes. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Activer le modèle de PVC. **Conservez `true`** — les bases de données SQLite d'Emby ne peuvent pas s'exécuter sur GCS FUSE ; résolution automatique en StatefulSet. |
| `stateful_pvc_size` | `20Gi` | Taille de PVC par réplica (pod) ; dimensionner pour contenir `/config` (SQLite, métadonnées, cache de transcodage). |
| `stateful_pvc_mount_path` | `/config` | Chemin de montage du conteneur pour le PVC (répertoire de configuration/persistance d'Emby). |
| `stateful_pvc_storage_class` | `standard-rwo` | PD équilibré (SSD) ; utilisez `premium-rwo` pour un plus grand nombre d'IOPS, ou `rad-hdd-rwo` (HDD `pd-standard`) sur un projet aux quotas limités — consultez le tableau des pièges ci-dessous. |
| `stateful_headless_service` | `null` | Service sans tête (headless) pour des noms DNS de pods stables. |
| `stateful_pod_management_policy` | `null` → `OrderedReady` | Redémarrages ordonnés et sûrs pour Emby. |
| `stateful_update_strategy` | `null` → `RollingUpdate` | Stratégie de mise à jour. |
| `stateful_fs_group` | `3000` | fsGroup du pod pour que le PVC soit inscriptible par le groupe (UID Emby 1000 / GID 2000). |

### Groupe 8 — Quota de ressources {#group-8--resource-quota}

`enable_resource_quota` (`false`) plus `quota_cpu_requests` / `quota_cpu_limits` /
`quota_memory_requests` / `quota_memory_limits` / `quota_max_pods` /
`quota_max_services` / `quota_max_pvcs` — ResourceQuota de l'espace de noms. Les valeurs de quota
`*_requests` / `*_limits` ne sont **pas transmises** dans ce module et sont inertes ;
les valeurs de mémoire, si utilisées ailleurs, doivent porter des suffixes d'unité binaire (`4Gi`, `8192Mi`).

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité pendant les mises à niveau de nœuds. |
| `pdb_min_available` | `1` | Nombre minimum de pods disponibles pendant les interruptions volontaires. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | TCP 8096, délai de 15s | Sonde de démarrage ; TCP car Emby n'a pas de chemin de santé confirmé. |
| `liveness_probe` | TCP 8096, délai de 30s | Sonde de vivacité. |
| `startup_probe_config` | `{ enabled = true }` | Sonde de démarrage de l'infrastructure au niveau App_GKE. |
| `health_check_config` | `{ enabled = true }` | Sonde de vivacité au niveau App_GKE. |
| `uptime_check_config` | `{ enabled=false }` | Test de disponibilité Cloud Monitoring facultatif. |
| `alert_policies` | `[]` | Politiques d'alerte métrique facultatives. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Emby n'a pas besoin de job d'initialisation ; à fournir uniquement pour des tâches de chargement de données personnalisées. |
| `cron_jobs` | `[]` | CronJobs Kubernetes planifiés (par exemple, tâches de maintenance). |
| `additional_services` | `[]` | Services sidecar ou auxiliaires déployés avec Emby. |

### Groupe 12 — CI/CD et intégration GitHub {#group-12--cicd--github-integration}

Intégration standard App_GKE Cloud Build / Cloud Deploy — voir
[App_GKE](App_GKE.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Provisionner Cloud Filestore (NFS) ; activer pour les grandes bibliothèques multimédias partagées. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |
| `nfs_volume_name` | `nfs-data-volume` | Nom du volume pour le montage NFS. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner le bucket Emby `storage` et tout extra. |
| `storage_buckets` | `[]` | Buckets supplémentaires à provisionner. |
| `gcs_volumes` | `[]` | Montages de volume GCS FUSE supplémentaires via le pilote CSI. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | Politique de nettoyage d'Artifact Registry. |

### Groupe 16 — Configuration de la base de données {#group-16--database-configuration}

`database_type` (`NONE`), `database_password_length`, `application_database_name`
(`embydb`), `application_database_user` (`embyuser`), `enable_mysql_plugins`,
`enable_postgres_extensions`, `db_*` / `db_*_env_var_name` — **tous inertes pour
Emby** (pas de base de données SQL) ; conservés et transmis pour la compatibilité de la fondation.

### Groupe 15 — Redis (transmis pour la compatibilité de la fondation) {#group-15--redis-forwarded-for-foundation-compatibility}

`enable_redis`, `redis_host`, `redis_port`, `redis_auth` — **non applicable à
Emby**, qui n'utilise ni cache ni file d'attente. Transmis à la fondation uniquement pour
compatibilité ; laisser les valeurs par défaut.

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (en UTC) du volume `/config`. |
| `backup_retention_days` | `7` | Rétention ; augmentez à 30–90 pour la production. |
| `enable_backup_import` / `backup_file` / `backup_source` | restore options | Restaurer une archive de la sauvegarde planifiée dans un **nouveau** site : `enable_backup_import = true` avec `backup_file = "backups/backup-<time>.tar.gz"`, depuis le bucket de sauvegardes uniquement (`backup_source = "gcs"`). Voir [App_GKE](App_GKE.md), groupe 17. |

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner Ingress pour les noms d'hôtes personnalisés + certificat géré. |
| `application_domains` | `[]` | Noms d'hôtes à servir. |
| `reserve_static_ip` | `true` | IP externe stable lors des redéploiements. |
| `static_ip_name` | `""` | Auto-généré lorsqu'il est vide. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

> **Attention :** L'activation d'IAP nécessite une authentification par identité Google pour **toutes**
> les requêtes entrantes. Nécessite que `enable_custom_domain` ou `enable_cdn` soit à true.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger une connexion Google devant Emby. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Personnes autorisées à accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Obligatoire lorsque IAP est activé (sensible). |

> Une personne autorisée à accéder à une application protégée par IAP réussit également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cloud Armor et CDN {#group-21--cloud-armor--cdn}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attacher une politique Cloud Armor (WAF) au backend Ingress. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
| `cloud_armor_policy_name` | `default-waf-policy` | Nom de la politique. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend Ingress GKE. |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | `[]` / `true` | Niveaux d'accès CIDR / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP intra-cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIPs pour les services spécifiques à chaque étape. |
| `service_external_ip` | IP externe du LoadBalancer (quand une IP statique est réservée). |
| `service_url` | URL pour accéder à Emby. |
| `emby_api_key_secret_id` | ID du secret Secret Manager pour la clé d'API (vide si `enable_api_key = false`). |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de surveillance et canaux. |
| `initialization_jobs` | Noms de tous les jobs d'installation (vide pour un déploiement Emby par défaut). |
| `statefulset_name` | Nom du StatefulSet. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails CI/CD GitHub. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (`admin`). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration via le moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et leurs combinaisons* au moment du plan — une charge de travail `Deployment` aux côtés de `stateful_pvc_enabled = true`, l'IAP sans identités autorisées, `quota_memory_*` sans suffixes d'unités binaires, un `timeout_seconds`/`backup_retention_days` hors plage. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment du apply ou à l'exécution.

| Paramètre | Valeur par défaut judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| PVC `/config` | Ne jamais supprimer | Critique | Le PVC contient la bibliothèque SQLite, les utilisateurs et les métadonnées ; le supprimer efface l'intégralité du serveur. |
| `stateful_pvc_enabled` | `true` | Critique | Sans PVC persistant, `/config` est éphémère et la bibliothèque est perdue à chaque redémarrage de pod. |
| `max_instance_count` | `1` | Critique | Plusieurs réplicas écrivent dans la même bibliothèque SQLite et la corrompent. |
| `workload_type` vs `stateful_pvc_enabled` | Laisser `workload_type` non défini | Critique | `Deployment` + `stateful_pvc_enabled = true` échoue au moment du plan ; laisser non défini pour résoudre automatiquement vers StatefulSet. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | Cela ajoute une étape de restauration qui s'exécute avant le démarrage d'Emby. Sans archive nommée par `backup_file`, ou sur un site dont le disque `/config` contient déjà des fichiers, l'étape se solde par une erreur et le pod ne démarre pas. |
| `stateful_pvc_size` | Dimensionner selon la bibliothèque | Élevé | Un PVC sous-dimensionné se remplit lors de la mise en cache des métadonnées/du transcodage et bloque le serveur. |
| `stateful_fs_group` | `3000` | Élevé | Un fsGroup erroné rend le PVC inscriptible par Emby (UID 1000 / GID 2000) — l'échec du démarrage se produit. |
| `memory_limit` | `1Gi` (augmenter pour les grandes bibliothèques) | Élevé | Trop peu de mémoire provoque une erreur OOM-kill du pod lors de l'analyse ou du transcodage d'une grande bibliothèque. |
| `cpu_limit` | `1000m` (augmenter pour le transcodage) | Élevé | Le transcodage en direct (sans GPU) sature le CPU ; préférez les clients en lecture directe (direct-play). |
| `min_instance_count` | `1` | Élevé | GKE exige un minimum ≥ 1 ; la règle de validation rejette les valeurs non valides. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont des octets et bloquent toute planification de pod dans l'espace de noms. |
| Type `startup_probe`/`liveness_probe` | `TCP` (par défaut) | Élevé | Un chemin HTTP `/health` supposé renvoie une erreur 404 sur Emby (vérifié en direct) — une sonde HTTP ici ne passerait jamais. |
| `service_type` | `LoadBalancer` (par défaut) sauf intentionnellement interne | Moyen | Une substitution injustifiée de `ClusterIP` laisse un serveur multimédia interactif inaccessible depuis un navigateur. |
| `enable_pod_disruption_budget` | `true` | Moyen | La désactivation permet à GKE d'évacuer le pod unique pendant la maintenance, interrompant les flux. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour récupérer un ancien instantané de bibliothèque. |
| `stateful_pvc_storage_class` | `rad-hdd-rwo` (HDD) sur les projets à quota contraint | Moyen | Emby est une application multimédia/SQLite — le type `standard-rwo` par défaut consomme le quota régional strict `SSD_TOTAL_GB`, et la réduction à zéro (scale-to-zero) ne libère PAS le PVC. Une campagne de modules stateful peut épuiser le quota SSD ; remplacez par HDD (`stateful_pvc_storage_class=rad-hdd-rwo`) car le modèle d'écriture d'Emby ne nécessite pas d'IOPS SSD. |
| `enable_api_key` | Comprendre qu'il est réservé à l'opérateur | Faible | Emby ne lit jamais `EMBY_API_KEY` au démarrage — créez des clés d'API intégrées dans Dashboard → API Keys pour l'authentification REST réelle d'Emby. |

---

Pour tout ce qui concerne le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration d'application spécifique à Emby partagée avec la variante Cloud Run est décrite dans **[Emby_Common](Emby_Common.md)**. Pour une visite guidée pas à pas, consultez le [lab Emby_GKE](../labs/Emby_GKE.md).

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Emby sur GKE Autopilot](../labs/Emby_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Emby sur Google Cloud Run](Emby_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Emby Common — Configuration d'application partagée](Emby_Common.md) — la configuration partagée par les deux cibles de déploiement.
