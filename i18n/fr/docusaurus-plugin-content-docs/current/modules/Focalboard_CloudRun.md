---
title: "Focalboard sur Google Cloud Run"
description: "Référence de configuration pour déployer Focalboard sur Google Cloud Run avec le module RAD — variables, architecture, mise en réseau et exploitation."
---

<!-- translated-from: docs/modules/Focalboard_CloudRun.md @ 3ab7d334 sha256:846cbc7f5822 -->

# Focalboard sur Google Cloud Run {#focalboard-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Focalboard_CloudRun.png" alt="Focalboard sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Focalboard est un serveur open-source auto-hébergé de tableaux Kanban et de gestion de projets issu du projet Mattermost — un backend en Go servant une interface React intégrée pour gérer des tâches, des tableaux et des flux de travail. Ce module déploie Focalboard sur **Cloud Run v2** par-dessus le socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Focalboard et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toute application Cloud Run — identité de service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — consultez le [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Focalboard sur RAD, et comment cela se compare {#what-focalboard-costs-on-rad-and-how-that-compares}

**Dans un projet Google Cloud que vous possédez, Focalboard sur le module Cloud Run de RAD coûte environ 102 $ US par mois, plus 11 $ US une fois par déploiement et aucune licence par utilisateur.** GKE Autopilot est l'alternative pour les charges de travail qui doivent rester actives en permanence ou s'exécuter à côté d'autres applications Kubernetes ; voir le [guide GKE](Focalboard_GKE.md), environ 150 $ US par mois. Focalboard est un outil open source, auto-hébergé de Kanban et de gestion de projets (une alternative à Trello/Asana/Notion) de Mattermost. Les chiffres sont à jour au 8 octobre 2026 ; les sources sont listées à la fin de cette section.

Si cela s'exécute dans un projet géré par RAD pour vous, il peut être supprimé et restauré dans les 30 jours sans frais supplémentaires au lieu de rester en fonctionnement — ainsi, un déploiement à usage occasionnel coûte quelques dollars par mois, et non les 201 $ US par mois qu'il coûte pour le maintenir en fonctionnement. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11 $ US au prix de la recharge) | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites, puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés au temps de build à la minute | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **102 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **67 crédits par jour**, soit environ 2 010 par mois (environ 201 $ US au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde acheté minimum est détenu en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge ponctuelle, et moins pour un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (module par défaut) | Par mois |
|---|---|
| Cloud Run, 2 vCPU / 4 GiB, mise à l'échelle à zéro | 32 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51 $ US |
| Serveur de fichiers NFS/cache : une petite VM | 13 $ US |
| Passerelle Cloud NAT et adresse IP | 5 $ US |
| Cloud Storage pour les sauvegardes | 1 $ US |
| **Total** | **environ 102 $ US** |


### Comment cela se compare {#how-it-compares}

Nous n'avons pas trouvé de plan commercial géré/SaaS spécifiquement pour Focalboard au 8 octobre 2026, donc la comparaison honnête est avec l'exécution par vous-même :

| Option | Par mois | Qui l'exécute |
|---|---|---|
| Hetzner CPX22 (2 vCPU/4 Go) | ~24 $ US | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| DigitalOcean 2 vCPU/4 Go Droplet | 24 $ US | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) | ~49 $ US | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| **RAD, Cloud Run, votre propre projet** | **102 $ US**, plus 11 $ US une fois | L'automatisation de RAD, dans votre projet |
| RAD, GKE Autopilot | environ 150 $ US ; voir le [guide GKE Autopilot](Focalboard_GKE.md) | RAD |



- **RAD n'est généralement pas moins cher en espèces qu'un VPS nu — la différence réside dans ce qui est géré pour vous.** Un prix de VPS n'inclut pas le temps de l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau du système d'exploitation ; le Cloud SQL géré par RAD (où cette application utilise une base de données), Secret Manager et la surveillance couvrent cela à la place.
- **Focalboard est un outil open source, auto-hébergé de Kanban et de gestion de projets (une alternative à Trello/Asana/Notion) de Mattermost.** Cela détermine quelle colonne est importante : un fonctionnement prévisible et sans intervention est plus précieux pour la plupart des équipes utilisant ce type d'outil que de réduire de quelques dollars la facture mensuelle.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Focalboard s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une option allant au-delà de la réduction d'échelle : **supprimer l'intégralité du projet et le restaurer dans un délai de 30 jours pour un coût quasi nul.** Cette approche convient bien mieux à un déploiement dont vous n'avez besoin que occasionnellement (préparation d'une certification, démonstration, besoin saisonnier) que de le laisser fonctionner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant de procéder à la suppression, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne le supprime pas immédiatement : il le conserve, récupérable, pendant 30 jours, et comme la facturation est déjà dissociée, aucun frais n'est facturé pendant cette période d'attente. Contrairement à la suppression d'un seul module, cela ne détruit pas Cloud SQL, la machine virtuelle ou Cloud Run un par un : l'ensemble du projet et tout ce qu'il contient s'arrête tout simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattaché son compte de facturation, puis vous invite à exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes ; il s'agit d'une vérification, et non d'une reconstruction, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, et non les 201 USD par mois nécessaires pour le laisser actif.** Déployez Focalboard, utilisez-le le temps d'une session, puis supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et les heures où il a réellement été actif.
- **Ce dont vous avez besoin.** Vous devez être propriétaire du projet (et non d'un projet apporté par vos soins pour lequel RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours, après quoi Google le supprime définitivement. La restauration est admise de la même manière que la création d'un nouveau projet : votre solde de crédits achetés doit toujours atteindre le seuil minimal du palier (100 crédits pour le palier sandbox que la plupart des études et démonstrations utilisent). Selon Google, la plupart des services sont à nouveau entièrement opérationnels dans les 36 heures suivant une restauration.
- **Une lacune importante : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression réversible Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé ce déploiement et que vous souhaitez conserver ce travail, copiez une sauvegarde en dehors du projet (sur Google Drive ou dans un bucket externe) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Cloud Run se met déjà à l'échelle à zéro entre les requêtes, de sorte que la majeure partie de son propre coût de calcul s'arrête d'elle-même lorsque personne ne l'utilise. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la fenêtre de 30 jours passée, la façon d'arrêter de payer est de supprimer le déploiement et de le déployer à nouveau lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) : 110 crédits (11,00 $ US). La suppression permet d'économiser de l'argent si Focalboard devait rester inutilisé pendant environ 4 jours ou plus dans votre propre projet (environ 3,40 $ US par jour), ou environ 2 jours ou plus dans un projet géré par RAD (67 crédits par jour).
- **Supprimez tout ce que Focalboard utilise.** La majeure partie du coût d'exécution est généralement la base de données et toute VM de fichier/cache partagée. Ils ne s'arrêtent que si rien d'autre dans le projet ne les utilise, donc la suppression de cette application pendant que quelque chose d'autre partage le projet n'économise que la partie calcul de cette application.
- **Conservez d'abord les données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de la supprimer si vous voulez la conserver.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous entrez à nouveau les paramètres lorsque vous déployez.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose de Focalboard dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite fixée par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais propres à RAD et estimation des crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de pause/restauration. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Focalboard s'exécute en tant que conteneur Go unique sur Cloud Run v2. Le déploiement associe
un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Service Go sur le port 8000, 2 vCPU / 4 GiB par défaut ; mise à l'échelle automatique serverless avec réduction à zéro (scale-to-zero) |
| Base de données | Cloud SQL for PostgreSQL 15 | Obligatoire — le moteur est figé (`database_type = POSTGRES_15`) |
| Stockage des pièces jointes | Cloud Storage (GCS FUSE) | Un bucket dédié monté sur `/data` via gcsfuse pour que les pièces jointes importées persistent après les redémarrages |
| Secrets | Secret Manager | `FOCALBOARD_ADMIN_PASSWORD` généré automatiquement ; mot de passe de base de données géré par le module socle |
| Trafic entrant (Ingress) | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est figé par la
  couche applicative partagée ; Focalboard ne propose aucun chemin MySQL ou SQLite dans ce module.
- **Focalboard lit `config.json`, et non des variables d'environnement, pour la connexion à la base de données.** Un point d'entrée (entrypoint) personnalisé régénère `/opt/focalboard/config.json` à partir des
  valeurs `DB_*` injectées par le socle à chaque démarrage, afin qu'aucun DSN ne soit intégré (baked) dans l'image.
- **Les pièces jointes résident dans un bucket GCS monté via gcsfuse sur `/data`.** Cloud Run ne propose pas
  d'option de volume persistant (PVC) par blocs, donc `enable_gcs_storage_volume = true` monte le bucket de stockage au niveau
  du répertoire de Focalboard `filespath`. Les *données* des tableaux (cartes, tableaux, utilisateurs) résident dans PostgreSQL ;
  seuls les fichiers importés atterrissent sur le bucket.
- **Aucun Redis n'est utilisé.** `enable_redis = false` — Focalboard conserve tout l'état des tableaux dans
  PostgreSQL et ne requiert aucun cache ou file d'attente externe.
- **La réduction à zéro (scale-to-zero) est activée** (`min_instance_count = 0`, `max_instance_count = 5`).
  Les démarrages à froid (cold starts) ajoutent quelques secondes de latence à la première requête après une période d'inactivité ; définissez
  `min_instance_count = 1` pour maintenir une instance active.
- **L'image est un build personnalisé mis en miroir.** L'image officielle `mattermost/focalboard`
  est enveloppée et mise en miroir dans Artifact Registry ; `application_version` utilise par défaut
  `7.11.4`, et `latest` pointe vers ce tag épinglé au moment du build (`latest` n'est pas un
  tag Focalboard publié).
- **Authentification native, le premier utilisateur est propriétaire.** Le premier compte d'un nouveau site est créé avant que le site
  ne soit public.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont
rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Focalboard {#a-cloud-run--the-focalboard-service}

Focalboard s'exécute comme un service Cloud Run v2 écoutant sur le port **8000**, s'adaptant automatiquement à la
charge de requêtes entre le nombre minimal et maximal d'instances. Chaque déploiement crée une
révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements sûrs.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION" \
    --filter="metadata.name~focalboard"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et
la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Focalboard stocke toutes les données des tableaux (tableaux, cartes, blocs, utilisateurs, sessions) dans une instance Cloud SQL pour PostgreSQL 15 gérée. Le service se connecte de manière privée — sur Cloud Run via l'IP privée du VPC avec `sslmode=require`, ou via le socket Unix **Cloud SQL Auth Proxy** lorsque `enable_cloudsql_volume = true` ; aucune IP publique n'est exposée. Lors du premier déploiement, un job d'initialisation crée la base de données de l'application et le rôle.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs, les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs).
Consultez [App_CloudRun](App_CloudRun.md) pour en savoir plus sur le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage — bucket de pièces jointes {#c-cloud-storage--attachment-bucket}

Un bucket **Cloud Storage** dédié (le suffixe `storage`) est provisionné automatiquement
et monté à `/data` via gcsfuse afin que les pièces jointes téléchargées persistent lors des
redémarrages d'instance et de la mise à l'échelle à zéro. Des buckets supplémentaires peuvent être déclarés via `storage_buckets`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<attachment-bucket>/        # bucket name is in the Outputs
  ```

Voir [App_CloudRun](App_CloudRun.md) pour GCS Fuse et les options CMEK.

### D. Secret Manager {#d-secret-manager}

Un secret d'application est généré automatiquement et stocké dans Secret Manager :
`FOCALBOARD_ADMIN_PASSWORD` (une chaîne aléatoire de 24 caractères, injectée comme variable d'environnement de SERVICE).
Un second secret dédié — `secret-<resource_prefix>-focalboard-safe-db-password`
(alphanumérique uniquement, sans caractères spéciaux) — remplace le `DB_PASSWORD` du SERVICE et est
ce que `db-init` définit réellement le mot de passe du rôle Postgres (comme
`FOCALBOARD_SAFE_DB_PASSWORD`) ; la sortie `database_password_secret` à l'échelle de la flotte ne
s'authentifie **pas** auprès du rôle. Voir [Section 3](#3-focalboard-application-behaviour).

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~focalboard"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### E. Réseau et ingress {#e-networking--ingress}

Le service est accessible par son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe
avec un domaine personnalisé, Cloud CDN et Cloud Armor peut être superposé ; les paramètres d'ingress et
le contrôle d'égression VPC contrôlent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les journaux des conteneurs sont acheminés vers Cloud Logging ; les métriques Cloud Run et Cloud SQL sont acheminées vers Cloud
Monitoring, avec des vérifications de disponibilité et des politiques d'alerte optionnelles. Le point d'entrée affiche l'hôte de la base de données résolu, le nom, l'utilisateur et `sslmode` au démarrage — utile pour confirmer le câblage de la connexion.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Focalboard {#3-focalboard-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute `db-init.sh` à l'aide de `postgres:15-alpine`. Il crée de manière idempotente le rôle applicatif (`LOGIN CREATEDB`) et la base de données, accorde les privilèges et réattribue le propriétaire du schéma `public` au rôle de l'application afin que Focalboard puisse exécuter ses migrations. Aucune extension Postgres n'est installée. Le job peut être relancé sans risque.
- **Le vrai mot de passe du rôle est un secret dédié composé uniquement de caractères alphanumériques, et non `database_password_secret`.** Le mot de passe de base de données standard de la flotte du socle (jeu de caractères `_%@`) peut contenir un `%` qui fait planter le pilote Go postgres de Focalboard — sa barrière de validation de DSN basée sur `url.Parse` et son connecteur `lib/pq` réel sont en désaccord sur le décodage des pourcentages, de sorte qu'aucun encodage unique de ce mot de passe ne satisfait les deux. `Focalboard_Common` génère un mot de passe séparé (`secret-<resource_prefix>-focalboard-safe-db-password`), remplace le `DB_PASSWORD` du SERVICE par celui-ci et le transmet à `db-init` en tant que `FOCALBOARD_SAFE_DB_PASSWORD`, ce qui correspond effectivement au mot de passe défini pour le rôle. La sortie `database_password_secret` (§5) indique le nom du secret à l'échelle de la flotte, qui ne s'authentifie pas auprès de ce rôle.
- **Les migrations s'exécutent au démarrage.** Focalboard applique ses propres migrations de schéma à chaque démarrage en tant qu'utilisateur de l'application, de sorte que la mise à niveau de `application_version` applique les modifications de schéma sans étape de migration séparée.
- **`config.json` est généré à l'exécution.** Focalboard ne dispose pas de variable d'environnement de substitution pour la connexion à la base de données ; le point d'entrée écrit `/opt/focalboard/config.json` à partir des variables injectées `DB_*` à chaque démarrage. Sur Cloud Run, il se connecte via l'IP privée avec `sslmode=require` (en privilégiant `DB_IP`, car la socket Cloud SQL ne se matérialise pas toujours).
- **Chemin de santé.** Les sondes de démarrage, de vivacité et de disponibilité (readiness) ciblent `/` — l'interface Web, qui renvoie 200 une fois que le serveur lie son port et termine les migrations. Prévoyez jusqu'à environ 7 à 8 minutes lors du premier démarrage (délai initial de démarrage de 60 secondes + une fenêtre de nouvelle tentative de 15 s × 30).
- **Configuration initiale.** `enablePublicSharedBoards` est activé, de sorte que les tableaux peuvent être partagés via des liens publics. Le premier compte d'un nouveau site est créé avant que le site ne soit public.
- **Pièces jointes et données.** Le contenu des tableaux réside dans PostgreSQL ; seuls les fichiers importés sont écrits dans le bucket monté via gcsfuse à l'emplacement `/data`. Si le montage du bucket est absent, les imports échouent mais l'édition des tableaux continue de fonctionner.
- **Inspecter la configuration en cours d'exécution et les jobs :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres
spécifiques ou notables pour Focalboard sont listés ; toutes les autres entrées sont héritées de
[App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `focalboard` | Nom de base des ressources. Ne le modifiez pas après le premier deploy. |
| `application_version` | `7.11.4` | Tag de l'image Focalboard ; `latest` correspond au tag épinglé `7.11.4` lors du build. |
| `admin_username` | `siteadmin` | Nom du premier compte. Utilisé une seule fois, sur un site sans aucun compte. |
| `admin_email` | `admin@example.com` | Adresse du premier compte. Utilisée une seule fois ; définissez la vôtre. |
| `display_name` | `Focalboard` | Nom explicite affiché dans la Console. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `2000m` | CPU par instance. |
| `memory_limit` | `4Gi` | Mémoire par instance. |
| `min_instance_count` | `0` | `0` active la mise à l'échelle à zéro ; définissez `1` pour éviter les démarrages à froid. |
| `max_instance_count` | `5` | Nombre maximal d'instances. Peut être augmenté en toute sécurité — l'état du tableau est dans PostgreSQL, pas par instance. |
| `container_port` | `8000` | Focalboard écoute sur le port 8000. |
| `enable_cloudsql_volume` | `true` | Socket du Cloud SQL Auth Proxy ; le point d'entrée utilise également le TCP IP privée en cas de repli. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image `mattermost/focalboard` dans Artifact Registry. |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes (démarrage à froid). Focalboard n'a pas de workers en arrière-plan ni de serveur WebSocket, donc la mise à l'échelle à zéro est sûre. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe — Focalboard nécessite PostgreSQL 15. |
| `application_database_name` | `crappdb` | Nom de la base de données Cloud SQL, injecté sous la forme `DB_NAME`. Immuable après le premier apply. |
| `application_database_user` | `crappuser` | Utilisateur de la base de données de l'application, injecté sous la forme `DB_USER`. Mot de passe généré automatiquement dans Secret Manager. |
| `enable_auto_password_rotation` | `false` | Non pris en charge par Focalboard, dont l'utilisateur de base de données possède son propre mot de passe : laissez cette option désactivée. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser le job `db-init` intégré. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/`, délai de 60s, timeout de 10s, période de 15s, 30 tentatives | Sonde de démarrage. Prévoyez ~7-8 minutes au premier démarrage pour les migrations. |
| `liveness_probe` | HTTP `/`, délai de 60s, timeout de 5s, période de 30s, 3 tentatives | Sonde de vivacité. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Vérification de disponibilité Cloud Monitoring ; désactivée par défaut. |

### Groupe 21 — Redis {#group-21--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Focalboard ne nécessite pas Redis ; laissez désactivé. |

Toutes les autres entrées suivent le comportement et les valeurs par défaut standard de [App_CloudRun](App_CloudRun.md).

---

## 5. Sorties {#5-outputs}

Retournées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | Détails du service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du répartiteur de charge (load balancer) HTTPS externe (lorsqu'activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de base de données standard de la flotte — et **non** les identifiants avec lesquels le rôle Postgres de Focalboard s'authentifie (voir la [Section 3](#3-focalboard-application-behaviour)) ; utilisez plutôt `secret-<resource_prefix>-focalboard-safe-db-password`. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés (le bucket de pièces jointes). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité (uptime checks). |
| `initialization_jobs` | Noms des jobs de configuration (`db-init`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut de la journalisation d'audit et de CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin_username, siteadmin par défaut). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment de la planification.** Ce module transmet sa configuration au
> moteur de la fondation [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et
> les combinaisons* au moment de la planification — une configuration IAP sans identités autorisées, un
> runtime `gen1` avec des montages GCS, un `database_type` qui ne correspond pas à une extension activée,
> un `backup_retention_days` hors de portée. Une configuration invalide fait échouer le
> **plan** avec une erreur claire et nommée avant la création de toute ressource.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `application_database_name` / `application_database_user` | Définir une fois | Critique | Injecté comme `DB_NAME`/`DB_USER` et immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et orpheline toutes les données du tableau. |
| Bucket de pièces jointes / `enable_gcs_storage_volume` | Conserver le montage gcsfuse à `/data` | Critique | Sans un montage persistant à `filespath`, les pièces jointes téléchargées sont écrites sur un disque d'instance éphémère et perdues lors du redémarrage / de la mise à l'échelle à zéro. |
| `database_type` | `POSTGRES_15` | Critique | Tout autre moteur empêche le démarrage de Focalboard — il n'y a pas de chemin MySQL/SQLite ici. |
| `application_version` | Épingler une vraie balise (`7.11.4`) | Élevé | `mattermost/focalboard:latest` n'est pas une balise publiée ; le build mappe `latest` à la balise épinglée `FOCALBOARD_VERSION`, mais l'épinglage explicite évite les surprises. |
| `container_port` | `8000` | Élevé | Focalboard se lie au port 8000 ; un port non concordant fait que la sonde de démarrage ne passe jamais. |
| `enable_redis` | `false` | Moyen | Focalboard n'a pas besoin de Redis ; l'activer connecte une dépendance inutilisée. |
| `min_instance_count` | `1` pour une utilisation sensible à la latence | Moyen | La mise à l'échelle à zéro (`0`) ajoute une latence de démarrage à froid à la première requête après l'inactivité. |
| `enable_cloudsql_volume` | `true` | Moyen | Le point d'entrée utilise le TCP IP privée avec `sslmode=require` en cas de repli, mais le socket Auth Proxy est le chemin principal. |
| Sortie `database_password_secret` | Ne pas l'utiliser pour se connecter | Élevé | Rapporte le secret `DB_PASSWORD` à l'échelle de la flotte, qui ne s'authentifie pas auprès du rôle Postgres de Focalboard. Récupérez `secret-<resource_prefix>-focalboard-safe-db-password` pour un identifiant fonctionnel. |

---

Pour le comportement de la fondation référencé tout au long — identité de service, mise à l'échelle et
concurrence, ingress et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC-SC, sauvegardes et mise en miroir d'images — voir **[App_CloudRun](App_CloudRun.md)**.
La configuration d'application spécifique à Focalboard partagée avec la variante GKE est décrite dans
**[Focalboard_Common](Focalboard_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Focalboard sur Cloud Run](../labs/Focalboard_CloudRun.md) — déployez-le étape par étape, avec les écrans de console et les commandes à chaque étape.
- [Focalboard sur GKE Autopilot](Focalboard_GKE.md) — la même application sur Kubernetes, pour quand vous avez besoin de l'autre cible de déploiement.
- [Focalboard Common — Configuration d'application partagée](Focalboard_Common.md) — la configuration partagée par les deux cibles de déploiement.
