---
title: "Odoo sur Cloud Run"
description: "Référence de configuration pour déployer Odoo sur Google Cloud Run avec le module RAD — variables, architecture, mise en réseau et opérations."
---

<!-- translated-from: docs/modules/Odoo_CloudRun.md @ cd6b5825 sha256:2c12f5640543 -->

# Odoo sur Cloud Run {#odoo-on-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Odoo_CloudRun.png" alt="Odoo on Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Odoo est une suite ERP open-source complète comptant plus de 12 millions d'utilisateurs et des modules couvrant le CRM, la comptabilité, les stocks, la production, les ressources humaines et le commerce électronique. Ce module déploie Odoo Community Edition sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Odoo, ainsi que sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — Workload Identity, gestion du trafic, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Odoo sur RAD, et comment cela se compare {#what-odoo-costs-on-rad-and-how-that-compares}

**Pour une équipe de dix personnes, Odoo sur le module Cloud Run de RAD coûte environ 80 à 100 $ US par mois sans licence par utilisateur.** La même équipe paie environ 220 à 410 £ par mois sur Odoo Online et environ 470 £ sur Odoo.sh. Un serveur autogéré est moins cher en espèces, mais vous gérez alors vous-même la base de données, les sauvegardes, les correctifs de sécurité et les mises à niveau. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si vous n'en avez besoin qu'occasionnellement — préparation d'une certification, démo, activité saisonnière —, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui ramène ces 84 $ US à quelques dollars par mois. Consultez la section **Suspension gratuite**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

RAD déploie **Odoo Community Edition**, qui est open source (LGPL), il n'y a donc aucun coût de licence
par utilisateur. Vous payez pour trois choses :

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11 $ US au prix de la recharge) | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **84 US$ par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **67 crédits par jour**, environ 2 010 par mois (environ 201 US$ au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US lors d'une recharge ponctuelle, et moins dans le cadre d'un abonnement mensuel. Dans un projet géré par RAD,
la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet ; une
seconde application n'ajoute donc pas de seconde base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud SQL for PostgreSQL 17, 1 vCPU, 3.75 Go, zonal, 10 Go SSD | 51 $ US |
| Serveur de fichiers NFS : une VM e2-small avec 20 Go de disque | 14 $ US |
| Cloud Run, 1 vCPU et 2 GiB, mise à l'échelle à zéro, actif environ 8 heures par jour sur 22 jours ouvrés | 13 $ US (après le niveau gratuit de Cloud Run) |
| Passerelle Cloud NAT et adresse IP | 5 $ |
| Cloud Storage pour les add-ons et les sauvegardes quotidiennes | 1 $ US |
| **Total** | **environ 84 $ US** |

Cloud SQL et Cloud Run coûtent la même chose dans la région africa-south1 (Johannesburg) ; la VM coûte environ 10 % de plus. Deux paramètres modifient ce chiffre :

- **Les actions planifiées ont besoin d'un processeur toujours alloué.** Odoo exécute ses actions planifiées (récupération des e-mails, factures récurrentes, rappels) au sein du processus web. Avec les valeurs par défaut `cpu_always_allocated = false` et `min_instance_count = 0`, elles ne s'exécutent que lorsque quelqu'un utilise Odoo. Définir `cpu_always_allocated = true` et `min_instance_count = 1` permet de les maintenir en cours d'exécution et porte le coût de Cloud Run à environ 53 $ US, de sorte que le total s'élève à environ 124 $ US par mois.
- **Évitez Filestore pour un petit déploiement.** Le module utilise par défaut une petite VM NFS.
  La plus petite instance de Filestore est de 1 Tio, ce qui coûte environ 164 $ US par mois à elle seule.

### Comparatif pour dix utilisateurs internes {#how-it-compares-for-ten-internal-users}

| Option | Édition | Par mois | Gestionnaire |
|---|---|---|---|
| Odoo Online, formule Standard | Enterprise | 220 £ (10 × 22 £, facturé annuellement ; 180 £ la première année) | Odoo. Les modules personnalisés ne sont pas autorisés |
| Odoo Online, formule Custom | Enterprise | 410 £ (10 × 41 £, facturé annuellement) | Odoo. Ajoute Studio, l'API externe et le multi-société |
| Odoo.sh, 1 worker, 20 Go, 1 branche de staging | Enterprise | Environ 468 £ (58 £ d'hébergement + 410 £ de licence Custom) | Odoo héberge ; vous gérez votre code |
| Enterprise sur vos propres serveurs | Enterprise | 410 £ de licence, plus les serveurs | Vous |
| Hébergement Community infogéré (Cloudpepper Pro, serveur medium) | Community | 73 € | Le fournisseur, sur hébergement partagé |
| Votre propre serveur (Hetzner CPX22 ou DigitalOcean 2 vCPU, 4 Go) | Community | 20 €, ou 24 $ US plus 7 $ US pour les sauvegardes quotidiennes | Vous : système d'exploitation, PostgreSQL, sauvegardes, correctifs, mises à niveau |
| **RAD, Cloud Run, votre propre projet** | Community | **Environ 84 $ US**, plus 11 $ US une fois par déploiement | L'automatisation de RAD, dans votre projet |
| **RAD, Cloud Run, un projet géré par RAD** | Community | **Environ 960 crédits (77 à 96 $ US)** | RAD |
| RAD, GKE Autopilot | Community | Voir le [guide GKE](Odoo_GKE.md) | RAD |

Les tarifs d'Odoo ont été consultés sur odoo.com depuis le Royaume-Uni. Odoo fixe ses prix par pays,
et ses tarifs dans de nombreux pays africains sont plus bas ; vérifiez odoo.com/pricing depuis votre propre
pays. Ce que montre ce tableau :

- **Les licences augmentent avec chaque utilisateur, le coût de RAD augmente avec la charge.** Les formules d'Odoo facturent chaque utilisateur ayant un accès au back-office. Le coût de RAD correspond à l'infrastructure, qu'une équipe en croissance n'atteint que lorsqu'elle a besoin de plus de capacité. Pour dix utilisateurs, RAD coûte moins du quart de la formule Odoo Online Custom, et l'écart se creuse à mesure que l'équipe grandit.
- **L'édition Community n'est pas l'édition Enterprise.** Enterprise intègre la comptabilité complète, Studio, les applications mobiles,
  Helpdesk, Field Service, Planning et d'autres applications (voir le comparatif des éditions d'Odoo). Si vous en avez
  besoin, comparez avec Odoo Online ou Odoo.sh : le module RAD déploie Community.
- **Un serveur peu coûteux l'est jusqu'à ce qu'un problème survienne.** Sur RAD, la base de données est Cloud SQL, avec
  des sauvegardes quotidiennes et sept jours de récupération à un point précis dans le temps, ainsi qu'une exportation nocturne de la
  base de données et des fichiers. Les mots de passe sont conservés dans Secret Manager, et les journaux ainsi que la surveillance proviennent de
  Google Cloud. Sur votre propre serveur, chacune de ces tâches doit être gérée manuellement.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Odoo s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien
au-delà du passage à l'échelle jusqu'à zéro : **supprimer tout le projet, et le restaurer sous 30 jours pour un coût
quasi nul.** Cela convient particulièrement à une instance Odoo dont vous n'avez besoin que ponctuellement — préparation d'une certification,
environnement de démo, activité saisonnière —, bien plus que de la laisser tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Fonctionnement.** Supprimer un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google
  de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable,
  pendant 30 jours. La facturation étant déjà dissociée, rien n'est facturé pendant cette période d'attente. Contrairement à
  la suppression d'un module isolé, cela ne détruit pas Cloud SQL, la VM ou Cloud Run un par un — le
  projet entier, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans un délai de 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google de réactiver le projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été détruit individuellement, cet Update retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'un rebuild, et un Update ne facture plus jamais les frais de module. Pour Odoo sur Cloud Run derrière de petits Services_GCP et Project_GCP, cela ne coûte normalement **aucun crédit**, les mises à jour étant incluses dans le prix (5 par mois pour chaque déploiement), à comparer aux 120 crédits que coûte un redéploiement complet.
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, et non les 201 $ US par mois nécessaires pour le maintenir en marche.** Déployez Odoo, utilisez-le le temps d'une soirée, puis supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez qu'une seule fois les frais de module ainsi que les heures pendant lesquelles Odoo a réellement été en ligne.
- **Conditions requises.** Vous devez être le propriétaire du projet (et non un projet externe dont RAD gère
  uniquement la facturation), et vous le restaurez vous-même dans les 30 jours — passé ce délai, Google le supprime
  définitivement. La restauration est validée comme la création d'un nouveau projet : votre solde de crédits achetés doit
  toujours être supérieur au seuil minimal du palier (100 crédits pour le palier sandbox, adapté à la plupart des usages de formation et de démo).
  Google indique que la plupart des services sont à nouveau pleinement opérationnels sous 36 heures après une restauration.
- **Un vrai manque : le bucket de sauvegarde ne survit pas.** Les sauvegardes nocturnes de bases de données et de fichiers d'Odoo sont
  écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours
  (suppression douce Cloud Storage, telle que configurée par le module) ; ne comptez donc pas dessus une fois que vous supprimez le
  projet, même si le projet lui-même peut être récupéré pendant 30 jours. Si vous avez apporté des modifications à
  Odoo que vous souhaitez conserver, extrayez une sauvegarde (vers Google Drive ou vers un bucket hors du projet) avant de
  supprimer, de la même manière que pour le workflow de redéploiement ci-dessous. Pour une installation par défaut
  ne contenant rien d'inestimable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Cloud Run s'adapte déjà à zéro entre les requêtes. L'option ci-dessus s'applique uniquement à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la façon d'arrêter de payer est de supprimer le déploiement et de le déployer à nouveau lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $ US) et environ une heure, car RAD recrée le projet et les services partagés avant Odoo. La suppression permet de faire des économies si Odoo devait autrement rester inutilisé pendant environ quatre jours ou plus, que ce soit dans votre propre projet (environ 2,80 $ US par jour) ou dans un projet géré par RAD (67 crédits par jour).
- **Supprimez tout ce qu'Odoo utilise.** La majeure partie du coût de fonctionnement provient de la base de données et du serveur de fichiers. Ceux-ci s'arrêtent uniquement lorsque plus rien d'autre dans le projet ne les utilise ; par conséquent, supprimer Odoo alors que d'autres applications partagent le projet n'économise que la partie Cloud Run.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes sont écrites dans un bucket au sein du
  déploiement, et ce bucket est supprimé avec lui. Avant de supprimer, copiez la dernière sauvegarde vers
  Google Drive ou vers un bucket que vous conservez.
- **Restaurez lors du redéploiement.** Déployez à nouveau avec `enable_backup_import = true`,
  `backup_source = "gdrive"`, `backup_file` configuré avec l'identifiant de fichier Drive et `backup_format` défini sur
  `sql`, `tar` ou `zip`. L'importation lit depuis Google Drive ou depuis le bucket de sauvegarde
  propre au nouveau déploiement ; une copie conservée ailleurs sur Cloud Storage doit donc d'abord y être téléversée.
  Vérifiez vos pièces jointes après l'importation.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous entrez les
  paramètres à nouveau lorsque vous déployez.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session Odoo pour un groupe. Chaque participant
  dispose d'Odoo dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans la limite d'une enveloppe
  définie par le formateur. Alternativement, le formateur met en place un environnement partagé unique pour toute la classe, et chacun utilise la même application et ses données. Soit le formateur finance chaque place au départ, soit chaque participant paie la
  sienne. Tout est supprimé à la fin de la session, et les crédits inutilisés reviennent au
  formateur. Une session de trois heures coûte environ 20 crédits (2 $ US) par participant en builds et
  en coûts de fonctionnement, plus les frais de module, sauf si les frais sont offerts pour la session.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exploite Odoo pour un client depuis un
  portefeuille dédié qu'il finance, et règle directement avec le client. Si le solde du portefeuille devient insuffisant,
  la facturation se met en pause et les données sont conservées, afin que personne ne reçoive de facturation imprévue. À la fin de
  la mission, le partenaire transfère le projet, et les déploiements deviennent la propriété du
  client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** prix publics Google Cloud issus de l'API Cloud Billing Catalog ; [Suppression et restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ses indications concernant les objets Cloud Storage sans suppression différée ; frais RAD et estimation journalière de 32 crédits sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [tarifs d'Odoo](https://www.odoo.com/pricing), [tarifs d'Odoo.sh](https://www.odoo.sh/pricing) et [éditions d'Odoo](https://www.odoo.com/page/editions) ; [Cloudpepper](https://cloudpepper.io/pricing), [Hetzner Cloud](https://www.hetzner.com/cloud) et [DigitalOcean](https://www.digitalocean.com/pricing/droplets). Les prix sont susceptibles d'être modifiés ; vérifiez chaque source avant de vous fier à un chiffre.

---

## 1. Vue d'ensemble {#1-overview}

Odoo fonctionne comme une charge de travail ERP Python/PostgreSQL. Le déploiement articule un ensemble ciblé de
services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Service Python/Odoo ; environnement d'exécution gen2 requis pour les montages NFS ; passage à l'échelle à zéro par défaut |
| Base de données | Cloud SQL for PostgreSQL | Requis — Odoo ne prend pas en charge MySQL ni SQL Server ; PostgreSQL 17 par défaut, issu des services partagés |
| Fichiers partagés | Serveur de fichiers NFS (VM Compute Engine) | Dossiers filestore, sessions et extra-addons d'Odoo partagés entre toutes les instances ; petite VM e2-small par défaut, avec Filestore disponible en option |
| Stockage d'objets | Cloud Storage | Un bucket d'addons dédié (`odoo-addons`) pour les addons personnalisés et communautaires |
| Cache et sessions | Redis (facultatif) | Désactivé par défaut ; requis quand `max_instance_count > 1` pour partager l'état des sessions |
| Secrets | Secret Manager | Mot de passe maître généré automatiquement (`ODOO_MASTER_PASS`) et mot de passe de base de données |
| Trafic entrant (Ingress) | URL Cloud Run | Diffusé sur l'adresse `run.app` du service ; un équilibreur de charge mondial est ajouté lorsque Cloud Armor ou Cloud CDN est activé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL est obligatoire.** Le moteur de base de données est fixe ; sélectionner MySQL ou `NONE` empêche
  le démarrage.
- **Le NFS est requis.** Sans le volume NFS partagé, le filestore d'Odoo (pièces jointes, champs binaires, assets compilés) est isolé sur chaque instance et perdu en cas de redémarrage.
- **La mise à l'échelle à zéro est activée par défaut.** `min_instance_count = 0`. Les démarrages à froid sur le service Odoo ajoutent 30 à 60 secondes, plus le temps de migration du schéma. Définissez `min_instance_count = 1` pour la production ou toute charge de travail interactive.
- **Deux jobs d'initialisation s'exécutent à chaque déploiement.** `nfs-init` configure la propriété des répertoires NFS et
  `db-init` crée la base de données et l'utilisateur PostgreSQL — les deux sont idempotents.
- **Le mot de passe maître d'Odoo** est généré automatiquement et stocké dans Secret Manager ; vous
  ne le définissez jamais en texte clair.
- **Le premier démarrage est lent.** Odoo installe le module de base et exécute les migrations de schéma au premier démarrage ; la sonde de démarrage utilise un test **TCP** (délai initial de 60 s, période de 30 s, 3 essais — soit environ 2,5 minutes au total) car le HTTP n'est fiable qu'une fois l'initialisation de la base de données terminée.
- **`execution_environment = "gen2"` est requis.** Les montages de volumes NFS ne sont pris en charge que par l'environnement d'exécution Cloud Run de deuxième génération.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT`, `REGION` et `SERVICE` sont définis sur les valeurs indiquées dans la section [Sorties](#5-outputs).

### A. Cloud Run v2 — le service Odoo {#a-cloud-run-v2--the-odoo-service}

Le service Odoo s'exécute en tant que service Cloud Run v2 dans l'environnement d'exécution `gen2`. Les requêtes adressées au service sont acheminées via un Cloud Load Balancer.

- **Console :** Cloud Run → sélectionnez le service Odoo pour afficher les révisions, la répartition du trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION"
  gcloud run services logs read "$SERVICE" --project "$PROJECT" --region "$REGION" --limit 100
  # Tail logs live:
  gcloud run services logs tail "$SERVICE" --project "$PROJECT" --region "$REGION"
  # Check Odoo health endpoint:
  curl -s -o /dev/null -w "%{http_code}" "https://<service-url>/web/health"
  # Expect: 200
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la gestion des révisions, la répartition du trafic, les instances minimales/maximales et les paramètres de concurrence.

### B. Cloud SQL for PostgreSQL {#b-cloud-sql-for-postgresql}

Odoo stocke toutes les données ERP (contacts, factures, stocks, commandes) dans une instance Cloud SQL pour PostgreSQL gérée (PostgreSQL 17 par défaut, fournie par les services partagés). Les instances de service se connectent de manière privée via le sidecar **Cloud SQL Auth Proxy** sur un socket Unix, de sorte qu'aucune IP publique n'est exposée. Lors du premier déploiement, le job `db-init` crée la base de données et l'utilisateur de l'application.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  # Confirm database and user were created:
  gcloud sql databases list --instance=<instance-name> --project "$PROJECT"
  gcloud sql users list --instance=<instance-name> --project "$PROJECT"
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe sont tous affichés dans la section [Outputs](#5-outputs). Pour le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe, consultez [App_CloudRun](App_CloudRun.md).

### C. Serveur de fichiers NFS et Cloud Storage {#c-nfs-file-server-and-cloud-storage}

Le filestore d'Odoo (pièces jointes binaires, images, assets compilés), les données de session et les répertoires extra-addons sont écrits sur un **partage NFS** hébergé par une petite VM Compute Engine et monté dans chaque instance de service, de sorte que toutes les révisions voient les mêmes fichiers. Le filestore peut remplacer la VM, mais sa plus petite instance est de 1 TiB. Un bucket **Cloud Storage** dédié (`odoo-addons`) est également provisionné pour les addons personnalisés et de la communauté.

- **Console :** Compute Engine → VM instances pour le serveur NFS ; Cloud Storage → Buckets pour
  le bucket des addons.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT"   # the NFS server VM
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<addons-bucket>/        # bucket name is in the Outputs
  # Confirm NFS subdirectories via a Cloud Run Jobs execution:
  gcloud run jobs execute "$SERVICE-nfs-init" --project "$PROJECT" --region "$REGION" --wait
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour le provisionnement du NFS, GCS Fuse et les options CMEK.

### D. Cache Redis (facultatif) {#d-redis-cache-optional}

Redis prend en charge le stockage des sessions d'Odoo lorsque plusieurs instances s'exécutent. Sans Redis, la mise à l'échelle à zéro et la présence de plusieurs instances entraînent toutes deux des pertes de session fréquentes. Redis est désactivé par défaut ; définissez `enable_redis = true` et `redis_host` pour l'activer.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  # Confirm Redis environment variables injected into the running service:
  gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)' | grep -i redis
  ```

### E. Secret Manager {#e-secret-manager}

Le mot de passe maître d'Odoo (`ODOO_MASTER_PASS`) et le mot de passe de la base de données sont stockés en tant que secrets dans Secret Manager et injectés dans les instances de service au moment de l'exécution ; le texte en clair n'apparaît jamais dans la configuration.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  # Retrieve the master password:
  gcloud secrets list --project "$PROJECT" --filter="name~master-password"
  gcloud secrets versions access latest --secret=<master-password-secret> --project "$PROJECT"
  # Retrieve the database password:
  gcloud secrets versions access latest --secret=<database-password-secret> --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans la section [Outputs](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour l'intégration CSI et la rotation.

### F. Réseau, trafic entrant (ingress) et répartition de charge {#f-networking-ingress--load-balancing}

Par défaut, le service Cloud Run est placé derrière un Cloud Load Balancer. Un domaine personnalisé avec un certificat géré par Google et une IP externe statique peuvent être activés.

- **Console :** Services réseau → Équilibrage de charge ; Réseau VPC → Adresses IP.
- **CLI :**
  ```bash
  gcloud compute forwarding-rules list --project "$PROJECT"
  gcloud compute addresses list --project "$PROJECT"
  gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" \
    --format='value(status.url)'
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails concernant les domaines personnalisés, le CDN et l'IP statique.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

La sortie standard (stdout/stderr) du service est acheminée vers Cloud Logging ; les métriques Cloud Run sont acheminées vers Cloud Monitoring. Des tests de disponibilité et des règles d'alerte facultatifs sont disponibles.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes / Tests de disponibilité.
- **CLI :**
  ```bash
  gcloud run services logs read "$SERVICE" --project "$PROJECT" --region "$REGION" --limit 50
  gcloud logging read \
    "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\"" \
    --project "$PROJECT" --limit 50
  # Watch for Odoo startup progress:
  gcloud run services logs tail "$SERVICE" --project "$PROJECT" --region "$REGION" \
    | grep -E "odoo.modules|http.server"
  ```

---

## 3. Comportement de l'application Odoo {#3-odoo-application-behaviour}

- **Deux jobs d'initialisation à chaque déploiement.**
  - `nfs-init` — monte le partage NFS et crée `/mnt/filestore`, `/mnt/sessions` et
    `/mnt/extra-addons` avec la propriété `101:101` (l'utilisateur du processus Odoo). Doit réussir
    avant le démarrage d'Odoo.
  - `db-init` — s'exécute après `nfs-init` et crée de manière idempotente la base de données PostgreSQL et
    l'utilisateur applicatif. Ces deux jobs peuvent être réexécutés sans risque.
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job "$SERVICE-nfs-init" --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job "$SERVICE-db-init" --project "$PROJECT" --region "$REGION"
  ```
- **Configuré une seule fois, jamais migré.** Le premier démarrage crée la base de données. Les démarrages suivants ne la modifient pas. Odoo ne peut pas ouvrir une base de données provenant d'une autre version majeure, donc si `application_version`
  ne correspond plus à la base de données, l'application refuse de démarrer, l'indique dans ses logs et ne modifie rien. Rétablissez l'ancienne version, ou migrez d'abord la base de données sur [upgrade.odoo.com](https://upgrade.odoo.com).
- **Mot de passe maître Odoo.** Un mot de passe alphanumérique de 16 caractères généré automatiquement est stocké dans
  Secret Manager et injecté sous le nom `ODOO_MASTER_PASS`. Il protège l'interface de gestion des bases de données
  sur `/web/database/manager`. Vous pouvez le remplacer à l'aide de `explicit_secret_values` :
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~master-password"
  gcloud secrets versions access latest --secret=<master-password-secret> --project "$PROJECT"
  ```
- **Mise à l'échelle à zéro et démarrages à froid.** Le paramètre par défaut `min_instance_count = 0` signifie que le service est réduit à zéro lorsqu'il est inactif. Les démarrages à froid ajoutent 30 à 60 secondes pour l'initialisation de Python/Odoo, en plus du temps de montage du NFS. Définissez `min_instance_count = 1` pour tout déploiement à usage interactif.
- **Multi-instance et état de session.** Sans Redis, plusieurs instances simultanées ne peuvent pas partager l'état de session Odoo. N'augmentez pas `max_instance_count` au-delà de `1` sans activer Redis et fournir une valeur `redis_host`. Sans Redis, la perte de session est fréquente dans les déploiements multi-instances.
- **SMTP pour les e-mails sortants.** Odoo utilise des variables d'environnement pour son transport de courrier sortant. Configurez `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_SSL` et `EMAIL_FROM` dans `environment_variables` avant le passage en production ; déplacez `SMTP_PASSWORD` vers `secret_environment_variables`.
- **Sondes de santé.** La sonde de démarrage utilise le protocole **TCP** (port 8069) avec un délai initial de 60 secondes. La sonde de vivacité utilise **HTTP** `GET /web/health` (nécessite un code HTTP 200). La sonde de vivacité démarre après 120 secondes. Lors du premier démarrage (création du schéma), le démarrage peut prendre 2 à 10 minutes.
  ```bash
  curl -s -o /dev/null -w "%{http_code}" "https://<service-url>/web/health"
  # Expect: 200
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Odoo sont répertoriés ; tous les autres inputs sont hérités de [App_CloudRun](App_CloudRun.md) avec son comportement standard et ses valeurs par défaut.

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
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources pour le suivi des coûts/propriétés. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `odoo` | Nom de base des ressources. Ne pas modifier après le premier apply. |
| `application_display_name` | `Odoo ERP` | Nom convivial affiché dans la console. |
| `application_description` | `Odoo ERP on Cloud Run` | Annotation de description du service. |
| `application_version` | `20.0` | Version d'Odoo pour une nouvelle installation (par exemple `20.0`, `19.0`, `18.0`) ; sélectionne l'image officielle `odoo:<version>`. Une base de données existante reste sur la version qui l'a créée : si celle-ci indique une autre version majeure, la mise à jour s'arrête avant que l'application ne soit remplacée et rien n'est modifié. Migrez d'abord la base de données. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` / `memory_limit` | `1000m` / `1Gi` | Limites de CPU et de mémoire pour l'instance. **Augmentez à au moins 2 vCPU / 4 GiB pour la production.** |
| `cpu_always_allocated` | `false` | Lorsque `true`, le CPU est alloué en permanence (facturation basée sur l'instance) au lieu de l'être uniquement lors du traitement d'une requête. Odoo utilise par défaut une facturation basée sur les requêtes, mais il exécute également un cron interne (`max_cron_threads`) pour les actions planifiées — définissez `true` si vous dépendez de celles-ci (factures récurrentes/rappels), sinon le CPU est bridé entre les requêtes et les jobs cron se bloquent. |
| `min_instance_count` | `0` | Instances minimales. Définissez sur `1` pour éviter les démarrages à froid pour les utilisateurs actifs. |
| `max_instance_count` | `1` | Instances maximales. N'augmentez pas au-delà de `1` sans activer Redis. |
| `container_port` | `8069` | Port d'écoute d'Odoo. Ne pas modifier sauf si le serveur Odoo est reconfiguré. |
| `execution_environment` | `gen2` | Requis pour les montages de volumes NFS. Ne modifiez pas. |
| `timeout_seconds` | `300` | Délai d'attente pour le traitement des requêtes (5 minutes). |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy pour les connexions socket. |

### Groupe 5 — Entrée et VPC {#group-5--ingress--vpc}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Trafic autorisé vers le service. Définissez sur `internal-and-cloud-load-balancing` avec Cloud Armor pour la production. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | N'envoie que le trafic RFC-1918 sur le VPC ; le trafic public sort via NAT. |
| `enable_iap` | `false` | Exiger l'authentification Google devant Odoo. Recommandé pour les déploiements ERP réservés aux administrateurs. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Personnes autorisées à accéder lorsque l'IAP est activé. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres en texte brut. Vides par défaut — définir `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_SSL` et `EMAIL_FROM` ici pour les e-mails sortants. |
| `secret_environment_variables` | `{}` | Correspondance variable d'environnement → nom du secret Secret Manager (ex. `SMTP_PASSWORD`). |
| `explicit_secret_values` | `{}` | Valeurs sensibles écrites dans Secret Manager pendant le déploiement. Utiliser pour définir un `ODOO_MASTER_PASS` personnalisé. |

### Groupe 7 — Sauvegarde et maintenance {#group-7--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter à 90+ pour les données financières ou de conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restaurer un dump PostgreSQL lors du déploiement. |

### Groupe 8 — CI/CD et intégration GitHub {#group-8--cicd--github-integration}

Intégration standard Cloud Build / Cloud Deploy d'App_CloudRun — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — Scripts SQL personnalisés {#group-9--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécutez du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_CloudRun](App_CloudRun.md).

### Groupe 10 — Cloud Armor, Domaines et Artifact Registry {#group-10--cloud-armor-domains--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Associer une règle Cloud Armor (WAF) au répartiteur de charge. Fortement recommandé pour tout déploiement d'Odoo exposé à Internet. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
| `application_domains` | `[]` | Noms d'hôtes personnalisés pour l'équilibreur de charge. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'équilibreur de charge. |
| `max_images_to_retain` | `7` | Nombre maximal d'images récentes d'Artifact Registry à conserver. |

### Groupe 11 — Cloud Storage et NFS {#group-11--cloud-storage--nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner le bucket des addons. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Buckets supplémentaires au-delà du bucket `odoo-addons` géré par Odoo. |
| `enable_nfs` | `true` | Requis — les répertoires filestore, sessions et addons d'Odoo doivent résider sur un stockage partagé. |
| `nfs_mount_path` | `/mnt` | Chemin de montage NFS à l'intérieur du conteneur tel que vu par App_CloudRun. |
| `gcs_volumes` | `[]` | Montages GCS Fuse supplémentaires. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe — ne pas modifier pour MySQL ou `NONE`. |
| `application_database_name` | `odoo` | Nom de la base de données. Immuable après le premier déploiement. |
| `application_database_user` | `odoo` | Utilisateur de l'application. Immuable après le premier déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` | `false` | Rotation du mot de passe de la base de données sans interruption de service. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser les jobs intégrés `nfs-init` + `db-init`. |
| `cron_jobs` | `[]` | Tâches planifiées définies par l'utilisateur (Cloud Scheduler → Cloud Run Jobs). |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | `{ type = "TCP", initial_delay_seconds = 60 }` | Sonde TCP sur le port 8069 ; HTTP non disponible tant que l'initialisation de la base de données n'est pas terminée. |
| `liveness_probe` | `{ type = "HTTP", path = "/web/health", initial_delay_seconds = 120 }` | Contrôle HTTP après 120 secondes ; `/web/health` renvoie 200 uniquement lorsque Odoo dispose d'une connexion active à la base de données. |
| `uptime_check_config` | `{ enabled = false, path = "/" }` | Test de disponibilité Cloud Monitoring facultatif ; désactivé par défaut. |
| `alert_policies` | `[]` | Politiques d'alerte métrique facultatives. |

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Activer Redis pour le stockage des sessions. Requis quand `max_instance_count > 1`. |
| `redis_host` | `""` | Point de terminaison Redis. Requis lorsque `enable_redis = true`. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | `[]` / `true` | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL principale du service Odoo. |
| `service_location` | Région Cloud Run. |
| `stage_services` | Table de correspondances des URL de service pour les révisions spécifiques aux environnements de Cloud Deploy. |
| `load_balancer_ip` | IP externe du répartiteur de charge. |
| `load_balancer_url` | URL de domaine personnalisé lorsqu'un domaine est configuré. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` | IP privée de l'instance Cloud SQL (accessible via une sortie VPC — Cloud Run n'a pas de proxy `127.0.0.1` ; le montage du socket pour `DB_HOST` se trouve à l'emplacement `/cloudsql/...`). **Sensible.** |
| `database_port` | Port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | État de la surveillance, canaux et tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_15` | Critique | Odoo requiert exclusivement PostgreSQL ; MySQL ou `NONE` provoque un échec au démarrage. |
| `enable_nfs` | `true` | Critique | Sans NFS, les pièces jointes et les données de session sont isolées par instance et perdues lors d'un redémarrage. |
| `execution_environment` | `gen2` | Critique | Les montages de volumes NFS ne sont pas pris en charge dans `gen1` ; le service ne pourra pas démarrer. |
| `application_database_name` / `_user` | définir une seule fois | Critique | Immuable après le premier déploiement ; renommer recrée la base de données/l'utilisateur et détruit toutes les données de l'ERP. |
| `memory_limit` | `≥ 4Gi` pour la production | Critique | La valeur par défaut `1Gi` peut déclencher une erreur Python de type OOM lors du chargement des modules ou du traitement de transactions volumineuses. |
| `explicit_secret_values` (ODOO_MASTER_PASS) | fort, unique | Critique | Le gestionnaire de base de données à l'adresse `/web/database/manager` n'est protégé que par ce mot de passe ; une valeur faible expose la suppression de base de données à quiconque peut accéder à l'URL. |
| `max_instance_count` avec Redis désactivé | `1` | Élevé | Plusieurs instances sans Redis invalident continuellement les sessions les unes des autres. |
| `enable_redis` | `true` lorsque `max_instance_count > 1` | Élevé | Sans Redis, les utilisateurs sont déconnectés lorsque leur requête atterrit sur une autre instance. |
| `redis_host` | point de terminaison explicite | Élevé | Requis lorsque `enable_redis = true` ; vide entraîne des échecs du backend de session au démarrage. |
| `min_instance_count` | `1` pour la production | Élevé | La mise à l'échelle à zéro (scale-to-zero) ajoute des délais de démarrage à froid de 30 à 90 secondes et arrête le planificateur d'arrière-plan d'Odoo. |
| `cpu_always_allocated` | `true` en cas d'utilisation du cron d'Odoo | Élevé | Le mode de facturation par défaut `false` est basé sur les requêtes — le processeur est bridé à presque zéro entre les requêtes **même avec `min_instance_count = 1`**, de sorte que le cron intégré d'Odoo (`max_cron_threads`) qui pilote les actions planifiées (factures récurrentes/rappels) peut se bloquer ou ne jamais s'exécuter. Définissez `true` pour maintenir le processeur alloué au worker cron. |
| `backup_retention_days` | `90` pour la production | Élevé | Odoo contient des enregistrements financiers ; 7 jours sont insuffisants pour la plupart des exigences de conformité. |
| `application_version` | une version publiée (`20.0`, `19.0`, `18.0`) | Élevé | Un tag de version invalide fait échouer l'étape Cloud Build lors de la construction de l'image. |
| `enable_iap` / `enable_cloud_armor` | activer pour la production | Élevé | Le gestionnaire de base de données et le portail d'administration d'Odoo ne doivent pas être accessibles publiquement sans authentification. |
| `ingress_settings` | `internal-and-cloud-load-balancing` avec Cloud Armor | Moyen | `all` expose directement l'URL Cloud Run, contournant la couche WAF. |
| `timeout_seconds` | `900` pour les déploiements générant de nombreux rapports | Moyen | Les rapports longs ou les importations volumineuses dans Odoo peuvent dépasser 5 minutes ; la valeur par défaut `300` renverra une erreur 504 lors de la génération de rapports volumineux. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM, gestion du trafic, mise à l'échelle, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez la page **[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à Odoo partagée avec la variante GKE est décrite dans **[Odoo_Common](Odoo_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Odoo sur Cloud Run](../labs/Odoo_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Odoo sur GKE Autopilot](Odoo_GKE.md) — la même application sur Kubernetes, pour les cas où vous avez besoin de l'autre cible de déploiement.
- [Configuration applicative partagée d'Odoo](Odoo_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Metabase sur Google Cloud Run](Metabase_CloudRun.md), [Paperless-ngx sur Google Cloud Run](Paperless_CloudRun.md), [OnlyOffice sur Google Cloud Run](OnlyOffice_CloudRun.md), [Passbolt sur Google Cloud Run](Passbolt_CloudRun.md) dans la solution **Plateforme ERP intégrée**.
