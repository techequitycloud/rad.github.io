---
title: "Maybe Finance sur Google Cloud Run"
description: "Référence de configuration pour déployer Maybe Finance sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/MaybeFinance_CloudRun.md @ cd6b5825 sha256:8dcccd9e0bf4 -->

# Maybe Finance sur Google Cloud Run {#maybe-finance-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/MaybeFinance_CloudRun.png" alt="Maybe Finance on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Maybe (Maybe Finance) est une alternative open source auto-hébergée à Mint/Monarch pour les finances personnelles et la gestion de patrimoine (établissement de budgets, suivi de la valeur nette, catégorisation des transactions et agrégation de comptes multiples), construite sur Ruby on Rails. Ce module déploie Maybe sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Maybe ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour ce qui est des mécanismes communs à toutes les applications Cloud Run — identité de service, ingress et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, référez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

> **Avec les paramètres par défaut, Maybe Finance synchronise les comptes et recalcule les soldes uniquement lorsqu'une personne utilise
> le site.** Cloud Run alloue le processeur au conteneur uniquement lorsqu'il répond à une requête et l'arrête en l'absence de
> visite. Son worker Sidekiq (synchronisation des comptes, calcul des soldes, imports) s'exécute à l'intérieur du conteneur web et reste inactif entre deux requêtes. Pour qu'ils continuent de tourner, configurez à la fois `min_instance_count = 1` et `cpu_always_allocated =
> true`. Une seule instance s'exécute et est facturée en permanence : environ 116 $ par mois pour 2 vCPU et 4 Go (prix public indicatif, calculé et non prélevé sur une facture). Cela découle du mode de facturation de Cloud Run et de l'emplacement d'exécution du worker dans ce module ; cette mesure a été effectuée sur Zammad le 25 décembre 2026 (un job prévu toutes les 30 secondes ne s'était pas exécuté depuis 11 minutes), et non sur cette application.

---

## Ce que coûte MaybeFinance sur RAD et comparaison {#what-maybefinance-costs-on-rad-and-how-that-compares}

**Maybe sur le module Cloud Run de RAD coûte environ 102 $ US par mois dans votre propre projet, sans abonnement mensuel par foyer.** RAD facture 175 crédits une seule fois par déploiement dans votre propre projet (157,5 crédits, soit 10 % de moins, dans un projet géré par RAD). Les builds sont inclus dans le prix. MaybeFinance se déploie également sur GKE Autopilot pour environ 150 $ US par mois — consultez le [guide GKE](MaybeFinance_GKE.md) si vous avez besoin qu'il s'exécute là-bas à la place. Si vous n'en avez besoin que de façon occasionnelle, un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, ce qui réduit le montant mensuel à quelques dollars — voir **Pause it for free**, ci-dessous.


### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 175 crédits (17,50 $ US au prix de la recharge) | 157,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **102 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **67 crédits par jour**, soit environ 2 010 par mois (environ 201 $ US au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

10 crédits coûtent 1 $ US pour une recharge ponctuelle, et moins pour un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 2x vCPU / 4 Gio (scaleToZero) | 32 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **environ 102 $ US** |

### Comment cela se compare {#how-it-compares}

- **Monarch Money**, un outil hébergé de suivi des finances personnelles et du patrimoine net, coûte **14,99 $ US
  par mois** (99,99 $ US par an, soit environ 8,33 $ US par mois en facturation annuelle).
- Le module Maybe de RAD coûte environ 102 $ US par mois dans votre propre projet — beaucoup plus
  que Monarch Money en termes de coûts financiers pour un seul foyer. L'argument en faveur de l'auto-hébergement ici n'est
  pas le prix, mais le fait que **vos comptes bancaires liés, vos soldes et vos transactions résident dans
  une infrastructure que vous contrôlez**, plutôt que chez un agrégateur tiers qui stocke vos
  identifiants bancaires et revend des données financières anonymisées dans le cadre de son modèle économique.
- Comparaison avec l'auto-gestion : avec 2 vCPU / 4 Go et une base de données
  Postgres, une machine virtuelle GCP Compute Engine e2-standard-2 (~49 $/mois) se situe dans cette fourchette, mais vous gérez vous-même
  Postgres, les sauvegardes, les correctifs de sécurité et la disponibilité pour des données aussi sensibles.


### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si MaybeFinance s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va
bien au-delà de la mise à l'échelle à zéro : **supprimer l'ensemble du projet et le restaurer dans les 30 jours pour
presque rien.** Cette approche convient bien mieux à MaybeFinance si vous n'en avez besoin qu'occasionnellement — pour une phase d'évaluation, un environnement de démonstration, une charge de travail saisonnière ou intermittente — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment ça marche.** La suppression d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google
  de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve,
  récupérable, pendant 30 jours. Comme la facturation est déjà déliée, rien n'est facturé pendant qu'il
  attend. Contrairement à la suppression d'un module, cela ne détruit pas la base de données, aucune VM ou la
  ressource de calcul une par une — l'ensemble du projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google de récupérer le projet et de rattacher son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, et non les 201 $ US par mois nécessaires pour le maintenir en service.**
  Déployez MaybeFinance, utilisez-le pendant un moment, puis supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin,
  confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous payez uniquement les frais de module une seule fois ainsi que la durée pendant laquelle il a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (pas un projet dont RAD gère uniquement la facturation), et vous le restaurez vous-même dans les 30 jours — après cela, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier sandbox que la plupart des utilisations d'évaluation conviennent). Google indique que la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes et autres fichiers générés sont écrits dans
  un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même
  si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé MaybeFinance et souhaitez
  conserver ce travail, extrayez une sauvegarde (vers Google Drive, ou un bucket externe au projet) avant de
  supprimer. Pour une installation par défaut ne contenant rien d'inestimable, cela n'a aucune importance.


### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'option ci-dessus s'applique uniquement à un projet géré par RAD ; **dans votre propre projet, ou une fois le délai de 30 jours écoulé, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Le coût d'un nouveau déploiement.** À nouveau les frais de module (les builds sont inclus) — 175 crédits (17,50 $ US) au total. La suppression permet de réaliser des économies
  uniquement si MaybeFinance serait resté inutilisé assez longtemps pour compenser ce coût de nouveau déploiement
  par rapport à son propre coût de fonctionnement — soit environ **6 jours ou plus**, à la fois dans votre propre projet
  (environ 3,40 $ par jour) et dans un projet géré par RAD (67 crédits par jour).
- **La majeure partie du coût de fonctionnement est généralement partagée.** Dans le cas de MaybeFinance, il s'agit de la base de données et de la machine virtuelle partagée de fichiers/cache. Celles-ci ne s'arrêtent que lorsque plus rien dans le projet ne les utilise, de sorte que supprimer cette application alors qu'une autre partage le projet n'économise que la partie de calcul propre à cette application.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de la supprimer si vous voulez la conserver.


### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour
  une classe. Chaque participant obtient l'application dans son propre projet
  Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation
  définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit
  chaque participant paie la sienne. Tout est supprimé à la fin de la session
  et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.


**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; tarifs RAD et estimation des crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration et les spécificités concernant les objets Cloud Storage sans suppression douce ; [Monarch Money](https://www.monarch.com/pricing). Les prix sont susceptibles d'évoluer ; consultez chaque source avant de vous fier à un montant.


## 1. Vue d'ensemble {#1-overview}

Maybe s'exécute sous la forme d'un conteneur unique Rails/Puma sur Cloud Run v2, avec un processus Sidekiq
de tâche de fond démarré en parallèle à l'intérieur du même conteneur par le
point d'entrée cloud. Le déploiement associe un ensemble ciblé de services
Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Rails/Puma sur le port 3000, 2 vCPU / 4 Go par défaut ; Sidekiq s'exécute en tant que processus d'arrière-plan dans le même conteneur |
| Base de données | Cloud SQL for PostgreSQL 15 | Obligatoire — une règle de validation au moment de la planification n'accepte que `POSTGRES_13`/`14`/`15` (ou `NONE`) ; MySQL est rejeté |
| Jobs d'arrière-plan et interface en temps réel | Redis (via la machine virtuelle NFS partagée ou un hôte explicite) | Obligatoire — une condition préalable lors du plan échoue si `enable_redis = false` ; alimente Sidekiq (synchronisation des comptes, traitement des imports, notifications) |
| Persistance des fichiers | Cloud Filestore (NFS) | Les pièces jointes persistent sous `/rails/storage` ; également la source par défaut pour l'IP de l'hôte Redis |
| Stockage d'objets | Cloud Storage | Un compartiment `storage` est provisionné automatiquement par `MaybeFinance_Common` ; la variable par défaut `storage_buckets` ajoute un compartiment `data` |
| Secrets | Secret Manager | Auto-generated `SECRET_KEY_BASE` (Rails session/encryption key); database password |
| Trafic entrant (Ingress) | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** `database_type` a pour valeur par défaut `POSTGRES_15`
  et une condition préalable au moment du plan (`validation.tf`) rejette tout ce qui n'est pas
  `POSTGRES_13`/`14`/`15`/`NONE` — MySQL n'est pas pris en charge.
- **Redis est obligatoire, pas optionnel.** Une condition préalable au moment du plan fait échouer le plan de manière définitive si `enable_redis = false`. Lorsque `redis_host` est laissé vide,
  `enable_nfs` doit rester `true` afin que l'IP du serveur NFS partagé soit utilisée comme
  hôte Redis.
- **Par défaut, Cloud SQL est joint via TCP en IP privée, et non via un socket.**
  Contrairement à la plupart des applications du module Common, `enable_cloudsql_volume` a pour valeur par défaut
  **`false`** ici : le pilote Rails `pg` ne peut pas analyser le DSN de socket Unix Cloud SQL, le module ignore donc le sidecar Auth Proxy et se connecte à la place via l'IP privée de l'instance. Le point d'entrée cloud fait correspondre les variables d'environnement `DB_HOST`/`DB_PORT`/`DB_NAME`/`DB_USER`/`DB_PASSWORD` du module socle aux variables
  `DB_HOST`/`DB_PORT`/`POSTGRES_DB`/`POSTGRES_USER`/`POSTGRES_PASSWORD` discrètes
  de Maybe et définit `PGSSLMODE=require` (Cloud SQL rejette le TCP en IP privée non chiffré) ; si `enable_cloudsql_volume` est activé, `DB_HOST` devient un
  répertoire de sockets et le point d'entrée bascule sur `DB_IP` via TCP au lieu
  d'essayer d'utiliser directement le chemin du socket.
- **La mise à l'échelle à zéro est le comportement par défaut (`min_instance_count = 0`,
  `cpu_always_allocated = false`).** C'est un choix par défaut axé sur les coûts, mais cela
  signifie que le worker Sidekiq co-localisé ne s'exécute que lorsqu'une instance se trouve à
  être active — définissez `min_instance_count = 1` et `cpu_always_allocated = true`
  pour que les jobs d'arrière-plan (synchronisation de comptes, traitement d'importations,
  notifications) s'exécutent en continu, conformément aux valeurs par défaut de la variante GKE.
- **Conteneur web + worker combiné, et non un sidecar.** Le point d'entrée cloud
  démarre `bundle exec sidekiq` en arrière-plan, puis lance `exec` (en mode foreground) pour le serveur web
  Rails dans le *même* conteneur — Maybe n'est pas
  déployé avec un worker `additional_services` séparé. Si `REDIS_URL`
  est évalué comme vide, le point d'entrée ignore complètement le démarrage de Sidekiq au lieu
  de planter.
- **`SECRET_KEY_BASE` est généré une seule fois** par `MaybeFinance_Common` et stocké
  dans Secret Manager, partagé de manière identique par les processus web et Sidekiq.
  Rails l'utilise pour signer les sessions/cookies et pour dériver la clé qui chiffre
  les colonnes chiffrées par ActiveRecord.
- **Le schéma est créé par un job d'initialisation, pas au démarrage.** Le
  job `maybefinance-migrate` exécute `rails db:prepare` lors de l'apply ; le
  point d'entrée d'exécution ne lance jamais de migrations.
- **`container_image_source = "custom"`.** Cloud Build construit une image
  wrapper légère `FROM ghcr.io/maybe-finance/maybe:<version>`. `application_version`
  prend par défaut `"0.6.0"` ; une
  requête `"latest"` est mappée exactement sur la release
  `0.6.0` via l'ARG de build `MAYBE_VERSION` spécifique à l'application (l'arg de build générique `APP_VERSION` du socle n'est intentionnellement pas utilisé).

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services
et des ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — the Maybe service (web + Sidekiq) {#a-cloud-run--the-maybe-service-web--sidekiq}

Maybe s'exécute en tant que service Cloud Run v2 dont la mise à l'échelle automatique s'effectue en fonction de la charge de requêtes entre les nombres d'instances minimal et maximal. Le serveur web Rails/Puma et le worker Sidekiq s'exécutent en tant que deux processus au sein du même conteneur, partageant `SECRET_KEY_BASE` et la connexion Redis. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements en douceur (rollouts).

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Maybe stocke toutes les données applicatives (comptes, transactions, budgets, utilisateurs) dans une instance gérée Cloud SQL pour PostgreSQL 15. Contrairement à la variante GKE (qui accède à Cloud SQL via un sidecar Auth Proxy de bouclage), le service Cloud Run se connecte via l'**IP privée de l'instance avec `sslmode=require`** — `enable_cloudsql_volume` a pour valeur par défaut `false` car Rails ne peut pas analyser le DSN de type socket que le proxy présenterait autrement. Lors du premier déploiement, le job `db-init` crée la base de données applicative et l'utilisateur, accorde le rôle d'application `cloudsqlsuperuser` (de sorte que la propre migration de Maybe puisse créer des extensions Postgres sans accès superutilisateur), et pré-crée l'extension `pgcrypto` ; `maybefinance-migrate` exécute ensuite `rails db:prepare`.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour en savoir plus sur le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Filestore (NFS) & Redis {#c-cloud-filestore-nfs--redis}

**Cloud Filestore (NFS)** est monté sur `/rails/storage` (`enable_nfs = true` par défaut) afin que les fichiers joints importés persistent d'une révision à l'autre. Maybe requiert également **Redis**, qui est obligatoire — une condition préalable au moment du plan bloque `enable_redis = false`. Lorsque `redis_host` est laissé vide, l'élément injecté `REDIS_HOST` se résout vers l'IP du serveur NFS partagé (la machine virtuelle NFS hébergeant également Redis selon la convention de plateforme de ce dépôt), ce qui explique pourquoi `enable_nfs` doit rester `true` à moins qu'un paramètre explicite `redis_host` ne soit fourni.

> **Les tâches de fond nécessitent Redis 6.2 ou une version ultérieure.** Le service Redis partagé sur la machine virtuelle NFS passe à la version 7.0 une fois que `Services_GCP` a été mis à jour. Un locataire (tenant) dont `Services_GCP` n'a pas été mis à jour exécute toujours la version 6.0.16 : Sidekiq 7 refuse de démarrer avec cette version, l'interface web continue de répondre, mais aucune tâche de fond ne s'exécute. Mettez d'abord à jour `Services_GCP`, ou pointez `redis_host` vers une autre instance Redis 6.2+.

- **Console :** Filestore → Instances ; Compute Engine → Instances de VM (la VM NFS, si elle exécute également Redis).
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la découverte/le provisionnement NFS et les mécanismes d'injection de Redis.

### D. Cloud Storage {#d-cloud-storage}

Un bucket **`storage`** est provisionné automatiquement par `MaybeFinance_Common`, et la variable par défaut `storage_buckets` ajoute un deuxième bucket **`data`**. Aucun des deux n'est monté dans le système de fichiers du conteneur par défaut — `gcs_volumes` est vide par défaut —, ils existent donc en tant que stockage provisionné mais restent inactifs tant qu'ils ne sont pas explicitement câblés.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~maybefinance"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK.

### E. Secret Manager {#e-secret-manager}

Un secret spécifique à Maybe est généré automatiquement et stocké dans Secret Manager : `SECRET_KEY_BASE` (`secret-<prefix>-maybefinance-secret-key-base`), une valeur aléatoire de 64 caractères partagée par le processus web Rails et le worker Sidekiq. Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~maybefinance"
  gcloud secrets versions access latest --secret=<secret-key-base-name> --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Réseau et ingress {#f-networking--ingress}

Le service est accessible via son URL `run.app` par défaut (`ingress_settings
= "all"`). Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, de Cloud CDN et de Cloud Armor peut être superposé ; les paramètres d'entrée et le contrôle de sortie VPC gèrent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les logs de conteneur (`RAILS_LOG_TO_STDOUT = "true"`) affluent vers Cloud Logging ; les métriques de Cloud Run et Cloud SQL affluent vers Cloud Monitoring, avec des tests de disponibilité et des politiques d'alerte facultatifs.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Maybe Finance {#3-maybe-finance-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job `db-init` exécute `db-init.sh` à l'aide de `postgres:15-alpine`. Il se connecte via TCP sur IP privée (`sslmode=require`), crée de manière idempotente la base de données et l'utilisateur de l'application, accorde les privilèges, accorde le rôle applicatif `cloudsqlsuperuser` (les utilisateurs applicatifs de Cloud SQL n'étant pas de vrais superutilisateurs, cela permet à la migration propre de Maybe de créer des extensions Postgres), et pré-crée `pgcrypto` par mesure de sécurité. Le job peut être relancé sans risque.
- **La migration de schéma est un job d'initialisation distinct.** `maybefinance-migrate` exécute `bundle exec rails db:prepare` sur l'image Maybe construite (`image = null` dans sa spécification de job, réutilisant ainsi l'image et la chaîne d'outils compilées pour l'application), attend que `db-init` se termine d'abord, et effectue jusqu'à 3 nouvelles tentatives (`max_retries = 3`, `timeout_seconds = 1200`, `memory_limit = 2Gi`).
- **L'administrateur est créé avant que le site ne soit public.** Sur un nouveau site, un job crée l'administrateur `admin_email` avec un mot de passe généré (Secret Manager, sortie `admin_password_secret`) et active l'option « require invite code » (exiger un code d'invitation), afin que personne ne puisse s'inscrire sans invitation. Le site ne démarre pas tant qu'il n'a pas d'utilisateurs. Un site qui comporte déjà des utilisateurs n'est pas modifié : consultez sa liste d'utilisateurs et le paramètre d'invitation sous **Settings → Self hosting**.
- **`SECRET_KEY_BASE` est immuable en pratique.** Il est généré une seule fois par `MaybeFinance_Common` et partagé par les processus web et Sidekiq. Le faire pivoter après le premier démarrage invalide les sessions existantes et rend illisibles les colonnes chiffrées par ActiveRecord.
- **Le mapping des variables d'environnement de la base de données s'effectue dans le point d'entrée du cloud, et non via une DSN sous forme d'URL.** La plateforme injecte `DB_HOST` (l'IP privée de l'instance sur Cloud Run, puisque `enable_cloudsql_volume` utilise par défaut `false`), `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` et `DB_IP` ; le point d'entrée associe ces éléments à `POSTGRES_DB`/`POSTGRES_USER`/`POSTGRES_PASSWORD` (la convention Rails `config/database.yml` de Maybe) et définit `PGSSLMODE=require` car l'hôte résolu est une vraie IP privée et non une adresse de boucle locale (loopback).
- **Câblage Redis.** `REDIS_URL` est construit à partir des valeurs injectées `REDIS_HOST`/`REDIS_PORT`/`REDIS_AUTH` si elles ne sont pas déjà définies. Si `REDIS_URL` s'avère vide (Redis inaccessible), le point d'entrée ignore totalement le démarrage de Sidekiq — les jobs d'arrière-plan s'arrêtent silencieusement au lieu de faire planter le conteneur.
- **Les jobs d'arrière-plan nécessitent une instance toujours chaude.** Sidekiq étant démarré au sein même du processus par le point d'entrée, il ne s'exécute que tant qu'une instance de conteneur est active. Avec les valeurs par défaut de Cloud Run (`min_instance_count = 0`, `cpu_always_allocated = false`), les périodes de mise à l'échelle à zéro (scale-to-zero) et la limitation du processeur (CPU throttling) entre les requêtes interrompent toutes deux le traitement des jobs d'arrière-plan.
- **Chemin de santé.** La sonde de démarrage (startup probe) est de type **HTTP** `GET /up` avec une tolérance généreuse pour un premier démarrage lent (`initial_delay_seconds = 60`, `period_seconds = 15`, `failure_threshold = 30` — soit environ 8 minutes de marge). La sonde de vivacité (liveness probe) est également de type **HTTP** `GET /up` (`initial_delay_seconds = 60`, `period_seconds = 30`, `failure_threshold = 3`).
- **Inspecter l'exécution du job :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <db-init-job-name> --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <maybefinance-migrate-job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement (le tag `{{UIMeta group=N}}` dans la description de chaque variable dans `variables.tf`).
Seuls les paramètres spécifiques ou notables pour Maybe sont répertoriés ; tous les autres paramètres d'entrée sont hérités de [App_CloudRun](App_CloudRun.md) avec leur comportement et leurs valeurs par défaut standards.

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
| `application_name` | `maybefinance` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `Maybe` | Nom explicite affiché dans la Console. |
| `description` | _(défini)_ | Description du service. |
| `application_version` | `0.6.0` | Version (release) de Maybe à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `0.6.0`, garantissant qu'un site ne se modifie pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. Un tag mobile tel que `stable` suit chaque nouvelle version sans phase de test et est déconseillé. |

`application_display_name`/`application_description` sont des déclarations de mise en miroir du socle (Foundation) inertes (jamais transmises à l'appel du socle) — l'identité effective provient de `display_name`/`description` ci-dessus.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | Image de surcouche (wrapper) légère construite À PARTIR de l'image GHCR amont. |
| `cpu_limit` | `2000m` | CPU par instance. |
| `memory_limit` | `4Gi` | Mémoire par instance ; Maybe recommande au moins 2Gi. |
| `cpu_always_allocated` | `false` | Valeur par défaut axée sur l'optimisation des coûts lors des démarrages à froid (cold-start). Définissez `true` (avec `min_instance_count >= 1`) pour maintenir le traitement Sidekiq en continu. |
| `container_resources` | _(null)_ | Remplace `cpu_limit`/`memory_limit` lorsqu'il est défini. |
| `min_instance_count` | `0` | Mise à l'échelle à zéro par défaut — diffère de la valeur `min=1` de la variante GKE ; arrête le worker Sidekiq colocalisé entre les requêtes. |
| `max_instance_count` | `5` | Plafond de coût. |
| `container_port` | `3000` | Port natif Rails/Puma de Maybe. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Durée maximale de la requête (0–3600 secondes). |
| `enable_cloudsql_volume` | `false` | **Désactivé par défaut pour Maybe** — Rails ne pouvant pas analyser le DSN de socket Cloud SQL, l'application se connecte via TCP sur IP privée à la place. |
| `cloudsql_volume_mount_path` | `/cloudsql` | Uniquement pertinent si `enable_cloudsql_volume` est activé. |
| `container_protocol` | `http1` | Version du protocole HTTP. |
| `traffic_split` | `[]` | Répartir le trafic entre les révisions pour des déploiements échelonnés. |
| `max_revisions_to_retain` | `7` | Déclaré pour la parité de convention ; non référencé par le déploiement de ce module. |
| `enable_image_mirroring` | `true` | Toujours vrai — l'image de base GHCR est mise en miroir dans Artifact Registry avant la construction de la surcouche. |
| `container_build_config` | `{ enabled = true }` | Paramètres de build ; l'argument de build (build ARG) `MAYBE_VERSION` est défini à partir de `application_version` dans `MaybeFinance_Common`, et n'est pas exposé en tant que variable de niveau supérieur. |
| `additional_services` / `additional_containers` | `[]` | Non utilisé par Maybe (Sidekiq s'exécute au sein du processus, et non en tant que sidecar ou service distinct). |

### Groupe 5 — Accès et réseau {#group-5--access--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Accessibilité publique pour l'interface utilisateur web. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via VPC. |
| `enable_iap` | `false` | Exiger la connexion Google. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |
| `network_name` | `""` | Découvre automatiquement le réseau VPC géré par Services_GCP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. Les valeurs principales de Rails/Maybe (`RAILS_ENV`, `SELF_HOSTED`, `RAILS_LOG_TO_STDOUT`, etc.) sont configurées automatiquement par `MaybeFinance_Common`. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `SECRET_KEY_BASE` : les colonnes chiffrées de la base de données de Maybe (Rails en dérive leur clé). Elle ne figure pas dans une sauvegarde. Chaque sauvegarde en consigne une empreinte, et une restauration dans un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique comment procéder. Conservez la valeur là où vous conservez les copies de vos sauvegardes (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { SECRET_KEY_BASE = "..." }`. Une clé n'est générée que lors de la création du secret du site ; sur un site existant, ce paramètre ne change rien. Détails : le guide App_CloudRun, section « Keys after a restore ».

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard App_CloudRun Cloud Build / Cloud Deploy — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — Initialisation personnalisée et SQL {#group-9--custom-initialization--sql}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`,
`custom_sql_scripts_path`, `custom_sql_scripts_use_root` — exécutez du SQL à partir d'un bucket GCS
après le provisionnement. Voir [App_CloudRun](App_CloudRun.md).

### Groupe 10 — Équilibreur de charge, CDN et rétention d'images {#group-10--load-balancer-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner un équilibreur de charge HTTPS global + WAF Cloud Armor. |
| `admin_ip_ranges` | `[]` | Plages CIDR exemptées des règles WAF. |
| `application_domains` | `[]` | Noms de domaine personnalisés pour l'équilibreur de charge HTTPS. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'équilibreur de charge HTTPS. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer des buckets GCS définis dans `storage_buckets`. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Bucket GCS supplémentaire au-delà du bucket `storage` provisionné automatiquement. |
| `enable_nfs` | `true` | Les pièces jointes persistent et sont partagées entre les révisions ; il s'agit également de la source par défaut pour l'IP de l'hôte Redis. |
| `nfs_mount_path` | `/rails/storage` | Emplacement où Maybe stocke les pièces jointes importées. |
| `nfs_instance_name` / `nfs_instance_base_name` | _(auto-discover)_ | Nommage de la VM NFS existante ou intégrée (inline). Parmi ceux-ci, `nfs_instance_base_name` n'a aucun effet et n'apparaît pas dans le formulaire. |
| `gcs_volumes` | `[]` | Montages de volumes GCS Fuse (nécessite gen2) ; non utilisés par défaut. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Une condition préalable au moment du plan restreint ceci à `POSTGRES_13`/`14`/`15`/`NONE` ; MySQL est rejeté. |
| `db_name` | `maybefinance` | Nom effectif de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `maybefinance` | Utilisateur effectif de la base de données de l'application ; mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | désactivé | Rotation du mot de passe de la base de données. |
| `enable_postgres_extensions` / `postgres_extensions` | `false` / `[]` | Laissé de côté — `db-init.sh` pré-crée déjà `pgcrypto` via l'attribution `cloudsqlsuperuser`. |
| `enable_mysql_plugins` / `mysql_plugins` | `false` / `[]` | Inutilisé — Maybe fonctionne exclusivement avec PostgreSQL. |
| `application_database_name` / `application_database_user` | `crappdb` / `crappuser` | Déclarations de miroir du socle **inertes** (jamais transmises à `main.tf`) — le nom et l'utilisateur de la base de données réelle proviennent de `db_name`/`db_user` ci-dessus via `MaybeFinance_Common`. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser les jobs intégrés `db-init` + `maybefinance-migrate`. |
| `cron_jobs` | `[]` | Non transmis — Maybe ne possède pas de tâches récurrentes planifiées par la plateforme ; son propre travail d'arrière-plan s'exécute au sein du processus via Sidekiq. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/up`, délai de 60 s, 30 nouvelles tentatives | Sonde de démarrage. Prévoyez environ 8 minutes lors du premier démarrage. |
| `liveness_probe` | HTTP `/up`, délai de 60 s | Sonde de vivacité. |
| `startup_probe_config` / `health_check_config` | HTTP `/up` | Sondes structurées alternatives. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Test de disponibilité Cloud Monitoring ; désactivé par défaut, activez-le explicitement pour l'utiliser. |
| `alert_policies` | `[]` | Politiques d'alerte métrique. |

### Groupe 21 — Cache et file d'attente Redis {#group-21--redis-cache--queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | **Obligatoire** — une condition préalable au moment du plan fait échouer le plan s'il est défini sur `false`. |
| `redis_host` | `""` | Laissez vide pour utiliser l'IP du serveur NFS (nécessite `enable_nfs = true`). |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Retournées lors d'un déploiement réussi — le moyen le plus rapide de localiser
et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (IP privée sur Cloud Run) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs d'installation (`db-init`, `maybefinance-migrate`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration
> par l'intermédiaire du moteur de socle [App_CloudRun](App_CloudRun.md), ainsi que ses propres
> protections `validation.tf` (`min` ≤ `max`, Redis obligatoire, un hôte Redis doit être
> résoluble, `database_type` réservé à PostgreSQL, pas d'Auth Proxy sans base de données
> réelle). Une configuration invalide fait échouer le **plan** en affichant
> une erreur claire et explicite avant qu'une quelconque ressource ne soit créée,
> ce qui permet d'intercepter la plupart des erreurs en amont plutôt qu'au moment
> du apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_15` (ou `13`/`14`) | Critique | Un moteur autre que PostgreSQL est rejeté au moment du plan ; forcer un tel moteur en contournant la protection perturbe le programme d'installation et toutes les requêtes. |
| `enable_redis` | `true` | Critique | La condition préalable au moment du plan bloque net `false` — Maybe ne dispose pas d'une file d'attente de jobs d'arrière-plan fonctionnelle sans Redis. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `SECRET_KEY_BASE` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | Faire pivoter cette valeur invalide toutes les sessions et rend illisibles les colonnes chiffrées par ActiveRecord. |
| `enable_cloudsql_volume` | `false` (Cloud Run) | Critique | Activer cette option transforme `DB_HOST` en un répertoire de sockets que Rails ne peut pas analyser directement ; le point d'entrée bascule vers `DB_IP`, mais un paramètre `database_type = "NONE"` mal configuré combiné avec `enable_cloudsql_volume = true` est bloqué au moment du plan, car le sidecar proxy n'aurait aucune instance à laquelle se connecter. |
| `redis_host` | `""` (NFS) ou explicite | Élevé | Lorsque Redis est activé mais que `enable_nfs` est désactivé et qu'aucun hôte n'est défini, la condition préalable au moment du plan échoue ; si `enable_nfs` est désactivé après un déploiement fonctionnel, les pièces jointes importées deviennent éphémères et l'hôte Redis peut devenir obsolète. |
| `min_instance_count` / `cpu_always_allocated` | `1` / `true` pour la production | Élevé | Avec les valeurs par défaut axées sur les coûts (`0` / `false`), le worker Sidekiq co-localisé ne s'exécute que lorsqu'une instance se trouve par chance active — la synchronisation des comptes, le traitement des importations et les notifications cessent silencieusement d'être émis entre les requêtes et pendant les périodes de mise à l'échelle à zéro (scale-to-zero). |
| `memory_limit` | `4Gi` (par défaut) | Élevé | Le processus combiné Rails + Sidekiq est gourmand en mémoire lors des charges de travail d'importation et de synchronisation ; Maybe recommande au moins 2 Gio. |
| « Require invite code » (dans Maybe, activé par défaut sur un nouveau site) | Laisser activé | Élevé | Sans cela, n'importe quelle personne disposant de l'URL peut créer un compte. |
| `ingress_settings` | `all` | Moyen | Définir sur `internal` bloque l'accès à l'interface Web pour quiconque se trouve en dehors du VPC. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |
| `enable_cloud_armor` | activer pour la production | Moyen | L'interface d'administration est accessible publiquement sans protection WAF. |

---

Pour le comportement du socle référencé partout — identité de service, mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, voir **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique éventuelle partagée avec la variante GKE se trouve dans le module `MaybeFinance_Common` — voir **[MaybeFinance_Common](MaybeFinance_Common.md)** pour les secrets, l'amorçage de la base de données, le comportement du point d'entrée, les sondes de santé et le stockage.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Maybe Finance sur Cloud Run](../labs/MaybeFinance_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Maybe Finance sur GKE Autopilot](MaybeFinance_GKE.md) — la même application sur Kubernetes, pour les cas où vous avez besoin de l'autre cible de déploiement.
- [MaybeFinance Common — Configuration d'application partagée](MaybeFinance_Common.md) — la configuration partagée par les deux cibles de déploiement.
