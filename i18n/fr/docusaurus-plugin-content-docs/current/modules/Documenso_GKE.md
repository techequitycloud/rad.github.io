---
title: "Documenso sur GKE Autopilot"
description: "Référence de configuration pour déployer Documenso sur GKE Autopilot avec le module RAD — variables, architecture, réseau et exploitation."
---

<!-- translated-from: docs/modules/Documenso_GKE.md @ 3ab7d334 sha256:79c04ea5f697 -->

# Documenso sur GKE Autopilot {#documenso-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Documenso_GKE.png" alt="Documenso sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Documenso est une alternative open source à DocuSign — une application Next.js permettant d'envoyer, de signer et de gérer des documents soumis à signature électronique sur une infrastructure que vous contrôlez. Ce module déploie Documenso sur **GKE Autopilot** en s'appuyant sur le module socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Documenso ainsi que sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Coût de Documenso sur RAD et comparaison {#what-documenso-costs-on-rad-and-how-that-compares}

**Le module GKE Autopilot de Documenso sur RAD coûte environ 142,62 $ US par
mois, sans licence par signataire.** Cela se compare aux 25 $ US par mois pour
le plan Individuel de Documenso ou aux 40 $ US par mois pour son plan Équipes
(5 utilisateurs, 8 $ US par utilisateur supplémentaire). Un serveur autogéré
est moins cher en espèces, mais vous gérez alors vous-même la base de données,
les sauvegardes, les correctifs de sécurité et les mises à niveau. Pour le
coût le plus bas, le [guide Cloud Run](Documenso_CloudRun.md) exécute le même
Documenso pour environ 83,61 $ US par mois. Les chiffres sont à jour au 8
octobre 2026 ; les sources sont listées à la fin de cette section.

Si vous n'en avez besoin qu'occasionnellement — pour des études, une démo, une
activité saisonnière — un projet géré par RAD peut être supprimé et restauré
dans les 30 jours sans frais supplémentaires, de sorte que les 142,62 $ US
deviennent quelques dollars par mois. Voir **Mettez-le en pause
gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11 $ US au prix de la recharge) | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites, puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **142,62 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **138 crédits par jour**, soit environ 4 140 par mois (environ 414 $ US au prix de la recharge ; estimé à partir des prix catalogue de Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD inclut les
frais de gestion du cluster GKE (environ 73 $ US par mois) et la fondation
partagée du projet. Dans votre propre projet, le niveau gratuit de Google
couvre les frais de gestion d'un cluster par compte de facturation, ce que le
chiffre du projet propre suppose. Il est estimé à partir des prix catalogue de
Google, car il n'y a pas encore suffisamment d'historique GKE géré par RAD
pour le mesurer, de sorte que la confirmation de déploiement ne le mentionne
pas. Une deuxième application GKE dans le même projet géré par RAD partage le
cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel
que soit le montant : une fois par compte, pour un module que vous déployez et
payez vous-même (dans une solution, les frais d'une application : la première
à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge unique, et moins sur un plan
mensuel. Dans un projet géré par RAD, la base de données, le serveur de
fichiers et le réseau sont partagés par toutes les applications du projet,
donc une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix
catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2x vCPU / 2 Gio | 72,16 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **environ 142,62 $ US** |

### Comparaison {#how-it-compares}

| Option | Par mois | Qui l'exécute |
|---|---|---|
| Documenso, plan Individuel | 25 $ US par mois | Documenso |
| Documenso, plan Équipes (5 utilisateurs) | 40 $ US par mois | Documenso |
| **RAD, GKE Autopilot, votre propre projet** | **Environ 142,62 $ US** | Automatisation de RAD, dans votre projet |
| **RAD, GKE Autopilot, un projet géré par RAD** | **Environ 324 $ US** | RAD |

- Les plans hébergés de Documenso facturent par mois, quel que soit le nombre
  de documents que vous signez réellement ; le coût de RAD est celui de
  l'infrastructure, qui est le même que vous envoyiez une enveloppe par mois
  ou cent.
- Le plan gratuit de Documenso vous limite à 5 documents par mois — le module
  de RAD exécute le même logiciel open source sans limite de documents.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Documenso s'exécute dans **un projet géré par RAD**, vous disposez d'une seconde option qui va bien
au-delà du passage à zéro : **supprimer l'ensemble du projet et le restaurer dans un délai de 30 jours pour un coût quasi nul.** Cette méthode convient bien mieux à un Documenso dont vous n'avez besoin que de temps en temps — pour étudier, faire une démo ou pour une activité saisonnière — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions générales de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant de procéder à la suppression, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de recours consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, de manière récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est facturé pendant cette attente. Contrairement à la suppression d'un seul module, cette opération ne supprime pas Cloud SQL, la VM NFS ou le pod GKE un par un — l'ensemble du projet, ainsi que tout ce qu'il contient, s'arrête tout simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans un délai de 30 jours, le propriétaire du projet
  peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattaché son compte de facturation,
  puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est bien revenu. Étant donné que
  rien n'a été détruit individuellement, cet Update retrouve les mêmes ressources déjà en place — il
  s'agit d'une vérification, pas d'une reconstruction, et un Update ne refacture jamais les frais de module. Les updates sont compris dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 414 $ par mois nécessaires pour le maintenir en fonctionnement.** Déployez Documenso, utilisez-le
  pendant un certain temps, puis supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin, confirmez avec Update, et
  supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois ainsi que
  les heures pendant lesquelles Documenso a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet personnel dont RAD gère uniquement
  la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime
  définitivement. La restauration est validée de la même manière que la création d'un nouveau projet : votre solde de crédits achetés
  doit toujours atteindre le seuil minimum du palier (100 crédits pour le palier sandbox que la plupart des études et démos
  utilisent). Selon Google, la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Un vrai point faible : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un compartiment (bucket) situé à l'intérieur du
  projet, et ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que
  le module la configure). Par conséquent, ne comptez pas dessus une fois que vous avez supprimé le projet — même si le projet
  lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé les données et que vous souhaitez les conserver, extrayez une
  sauvegarde (vers Google Drive ou un compartiment situé en dehors du projet) avant de procéder à la suppression, de la même manière que pour
  le flux de travail de redéploiement ci-dessous. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a
  aucune importance.


### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE maintient au moins un pod en cours d'exécution, il ne se met donc jamais à
l'échelle à zéro de lui-même. L'option ci-dessus ne s'applique qu'à un projet
géré par RAD ; **dans votre propre projet, ou une fois la fenêtre de 30 jours
passée, la façon d'arrêter de payer est de supprimer le déploiement et de le
redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds
  sont inclus) : 110 crédits (11,00 $ US), et environ une heure, car RAD
  recrée le projet et les services partagés avant Documenso. La suppression
  permet d'économiser de l'argent une fois que Documenso resterait inutilisé
  pendant environ **2 jours ou plus** dans votre propre projet (environ 4,75 $
  US par jour), ou environ **1 jour ou plus** dans un projet géré par RAD (138
  crédits par jour).
- **Supprimez tout ce que Documenso utilise.** La majeure partie du coût
  d'exécution est la base de données et la VM NFS/cache. Elles ne s'arrêtent
  que lorsque rien d'autre dans le projet ne les utilise, donc la suppression
  pendant que quelque chose d'autre partage le projet n'économise que la
  partie calcul de Documenso.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes de la base de
  données sont écrites dans un bucket à l'intérieur du déploiement, et ce
  bucket est supprimé avec lui. Avant de supprimer, copiez la dernière
  sauvegarde sur Google Drive, ou dans un bucket que vous conservez.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour
  vous ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour
  une classe. Chaque participant dispose de Documenso dans son propre projet
  Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation
  définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit
  chaque participant paie la sienne. Tout est supprimé à la fin de la session
  et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire
  exécute Documenso pour un client à partir d'un portefeuille cloisonné qu'il
  finance, et règle directement avec le client. Si le portefeuille est faible,
  la facturation est interrompue et les données sont conservées, afin que
  personne ne reçoive de frais inattendus. À la fin, le partenaire remet le
  projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF,
NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud
Billing Catalog ; frais propres à RAD et estimations de crédits quotidiens de
[radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et
restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects)
pour les mécanismes et la fenêtre de pause/restauration. [Tarification
Documenso](https://documenso.com/pricing) pour les chiffres des plans
Individuel et Équipes ;

## 1. Vue d'ensemble {#1-overview}

Documenso s'exécute comme une seule charge de travail Next.js construite à
partir d'une image personnalisée légère basée sur l'image officielle `documenso/documenso`.
Le déploiement connecte un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods Next.js sur le port 3000, 2 vCPU / 2 Gio par défaut |
| Base de données | Cloud SQL pour PostgreSQL 15 | Requis — le moteur est fixé à `POSTGRES_15` ; MySQL n'est pas pris en charge |
| Persistance des fichiers | Cloud Filestore (NFS) | Activé par défaut, monté à `/mnt/nfs`, mais non utilisé pour le stockage de documents (voir ci-dessous) |
| Stockage d'objets | Cloud Storage | Un bucket `uploads` + compte de service HMAC, provisionné pour le transport de téléchargement compatible S3 optionnel |
| Secrets | Secret Manager | `NEXTAUTH_SECRET`, `NEXT_PRIVATE_ENCRYPTION_KEY`, `NEXT_PRIVATE_ENCRYPTION_SECONDARY_KEY`, clés HMAC et (facultativement) mot de passe SMTP auto-générés ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing / Gateway API | Domaine personnalisé activé par défaut avec une IP statique réservée ; revient à un nom d'hôte `nip.io` si aucun domaine n'est défini |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** `database_type = "POSTGRES_15"` est la valeur par défaut. La pile
  Next.js + Prisma de Documenso ne prend pas en charge MySQL, mais contrairement
  à d'autres modules, cela n'est **pas imposé par une précondition au moment
  du plan** — changer `database_type` de Postgres rompt silencieusement
  l'application plutôt que de faire échouer le plan.
- **Build personnalisé, non pré-construit.** `container_image_source = "custom"` construit une image légère
  `FROM docker.io/documenso/documenso:${DOCUMENSO_VERSION}` qui ajoute `bash`, `curl`, `postgresql-client` et `openssl`,
  plus un point d'entrée personnalisé. Le `sh start.sh` de l'image
  amont exécute les migrations Prisma et démarre le serveur Next.js — il n'y a
  pas de job de migration séparé.
- **Cloud SQL est accessible via le sidecar Auth Proxy.** `enable_cloudsql_volume
  = true` exécute un
  sidecar cloud-sql-proxy ; le point d'entrée assemble `NEXT_PRIVATE_DATABASE_URL` à partir des
  valeurs `DB_*` injectées, en se basant sur le socket Unix, le proxy
  `127.0.0.1`, ou l'IP directe+SSL selon ce qui est injecté.
- **Redis est désactivé par défaut et non requis.** Documenso utilise un
  fournisseur de jobs locaux basé sur PostgreSQL (`enable_redis = false`). Activez-le
  uniquement si vous passez Documenso au fournisseur de jobs `bullmq` (Redis).
- **NFS est activé par défaut mais Documenso ne l'utilise pas pour les
  documents.** Les documents sont stockés dans PostgreSQL par défaut
  (`NEXT_PUBLIC_UPLOAD_TRANSPORT = "database"`). L'instance Filestore qu'il provisionne existe
  principalement comme hôte Redis de secours requis par la précondition du plan
  lorsque `enable_redis = true` — avec Redis désactivé (par défaut), c'est
  un surcoût effectivement inutilisé.
- **Un certificat de signature est requis pour la signature de documents
  réelle.** `NEXT_PRIVATE_SIGNING_TRANSPORT = "local"` attend un certificat `.p12`. Si
  aucun n'est fourni, le point d'entrée auto-génère un certificat auto-signé
  jetable afin que l'application démarre — mais la signature avec celui-ci
  n'est pas sûre pour la production.
- **`webapp_url` est vide par défaut.** Tant qu'il n'est pas défini, `NEXTAUTH_URL` et
  `NEXT_PUBLIC_WEBAPP_URL` sont par défaut `http://localhost:3000` ; le point d'entrée les met
  à niveau vers le `GKE_SERVICE_URL` injecté par la plateforme
  automatiquement au démarrage, mais la définition explicite de `webapp_url` est
  recommandée une fois qu'un domaine stable est connu.
- **Mise à l'échelle à zéro par défaut.** `min_instance_count = 0`, `max_instance_count = 3`.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region "$REGION" --project "$PROJECT"` et que
`PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et
les autres identifiants sont signalés dans les [Sorties](#5-outputs) du
déploiement.

### A. GKE Autopilot — la charge de travail Documenso {#a-gke-autopilot--the-documenso-workload}

Les pods Documenso sont planifiés sur Autopilot, qui facture le processeur et la mémoire réellement demandés par les pods. La charge de travail est un `Deployment` standard (pas de type compatible NFS au sens où cela compte pour la stratégie de déploiement, puisque les documents résident dans Postgres et non sur le partage NFS monté).

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Documenso pour les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'IP/le nom d'hôte externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment sont gérés Autopilot, la mise à l'échelle et le type de charge de travail (Deployment ou StatefulSet).

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Documenso stocke toutes les données applicatives (utilisateurs, documents, destinataires, événements d'audit) dans une instance Cloud SQL pour PostgreSQL 15 gérée. Les pods s'y connectent via le conteneur auxiliaire (sidecar) **Cloud SQL Auth Proxy** ; aucune IP publique n'est exposée. Lors du premier apply, le job `db-init` crée le rôle applicatif et la base de données ; l'image Documenso elle-même exécute ensuite ses propres migrations Prisma au démarrage du conteneur.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les flags et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT" --filter="name~documenso"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe se trouvent tous dans la section [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour en savoir plus sur le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe.

### C. Cloud Storage et persistance des fichiers {#c-cloud-storage--file-persistence}

Un bucket **Cloud Storage** dédié (suffixe `uploads`, avec CORS activé pour un accès direct depuis le navigateur) et un compte de service doté d'une **clé HMAC** sont provisionnés automatiquement, octroyant au compte de service de stockage le rôle `roles/storage.objectAdmin` sur le bucket. Il s'agit d'une infrastructure optionnelle : Documenso n'y écrit que si vous définissez `NEXT_PUBLIC_UPLOAD_TRANSPORT=s3` et configurez les variables d'environnement secrètes `S3_ACCESS_KEY` / `S3_SECRET_KEY` — par défaut, les documents sont stockés dans PostgreSQL. Par ailleurs, un volume **NFS (Cloud Filestore)** est monté sur `/mnt/nfs`, mais l'application n'y écrit pas dans sa configuration par défaut.

- **Console :** Cloud Storage → Buckets ; Filestore → Instances.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~documenso"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl get pvc -n "$NAMESPACE"
  ```

Consultez [App_GKE](App_GKE.md) pour connaître les options CMEK et les montages GCS Fuse.

### D. Secret Manager {#d-secret-manager}

Documenso nécessite trois secrets au démarrage — `NEXTAUTH_SECRET`, `NEXT_PRIVATE_ENCRYPTION_KEY` et
`NEXT_PRIVATE_ENCRYPTION_SECONDARY_KEY` — tous validés par Zod par l'application Next.js, qui ne
démarrera pas sans eux. De plus, `S3_ACCESS_KEY` / `S3_SECRET_KEY` (informations
d'identification HMAC, utilisées uniquement si le transport de téléchargement
S3 est activé) et, lorsque `smtp_host` est défini, `NEXT_PRIVATE_SMTP_PASSWORD` sont
générés. Le mot de passe de la base de données est géré séparément par la
fondation. Sur GKE, les secrets sont projetés dans les pods via le pilote CSI
du magasin de secrets.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~documenso"
  gcloud secrets versions access latest --secret=<nextauth-secret-name> --project "$PROJECT"
  ```

Voir [App_GKE](App_GKE.md) pour l'intégration et la rotation du Secret Store
CSI.

### E. Réseau et ingress {#e-networking--ingress}

Contrairement à de nombreux modules d'application, Documenso active par défaut
`enable_custom_domain =
true` : une passerelle Kubernetes avec une IP statique réservée est
provisionnée automatiquement. Si `application_domains` est laissé vide, un nom d'hôte
`nip.io` basé sur l'IP statique auto-générée est utilisé afin que
l'application soit immédiatement accessible via HTTPS.

- **Console :** Services réseau → Équilibrage de charge ; Réseau VPC →
  Adresses IP.
- **CLI :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les
détails de l'IP statique.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les sorties standard et d'erreur des pods sont acheminées vers Cloud Logging ;
les métriques GKE et Cloud SQL sont acheminées vers Cloud Monitoring. Des
tests de disponibilité et des stratégies d'alerte optionnels sont disponibles.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de
  bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Documenso {#3-documenso-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job `db-init` exécute `db-init.sh` à l'aide de `postgres:15-alpine`. Il attend que Cloud SQL accepte les connexions, puis crée de manière idempotente le rôle et la base de données de l'application (privilège `CREATEDB`, propriété définie sur la base de données cible), accorde les privilèges sur le schéma et enfin signale au conteneur secondaire (sidecar) Cloud SQL Auth Proxy (`POST
  /quitquitquit`) de s'arrêter pour que le job puisse se terminer. Le job peut être relancé en toute sécurité (`execute_on_apply = true`, `max_retries = 3`).
- **Les migrations s'exécutent automatiquement, sans job séparé.** Le `start.sh` de l'image officielle de Documenso exécute les migrations Prisma sur `NEXT_PRIVATE_DATABASE_URL` à chaque démarrage du conteneur, puis lance le serveur autonome Next.js.
- **`NEXT_PRIVATE_DATABASE_URL` est assemblé au démarrage.** Le point d'entrée personnalisé le construit à partir des éléments `DB_USER`/`DB_PASSWORD`/`DB_HOST`/`DB_NAME`/`DB_PORT` injectés par la plateforme, en se basant sur le fait que `DB_HOST` est un chemin de socket Unix, une boucle locale (loopback) Auth Proxy `127.0.0.1` ou une IP directe (auquel cas `sslmode=require` est forcé). `NEXT_PRIVATE_DIRECT_DATABASE_URL` en effectue la mise en miroir.
- **Les inscriptions sont fermées ; le module crée l'administrateur.** Le job `documenso-first-admin` s'exécute avant que le site ne soit accessible. Sur un site qui ne comporte aucun compte, il permet à Documenso de créer l'administrateur avec l'adresse spécifiée dans `admin_email` ; le mot de passe se trouve dans le secret nommé par la sortie `admin_password_secret`. Un site qui possède déjà un compte n'est pas modifié. Les visiteurs ne peuvent pas créer de compte sauf si vous définissez `registration_open = true`. La signature d'un document qui vous a été envoyé ne nécessite aucun compte.
- **Le certificat de signature est une étape obligatoire après le déploiement pour signer réellement.** Si aucun certificat n'est fourni, le point d'entrée génère automatiquement un `.p12` jetable auto-signé sur `/opt/documenso/cert.p12` afin que l'application démarre et que les fonctionnalités autres que la signature fonctionnent, tout en consignant un avertissement explicite. Pour une signature en production, fournissez un vrai certificat via `secret_environment_variables` associant `NEXT_PRIVATE_SIGNING_LOCAL_FILE_CONTENTS` (`.p12` encodé en base64) et `NEXT_PRIVATE_SIGNING_PASSPHRASE`.
- **Résolution de l'URL de l'application Web.** `NEXTAUTH_URL` / `NEXT_PUBLIC_WEBAPP_URL` ont pour valeur par défaut `http://localhost:3000`. Si cette valeur par défaut est toujours active au démarrage du conteneur, le point d'entrée écrase les deux valeurs avec `GKE_SERVICE_URL` injecté par la plateforme. Définissez explicitement `webapp_url` dès qu'un domaine personnalisé est enregistré afin que les liens OAuth/e-mail restent stables lors des redéploiements.
- **Chemin de santé.** La sonde de disponibilité (readiness) est **HTTP** `GET /` sur le port 3000 avec un délai généreux (`period_seconds = 30`, `failure_threshold = 20`, ≈10 minutes) pour absorber le démarrage à froid ainsi que les migrations Prisma ; la sonde de vivacité est **HTTP** `GET /` avec un délai initial de 60 s. Documenso ne dispose pas d'endpoint de santé dédié.
- **Inspecter le job d'initialisation et la configuration en cours :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -E 'DATABASE_URL|WEBAPP_URL|SIGNING'
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la
plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour
Documenso sont listés ; toutes les autres entrées sont héritées de
[App_GKE](App_GKE.md) avec son comportement standard et ses valeurs par
défaut. La liste complète de toutes les variables déclarées, y compris celles
héritées sans modification de la Fondation, se trouve dans le [README du
module](https://github.com/techequitycloud/partner-modules/blob/main/modules/Documenso_GKE/README.md).

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources pour le suivi des coûts/de la propriété. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Par défaut | Description |
|---|---|---|
| `application_name` | `documenso` | Nom de base des ressources. Ne le modifiez pas après le premier deploy. |
| `application_display_name` | `Documenso` | Nom lisible affiché dans la console GCP. |
| `application_version` | `latest` | Définit l'argument de build `DOCUMENSO_VERSION` pour l'image de base `FROM docker.io/documenso/documenso:${DOCUMENSO_VERSION}` en build personnalisé. |
| `description` | `"Documenso - The Open Source DocuSign Alternative"` | Remplit le champ de description de la charge de travail GKE. |
| `application_description` | `"Documenso on GKE Autopilot"` | **Non référencé** — `description` (ci-dessus) a la priorité et contrôle à la place la description de la charge de travail. |
| `admin_email` | `admin@example.com` | Adresse e-mail de l'administrateur que le module crée sur un site sans compte. |
| `registration_open` | `false` | Indique si les visiteurs peuvent créer un compte par eux-mêmes. Une valeur pour `NEXT_PUBLIC_DISABLE_SIGNUP` que vous écrivez vous-même dans `environment_variables` prime sur ce paramètre. |
| `webapp_url` | `""` | URL publique de l'instance. À définir après le premier deploy (ou l'enregistrement d'un domaine personnalisé) pour que les rappels NextAuth et les liens par e-mail soient stables. |
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure, sans déployer la charge de travail. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Par défaut | Description |
|---|---|---|
| `cpu_limit` | `2000m` | 2 vCPU par pod (surcharge spécifique à l'application ; la variable générique `container_resources` n'est pas transmise pour ce module). |
| `memory_limit` | `2Gi` | Mémoire par pod. |
| `min_instance_count` | `0` | Mise à l'échelle à zéro par défaut (Scale-to-zero). |
| `max_instance_count` | `3` | Plafond HPA. |
| `container_port` | `3000` | Port du serveur Next.js de Documenso. |
| `container_protocol` | `http1` | HTTP/1.1 ; `h2c` est disponible si une version amont future nécessite gRPC/HTTP2. |
| `timeout_seconds` | `300` | Durée maximale des requêtes. |
| `enable_cloudsql_volume` | `true` | Sidecar Auth Proxy — requis pour la connectivité à la base de données sur GKE. |
| `enable_image_mirroring` | `true` | Met en miroir l'image construite dans Artifact Registry. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le module décide si l'image est copiée. |
| `container_image_source` / `container_image` / `container_resources` / `container_build_config` | — | **Non référencé.** `Documenso_Common` effectue toujours le build personnalisé et définit ses propres limites de ressources à partir de `cpu_limit`/`memory_limit` ; ces variables miroir du module socle n'ont aucun effet sur ce module. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Variables d'environnement supplémentaires en texte clair ; les variables Documenso principales sont injectées automatiquement. |
| `secret_environment_variables` | `{}` | Références Secret Manager supplémentaires injectées en tant que variables d'environnement. |
| `smtp_host` | `""` | Nom d'hôte du serveur SMTP. Laisser vide pour désactiver les e-mails (invitations, notifications de signature). |
| `smtp_port` / `smtp_secure_enabled` | `587` / `false` | Utiliser `465` + `true` pour TLS implicite, sinon STARTTLS sur `587`. |
| `smtp_user` | `""` | Nom d'utilisateur d'authentification SMTP. |
| `smtp_password` | `""` | Génère automatiquement une valeur Secret Manager si laissé vide et que `smtp_host` est défini. |
| `mail_from` | `""` | Adresse de l'expéditeur pour les e-mails Documenso sortants. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | IP externe / Passerelle pour l'interface utilisateur Documenso. |
| `workload_type` | `Deployment` | Documenso n'utilise pas de StatefulSet ni de PVC. |
| `session_affinity` | `ClientIP` | Routage persistant (sticky) pour qu'un client atteigne le même réplica. |
| `network_tags` | `["nfsserver"]` | Requis pour la connectivité NFS lorsque `enable_nfs = true` (par défaut). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `gke_cluster_name` / `namespace_name` | `""` | Laisser vide pour la découverte automatique / un nom d'espace de noms généré automatiquement. |
| `gke_cluster_selection_mode` / `enable_multi_cluster_service` / `prereq_gke_subnet_cidr` / `extra_service_ports` | — | **Non référencé** par ce module — variables mises en miroir du module socle sans effet ici. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

Non utilisé par Documenso (`workload_type = "Deployment"` par défaut). Toutes les variables
`stateful_*` sont héritées sans modification de [App_GKE](App_GKE.md).

### Groupe 8 — Quota de ressources {#group-8--resource-quota}

`enable_resource_quota` et toutes les variables `quota_*` sont déclarées pour la
parité de convention de la Fondation mais ne sont **pas transmises** par ce
module — elles n'ont aucun effet sur le déploiement de Documenso.

### Groupe 9 — Stratégies de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protège la disponibilité pendant les mises à niveau de nœuds. |
| `pdb_min_available` | `1` | Nombre minimal de pods disponibles pendant les perturbations volontaires. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/`, `failure_threshold=20`, `period_seconds=30` | Sonde spécifique à Documenso transmise via la sortie `config` du module commun ; remplace effectivement la valeur par défaut générique `startup_probe_config` de la Fondation pour cette application. |
| `liveness_probe` | HTTP `/`, `initial_delay_seconds=60`, `failure_threshold=3` | Même mécanisme que `startup_probe` ; remplace la valeur par défaut générique `health_check_config`. |
| `uptime_check_config` | désactivé | Test de disponibilité Cloud Monitoring optionnel. |

### Groupe 11 — Automatisation de la charge de travail {#group-11--workload-automation}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré (crée uniquement la base de données et le rôle). |
| `cron_jobs` / `additional_services` | `[]` | Pas de jobs planifiés ni de sidecars par défaut. |

### Groupe 12 — CI/CD et intégration GitHub {#group-12--cicd--github-integration}

Intégration Cloud Build / Cloud Deploy standard pour App_GKE — voir [App_GKE](App_GKE.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`, `binauthz_evaluation_mode` (cette dernière **est**
transmise par Documenso, contrairement à plusieurs autres variables mises en miroir du Groupe 12 dans d'autres modules).

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : le contenu du site présent jusque-là reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Provisionne Filestore. Non utilisé pour le stockage de documents par défaut — voir [Vue d'ensemble](#1-overview). Principalement pertinent comme hôte Redis de secours si `enable_redis` est activé par la suite. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur (non utilisé par la configuration par défaut de l'application). |
| `nfs_instance_name` / `nfs_instance_base_name` | `""` / `app-nfs` | VM NFS existante à réutiliser, ou nom de base pour une VM intégrée (inline). Parmi celles-ci, `nfs_instance_base_name` n'a aucun effet et n'apparaît pas dans le formulaire. |
| `nfs_volume_name` | `nfs-data-volume` | **Non transmise** par ce module — n'a aucun effet. |

### Groupe 14 — Cloud Storage {#group-14--cloud-storage}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `storage_buckets` | `[{ name_suffix = "data" }]` | `Documenso_Common` provisionne en outre toujours son propre bucket `uploads` (compatible CORS), indépendamment de ce paramètre. |
| `gcs_volumes` | `[]` | Aucun volume GCS Fuse monté par défaut. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | Rétention d'image Artifact Registry. |

### Groupe 15 — Cache Redis {#group-15--redis-cache}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Documenso utilise un fournisseur de jobs local basé sur PostgreSQL et ne nécessite pas de Redis. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | Uniquement pertinent si vous basculez Documenso sur le fournisseur de jobs `bullmq`. |
| `cubejs_api_url` / `hub_api_url` | `http://localhost:4000` / `http://localhost:8080` | **Restes inertes** issus du modèle de variables dérivé de Formbricks de ce module — transmis à `Documenso_Common` mais jamais lus par aucune variable d'environnement, aucun Dockerfile ni aucune logique de point d'entrée. Aucun effet sur le déploiement. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; il appartient à une autre application. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | **Non appliqué lors du plan** — modifier cette valeur pour l'éloigner de Postgres provoque une erreur dans le schéma Prisma de Documenso à l'exécution plutôt qu'un échec du plan. |
| `db_name` | `documenso` | La base de données réellement créée et injectée en tant que `DB_NAME`. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Là où l'application dispose d'une base de données, celle-ci et son utilisateur prennent le nom du déploiement. |
| `db_user` | `documenso` | Le rôle réellement créé et injecté en tant que `DB_USER` ; mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Là où l'application dispose d'une base de données, celle-ci et son utilisateur prennent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré automatiquement. |
| `enable_postgres_extensions` / `postgres_extensions` | `false` / `[]` | Le schéma Prisma de Documenso ne requiert aucune extension personnalisée. |
| `enable_mysql_plugins` / `mysql_plugins` | `false` / `[]` | Non applicable — Documenso nécessite PostgreSQL. |
| `sql_instance_name` / `sql_instance_base_name` | `""` / `app-sql` | Instance Cloud SQL existante à réutiliser, ou nom de base pour une instance intégrée (inline). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | `false` / `90` | Rotation du mot de passe de la base de données sans interruption de service. |

`application_database_name` (par défaut `documensodb`) et
`application_database_user` (par défaut `documensouser`) sont également déclarées sur
ce module mais ne sont **pas transmises** au socle — `main.tf` connecte
`db_name`/`db_user` (ci-dessus) à la place. Définir les variables `application_database_*`
n'a aucun effet. Les cinq variables `db_*_env_var_name` (hôte, nom,
mot de passe, port, utilisateur) sont également déclarées mais non transmises.

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; à augmenter pour la production ou la conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restaurer à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site sur lequel vous restaurez : les clés du site qui a généré la sauvegarde. Voir ci-dessous. |
| `backup_file` | `backup.sql` | Nom du fichier à importer dans le bucket de sauvegardes. Lu uniquement lorsque `enable_backup_import = true`. |

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous des clés que ce module génère et conserve dans les secrets du site (la sortie `data_key_secrets` les nomme) — `NEXT_PRIVATE_ENCRYPTION_KEY` : les secrets à double facteur des utilisateurs et les autres valeurs que Documenso stocke de manière chiffrée ; `NEXT_PRIVATE_ENCRYPTION_SECONDARY_KEY` : les valeurs que Documenso stocke de manière chiffrée sous sa seconde clé. Elles ne figurent pas dans une sauvegarde. Chaque sauvegarde consigne l'empreinte de chacune d'elles, et une restauration sur un site doté d'autres clés s'interrompt avant de modifier quoi que ce soit et indique la marche à suivre. Conservez les valeurs là où vous gardez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-les au site sur lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { NEXT_PRIVATE_ENCRYPTION_KEY = "...", NEXT_PRIVATE_ENCRYPTION_SECONDARY_KEY = "..." }`. Une clé n'est prise en compte que lors de la création du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_GKE, section « Clés après une restauration » (Keys after a restore).

### Groupe 18 — Scripts SQL personnalisés {#group-18--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`, `custom_sql_scripts_use_root` —
exécuter du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_GKE](App_GKE.md).

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionne une passerelle + IP statique par défaut (contrairement à la plupart des autres modules, qui désactivent cette option par défaut). |
| `application_domains` | `[]` | Si vide, un nom d'hôte `nip.io` basé sur l'IP statique auto-générée est utilisé. |
| `reserve_static_ip` | `true` | Maintient l'adresse externe stable lors des redéploiements. |
| `static_ip_name` | `""` | Laisser vide pour auto-générer. |
| `network_name` | `""` | **Non référencé** — la découverte réseau est codée en dur en interne ; n'a aucun effet. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

`enable_iap`, `iap_authorized_users`/`iap_authorized_groups`,
`iap_oauth_client_id`/`iap_oauth_client_secret` (sensible), `iap_support_email`
— contrôle d'accès standard App_GKE IAP placé devant la Gateway. Voir [App_GKE](App_GKE.md).

> Une personne autorisée dans une application avec IAP franchit également la connexion Google des autres applications avec IAP du même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes partout. Pour en savoir plus, consultez [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cloud Armor {#group-21--cloud-armor}

`enable_cloud_armor`, `admin_ip_ranges`, `cloud_armor_policy_name`, `enable_cdn` —
configuration WAF/CDN standard App_GKE. Voir [App_GKE](App_GKE.md).

### Groupe 22 — Contrôles de service VPC et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

`enable_vpc_sc`, `vpc_cidr_ranges`, `vpc_sc_dry_run`, `organization_id`,
`enable_audit_logging` — configuration de périmètre VPC-SC standard App_GKE. Voir
[App_GKE](App_GKE.md).

### Groupe 0 — Métadonnées du module {#group-0--module-metadata}

Métadonnées spécifiques à la plateforme/UI uniquement (`module_description`,
`module_documentation`, `module_dependency`, `requires_services`, `module_services`,
`credit_cost`, `require_credit_purchases`, `enable_purge`, `public_access`,
`require_services_gcp_module`, `shared_users`, `technical_support_users`, `resource_creator_identity`,
`impersonation_service_account`, `job_execution_wait_timeout`) plus trois variables déclarées mais
inertes (`application_module`, `explicit_secret_values`, `scripts_dir` — le module
connecte ses propres valeurs secrètes et chemins de scripts en interne à partir
de `Documenso_Common`). Aucune de ces variables n'affecte l'infrastructure
déployée ; voir le [README du
module](https://github.com/techequitycloud/partner-modules/blob/main/modules/Documenso_GKE/README.md#module-metadata-group-0)
pour le tableau complet.

Toutes les autres entrées suivent le comportement standard de [App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP au sein du cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques à l'environnement (stage). |
| `service_external_ip` | IP externe du LoadBalancer (quand une IP statique est réservée). |
| `admin_password_secret` | Secret contenant le premier mot de passe administrateur. |
| `service_url` | URL permettant d'accéder à Documenso. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (via le Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés (le bucket `uploads`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut et canaux de surveillance. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration (`db-init`) et (optionnel) d'importation. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et statut CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — un paramètre `StatefulSet` activé de force en même temps qu'un paramètre sans état, IAP sans identités autorisées, `quota_memory_*` fourni sous forme d'entiers bruts, un intervalle `container_port`/`backup_retention_days` hors limites. Le propre mécanisme de validation `validation.tf` de ce module bloque en outre `min_instance_count > max_instance_count`, `enable_redis = true` sans `redis_host` ni `enable_nfs`, `enable_iap = true` sans les deux identifiants OAuth, et `enable_cloudsql_volume = true` avec `database_type = "NONE"`. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée — mais le changement `database_type` en dehors de Postgres ne fait *pas* partie des vérifications, de sorte que cette erreur n'est détectée qu'au moment de l'exécution (runtime).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_15` | Critique | Non validé au plan — basculer vers MySQL/SQL Server rompt Prisma et chaque requête à l'exécution, et non au moment du plan. |
| Certificat de signature (`NEXT_PRIVATE_SIGNING_LOCAL_FILE_CONTENTS`) | Fournir un vrai `.p12` après le déploiement | Critique | Sans cela, le point d'entrée auto-génère un certificat jetable — les documents sont « signés », mais la signature n'est pas approuvée par les lecteurs PDF ; non sécurisé pour la production. |
| `NEXT_PRIVATE_ENCRYPTION_KEY` / `_SECONDARY_KEY` (générés automatiquement) | Ne jamais modifier directement | Critique | Celles-ci chiffrent les données de Documenso ; effectuez la rotation uniquement via l'emplacement de clé secondaire, jamais en régénérant la clé primaire sur place. |
| `webapp_url` | À définir une fois l'URL/le domaine connu | Élevé | Laissé vide, `NEXTAUTH_URL`/`NEXT_PUBLIC_WEBAPP_URL` suivent ce que `GKE_SERVICE_URL` résout à chaque démarrage ; une valeur explicite garantit la stabilité des rappels d'authentification et des liens par e-mail lors des redéploiements. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy est requis pour le chemin de connectivité par défaut du point d'entrée vers la base de données sur GKE. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont traités comme des octets et bloquent toute planification de pod dans l'espace de noms. |
| `enable_nfs` | `true` (par défaut) ou `false` si Redis reste désactivé | Moyen | Filestore est facturé que l'application y écrive ou non ; avec `enable_redis = false` (valeur par défaut), le montage NFS constitue un surcoût inutilisé. |
| `smtp_host` | À configurer pour la production | Moyen | Laissé vide, aucune variable `NEXT_PRIVATE_SMTP_*` n'est injectée — aucun e-mail d'invitation ou de notification de signature n'est envoyé. |
| `enable_custom_domain` / `reserve_static_ip` | `true` (valeurs par défaut) | Moyen | Sans IP ou domaine stable, le mécanisme de repli `nip.io` peut changer, ce qui rompt les rappels `webapp_url`/OAuth lors des redéploiements. |
| `backup_retention_days` | `7` (à augmenter pour la prod) | Moyen | Trop court pour la conservation exigée par la conformité. |

---

Pour en savoir plus sur le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique (autoscaling), Ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à Documenso partagée avec la variante Cloud Run (secrets, le job `db-init` et le point d'entrée personnalisé) est décrite dans **Documenso_Common** (source du module : `modules/Documenso_Common`).

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Documenso sur GKE Autopilot](../labs/Documenso_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Documenso sur Google Cloud Run](Documenso_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Documenso Common — Configuration d'application partagée](Documenso_Common.md) — la configuration partagée par les deux cibles de déploiement.
