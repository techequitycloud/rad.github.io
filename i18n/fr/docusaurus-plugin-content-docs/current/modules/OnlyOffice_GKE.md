---
title: "OnlyOffice on GKE Autopilot"
description: "Configuration reference for deploying OnlyOffice on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/OnlyOffice_GKE.md @ 2ea88681 sha256:74ab0f7545ee -->

# OnlyOffice on GKE Autopilot {#onlyoffice-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/OnlyOffice_GKE.png" alt="OnlyOffice on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

ONLYOFFICE Document Server est une suite bureautique collaborative en ligne open source permettant
la coédition en temps réel de documents texte, tableurs, présentations, PDF et formulaires —
une alternative autohébergée à Google Docs / Microsoft Office Online. Elle n'est généralement pas
ouverte directement par les utilisateurs finaux ; elle est plutôt intégrée par une application hôte (Nextcloud,
ownCloud, Seafile ou une intégration personnalisée) via son API et un secret JWT partagé. Ce
module déploie OnlyOffice sur **GKE Autopilot** au-dessus du
socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google
Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par OnlyOffice et sur la manière de les explorer et
de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes
communs à toutes les applications GKE — Workload Identity, ingress, autoscaling,
CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et
cycle de vie du déploiement — reportez-vous au [guide du socle App_GKE](App_GKE.md)
plutôt que de les répéter ici.

---

## Ce que coûte OnlyOffice sur RAD, et comment cela se compare {#what-onlyoffice-costs-on-rad-and-how-that-compares}

**OnlyOffice sur le module GKE Autopilot de RAD coûte environ 150 à 223 $ US par mois, les frais de module étant prélevés une seule fois en crédits RAD.** GKE Autopilot convient à OnlyOffice qui doit rester opérationnel ou s'exécuter aux côtés d'autres charges de travail Kubernetes ; pour un coût minimal, le [module Cloud Run](OnlyOffice_CloudRun.md) exécute le même OnlyOffice pour environ 102 $ US par mois. Si vous n'en avez besoin qu'occasionnellement — une démo, un projet saisonnier, un outil en cours d'évaluation —, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires au lieu de payer pour le laisser inactif. Voir **Pause it for free**, ci-dessous. Les chiffres sont valables au 8 octobre 2026 ; les sources sont indiquées à la fin de cette section.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

RAD déploie **OnlyOffice**, qui est open source, il n'y a donc pas de frais de licence par utilisateur. Vous payez pour
trois éléments :

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 300 crédits (30 $ US au prix de la recharge) | 270 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **150 $ US par mois** pour la configuration par défaut (tableau ci-dessous) — plus si ce n'est pas votre seul cluster Autopilot | Comptabilisé par heure en crédits ; RAD publie **142 crédits par jour**, soit environ 4 260 par mois (environ 426 $ US au prix de la recharge ; estimé à partir des prix publics de Google, et incluant les frais de cluster) |
| Propriété | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous avez accès à la console et un solde acheté minimal est maintenu en réserve |

10 crédits coûtent 1 $ US lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas un deuxième jeu de ces ressources.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2x vCPU / 4 Go | 79,35 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (add-ons, sauvegardes) | 1 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 |
| **Total** | **environ 150 $ US** (environ 223 $ US si ce n'est pas votre seul cluster Autopilot) |

### Comment cela se compare {#how-it-compares}

| Option | Prix | Qui l'exécute |
|---|---|---|
| ONLYOFFICE DocSpace, Startup | Gratuit | Cloud hébergé d'ONLYOFFICE. Jusqu'à 3 administrateurs, 2 Go de stockage, utilisateurs gratuits illimités |
| ONLYOFFICE DocSpace, Business | 20 $/administrateur/mois | Cloud hébergé d'ONLYOFFICE. 250 Go par administrateur, salons illimités |
| **RAD, Cloud Run, votre propre projet** | **Environ 102 $ US**, plus 11 $ US une fois par déploiement | L'automatisation de RAD, dans votre projet |
| **RAD, Cloud Run, un projet géré par RAD** | **Environ 960 crédits (77 à 96 $ US)** | RAD |
| RAD, GKE Autopilot | Voir le [guide GKE](OnlyOffice_GKE.md) | RAD |

DocSpace d'ONLYOFFICE est tarifé par **administrateur** et non par utilisateur en édition, ce qui constitue la comparaison la plus équitable avec le coût d'infrastructure forfaitaire de RAD. Pour une petite équipe qui n'a besoin que d'un ou deux administrateurs, le palier gratuit Startup de DocSpace ou sa formule Business à 20 $/mois peut s'avérer moins cher en espèces que le coût de fonctionnement de RAD dans votre propre projet — la différence réside dans le fait que ce module déploie le serveur de documents **que vous intégrez dans votre propre application**, plutôt que l'espace de travail groupé d'ONLYOFFICE, ce qui importe si vous exécutez déjà une plateforme de documents (Nextcloud, ownCloud, application personnalisée) qui a seulement besoin du moteur d'édition.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si OnlyOffice s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien
au-delà du passage à l'échelle à zéro : **supprimer tout le projet et le restaurer dans les 30 jours pour
presque rien.** Cela convient beaucoup mieux à un OnlyOffice dont vous n'avez besoin qu'occasionnellement — une démo, une évaluation,
un projet saisonnier — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera utilisable après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir pris les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de secours consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de
  supprimer le projet. Google ne supprime pas immédiatement le projet : il le conserve, récupérable,
  pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est appliqué pendant cette attente. Contrairement à la
  suppression d'un seul module, cela ne détruit pas la base de données, la VM, le cluster ou la ressource de calcul
  un par un — tout le projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le
  restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande
  d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été
  détruit individuellement, cet Update retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification, pas d'un
  rebuild, et un Update ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 426 $ US par mois nécessaires pour le maintenir en marche.** Déployez OnlyOffice,
  utilisez-le pendant un moment, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin avec Update, et
  supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et le
  temps pendant lequel OnlyOffice a réellement été actif.
- **Ce que cela nécessite.** Vous devez posséder le projet (et non un projet "bring-your-own" dont RAD gère seulement la facturation),
  et vous le restaurez vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement.
  La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours atteindre
  le seuil minimal du palier (100 crédits pour le palier bac à sable utilisé par la plupart des études et démos). Google indique que la plupart
  des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Une réelle lacune : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du
  projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée
  par le module), ne comptez donc pas dessus une fois que vous avez supprimé le projet — même si le projet
  lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé OnlyOffice et que vous souhaitez conserver ce travail,
  copiez une sauvegarde à l'extérieur (sur Google Drive, ou un bucket en dehors du projet) avant la suppression. Pour une
  installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de
30 jours écoulée, la seule façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en
avez besoin.**

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) : 300 crédits (30,00 $ US) dans votre propre projet, ou 270
  crédits dans un projet géré par RAD. La suppression permet d'économiser de l'argent dès lors qu'OnlyOffice resterait inutilisé pendant
  environ 6 jours ou plus dans votre propre projet (environ 4,99 $ US par
  jour), ou environ 2 jours ou plus dans un projet géré par RAD (142 crédits par
  jour).
- **La majeure partie du coût de fonctionnement provient généralement de la base de données et de toute VM de fichier/cache partagée.** Elles s'arrêtent
  uniquement lorsque rien d'autre dans le projet ne les utilise ; par conséquent, supprimer OnlyOffice alors qu'une autre application
  partage le projet ne permet d'économiser que la partie calcul propre à cette application.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées
  avec lui, pensez donc à copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (lab sessions), pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient
  OnlyOffice dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par
  le formateur. Alternativement, le formateur crée un environnement partagé pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour la sienne.
  Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés (Managed Environments), pour les sociétés de conseil.** Un partenaire exécute OnlyOffice pour un client à partir d'un
  portefeuille cloisonné qu'il finance, et règle les comptes directement avec le client. Si le portefeuille s'épuise, la facturation
  se suspend et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire remet
  le projet au client et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par
  carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud provenant de l'API Cloud Billing Catalog ; [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'elle indique sur les objets Cloud Storage sans suppression logique ; frais RAD et estimations de crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Tarifs ONLYOFFICE DocSpace](https://www.onlyoffice.com/docspace-prices.aspx). Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

L'image `onlyoffice/documentserver` fonctionne "clés en main" (batteries included) : elle intègre ses propres
convertisseurs, nginx et RabbitMQ (AMQP) sous `supervisord`. Ce module externalise
PostgreSQL (Cloud SQL) et Redis ; le RabbitMQ intégré reste interne sur localhost.

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods StatefulSet sur le port 80, 2 vCPU / 4 Go de mémoire par défaut |
| Base de données | Cloud SQL pour PostgreSQL 15 | Requis — seuls `POSTGRES_13`/`14`/`15` (ou `NONE`) valident un contrôle au moment de la planification |
| État d'édition | Mémoire propre du conteneur | L'édition communautaire n'utilise pas Redis ; exécutez un seul conteneur |
| Stockage par blocs | GKE Persistent Disk (`standard-rwo`) | PVC de 20 Go par pod à `/var/www/onlyoffice/Data` — données de cache/index du Document Server, que gcsfuse corromprait |
| Persistance des fichiers | Cloud Filestore (NFS) | Stockage de pièces jointes/documents partagé entre les pods à `/opt/onlyoffice/storage` |
| Stockage objet | Cloud Storage | Déclaré (suffixe `storage`) mais **non créé par défaut** (`create_cloud_storage = false`) — la persistance réside sur le PVC de blocs |
| Secrets | Secret Manager | `JWT_SECRET` généré automatiquement (48 caractères) ; mot de passe de base de données géré séparément |
| Ingress | Cloud Load Balancing | LoadBalancer externe avec une IP statique réservée ; domaine personnalisé + certificat géré activés par défaut |

**Valeurs par défaut judicieuses utiles à connaître d'emblée :**

- **PostgreSQL 15 est requis.** `database_type` utilise par défaut `POSTGRES_15` ; un
  contrôle au moment de la planification rejette tout autre choix que `POSTGRES_13`/`14`/`15`/`NONE` — MySQL
  n'est pas pris en charge.
- **De la version 8.3 à 9.3 : lisez ceci avant de mettre à jour.** `latest` était en version 8.3.3 auparavant et est en version 9.3.1 maintenant, de sorte que la prochaine mise à jour d'un
  site existant le fait évoluer. **Demandez à tout le monde de fermer ses documents d'abord**, et attendez que l'application qui intègre
  l'éditeur affiche les dernières modifications. Un changement de version recrée les tables de l'éditeur, et le travail non sauvegardé est
  perdu. Les documents terminés ne sont pas ici ; ils se trouvent dans l'application qui intègre l'éditeur. Les clés, les adresses et les
  paramètres de cette application restent inchangés.
  - **La marche arrière :** définissez `application_version` sur `8.3.3`. La même règle s'applique : fermez d'abord tous les documents.
  - **Pourquoi pas une version plus récente :** les versions 9.4 et ultérieures sont exclues tant que leurs conditions de licence ne sont pas acceptées. Par conséquent, la version 9.3.1 ne bénéficie pas des
    corrections de sécurité des versions 9.4 et 10.0, et au maximum 20 fenêtres d'édition peuvent être ouvertes en même temps (chaque personne dans chaque document compte).
- **Le travail non sauvegardé survit à un nouveau conteneur.** Pendant que les utilisateurs modifient des documents, leurs modifications sont enregistrées dans la base de données du site.
  Après un plantage, rechargez la page et les modifications s'y trouvent. **Elles n'atteignent l'application qui intègre l'éditeur qu'une fois
  qu'une personne a rouvert le document puis l'a fermé :** le serveur ne finalise pas de tels documents de lui-même.
  - Les sites dotés du disque par défaut du module connaissaient déjà ce comportement. Sans cela (`stateful_pvc_enabled = false`, `workload_type =
    "Deployment"`, ou un autre `stateful_pvc_mount_path`), chaque nouveau pod vidait ces tables jusqu'à cette version, et la
    première mise à jour vers celle-ci le fait encore une fois : demandez à tout le monde de fermer ses documents au préalable.
  - Un changement de version d'OnlyOffice vide les tables sur tous les sites. Demandez la même chose avant une telle mise à jour.
- **Les polices et les plugins font partie de l'image.** Ils sont générés lors du build de l'image, de sorte que le site est prêt lorsqu'il l'indique et
  ne redémarre pas son serveur une minute plus tard. Les plugins sont les plus récents du jour où l'image a été construite ; le
  journal de build les nomme, et le build s'arrête si l'un d'eux n'a pas pu être récupéré.
  - **Polices personnelles :** le module ne propose aucun paramètre pour les gérer. Si vous montez un dossier contenant des fichiers de police à
  l'emplacement `/usr/share/fonts/truetype/custom`, la liste des polices est générée à chaque démarrage, et le serveur redémarre une fois après environ
  une minute. `GENERATE_FONTS` et `PLUGINS_ENABLED` définis sur `true` restaurent le comportement de l'image des créateurs.
- **Un seul pod, intentionnellement** (`max_instance_count = 1`). L'édition communautaire, que ce module
  installe, maintient les documents ouverts et les utilisateurs actifs dans la mémoire d'un seul conteneur, et chaque
  conteneur signe ses propres liens de téléchargement. Avec deux conteneurs en service, les utilisateurs obtenaient des erreurs "Téléchargement échoué" ou étaient répartis dans des groupes distincts. Avec un seul conteneur, six personnes ont édité le même document ensemble. Le plan émet un avertissement au-delà de 1.
- **Redis n'est pas utilisé.** Seules les éditions payantes conservent leur état dans Redis. `enable_redis` transmet
  l'adresse sans rien changer d'autre ; vous pouvez le désactivé. Lorsqu'il est activé et que `redis_host` est vide,
  `enable_nfs` doit rester `true`, car le serveur de fichiers fournit l'adresse.
- **Les données résident sur un PVC de blocs, pas sur gcsfuse.** `stateful_pvc_enabled = true`
  provisionne par défaut un PVC `standard-rwo` (SSD) de 20 Go par pod monté à
  l'emplacement `/var/www/onlyoffice/Data` et sélectionne automatiquement `workload_type = "StatefulSet"` —
  les caches et index du Document Server situés sous ce chemin se corrompraient sur gcsfuse.
  `create_cloud_storage` est par conséquent `false`. Le NFS est activé par défaut
  (`enable_nfs = true`, monté à l'emplacement `/opt/onlyoffice/storage`) pour le stockage
  partagé des pièces jointes, et fait office d'hôte Redis de secours.
- **Cloud SQL est joint via le sidecar Auth Proxy sur le canal de bouclage (loopback).** Un sidecar cloud-sql-proxy
  (`enable_cloudsql_volume = true`) écoute sur `127.0.0.1:5432` ; le
  wrapper `cloud-entrypoint.sh` mappe les valeurs injectées de `DB_*` sur les
  noms de variables propres au Document Server (`DB_HOST`/`DB_PORT`/`DB_NAME`/`DB_USER`
  correspondent déjà ; `DB_PWD` est défini à partir de `DB_PASSWORD`).
- **La signature JWT est activée par défaut.** `JWT_ENABLED = "true"` avec un secret de 48 caractères
  `JWT_SECRET` généré une seule fois et stocké dans Secret Manager — toute application hôte
  intégrant l'éditeur doit présenter le même secret.
- **`"latest"` est épinglé au moment du build.** Le build personnalisé dérive son tag de base
  d'un ARG de build `ONLYOFFICE_VERSION` spécifique à l'application (et non de
  `APP_VERSION` injecté par le socle, que le Dockerfile n'utilise pas) ; `application_version = "latest"`
  correspond à `9.3.1`.
- **Le dimensionnement par défaut est `min=1`, `max=1`** (voir ci-dessus). `session_affinity = "ClientIP"`.

---


**Ses propres bases de données Redis.** Sur le Redis partagé du tenant, ce site utilise son propre bloc de dix
bases de données ; la plateforme fournit la première en tant que `RAD_REDIS_DATABASE`. Jusqu'au 2026-12-26, il utilisait
la base de données 0, que tous les autres sites de cette application au sein du tenant utilisaient également, de sorte qu'un site pouvait
lire le cache d'un autre et s'emparer de ses jobs en attente. Lors de la première mise à jour suivant cette date, le site
bascule sur ses propres bases de données, et le contenu de l'ancienne base est abandonné, une seule fois : les utilisateurs peuvent devoir
se reconnecter, et un job en attente à ce moment-là ne s'exécute pas. Si `redis_host` est défini
(un serveur Redis qui vous est propre), rien ne change.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont indiqués dans les [Sorties](#5-outputs) (Outputs) du déploiement.

### A. GKE Autopilot — la charge de travail OnlyOffice {#a-gke-autopilot--the-onlyoffice-workload}

Les pods OnlyOffice sont planifiés sur Autopilot, qui facture le processeur et la mémoire que les pods
demandent réellement. Comme `stateful_pvc_enabled = true` par défaut, la charge de travail est un
**StatefulSet** doté d'un PVC de blocs de 20 Go par pod.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail OnlyOffice pour
  consulter les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche
  l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,statefulset -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, l'autoscaling et le type de
charge de travail (Deployment vs StatefulSet) sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

OnlyOffice stocke les métadonnées de documents, les versions et l'état de l'application dans une instance
Cloud SQL pour PostgreSQL 15 gérée. Les pods y accèdent via le sidecar **Cloud SQL Auth
Proxy** sur `127.0.0.1:5432` ; aucune IP publique n'est exposée. Lors du premier déploiement, le
job `db-init` crée le rôle applicatif, la base de données et les privilèges — le
Document Server installe ensuite son propre schéma au premier démarrage.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret Secret Manager contenant le
mot de passe se trouvent tous dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour connaître le
modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe.

### C. External Redis, block storage (PVC) & Cloud Filestore (NFS) {#c-external-redis-block-storage-pvc--cloud-filestore-nfs}

L'édition communautaire conserve son état d'édition en mémoire et n'utilise **pas** Redis. Tant que
`enable_redis` est activé, le conteneur obtient tout de même une adresse : celle du serveur de fichiers lorsque `redis_host` est
vide (`enable_nfs` doit alors rester `true`), ou celle de votre propre serveur. Deux couches de persistance distinctes sont connectées
en parallèle : un **PVC de blocs** par pod (`standard-rwo`, 20 Go par défaut) monté à
l'emplacement `/var/www/onlyoffice/Data` pour les caches/index/polices (un véritable périphérique de blocs — gcsfuse
le corrompreait), et **Cloud Filestore (NFS)** monté à
l'emplacement `/opt/onlyoffice/storage`, partagé entre tous les pods pour le stockage des pièces jointes et des documents.

- **Console :** Compute Engine → VM instances (la VM colocalisée NFS/Redis) ;
  Kubernetes Engine → Storage (PVC/StorageClass) ; Filestore → Instances.
- **CLI :**
  ```bash
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- env | grep REDIS_SERVER
  kubectl get pvc,sc -n "$NAMESPACE"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment `enable_redis`/`redis_host` se résolvent vers
l'IP de la VM NFS, et pour comprendre le compromis SSD vs HDD `stateful_pvc_storage_class` sur GKE.

### D. Cloud Storage (optional) {#d-cloud-storage-optional}

Un bucket `storage` est déclaré par `OnlyOffice_Common` mais **il n'est pas créé** à moins
que `create_cloud_storage = true` ne soit explicitement défini — par défaut, toute la persistance réside
sur le PVC de blocs et le NFS mentionnés ci-dessus, et non sur GCS.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~onlyoffice"
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### E. Secret Manager {#e-secret-manager}

Un secret spécifique à OnlyOffice est généré automatiquement et stocké dans Secret
Manager : **`JWT_SECRET`** (48 caractères, sans caractères spéciaux), qui signe chaque
requête API interne du Document Server et doit être présenté par toute application hôte
qui intègre l'éditeur. Le mot de passe de la base de données est géré séparément par le
socle. Sur GKE, les secrets sont projetés dans les pods via le pilote Secret Store CSI.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~onlyoffice-jwt-secret"
  gcloud secrets versions access latest --secret=<jwt-secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration de Secret Store CSI et la rotation.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une IP externe Cloud Load Balancing
(`service_type = LoadBalancer`, `reserve_static_ip = true` afin que l'adresse persiste lors
des redéploiements), avec `enable_custom_domain = true` permettant l'utilisation d'un certificat géré
par Google une fois que `application_domains` est renseigné.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

La sortie standard (stdout/stderr) des pods est acheminée vers Cloud Logging ; les métriques GKE et Cloud SQL sont acheminées vers Cloud
Monitoring. Des tests de disponibilité et des politiques d'alerte facultatifs sont disponibles.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards / Alerting (Tableaux de bord / Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application OnlyOffice {#3-onlyoffice-application-behaviour}

- **Configuration de la base de données au premier déploiement, pas de job de migration séparé.** Le job `db-init` s'exécute
  en utilisant `postgres:15-alpine`. Il résout l'hôte Cloud SQL (sidecar proxy sur
  `127.0.0.1`, avec repli sur l'IP privée de l'instance), attend que PostgreSQL soit
  joignable, crée/met à jour le rôle applicatif (`LOGIN CREATEDB`) avec le
  mot de passe généré, crée la base de données de l'application (possédée par `postgres`, puisque
  le superutilisateur Cloud SQL ne peut pas accorder de privilèges `SET ROLE` aux rôles applicatifs), accorde tous les
  privilèges sur la base de données et le schéma `public`, puis signale à l'Auth Proxy de
  s'arrêter afin que le pod Job se termine. Il ne provisionne que le rôle, la base de données et les privilèges —
  le Document Server installe son propre schéma au premier démarrage. Le job peut être relancé en toute sécurité
  (`execute_on_apply = true`).
- **Utilisation du secret JWT.** `JWT_ENABLED = "true"`, `JWT_HEADER = "Authorization"`,
  `JWT_IN_BODY = "true"` sont définis par `OnlyOffice_Common` ; la valeur `JWT_SECRET`
  elle-même est injectée depuis Secret Manager (générée une seule fois, 48 caractères). Chaque
  appel API interne du Document Server est signé avec ce secret, et toute application hôte
  intégrant l'éditeur (Nextcloud, ownCloud, intégration personnalisée) doit être configurée
  avec le même secret — ne le faites jamais pivoter après l'établissement des intégrations.
- **Mappage des variables d'environnement de la base de données et de Redis.** `cloud-entrypoint.sh` s'exécute avant le lanceur
  amont : il définit `DB_TYPE=postgres` et `DB_PWD` à partir de `DB_PASSWORD` injecté
  (`DB_HOST`/`DB_PORT`/`DB_NAME`/`DB_USER` correspondent déjà aux noms propres du Document
  Server), et mappe `REDIS_HOST`/`REDIS_PORT`/`REDIS_AUTH` sur
  `REDIS_SERVER_HOST`/`REDIS_SERVER_PORT`/`REDIS_SERVER_PASS` avant d'exécuter l'instruction `exec` sur
  `/app/ds/run-document-server.sh`.
- **Chemin de santé (health path).** La sonde de démarrage (startup probe) est **HTTP** `GET /healthcheck` (délai initial de 90 s,
  période de 15 s, jusqu'à 40 échecs — soit environ 10 minutes de marge au premier démarrage pendant que
  la pile logicielle intégrée s'initialise et que le schéma s'installe). La sonde de vivacité (liveness probe) utilise le même
  chemin avec un délai de 120 s / une période de 30 s / 3 échecs. `/healthcheck` renvoie `true`
  uniquement une fois que nginx et les services de documents sont opérationnels et que la base de données est joignable,
  et ce service ne requiert aucune authentification.
- **Contraintes de dimensionnement (scaling).** `min_instance_count = 1`, `max_instance_count = 1` par défaut. Ne procédez pas
  à un passage à l'échelle horizontale (scale out) : un second pod ignore les documents ouverts dans le premier.
- **Inspecter le job d'initialisation et la configuration en cours d'exécution :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- env | grep -E 'DB_|REDIS_SERVER|JWT_'
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent dans `variables.tf` (`{{UIMeta
group=N}}`). Seuls les paramètres spécifiques ou notables pour OnlyOffice sont listés ; toutes
les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement standard et leurs
valeurs par défaut.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `onlyoffice` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag d'image `onlyoffice/documentserver` ; `latest` est épinglé à `9.3.1` au moment du build via l'ARG de build `ONLYOFFICE_VERSION`. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_port` | `80` | Le serveur nginx intégré écoute sur le port 80. |
| `container_resources` | `{cpu_limit="2000m", memory_limit="4Gi"}` | La pile intégrée (client Postgres / client Redis / RabbitMQ / nginx / convertisseurs sous `supervisord`) nécessite au moins 4 Go. |
| `min_instance_count` / `max_instance_count` | `1` / `1` | Nombre de pods. Maintenez le maximum à 1. |
| `enable_cloudsql_volume` | `true` | Sidecar Auth Proxy (bouclage `127.0.0.1:5432`) — requis sur GKE. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | IP externe pour l'interface utilisateur / l'API d'OnlyOffice. |
| `workload_type` | `null` → `StatefulSet` | Sélectionné automatiquement car `stateful_pvc_enabled = true`. |
| `session_affinity` | `ClientIP` | Routage persistant (sticky routing) pour qu'un client accède au même pod pendant une session. |

### Groupe 7 — Configuration du StatefulSet {#group-7--statefulset-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Les données de cache/index du Document Server doivent résider sur un PVC de blocs — gcsfuse les corromprait. Sélectionne automatiquement `workload_type = "StatefulSet"`. |
| `stateful_pvc_size` | `20Gi` | Taille du PVC par pod. |
| `stateful_pvc_mount_path` | `/var/www/onlyoffice/Data` | Répertoire de données du Document Server. |
| `stateful_pvc_storage_class` | `standard-rwo` | Basé sur SSD par défaut ; remplacez par `rad-hdd-rwo` (HDD) si le quota `SSD_TOTAL_GB` du projet est restreint. Ne définissez pas `standard` : un disque de cette classe ne peut pas faire l'objet d'un instantané (snapshot) ; la sauvegarde contiendrait alors la base de données et le partage, et l'exécution se terminerait par un échec indiquant que le disque n'y figure pas. |

**La sauvegarde contient la base de données et le disque `/var/www/onlyoffice/Data`.** Un CronJob,
`<service>-files-export`, s'exécute sur `backup_schedule`. Il sauvegarde d'abord la base de données, puis
prend un instantané du disque et l'archive. Chaque exécution laisse une paire d'archives portant le
même nom : `backups/backup-TIME.tar.gz` (la base de données et le partage NFS) et
`disk-backups/backup-TIME.tar.gz` (le disque : données de cache et d'index du Document Server). Le
CronJob `<service>-db-export` est conservé, suspendu ; un job créé manuellement à partir de celui-ci ne sauvegarde pas
le disque. Pour effectuer une sauvegarde immédiate : `kubectl create job NAME
--from=cronjob/<service>-files-export -n NAMESPACE`. Les anciennes archives sont supprimées par paire :
le job supprime ses propres archives de plus de `backup_retention_days` une fois qu'une nouvelle est
terminée et conserve les trois plus récentes, et une archive de disque est supprimée lorsque son archive de base de données
a elle-même disparu. Une restauration s'effectue dans un nouveau site et nécessite les deux archives dans son bucket de sauvegardes : la
première étape du pod `files-import` restaure le disque à partir de l'archive portant le même nom. Si
cette archive est manquante, le pod ne démarre pas et l'étape l'indique ; un objet vide
`disk-backups/backup-TIME.none` lui permet de poursuivre sans le disque de manière intentionnelle. Voir
[App_GKE](App_GKE.md), Groupe 17. *Validé en production sur Vaultwarden, qui utilise le même
code de socle ; non exécuté sur OnlyOffice.*

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/healthcheck`, délai de 90 s, période de 15 s, 40 échecs | Marge généreuse au premier démarrage — la pile intégrée met du temps à devenir opérationnelle. |
| `liveness_probe` | HTTP `/healthcheck`, délai de 120 s, période de 30 s, 3 échecs | Redémarre un pod bloqué après le démarrage. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Stockage partagé des pièces jointes ; sert également de source d'hôte Redis par défaut lorsque `redis_host` est vide. |
| `nfs_mount_path` | `/opt/onlyoffice/storage` | Emplacement où OnlyOffice stocke les pièces jointes partagées. |

### Groupe 14 — Cloud Storage {#group-14--cloud-storage}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `false` | Désactivé par défaut — la persistance réside sur le PVC de blocs et le NFS, et non sur GCS. Ne définissez `true` que si vous avez besoin d'un bucket simple supplémentaire. |

### Groupe 15 — Redis {#group-15--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | **Requis** — un contrôle au moment de la planification rejette `false`. |
| `redis_host` | `""` (→ IP du serveur NFS) | Laissez vide pour utiliser le serveur Redis colocalisé de la VM NFS ; `enable_nfs` doit alors être défini sur `true`. |
| `redis_port` | `6379` | Port TCP Redis. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Requis — un contrôle au moment de la planification rejette tout autre choix que `POSTGRES_13`/`14`/`15`/`NONE`. MySQL n'est pas pris en charge. |
| `application_database_name` | `onlyoffice` | Nom de la base de données. Immuable après le premier déploiement. |
| `application_database_user` | `onlyoffice` | Utilisateur de la base de données applicative ; mot de passe généré automatiquement dans Secret Manager. |

### Groupe 19 — Domaine personnalisé, adresse IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionne un Ingress Kubernetes pour le routage de domaine personnalisé (activé par défaut, contrairement à la plupart des applications). |
| `reserve_static_ip` | `true` | IP externe stable lors des redéploiements. |
| `application_domains` | `[]` | Noms d'hôtes personnalisés + certificat géré. |
| `network_tags` | `["nfsserver"]` | Tag requis pour le chemin de colocalisation par défaut NFS/Redis. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |

Toutes les autres entrées suivent le comportement standard de [App_GKE](App_GKE.md).

---

---
title: OnlyOffice_GKE
description: OnlyOffice_GKE
---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP au sein du cluster. |
| `stage_service_cluster_ips` | Table de correspondance des ClusterIP pour les services spécifiques à l'environnement. |
| `service_external_ip` | IP du LoadBalancer externe (quand une IP statique est réservée). |
| `service_url` | URL pour accéder à OnlyOffice. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données applicative / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés (vides sauf si `create_cloud_storage = true`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de la surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration (`db-init`) et d'importation (optionnel). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails CI/CD GitHub. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation des audits et statut CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur socle [App_GKE](App_GKE.md), qui valide les valeurs *et leurs combinaisons* au moment du plan — un `StatefulSet` forcé en même temps qu'un paramètre stateless, IAP sans identités autorisées, un `quota_memory_*` fourni sous forme d'entiers bruts, un `container_port`/`backup_retention_days` hors limites. OnlyOffice ajoute également ses propres barrières de sécurité (`database_type` PostgreSQL uniquement, couplage `redis_host`/`enable_nfs`). Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_15` (ou 13/14) | Critique | Tout autre moteur est rejeté au moment du plan — MySQL n'est pas pris en charge par Document Server. |
| `enable_redis` | n'importe laquelle | Aucun | L'édition communautaire ne la lit pas. |
| `redis_host` / `enable_nfs` | Ne laisser `redis_host` vide qu'avec `enable_nfs = true` | Critique | Un paramètre `redis_host` vide avec `enable_nfs = false` provoque un échec au moment du plan — aucun hôte Redis ne peut être résolu. |
| `JWT_SECRET` (généré automatiquement) | Ne jamais modifier après l'existence d'intégrations | Critique | Le faire pivoter rompt toutes les applications hôtes (Nextcloud/ownCloud/etc.) intégrant l'éditeur jusqu'à ce qu'elles soient toutes mises à jour avec la nouvelle valeur. |
| `application_database_name` / `application_database_user` | Définir une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et rend toutes les données orphelines. |
| `stateful_pvc_enabled` | `true` | Élevé | Le désactiver (ou forcer `workload_type = "Deployment"` en même temps) risque de corrompre les données de cache/d'index gcsfuse — ou échoue au moment du plan si forcé. |
| `stateful_pvc_storage_class` | `standard-rwo` (SSD) ou `rad-hdd-rwo` (HDD) en cas de quota restreint | Moyen | Le SSD consomme le quota strict `SSD_TOTAL_GB` ; une campagne intensive d'applications stateful peut l'épuiser — voir [App_GKE](App_GKE.md). Pas `standard` : un disque de cette classe ne peut pas faire l'objet d'un instantané (snapshot) et n'est donc inclus dans aucune sauvegarde. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy sur `127.0.0.1:5432` est requis pour la connectivité à la base de données sur GKE. |
| `container_resources.memory_limit` | `4Gi` | Élevé | La stack groupée Postgres / client Redis / RabbitMQ / nginx / convertisseur sous `supervisord` est lourde ; un sous-dimensionnement risque une erreur OOM au démarrage. |
| `max_instance_count` | `1` | Critique | Avec une valeur supérieure, les utilisateurs d'un même document peuvent aboutir dans des pods différents : "Download failed" ou ils ne se voient pas mutuellement. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont traités comme des octets et bloquent toute planification de pod dans l'espace de noms. |
| `reserve_static_ip` | `true` | Moyen | Sans cela, l'IP externe peut changer lors de nouveaux déploiements, cassant le DNS et toute URL de callback d'intégration enregistrée. |
| `backup_retention_days` | `7` (augmenter pour la prod) | Moyen | Trop court pour la conservation exigée par la conformité. |

{/* TODO: verify whether enable_custom_domain=true with an empty application_domains list falls back to a nip.io hostname on the reserved LoadBalancer IP, or leaves the Ingress unconfigured until a domain is set. */}

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique (autoscaling), Ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à OnlyOffice partagée avec la variante Cloud Run est décrite dans **[OnlyOffice_Common](OnlyOffice_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : OnlyOffice sur GKE Autopilot](../labs/OnlyOffice_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [OnlyOffice sur Google Cloud Run](OnlyOffice_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [OnlyOffice Common — Configuration applicative partagée](OnlyOffice_Common.md) — la configuration partagée par les deux cibles de déploiement.
