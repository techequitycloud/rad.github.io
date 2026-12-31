---
title: "GoToSocial on GKE Autopilot"
description: "Configuration reference for deploying GoToSocial on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/GoToSocial_GKE.md @ 3ab7d334 sha256:82564c989e64 -->

# GoToSocial on GKE Autopilot {#gotosocial-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/GoToSocial_GKE.png" alt="GoToSocial on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

GoToSocial est un serveur ActivityPub/Fediverse léger et auto-hébergé — une
petite alternative à Mastodon, écrite sous la forme d'un unique binaire Go statique. Ce
module déploie GoToSocial sur **GKE Autopilot** au-dessus du
socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure
partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par GoToSocial et sur la
manière de les explorer et de les exploiter depuis la Google Cloud Console et la
ligne de commande. Pour les mécanismes communs à toutes les applications GKE —
Workload Identity, trafic entrant, mise à l'échelle automatique, CI/CD,
Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et
cycle de vie du déploiement — reportez-vous au [guide du socle App_GKE](App_GKE.md)
plutôt que de les répéter ici.

---

## Coût de GoToSocial sur RAD et comparaison {#what-gotosocial-costs-on-rad-and-how-that-compares}

**L'exécution d'un pod GoToSocial sur GKE Autopilot dans votre propre projet
Google Cloud coûte environ 136,37 $/mois en frais Google Cloud**, en plus de
frais de module RAD uniques de 110 crédits facturés une fois au moment du
déploiement. L'exécution d'une instance Fediverse pour un seul utilisateur ou
un petit groupe ne nécessite pas beaucoup de calcul — GoToSocial est un
binaire Go statique — mais une véritable base de données Postgres derrière
est non négociable pour que la fédération fonctionne de manière fiable. Dans
un projet géré par RAD, les frais de module tombent à 99 crédits (10 % de
moins) et le coût d'exécution est mesuré à l'heure en crédits au lieu d'être
facturé directement par Google — voir [Mettre en pause gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it)
ci-dessous pour le seul avantage géré par RAD qu'un VPS auto-hébergé ne peut
pas égaler — ou voir le [guide Cloud Run](GoToSocial_CloudRun.md) pour
l'option à moindre coût.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (une seule fois) | 110 crédits | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites, puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build. | Identique |
| Coût d'exécution Google Cloud | 136,37 $/mois, facturé par Google au prix catalogue | ~135 crédits/jour, mesuré au prix catalogue plus la marge de RAD |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel
que soit le montant des frais : une fois par compte, pour un module que vous
déployez et payez vous-même (dans une solution, les frais d'une application :
la première à réussir ; jamais une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 2x vCPU / 4 Gio | 79,35 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| Frais de gestion de cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **136,37 $** |

*Les frais de gestion de cluster GKE sont exclus du total ci-dessus car ils
sont partagés entre toutes les applications GKE du projet — 0 $ si c'est la
seule, sinon environ 73 $/mois répartis entre le nombre d'applications que
vous exécutez.*

### Comparaison {#how-it-compares}

- Une comparaison auto-gérée dimensionnée à 2 vCPU/4 Go de ce module : Hetzner
  CPX22 (2 vCPU/4 Go) coûte environ 24 $/mois, un Droplet DigitalOcean 2
  vCPU/4 Go coûte le même prix de 24 $/mois, et un GCP Compute Engine
  e2-standard-2 (2 vCPU/8 Go) coûte environ 49 $/mois.
- Il existe des hébergeurs Fediverse commerciaux (masto.host et similaires),
  mais ils hébergent Mastodon, pas GoToSocial — il n'y a pas de SaaS hébergé
  officiel pour ce projet exact, donc une comparaison de prix avec l'un
  d'eux comparerait des logiciels différents.
- L'écart est le même que partout ailleurs sur cette liste : un VPS est moins
  cher en termes de trésorerie, mais c'est vous qui faites la rotation du mot
  de passe de la base de données, appliquez les mises à jour de sécurité et
  restaurez à partir de la sauvegarde si le disque est plein.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage phare d'un projet géré par RAD, et cela ne coûte rien tant qu'il est en pause.
La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer
le projet purement et simplement — via la suppression douce (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression d'un seul module, cela ne détruit **pas** Cloud SQL, les machines virtuelles ou les ressources de calcul une par une : tout le projet s'arrête simplement, et rien n'est facturé pendant cette période d'attente, la facturation étant déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant de procéder à la suppression, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google de rétablir le projet et de rattacher son compte de facturation, puis vous invite à exécuter Update (mettre à jour) sur chaque déploiement pour confirmer que tout est bien revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cette mise à jour (Update) constate que les mêmes ressources sont déjà présentes : il s'agit d'une vérification et non d'une reconstruction, et une mise à jour ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela implique : vous devez être propriétaire du projet (et non d'un projet dont RAD gère seulement la facturation), vous devez effectuer vous-même la restauration dans les 30 jours — passé ce délai, Google supprime définitivement le projet — et la restauration est traitée de la même manière que la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil minimal du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études et démonstrations). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

Une véritable lacune : les sauvegardes nocturnes sont écrites dans un bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé GoToSocial et que vous souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un bucket hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que 30 jours se sont écoulés sur un
projet géré par RAD, il n'y a pas de pause gratuite — la suppression retire
définitivement les ressources, et ramener GoToSocial signifie le redéployer
à partir de zéro. Cela coûte 110 crédits (les frais de module ; les builds
sont inclus).

La suppression ne permet d'économiser de l'argent que si GoToSocial reste
inutilisé suffisamment longtemps pour que le coût de redéploiement soit
inférieur à son propre coût d'exécution — pour GoToSocial, c'est environ 3
jours ou plus. La majeure partie de ce coût d'exécution est généralement la
base de données (et, lorsque ce module en utilise un, la VM de serveur de
fichiers partagée ou le cluster GKE) — ceux-ci ne s'arrêtent que lorsque rien
d'autre dans le projet ne les utilise, donc la suppression de cette
application alors que quelque chose d'autre partage le projet n'économise que
sa propre part de calcul.

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket
à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la
dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur anime une session pour une
classe. Chaque participant obtient l'application dans son propre projet Google
Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie
par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque
participant paie la sienne. Tout est supprimé à la fin de la session et les
crédits inutilisés sont reversés au formateur.

Environnements gérés, pour les sociétés de conseil : un partenaire exécute
l'application pour un client à partir d'un portefeuille cloisonné qu'il
finance, et règle directement avec le client. Si le portefeuille est faible,
la facturation est suspendue et les données sont conservées, de sorte que
personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le
projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF,
NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing
Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les
propres frais de RAD et les estimations de crédits quotidiens ;
[documentation de Google sur la suppression/restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects)
pour les affirmations de pause/restauration.

## 1. Vue d'ensemble {#1-overview}

GoToSocial s'exécute en tant que charge de travail binaire Go unique sur GKE Autopilot, déployée
directement à partir de l'image officielle `docker.io/superseriousbusiness/gotosocial`
— aucun build personnalisé. Le déploiement associe un ensemble ciblé de services
Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pods binaires Go sur le port 8080, 2 vCPU / 4 GiB par défaut ; **`max_instance_count` figé à 1** |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — figé à `POSTGRES_15` ; MySQL non pris en charge. Base de données créée avec la collation obligatoire `LC_COLLATE='C' LC_CTYPE='C'` |
| Stockage d'objets | Cloud Storage | Un bucket `storage` + un compte de service HMAC dédié, consommés inconditionnellement via le client natif compatible S3 de GoToSocial — aucun montage GCS FUSE |
| Secrets | Secret Manager | `SUPERUSER_PASSWORD` généré automatiquement, paire de clés d'accès/secrète HMAC S3 ; mot de passe de base de données. Projeté via le pilote CSI Secret Store |
| Trafic entrant | Cloud Load Balancing / Gateway API | Service `LoadBalancer` par défaut ; IP statique réservée par défaut |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 avec la collation `C` est obligatoire.** `database_type =
  "POSTGRES_15"` est la valeur par défaut, et le `validation.tf` de `GoToSocial_GKE`
  rejette tout `database_type` non-Postgres au moment du plan. Le job `db-init`
  crée en outre la base de données avec `LC_COLLATE='C' LC_CTYPE='C'` —
  GoToSocial refuse de démarrer avec toute autre collation.
- **Image pré-construite, non personnalisée.** `container_image_source = "prebuilt"`
  déploie `docker.io/superseriousbusiness/gotosocial` directement. Aucun wrapper
  de point d'entrée n'est nécessaire — la configuration s'effectue entièrement via des variables d'environnement `GTS_*` distinctes que le binaire lit nativement.
- **Pas de job de migration.** GoToSocial crée et met à niveau son propre schéma
  automatiquement à chaque démarrage ; `db-init` prépare uniquement
  la base de données et le rôle avec la collation C.
- **`max_instance_count` est figé à 1.** Le cache en mémoire de GoToSocial
  ne dispose d'aucune synchronisation inter-instance ; l'éditeur ne prend pas en charge plusieurs
  instances sur la même base de données / le même stockage. `min_instance_count = 0`
  (mise à l'échelle à zéro) est sûr.
- **Cloud SQL est atteint via la boucle locale (loopback) du sidecar cloud-sql-proxy —
  `GTS_DB_TLS_MODE = "disable"` est correct sur GKE**, contrairement à Cloud Run (voir
  l'explication du mode TLS dans le guide CloudRun). L'implémentation `db_host_env_var_name` de `App_GKE`
  privilégie `127.0.0.1` lorsque le sidecar
  est présent, de sorte que la valeur par défaut de la couche commune `GoToSocial_Common` est utilisée
  sans modification — `module_env_vars` local de `GoToSocial_GKE` est vide.
- **Aucun montage GCS FUSE.** Le stockage des médias / avatars / pièces jointes utilise le client
  compatible S3 natif de GoToSocial pointant vers le point de terminaison XML d'interopérabilité S3 de GCS via un
  compte de service HMAC dédié — et non un montage de système de fichiers.
- **Les sondes de santé sont TCP, pas HTTP.** Les points de terminaison `/readyz`/`/livez`
  de GoToSocial rejettent toute requête dépourvue d'un en-tête `User-Agent` avec une
  réponse anti-scraping `418` — la sonde HTTP intégrée de Kubernetes n'envoie
  jamais un tel en-tête. Les sondes `startup_probe` et `liveness_probe` sont toutes deux TCP sur le port 8080.
- **Le premier administrateur est créé par lui-même.** Le job `admin-create` attend le serveur, et
  le déploiement ne se termine correctement que lorsque le compte existe et possède le rôle d'administrateur. Voir §3.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region "$REGION" --project "$PROJECT"`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail GoToSocial {#a-gke-autopilot--the-gotosocial-workload}

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail GoToSocial pour les réplicas (pods), les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

GoToSocial stocke toutes les données applicatives (comptes, statuts, abonnements, métadonnées des médias) dans une instance Cloud SQL for PostgreSQL 15 gérée, créée avec le classement (collation) `C` obligatoire par le job `db-init`. Les réplicas (pods) s'y connectent via le **sidecar cloud-sql-proxy** sur le port `127.0.0.1` ; aucune IP publique n'est exposée.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les flags, les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT" --filter="name~gotosocial"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour connaître le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage — médias, avatars, pièces jointes {#c-cloud-storage--media-avatars-attachments}

Un bucket **Cloud Storage** dédié (suffixe `storage`) et un compte de service
détenant une **clé HMAC** sont provisionnés automatiquement, accordant au SA
de stockage `roles/storage.objectAdmin` sur le bucket. GoToSocial écrit dans ce
bucket inconditionnellement dès le premier démarrage — `GTS_STORAGE_BACKEND=s3` n'est
pas facultatif.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~gotosocial"
  ```

Voir [App_GKE](App_GKE.md) pour GCS Fuse (non utilisé ici) et les options
CMEK.

### D. Secret Manager {#d-secret-manager}

Le conteneur principal de GoToSocial lit `GTS_STORAGE_S3_ACCESS_KEY` et
`GTS_STORAGE_S3_SECRET_KEY` comme variables d'environnement basées sur des secrets (projetées
via le pilote CSI du Secret Store) ; `SUPERUSER_PASSWORD` n'est consommé que par
le job `admin-create`. Le mot de passe de la base de données est géré séparément par la
fondation.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~gotosocial"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Voir [App_GKE](App_GKE.md) pour l'intégration et la rotation du Secret Store
CSI, et [GoToSocial_Common](GoToSocial_Common.md) §2 pour savoir pourquoi ces
secrets transitent par `secret_ids`/`module_secret_env_vars`, et non par le champ
(mort) `secret_environment_variables` de l'objet de configuration par application.

### E. Réseau et ingress {#e-networking--ingress}

`service_type = "LoadBalancer"` et `reserve_static_ip = true` sont tous deux
des valeurs par défaut — **gardez `reserve_static_ip = true`** : sans une IP statique
réservée, `GKE_SERVICE_URL` peut revenir à un nom d'hôte interne
`*.svc.cluster.local` inaccessible avant que l'IP éphémère du LoadBalancer ne soit connue
au moment où Terraform rend les variables d'environnement du déploiement (une
course documentée et reproductible à l'échelle de la flotte, non spécifique à
GoToSocial).

- **Console :** Services réseau → Équilibrage de charge ; Réseau VPC → Adresses IP.
- **CLI :**
  ```bash
  kubectl get svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les
détails de l'IP statique.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les sorties stdout/stderr des pods sont acheminées vers Cloud Logging ; les
métriques GKE et Cloud SQL sont acheminées vers Cloud Monitoring. Des tests de
disponibilité et des stratégies d'alerte facultatifs sont disponibles.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application GoToSocial {#3-gotosocial-application-behaviour}

- **Configuration initiale de la base de données au premier déploiement.** Le job `db-init` exécute
  `scripts/db-init.sh` à l'aide de `postgres:15-alpine`. Il attend que Cloud SQL
  accepte les connexions, puis crée de manière idempotente le rôle de l'application et la
  base de données avec `LC_COLLATE='C' LC_CTYPE='C'`, accorde les privilèges et signale
  au sidecar cloud-sql-proxy de s'arrêter (`POST
  http://127.0.0.1:9091/quitquitquit`) pour que le Job se termine. Il peut être relancé en toute sécurité
  (`execute_on_apply = true`, `max_retries = 3`).
- **Pas de job de migration séparé.** GoToSocial migre son propre schéma
  automatiquement à chaque démarrage du serveur.
- **Le premier administrateur est créé de lui-même, et le déploiement le vérifie.** GoToSocial ne dispose pas de
  page d'inscription pour le premier compte. Le job `admin-create` démarre à côté du serveur, attend qu'un
  serveur de sa propre version réponde, crée le compte et vérifie qu'il s'agit d'un
  administrateur confirmé. Le déploiement attend ce résultat une fois le site en ligne. En cas d'échec,
  le déploiement se termine par une erreur indiquant où se trouve le journal ; déployez à nouveau (une mise à jour sans modification)
  et le job est relancé. Le mot de passe généré :
  ```bash
  SECRET=$(gcloud secrets list --project "$PROJECT" --filter="name~superuser-password" --format="value(name)")
  gcloud secrets versions access latest --secret="$SECRET" --project "$PROJECT"
  ```
- **Sites issus de versions antérieures où personne ne peut se connecter.** Le job et le serveur risquaient de modifier la
  base de données au même moment. Le compte se retrouvait alors à moitié créé : « already in use » (déjà utilisé) lors d'une nouvelle création,
  « no rows in result set » (aucune ligne dans le jeu de résultats) lors de la promotion, et le déploiement se terminait tout de même correctement. Mettez le site à jour une fois :
  `db-init` supprime le compte partiellement créé et `admin-create` le recrée. Cela concerne uniquement le
  nom configuré, et uniquement sur un site sans aucun utilisateur et sans publication de ce compte.
- **Un redémarrage après la création du compte.** Le serveur conserve les comptes en mémoire, ainsi que la réponse « no such
  user » (aucun utilisateur de ce nom) suite à une tentative de connexion précédente. Lorsque `admin-create` a créé ou modifié le compte,
  le déploiement redémarre donc le site une fois ; il est indisponible pendant environ deux minutes. Si le bon mot de passe est tout de même refusé,
  redémarrez-le manuellement : `kubectl rollout restart deployment/<service-name> -n <namespace>`.
- **Chemin de santé — TCP uniquement, et pourquoi `curl` nécessite un `User-Agent`.** GoToSocial
  sert de véritables points de terminaison `/readyz` non authentifiés (base de données `SELECT`, 500 en cas d'échec) et
  `/livez` (200 économique), mais tous deux rejetteront toute requête sans en-tête
  `User-Agent` avec une réponse `418 I'm a teapot` — confirmé actif.
  La sonde HTTP de Kubernetes n'envoie jamais cet en-tête, de sorte que les sondes `startup_probe` et
  `liveness_probe` restent toutes deux en TCP sur le port 8080. Chaque commande de vérification manuelle
  nécessite un indicateur explicite `-A`/`--user-agent` :
  ```bash
  curl -A "gotosocial-check/1.0" -s "http://${EXTERNAL_IP}/readyz"
  ```
- **Propagation IAM du stockage.** GoToSocial provoque une erreur fatale (panic) au démarrage s'il ne parvient pas à joindre
  son backend de stockage S3. L'attribution du rôle `roles/storage.objectAdmin` au compte de service de stockage
  est liée à la propre sortie `storage_buckets` du module socle (Foundation) (et non à une sortie `depends_on`
  de tout le module, ce qui créerait un interblocage) — mais un premier
  déploiement récent peut tout de même subir une concurrence au démarrage (boot race) entre le tout premier pod et le délai
  de propagation de ~1 à 2 minutes de l'attribution IAM, produisant une brève boucle de plantage (crash-loop) `Access Denied`
  qui se résout d'elle-même.
- **Inspecter les jobs d'initialisation et la configuration en cours d'exécution :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -E 'GTS_HOST|GTS_STORAGE|GTS_DB'
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la
plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour
GoToSocial sont listés ; toutes les autres entrées sont héritées de
[App_GKE](App_GKE.md) avec son comportement standard et ses valeurs par
défaut.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `gotosocial` | Nom de base des ressources. Doit être en minuscules. Ne modifiez pas cette valeur après le premier déploiement. |
| `application_display_name` | `GoToSocial` | Nom lisible affiché dans la console. |
| `application_description` | `GoToSocial — a lightweight, self-hosted ActivityPub/Fediverse server, on GKE Autopilot` | Champ de description de la charge de travail. |
| `application_version` | `latest` | Tag d'image Docker Hub. |
| `host` | `""` | `GTS_HOST` — le domaine public. Vide : le site utilise l'adresse obtenue automatiquement par le déploiement, et la connexion fonctionne. Ce nom est intégré à chaque compte et publication ; configurez donc votre vrai domaine **avant** la mise en production, car il ne pourra plus être modifié par la suite. Un site encore configuré sur l'ancienne valeur par défaut `gotosocial.local`, sur laquelle personne ne pouvait se connecter, adopte sa propre adresse lors de la mise à jour suivante. |
| `account_domain` | `""` | `GTS_ACCOUNT_DOMAIN` — domaine d'identifiant personnalisé optionnel, distinct de `host`. Par défaut, utilise `host` lorsqu'il est vide. Même risque d'immutabilité. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_image_source` | `prebuilt` | Déploie directement l'image officielle de Docker Hub — aucune build personnalisée n'est nécessaire. |
| `min_instance_count` | `0` | La mise à l'échelle à zéro est sûre — la contrainte d'instance unique de GoToSocial concerne la concurrence, pas la chaleur. |
| `max_instance_count` | `1` | **Plafond architectural strict** — le cache interne de GoToSocial n'a pas de synchronisation inter-instances. Ne pas augmenter. |
| `container_port` | `8080` | Valeur par défaut native `GTS_PORT` de GoToSocial. Doit correspondre aux ports de sonde, sinon le pod ne devient jamais Prêt. |
| `container_resources` | `{ cpu_limit = "2000m", memory_limit = "4Gi" }` | CPU/mémoire par pod. |
| `enable_cloudsql_volume` | `true` | Exécute le sidecar cloud-sql-proxy — GoToSocial se connecte via son bouclage `127.0.0.1`. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

Comportement standard `App_GKE` — voir [App_GKE](App_GKE.md).

### Groupe 6 — Backend et cluster GKE {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Application publique — laisser `LoadBalancer`. |
| `workload_type` | `null` (résout en `Deployment`) | GoToSocial n'a pas besoin d'un PVC StatefulSet — les médias vivent dans GCS via le client S3. |
| `session_affinity` | `ClientIP` | Routage persistant pour qu'un client atteigne le même pod. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | TCP, `/readyz` (chemin d'information uniquement), `initial_delay_seconds=15`, `failure_threshold=10` | Le seul type de sonde qui fonctionne avec les points de terminaison de santé de GoToSocial protégés par User-Agent. |
| `liveness_probe` | TCP, `/livez`, `initial_delay_seconds=30`, `failure_threshold=3` | Même raisonnement que `startup_probe`. |
| `startup_probe_config` / `health_check_config` | HTTP `/`, divers | Sondes structurées au niveau de la fondation ; remplacées par `startup_probe`/`liveness_probe` ci-dessus pour ce module. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Provisionne Filestore. **Non utilisé par GoToSocial** — le stockage des médias se fait via le client S3 natif, pas un montage. |

### Groupe 14 — Cloud Storage {#group-14--cloud-storage}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `storage_buckets` | un bucket générique `data` (écrasé) | `main.tf` fournit le bucket `storage` réel via la sortie de `GoToSocial_Common`, consommé inconditionnellement dès le premier démarrage — pas opt-in comme les buckets S3 d'autres applications. |
| `gcs_volumes` | `[]` | Aucun volume GCS Fuse monté par défaut. |

### Groupe 15 — Redis {#group-15--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | GoToSocial n'a aucune dépendance Redis — son cache est interne au processus. Laisser `false`. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | **Validé par le plan** — `validation.tf` rejette tout sauf PostgreSQL 13/14/15 ou `NONE`. |
| `application_database_name` | `gotosocial` | La base de données réellement créée (avec la collation `C`) et injectée comme `GTS_DB_DATABASE`. |
| `application_database_user` | `gotosocial` | Le rôle réellement créé et injecté comme `GTS_DB_USER` ; mot de passe auto-généré dans Secret Manager. |
| `db_host_env_var_name` / `db_port_env_var_name` / `db_user_env_var_name` / `db_name_env_var_name` / `db_password_env_var_name` | `GTS_DB_ADDRESS` / `GTS_DB_PORT` / `GTS_DB_USER` / `GTS_DB_DATABASE` / `GTS_DB_PASSWORD` | **Définis par `main.tf`, non laissés à leurs valeurs par défaut de variables génériques vides** — le mécanisme qui permet au binaire GoToSocial de lire les informations de connexion à la base de données de la Fondation. |

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionne une passerelle par défaut. GoToSocial est informé que HTTPS est utilisé (cookies `GTS_PROTOCOL=https`, `Secure`) uniquement lorsque `application_domains` est également défini ; sur une IP nue, il s'exécute en tant que `http`. |
| `application_domains` | `[]` | Si vide, un nom d'hôte de style `nip.io` basé sur l'IP statique réservée est utilisé. |
| `reserve_static_ip` | `true` | **Conserver `true`** — voir §2E pour la course DNS interne que cela évite. |

Toutes les autres entrées suivent le comportement standard de [App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP intra-cluster. |
| `service_external_ip` | IP LoadBalancer externe (réservée par défaut). |
| `service_url` | URL pour accéder à GoToSocial. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (`127.0.0.1` via le sidecar Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés (le bucket de médias `storage`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut et canaux de surveillance. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration (`db-init`, `admin-create`) et d'importation (optionnel). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails CI/CD (dépôt, déclencheur, registre). |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (connectez-vous avec admin@example.com ; le compte est admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration via le moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan. Le propre composant `GoToSocial_GKE` de `validation.tf` bloque en outre `min_instance_count > max_instance_count`, `enable_redis = true` sans `redis_host` ni `enable_nfs`, `database_type` en dehors de PostgreSQL, `enable_iap = true` sans les deux identifiants OAuth, et `enable_cloudsql_volume = true` avec `database_type = "NONE"`.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `host` (`GTS_HOST`) | Définir votre domaine réel avant le premier déploiement | Critique | Intégré dans l'URI de chaque acteur/objet ActivityPub lors de la création ; le modifier après l'existence de comptes/messages réels rompt la fédération pour tout ce qui a été créé sous l'ancienne valeur. |
| `max_instance_count` | `1` (ne pas augmenter) | Critique | Le cache en mémoire de GoToSocial ne dispose d'aucune synchronisation inter-instances ; l'amont ne prend pas en charge plusieurs instances sur la même base de données / le même stockage. |
| `database_type` | `POSTGRES_15` | Critique | Validé au moment du plan par le propre composant `GoToSocial_GKE` de `validation.tf` — MySQL/SQL Server sont rejetés avant l'apply. |
| `container_port` / ports de sonde | `8080` partout | Critique | Une non-correspondance fait que la sonde atteint un port mort et le pod ne devient jamais Ready bien que l'application soit saine. |
| Câblage IAM du stockage (`google_storage_bucket_iam_member`) | Laisser tel qu'expédié (fait référence à `module.app_gke.storage_buckets["storage"]`) | Critique | GoToSocial panique au démarrage sans accès S3. Une alternative `depends_on = [module.app_gke]` créerait un interblocage (deadlock) du déploiement par rapport à sa propre préousse IAM. |
| `admin-create` échoué | Lire son journal (log), puis mettre à jour sans modifications | Élevé | Personne ne peut se connecter tant qu'il n'a pas s'exécuter. La mise à jour relance le job et supprime un compte partiellement créé d'une version précédente. |
| Sondes de santé (`startup_probe`/`liveness_probe`) | Laisser `type = "TCP"` | Élevé | Les composants `/readyz`/`/livez` de GoToSocial rejettent toute requête sans en-tête `User-Agent` (`418`) ; passer à `type = "HTTP"` fait échouer la sonde indéfiniment, car la sonde Kubernetes n'envoie jamais un tel en-tête. |
| `reserve_static_ip` | `true` (défaut) | Moyen | Sans cela, `GKE_SERVICE_URL` peut retomber sur un nom d'hôte interne `*.svc.cluster.local` injoignable avant que l'IP LoadBalancer éphémère ne soit connue — une course documentée à l'échelle de la flotte. |
| `curl` / vérifications de santé manuelles | Toujours passer `-A "<agent>"` | Moyen | Les requêtes `curl` brutes (et la plupart des clients/moniteurs HTTP par défaut) reçoivent `418 I'm a teapot` de la part du filtre User-Agent anti-aspirateur de GoToSocial, même sur les points de terminaison « non authentifiés ». |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont traités comme des octets et bloquent toute planification de pods dans l'espace de noms. |
| `enable_nfs` | `false` (par défaut) | Faible | GoToSocial n'utilise pas le montage NFS dans sa configuration par défaut, et Filestore est facturé que l'application y écrive ou non. |
| `enable_redis` | `false` (par défaut) | Faible | GoToSocial n'a aucune dépendance à Redis ; laisser cette valeur `true` n'a aucun effet fonctionnel. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à GoToSocial partagée avec la variante Cloud Run (les secrets, les jobs `db-init`/`admin-create` et le compte de service de stockage) est décrite dans **[GoToSocial_Common](GoToSocial_Common.md)** (source du module : `modules/GoToSocial_Common`).

<!-- related-guides -->

## Guides associées {#related-guides}

- [Lab pratique : GoToSocial sur GKE Autopilot](../labs/GoToSocial_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [GoToSocial sur Google Cloud Run](GoToSocial_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [GoToSocial Common — Configuration d'application partagée](GoToSocial_Common.md) — la configuration partagée par les deux cibles de déploiement.
