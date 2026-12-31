---
title: "Cal.diy sur Google Cloud Run"
description: "Référence de configuration pour déployer Cal.diy sur Google Cloud Run avec le module RAD — variables, architecture, réseau et exploitation."
---

<!-- translated-from: docs/modules/CalDiy_CloudRun.md @ 3ab7d334 sha256:b99b7d02da75 -->

# Cal.diy sur Google Cloud Run {#caldiy-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/CalDiy_CloudRun.png" alt="Cal.diy sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Cal.diy est le fork auto-hébergeable sous licence MIT de Cal.com — la plateforme de
planification open source utilisée par des millions de personnes à travers le monde
pour éliminer les allers-retours de coordination de réunions. Ce module déploie
Cal.diy sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md),
qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Cal.diy et sur la manière
de les explorer et de les exploiter depuis la console Google Cloud et la ligne de
commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité
de service, trafic entrant et répartition de charge, mise à l'échelle et concurrence,
CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et
cycle de vie du déploiement — reportez-vous au [guide du socle App_CloudRun](App_CloudRun.md)
plutôt que de les répéter ici.

---

## Ce que coûte Cal.diy sur RAD, et comparaison {#what-caldiy-costs-on-rad-and-how-that-compares}

**Cal.diy sur le module Cloud Run de RAD coûte environ 85 $ US par mois dans votre propre projet Google Cloud, sans frais de licence supplémentaires** — Cal.diy est open source. Dans un projet géré par RAD pour vous, le même déploiement est facturé à **61 crédits par jour** (environ 1 830 par mois, soit environ 183 $ US au prix de la recharge). Ou consultez le [guide GKE](CalDiy_GKE.md) pour une capacité toujours active sur les pods. Si vous n'avez besoin de Cal.diy qu'occasionnellement — pour des études, une démo, un projet de courte durée — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que ce chiffre mensuel devient quelques dollars à la place. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Cal.diy est open source, il n'y a donc pas de frais de licence. Vous payez pour trois choses :

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11 $ US au prix de la recharge) | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés pour le temps de build à la minute | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **85 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **61 crédits par jour**, environ 1 830 par mois (environ 183 $ US au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est détenu en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant des frais : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge ponctuelle, et moins avec un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 2x vCPU / 2 Gio (scaleToZero) | 28,37 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **environ 85 $ US** |

Ces prix sont les mêmes en africa-south1 (Johannesburg).

- **La mise à l'échelle à zéro est la valeur par défaut sur Cloud Run.** Le chiffre ci-dessus suppose une utilisation quotidienne modeste ; définissez `min_instance_count ≥ 1` pour le maintenir toujours chaud (et éviter les démarrages à froid), ce qui augmente la ligne Cloud Run mais pas le reste du tableau.

### Comparaison pour une équipe auto-hébergée sans licence par siège {#how-it-compares-for-a-team-self-hosting-without-per-seat-licensing}

Cal.diy existe spécif'iquement comme un fork auto-hébergeable, il n'y a donc pas de plan Cal.diy hébergé officiel à comparer (les propres plans hébergés de Cal.com sont un code et une licence différents, ils ne sont donc pas cités ici comme substitut). La comparaison honnête est un serveur nu :

- Un Hetzner CPX22 ou un droplet DigitalOcean (2 vCPU/4 Go, environ 24 $/mois) ou un GCP e2-standard-2 (2 vCPU/8 Go, environ 49 $/mois) ferait fonctionner Cal.diy et sa base de données PostgreSQL — à peu près la même classe de machine que ce module utilise lui-même.
- Sur un VPS nu, vous gérez vous-même PostgreSQL, les sauvegardes, les correctifs de sécurité et les mises à niveau. Le module de RAD vous offre Cloud SQL géré, Secret Manager et Cloud Monitoring pour les frais de module plus l'utilisation de Google Cloud ci-dessus.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Cal.diy s'exécute dans **un projet géré par RAD pour vous**, la suppression de l'ensemble du projet — plutôt que la suppression de ce seul module — dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google le conserve, récupérable, pendant 30 jours et, la facturation étant déjà dissociée, aucun frais n'est appliqué pendant cette attente. Contrairement à la suppression d'un module unique, cela ne détruit pas Cloud SQL, les machines virtuelles ou la ressource de calcul une par une : l'ensemble du projet s'arrête tout simplement.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions d'utilisation de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera utilisable après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **La restauration est une vérification, pas une reconstruction.** Dans un délai de 30 jours, le propriétaire du projet peut demander à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été individuellement détruit, cet Update retrouve les mêmes ressources déjà présentes, et un Update ne facture plus jamais les frais de module. Les updates sont inclus dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Prérequis.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), le restaurer vous-même dans les 30 jours (passé ce délai, Google le supprime définitivement) et respecter à nouveau le seuil d'admission du palier (100 crédits pour le palier sandbox utilisé dans la plupart des études et démos). Selon Google, la plupart des services sont à nouveau totalement opérationnels dans les 36 heures suivant une restauration.
- **Une lacune notable : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression douce Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours. Copiez une sauvegarde en dehors du projet (vers Google Drive ou un bucket externe au projet) avant la suppression s'il s'y trouve des éléments à conserver. Pour une installation par défaut sans données irremplaçables, cela n'a pas d'importance.

Source : [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects).

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que la fenêtre de restauration de 30 jours ci-dessus est passée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) : 110 crédits (11,00 $ US) au prix de la recharge. La suppression ne permet d'économiser de l'argent que si Cal.diy reste inutilisé pendant environ **4 jours ou plus** — dans votre propre projet, cela représente environ 2,85 $ US par jour, et dans un projet géré par RAD, c'est 61 crédits par jour.
- La majeure partie du coût d'exécution ici est généralement la base de données et/ou la VM ou le cluster de fichiers/cache partagé. Ils ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, donc la suppression de Cal.diy alors qu'une autre application partage le projet n'économise que la partie calcul de Cal.diy.
- **Conservez les données en premier.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de la supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de pause/restauration et la mise en garde sur le bucket de sauvegarde ; les prix changent, vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Cal.diy s'exécute sous forme de conteneur Next.js (Node.js) sur Cloud Run v2. Le déploiement relie
un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Service Next.js, 2 vCPU / 2 GiB par défaut, mise à l'échelle automatique basée sur les requêtes |
| Base de données | Cloud SQL for PostgreSQL 15 | Obligatoire — Cal.diy utilise l'ORM Prisma ciblant PostgreSQL |
| Stockage d'objets | Cloud Storage | Un bucket `data` provisionné par défaut |
| Secrets | Secret Manager | `NEXTAUTH_SECRET` et `CALENDSO_ENCRYPTION_KEY` générés automatiquement |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut, équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Sélectionner MySQL ou `NONE` provoque une erreur au démarrage.
- **La mise à l'échelle à zéro est activée par défaut** (`min_instance_count = 0`). Le premier démarrage
  de Cal.diy prend 4 à 5 minutes ; configurez `min_instance_count = 1` en production pour éviter
  la latence de démarrage à froid.
- **Une image de wrapper personnalisée est buildée par défaut.** `CalDiy_Common` définit toujours
  `image_source = "custom"` et fournit un Dockerfile. Le point d'entrée assemble
  `DATABASE_URL` à partir des variables d'environnement `DB_*` injectées par la plateforme,
  rendant la connexion robuste quelle que soit la version d'image déployée.
- **Quatre jobs d'initialisation s'exécutent au premier déploiement :** `db-init` (configuration de PostgreSQL),
  `db-migrate` (migrations du schéma Prisma), `seed-app-store` (alimentation de la table
  de l'app store Cal.diy), et `cal-prepare` (création du premier administrateur avant que le site ne soit
  public ; il ne fait rien sur un site qui possède déjà des utilisateurs). Tous sont idempotents.
- **`NEXTAUTH_SECRET` et `CALENDSO_ENCRYPTION_KEY`** sont générés automatiquement et
  stockés dans Secret Manager ; vous ne les définissez jamais en clair.
- **`NEXT_PUBLIC_WEBAPP_URL` et `NEXTAUTH_URL`** sont calculés automatiquement à partir de l'URL
  prévue du service Cloud Run. Surchargez-les via `environment_variables` en cas d'utilisation d'un domaine
  personnalisé.
- **`calcom/cal.diy` n'a pas de tag `latest`** — épinglez toujours `application_version` à une
  version publiée (par ex., `v6.2.0`).
- **Redis est désactivé par défaut.** Les sessions NextAuth.js sont stockées dans PostgreSQL.
  Activez Redis pour les déploiements multi-instances à haute concurrence.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont
rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Cal.diy {#a-cloud-run--the-caldiy-service}

Cal.diy s'exécute comme un service Cloud Run v2 qui s'adapte automatiquement en fonction de la charge de requêtes entre le nombre minimal et maximal d'instances. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements sûrs.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Cal.diy stocke toutes les données de l'application (réservations, utilisateurs, plannings, intégrations) dans une instance Cloud SQL pour PostgreSQL 15 gérée. Le service se connecte de manière privée via le **Cloud SQL Auth Proxy** sur un socket Unix (pas d'adresse IP publique). Lors du premier déploiement, une séquence de jobs Cloud Run crée la base de données et l'utilisateur, exécute les migrations de schéma Prisma et initialise l'App Store.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage {#c-cloud-storage}

Un bucket Cloud Storage par défaut (suffixe `data`) est provisionné et le compte de service
se voit accorder l'accès automatiquement. Cal.diy ne nécessite pas de stockage NFS partagé par
défaut — la base de données stocke tout l'état des réservations.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/          # bucket name is in the Outputs
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse, NFS et CMEK.

### D. Secret Manager {#d-secret-manager}

`NEXTAUTH_SECRET` (signature de session NextAuth.js) et `CALENDSO_ENCRYPTION_KEY` (chiffrement des données Cal.diy) sont générés automatiquement et stockés en tant que secrets Secret Manager. Le mot de passe de la base de données est également géré ici. Les secrets sont injectés dans le service au moment de l'exécution ; le texte en clair n'apparaît jamais dans la configuration.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### E. Réseau et entrée {#e-networking--ingress}

Le service est accessible par son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peuvent être superposés ; les paramètres d'entrée et de sortie VPC contrôlent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les journaux de conteneurs sont envoyés à Cloud Logging ; les métriques Cloud Run et Cloud SQL sont envoyées à Cloud Monitoring, avec des tests de disponibilité et des stratégies d'alerte facultatifs.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Cal.diy {#3-caldiy-application-behaviour}

- **Séquence d'initialisation du premier déploiement.** Trois Cloud Run Jobs s'exécutent dans l'ordre
  avant que le service ne traite le trafic :

  | Job | Image | Objectif |
  |---|---|---|
  | `db-init` | `postgres:15-alpine` | Crée la base de données PostgreSQL et l'utilisateur, et octroie les privilèges |
  | `db-migrate` | Image de l'app Cal.diy | Exécute `prisma migrate deploy` pour appliquer le schéma complet |
  | `seed-app-store` | Image de l'app Cal.diy | Initialise (seed) la table `App` avec les intégrations disponibles |

  Ces trois jobs sont idempotents et peuvent être relancés sans risque. Inspectez leurs exécutions :
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

- **Assemblage `DATABASE_URL`.** Le script de point d'entrée assemble `DATABASE_URL` et
  `DATABASE_DIRECT_URL` à partir des variables d'environnement `DB_*` au démarrage du conteneur, puis
  lance le serveur Next.js. Cela rend la connectivité à la base de données indépendante de la variante
  d'image déployée.

- **Sonde de démarrage (startup probe).** Les sondes de santé ciblent `/api/auth/session` (HTTP 200 lorsque NextAuth
  est prêt). `CalDiy_Common` définit une fenêtre de démarrage totale de 6 minutes
  (`initial_delay=180s`, `failure_threshold=18`, `period=10s`) pour s'adapter à
  `replace-placeholder.sh` (~2,5 min), `db-migrate` (~60s) et `seed-app-store`
  (~30s) qui s'exécutent au premier démarrage au sein du `start.sh` du conteneur.

- **Routage de l'URL publique.** `NEXT_PUBLIC_WEBAPP_URL` et `NEXTAUTH_URL` sont calculés
  automatiquement à partir de l'URL prédite du service Cloud Run. Surchargez les deux dans `environment_variables`
  lorsque vous utilisez un domaine personnalisé afin que les redirections OAuth et les liens de réservation pointent vers le bon
  hôte.

- **L'administrateur est créé pour vous.** Sur un nouveau site, le job `cal-prepare` crée le compte
  à partir de `admin_email` avec un mot de passe généré avant que le site ne soit public. Lisez le mot de passe dans le
  secret désigné dans la sortie `admin_password_secret` :

  ```bash
  gcloud secrets versions access latest --project="$PROJECT" --secret="<admin_password_secret>"
  ```

  Connectez-vous à l'URL du service avec `admin_email` et ce mot de passe, puis modifiez-le. cal.com n'ouvre ses pages
  d'administration qu'après l'activation de l'authentification à deux facteurs (**Settings → Security**) et une nouvelle connexion.
  Un site qui possède déjà des utilisateurs n'est pas modifié. Si un site a été installé avant l'existence de ce job et que
  personne n'a ouvert sa page de configuration, le job crée l'administrateur lors de la prochaine mise à jour.

- **Les visiteurs ne peuvent pas s'inscrire.** Un nouveau site refuse les inscriptions ; c'est l'administrateur qui invite les utilisateurs.
  Pour ouvrir les inscriptions, ajoutez `NEXT_PUBLIC_DISABLE_SIGNUP = "false"` à `environment_variables`. Un site existant
  est fermé de la même manière lors de sa prochaine mise à jour ; les comptes existants demeurent.

- **E-mail (SMTP).** Cal.diy utilise le SMTP pour les confirmations de réservation, les avis d'annulation,
  les rappels et les réinitialisations de mot de passe. Définissez `EMAIL_SERVER_HOST`, `EMAIL_SERVER_PORT`,
  `EMAIL_SERVER_USER` et `EMAIL_FROM` dans `environment_variables` et stockez
  `EMAIL_SERVER_PASSWORD` en tant que référence `secret_environment_variables` avant la mise en production.
  Les anciens noms `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` et `SMTP_PASSWORD` sont toujours
  acceptés et transmis sous les nouveaux noms.

- **Rappels et e-mails de flux de travail (workflows).** Deux jobs planifiés appellent les traitements temporels de cal.com avec une
  clé générée par le module dans Secret Manager : un toutes les 5 minutes (rappels, e-mails de flux de travail, webhooks planifiés,
  file d'attente des tâches) et un par jour (nettoyage). Un rappel est par conséquent émis avec un retard pouvant aller jusqu'à 5 minutes.
  Ces traitements nécessitent des paramètres de messagerie fonctionnels. Ne définissez `cron_api_key` que si vous souhaitez utiliser votre propre clé.

- **Processeur entre les requêtes.** Les deux jobs planifiés réveillent le service, de sorte que les traitements temporels ne nécessitent pas de conteneur
  en cours d'exécution. Si vous ajoutez des traitements qui s'exécutent sans requête, définissez `cpu_always_allocated = true`
  et `min_instance_count = 1`. Cela augmente les coûts.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Cal.diy sont listés ; toute autre entrée est héritée de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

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
| `application_name` | `caldiy` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `Cal.com Scheduling` | Nom convivial affiché dans la console. |
| `description` | _(défini)_ | Description du service. |
| `application_version` | `v6.2.0` | Tag de version de l'image Cal.diy — **aucun tag `latest` n'existe**, toujours épingler à une version. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | `custom` construit l'image wrapper via Cloud Build (requis pour Cloud Run — assemble `DATABASE_URL`) ; `prebuilt` déploie directement l'image officielle. |
| `container_image` | `""` | Remplace l'URI de l'image du conteneur. Laisser vide pour utiliser la valeur par défaut. |
| `cpu_limit` | `2000m` | CPU par instance. |
| `memory_limit` | `2Gi` | Mémoire par instance ; augmenter à `4Gi` pour une charge multi-utilisateur en production. |
| `container_port` | `3000` | Port Next.js natif de Cal.diy. Ne pas modifier. |
| `execution_environment` | `gen2` | Gen2 recommandé ; requis pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Durée maximale par requête. |
| `enable_cloudsql_volume` | `true` | Proxy d'authentification Cloud SQL pour les connexions socket. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Cal.diy dans Artifact Registry. |
| `min_instance_count` | `0` | Instances minimales (0 = mise à l'échelle à zéro). Définir à `1` pour éviter la latence de démarrage à froid en production. |
| `max_instance_count` | `5` | Instances maximales. |
| `traffic_split` | `[]` | Répartir le trafic entre les révisions pour des déploiements échelonnés. Toutes les entrées doivent totaliser 100. |

### Groupe 5 — Contrôle d'accès et d'entrée {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Quels réseaux peuvent atteindre le service : `all`, `internal` ou `internal-and-cloud-load-balancing`. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Comment le trafic sortant est acheminé via le connecteur VPC. |
| `enable_iap` | `false` | Exiger la connexion Google via Identity-Aware Proxy. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Par défaut | Description |
|---|---|---|
| `environment_variables` | SMTP skeleton | Paramètres en clair. Définissez `EMAIL_SERVER_HOST`, `EMAIL_SERVER_PORT`, `EMAIL_SERVER_USER`, `EMAIL_FROM` ici. Définissez également `NEXT_PUBLIC_WEBAPP_URL` dès qu'un domaine personnalisé est connu. |
| `secret_environment_variables` | `{}` | Correspondance variable d'environnement → nom du secret Secret Manager. À utiliser pour `EMAIL_SERVER_PASSWORD`. |
| `secret_propagation_delay` | `30` | Nombre de secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Période de notification de rotation pour Secret Manager. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Expression cron pour les sauvegardes automatisées (UTC). |
| `backup_retention_days` | `7` | Rétention ; à augmenter pour la production ou la conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restaurer à partir d'une sauvegarde lors du déploiement. Définissez `false` après une importation réussie. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site sur lequel vous restaurez : les clés du site ayant effectué la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie des données conservées par cette application est stockée sous une clé générée par ce module et conservée dans un secret du site (la sortie `data_key_secrets` l'indique) — `CALENDSO_ENCRYPTION_KEY` : les identifiants des calendriers et applications connectés ainsi que les secrets de double authentification des utilisateurs. Cette clé ne figure pas dans une sauvegarde. Chaque sauvegarde en consigne l'empreinte, et une restauration sur un site doté d'une autre clé s'interrompt avant d'effectuer le moindre changement et indique la marche à suivre. Conservez la valeur là où vous stockez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et transmettez-la au site sur lequel vous effectuez la restauration lors de son premier déploiement : `restore_data_keys = { CALENDSO_ENCRYPTION_KEY = "..." }`. Une clé n'est prise en compte que lors de la création du secret du site ; sur un site existant, ce paramètre ne modifie rien. Détails : le guide App_CloudRun, section « Clés après une restauration » (Keys after a restore).

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard Cloud Build / Cloud Deploy pour App_CloudRun — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : les données actuelles du site restent là où elles sont et ne sont pas copiées.

### Groupe 9 — Scripts SQL personnalisés {#group-9--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécutez du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_CloudRun](App_CloudRun.md).

### Groupe 10 — Équilibreur de charge, CDN et rétention d'images {#group-10--load-balancer-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner un équilibreur de charge HTTPS global avec Cloud Armor WAF. Requis pour les domaines personnalisés et la protection DDoS. |
| `admin_ip_ranges` | `[]` | CIDR exemptés des règles WAF. |
| `application_domains` | `[]` | Noms d'hôtes personnalisés pour l'équilibreur de charge externe. Lorsque défini, mettez également à jour `NEXT_PUBLIC_WEBAPP_URL` et `NEXTAUTH_URL`. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'équilibreur de charge. Nécessite `enable_cloud_armor`. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner le bucket `data` par défaut. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Buckets supplémentaires à provisionner. |
| `enable_nfs` | `false` | NFS n'est pas requis pour Cal.diy. Activer uniquement si un stockage partagé personnalisé est nécessaire (nécessite `gen2`). |
| `gcs_volumes` | `[]` | Montages GCS Fuse. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe — ne pas modifier. Cal.diy nécessite PostgreSQL. |
| `db_name` | `calcom` | Nom de la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `calcom` | Utilisateur de l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16-64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off | Rotation du mot de passe de la base de données. |
| `db_host_env_var_name` / `db_name_env_var_name` / `db_user_env_var_name` / `db_port_env_var_name` / `service_url_env_var_name` | `""` | Noms de variables d'environnement alias en plus des variables standard `DB_*`. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser les jobs intégrés `db-init`, `db-migrate` et `seed-app-store`. |
| `cron_jobs` | `[]` | Jobs Cloud Run récurrents déclenchés par Cloud Scheduler. Ajoutés aux deux jobs de rappel inclus dans le module. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/auth/session`, initial_delay=180s, failure_threshold=18 | Fenêtre généreuse pour le `start.sh` du premier démarrage (réécriture d'URL + migrations + initialisation). |
| `liveness_probe` | HTTP `/api/auth/session`, initial_delay=60s | Sonde de vivacité après le démarrage. |
| `uptime_check_config` | désactivé, chemin `/api/auth/session` | Test de disponibilité Cloud Monitoring. |
| `alert_policies` | `[]` | Stratégies d'alerte métrique. |

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Utiliser Redis pour la mise en cache des sessions. Recommandé lorsque `max_instance_count > 1`. |
| `redis_host` | `""` | Point de terminaison Redis. Requis lorsque `enable_redis = true`. |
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

Renvoyées en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | URLs du service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du balanceur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager avec le mot de passe généré du premier administrateur (admin_email) |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_15` | Critique | Cal.diy nécessite PostgreSQL avec Prisma ; MySQL ou `NONE` interrompt les migrations de schéma et le démarrage. |
| `container_port` | `3000` | Critique | Le serveur Next.js de Cal.diy écoute sur le port 3000 ; toute autre valeur perturbe les sondes de santé de Cloud Run et le routage du trafic. |
| `enable_cloudsql_volume` | `true` | Critique | Cal.diy se connecte via un socket Unix ; la désactivation supprime le socket et toutes les connexions à la base de données échouent. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `application_version` | version épinglée | Critique | `calcom/cal.diy` n'a pas de tag `latest` ; une version invalide fait échouer la récupération de l'image. |
| `NEXT_PUBLIC_WEBAPP_URL` | correspondre à l'URL publique | Critique | Cal.diy l'intègre dans les blocs statiques Next.js via `replace-placeholder.sh` ; une non-correspondance rompt les callbacks OAuth et les liens de réservation. |
| `NEXTAUTH_URL` | correspondre à l'URL publique | Critique | NextAuth valide les URI de redirection OAuth par rapport à ceci ; une non-correspondance bloque toutes les connexions. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activation sans `backup_file` valide fait échouer le job d'importation. Ne restaure que dans une base de données vide. Sur un site en cours d'exécution, l'importation s'arrête, rien n'est modifié et la mise à jour échoue. |
| `startup_probe.initial_delay_seconds` | `180` (via CalDiy_Common) | Élevé | Le `start.sh` de Cal.diy exécute la réécriture d'URL (~2,5 min) + les migrations Prisma + le remplissage (seed) avant de traiter les requêtes ; une fenêtre trop courte provoque une boucle de redémarrage. |
| `startup_probe.failure_threshold` | `18` à `period=10s` | Élevé | Donne environ 6 minutes au total ; réduire en dessous de 12 tue le conteneur avant la fin de l'initialisation. |
| `container_image_source` | `custom` | Élevé | Cloud Run nécessite l'image wrapper qui assemble `DATABASE_URL` ; l'utilisation de `prebuilt` sans le point d'entrée du wrapper laisse `DATABASE_URL` non défini et toutes les requêtes de base de données échouent. |
| `memory_limit` | `2Gi` minimum | Élevé | Le démarrage de Cal.diy (réécriture d'URL + migrations) nécessite ≥ 2 GiB ; des erreurs OOM (Out Of Memory) se produisent avant que l'application ne soit prête. |
| `enable_redis` | `true` pour le multi-instance | Élevé | Sans Redis, les sessions sont propres à chaque instance ; les utilisateurs sont déconnectés lors de la mise à l'échelle à zéro (scale-to-zero) ou de la rotation des instances. |
| `redis_host` | requis lorsque `enable_redis=true` | Élevé | Un `redis_host` vide avec Redis activé injecte une URL malformée ; les opérations de session échouent à l'exécution. |
| `min_instance_count` | `1` pour la production | Moyen | La mise à l'échelle à zéro est activée par défaut ; le démarrage à froid de Cal.diy (4 à 5 minutes) ajoute une latence inacceptable pour la planification en production. |
| `cpu_always_allocated` | `false` (par défaut) | Faible | Les rappels et les e-mails de workflow sont lancés par des jobs planifiés et n'en ont pas besoin. |
| `EMAIL_SERVER_HOST` / `EMAIL_FROM` | vraie configuration SMTP | Moyen | Sans SMTP valide, les confirmations de réservation, les rappels et les réinitialisations de mot de passe ne sont jamais envoyés. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Moyen | Si vous utilisez Memorystore Redis, son IP privée peut ne pas se trouver dans les plages VPC par défaut ; passez à `ALL_TRAFFIC` ou assurez un routage VPC correct. |
| `organization_id` | définir explicitement pour VPC-SC | Moyen | Le périmètre VPC-SC n'est activé que lorsque `organization_id` est défini ; `enable_vpc_sc = true` seul n'a aucun effet. |
| `execution_environment` | `gen2` | Moyen | `gen1` ne prend pas en charge les montages NFS ; si `enable_nfs = true`, `gen2` est requis. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité du service, dimensionnement et concurrence, trafic entrant (ingress) et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à Cal.diy partagée avec la variante GKE est décrite dans **[CalDiy_Common](CalDiy_Common.md)**.

<!-- related-guides -->

## Guides connexes {#related-guides}

- [Lab pratique : CalDiy sur Cloud Run](../labs/CalDiy_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Cal.diy sur GKE Autopilot](CalDiy_GKE.md) — la même application sur Kubernetes, pour quand vous avez besoin de l'autre cible de déploiement.
- [CalDiy_Common — Configuration d'application partagée](CalDiy_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Monica sur Google Cloud Run](Monica_CloudRun.md), [Radicale sur Google Cloud Run](Radicale_CloudRun.md), [ActualBudget sur Google Cloud Run](ActualBudget_CloudRun.md) dans la solution **Organiseur Personnel**.
