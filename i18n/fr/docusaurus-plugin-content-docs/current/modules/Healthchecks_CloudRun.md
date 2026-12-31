---
title: "Healthchecks on Google Cloud Run"
description: "Référence de configuration pour déployer Healthchecks sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Healthchecks_CloudRun.md @ 2ea88681 sha256:efd43614e2ec -->

# Healthchecks sur Google Cloud Run {#healthchecks-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Healthchecks_CloudRun.png" alt="Healthchecks on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Healthchecks est un service open source auto-hébergé de tâches cron et de surveillance de type heartbeat : des tâches planifiées envoient un signal (« ping ») en cas de succès (ou une tâche l'interroge régulièrement et Healthchecks surveille l'absence de ping) et il vous alerte par e-mail, Slack, SMS ou via l'une des plus de 100 autres intégrations lorsqu'un ping est en retard ou manquant. Ce module déploie Healthchecks sur **Cloud Run v2** par-dessus le socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Healthchecks et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité du service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Healthchecks sur RAD, et comment cela se compare {#what-healthchecks-costs-on-rad-and-how-that-compares}

**Exécuter Healthchecks sur Cloud Run dans votre propre projet Google Cloud coûte environ 115,17 $/mois en frais Google Cloud**, en plus de frais de module RAD uniques de 75 crédits prélevés une seule fois au moment du déploiement. Healthchecks est l'une des rares applications de cette liste à disposer d'un SaaS hébergé officiel géré par le même projet — Healthchecks.io — ce qui permet une comparaison directe et nominative. Dans un projet géré par RAD, les frais de module tombent à 67,5 crédits (10 % de moins) et le coût de fonctionnement est facturé en crédits à l'heure au lieu d'être facturé directement par Google — voir [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous pour le seul avantage géré par qu'un VPS auto-hébergé ne peut pas égaler — ou consultez le [guide GKE](Healthchecks_GKE.md) si vous préférez l'exécuter sur Kubernetes.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (unique) | 75 crédits | 67.5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien en cas de suppression ou de build échoué (jusqu'à 10 builds échoués par jour UTC). Les sessions de lab et les projets clients font exception : le temps de build leur est toujours facturé à la minute | Identique |
| Coût de fonctionnement Google Cloud | 115,17 $/mois, facturé par Google au tarif public | ~84 crédits/jour, facturés au tarif public majoré de la marge de RAD |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première qui réussit ; jamais pour une session de lab ni un projet client).

**Coût de fonctionnement par défaut dans votre propre projet**

| Ressource | US$/mois (tarif public Google, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 0,5 GiB (alwaysOn) | 44,72 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| **Total** | **115,17 $** |

### Comment cela se compare {#how-it-compares}

- **Tarification propre de Healthchecks.io (vérifiée depuis sa page de tarification le 8 octobre 2026) : Hobbyist à 0 $/mois, Supporter à 5 $/mois, Business à 20 $/mois et Business Plus à 80 $/mois** (les deux forfaits payants proposent également une réduction de 20 % en cas de paiement annuel).
- Le coût de fonctionnement sur votre propre projet avec RAD inclut ici une instance Cloud SQL Postgres dédiée et un petit serveur de fichiers NFS, que les paliers hébergés de Healthchecks.io intègrent dans leur propre infrastructure au lieu de vous les facturer séparément.
- Une alternative en VPS autogéré : Hetzner CPX22 (2 vCPU / 4 Go) coûte environ 24 $/mois, un Droplet DigitalOcean 2 vCPU / 4 Go est au même tarif de 24 $/mois, et une instance GCP Compute Engine e2-standard-2 (2 vCPU / 8 Go) coûte environ 49 $/mois — moins cher que la pile gérée de RAD et que le palier Business de Healthchecks.io, mais sans aucun des correctifs, sauvegardes gérées ou outils de surveillance inclus dans les deux autres options.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est le principal avantage d'un projet géré par RAD, et cela ne coûte rien lorsqu'il est en pause.
Supprimer un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — bénéficiant de la suppression réversible (soft delete) de 30 jours propre à Google. Contrairement à la suppression d'un module unique, cela ne détruit **pas** Cloud SQL, une quelconque VM ou la ressource de calcul une par une : le tout s'arrête simplement et rien n'est facturé pendant l'attente, car la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, on ne peut pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans les 30 jours et uniquement par le propriétaire du projet, demande à Google de réactiver le projet et rattache son compte de facturation, puis vous invite à lancer un Update sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été détruit individuellement, cet Update retrouve les mêmes ressources déjà présentes : il s'agit d'une vérification et non d'un re-build, et un Update ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela nécessite : vous devez être propriétaire du projet (et non d'un projet dont RAD gère seulement la facturation), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement — et la restauration est assimilée à la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours couvrir le plancher du palier (100 crédits pour le palier bac à sable utilisé pour la plupart des études et démonstrations conviennent). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

Un vrai manque : les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression réversible Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Healthchecks et que vous souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un bucket hors du projet) avant la suppression. Pour une installation par défaut sans élément irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois les 30 jours écoulés sur un projet géré par RAD, il n'y a pas de pause gratuite : la suppression supprime définitivement les ressources, et ramener Healthchecks implique de tout redéployer à partir de zéro. Cela coûte 75 crédits (les frais de module ; les builds sont inclus).

La suppression ne fait faire des économies que si Healthchecks devait par ailleurs rester inutilisé assez longtemps pour amortir ce coût de redéplication par rapport à son propre coût de fonctionnement — pour Healthchecks, cela représente environ 3 jours ou plus. La majeure partie de ce coût de fonctionnement provient généralement de la base de données (et, lorsque ce module en utilise un, de la machine virtuelle serveur de fichiers partagée ou du cluster GKE) — ceux-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise, de sorte que supprimer cette application alors qu'une autre partage le projet ne permet d'économiser que sa propre part de ressources de calcul.

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, pensez donc à copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab (lab sessions), pour la formation : un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie pour le sien.
Tout est supprimé à la fin de la session et les crédits inutilisés sont restitués au formateur.

Environnements gérés (Managed Environments), pour les cabinets de conseil : un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle directement avec le client. Si le solde du portefeuille faibli, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire remet le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics de l'API Cloud Billing de Google ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres de RAD et les estimations de crédits journaliers ; [documentation Google sur la suppression et la restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations concernant la pause et la restauration ; [https://healthchecks.io/pricing/](https://healthchecks.io/pricing/) pour les chiffres de Healthchecks.io cités ci-dessus, vérifiés le 8 octobre 2026.

## 1. Vue d'ensemble {#1-overview}

Healthchecks s'exécute sous forme de conteneur Django/uWSGI sur Cloud Run v2. Le déploiement assemble un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service uWSGI, 1 vCPU / 512 Mo par défaut, toujours actif (pas de réduction à zéro) |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — la variable d'env `DB` est explicitement définie sur `postgres`, contournant le repli SQLite de l'image |
| Secrets | Secret Manager | `SECRET_KEY` et mot de passe administrateur initial générés automatiquement ; mot de passe de base de données |
| Trafic entrant | URL Cloud Run | URL par défaut `run.app` ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître dès le départ :**

- **PostgreSQL 15 est obligatoire**, et `DB = "postgres"` est explicitement défini. L'image en amont se rabat sinon silencieusement sur une base de données SQLite locale au conteneur jetable sans aucune erreur — la même catégorie de piège déjà documentée dans ce catalogue pour Wallabag.
- **L'image de conteneur est réellement pré-construite** (`healthchecks/healthchecks`) — `container_image_source` utilise par défaut `"prebuilt"` et aucune étape Cloud Build ne s'exécute.
- **`cpu_always_allocated = true` et `min_instance_count = 1` par défaut** — la boucle d'arrière-plan `sendalerts`/`sendreports` qui détecte les contrôles manqués et déclenche des alertes est colocalisée dans le même conteneur et s'exécute en continu, indépendamment des requêtes HTTP entrantes (le même schéma que pour n8n/Kestra). Selon la facturation basée sur les requêtes que ce catalogue applique par défaut pour la plupart des applications, cette boucle serait ralentie presque à zéro entre les requêtes et pourrait cesser silencieusement de remarquer les contrôles manqués.
- **Pas de point de terminaison de santé dédié.** Les sondes de démarrage/vivacité ciblent `/` (la page de connexion publique). `ALLOWED_HOSTS = "*"` est configuré de sorte que l'en-tête Host de la sonde interne de la plateforme ne soit jamais rejeté par la validation d'hôte de Django.
- **Le compte administrateur initial est amorcé une seule fois**, et ne s'auto-Répare pas. Un job d'initialisation `admin-bootstrap` exécute les migrations et crée le superutilisateur (`admin_email` / un mot de passe Secret Manager généré) via la commande standard `createsuperuser --noinput` de Django. Relancer le job est une opération sans effet secondaire (no-op) sans risque si le compte existe déjà.
- **Les e-mails sortants constituent un espace réservé par défaut.** `DEFAULT_FROM_EMAIL` utilise par défaut `healthchecks@example.org`. Configurez de réels paramètres `EMAIL_HOST`/`EMAIL_HOST_USER`/`EMAIL_HOST_PASSWORD` après le déploiement ou les alertes ne pourront pas être délivrées.
- **Pas de Redis, pas de stockage d'objets.** Healthchecks stocke tout l'état — vérifications, pings, utilisateurs, configuration des alertes — uniquement dans PostgreSQL.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Healthchecks {#a-cloud-run--the-healthchecks-service}

Healthchecks s'exécute en tant que service Cloud Run v2. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements en douceur.

- **Console :** Cloud Run → sélectionnez le service pour accéder aux révisions, au trafic, aux journaux et aux métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Healthchecks stocke toutes les données de l'application (vérifications, pings, intégrations, utilisateurs, historique des alertes) dans une instance gérée Cloud SQL pour PostgreSQL 15. Le service se connecte en privé via le **Cloud SQL Auth Proxy** sur un socket Unix ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, des jobs d'initialisation créent la base de données/le rôle de l'application et amorcent le compte administrateur initial.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Secret Manager {#c-secret-manager}

Deux valeurs cryptographiques sont générées automatiquement et stockées dans Secret Manager : `SECRET_KEY` (clé de signature de session/CSRF Django) et `ADMIN_PASSWORD` (le mot de passe initial du superutilisateur, amorcé une seule fois). Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~healthchecks"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails relatifs à l'injection et à la rotation.

### D. Réseau et ingress {#d-networking--ingress}

Le service est accessible via son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, Cloud CDN et Cloud Armor peut être superposé.

- **Console :** Cloud Run (URL du service) ; Network services (Services réseau) → Load balancing (Équilibrage de charge).
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

Les journaux de conteneur (y compris les workers d'arrière-plan `sendalerts`/`sendreports`, qui écrivent dans le même flux stdout que le serveur web) affluent vers Cloud Logging ; les métriques de Cloud Run et Cloud SQL affluent vers Cloud Monitoring, avec des tests de disponibilité et des règles d'alerte optionnels.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Healthchecks {#3-healthchecks-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job d'initialisation `db-init` s'exécute en utilisant `postgres:15-alpine`. Il se connecte via le Cloud SQL Auth Proxy et crée de manière idempotente le rôle et la base de données de l'application. Le job peut être relancé en toute sécurité.
- **Amorçage du compte administrateur.** Le job `admin-bootstrap` (utilisant l'image Healthchecks elle-même) exécute `manage.py migrate --noinput`, puis `manage.py
  createsuperuser --noinput --username admin --email <admin_email>` (mot de passe issu d'un secret Secret Manager généré). Étant donné que les jobs d'initialisation Cloud Run s'exécutent strictement avant la création du Service principal — et qu'un job invoque directement la commande du conteneur en contournant la propre chaîne de démarrage `uwsgi.ini` de l'image — le job exécute sa propre migration d'abord plutôt que de supposer que le schéma existe déjà.
- **Les migrations de base de données s'exécutent également à chaque démarrage normal de conteneur** du service principal (l'élément `uwsgi.ini` de l'image intègre `hook-pre-app = exec:./manage.py migrate`), de sorte que la mise à niveau de `application_version` applique automatiquement les modifications de schéma.
- **La boucle d'arrière-plan `sendalerts`/`sendreports` est colocalisée dans le même conteneur**, démarrée automatiquement par la propre commande `uwsgi.ini` de l'image aux côtés du serveur web (entrées `attach-daemon`) — aucun service worker distinct n'est déployé. C'est cette boucle qui détecte réellement les contrôles manqués et envoie les alertes, et elle nécessite que le conteneur soit à la fois en cours d'exécution (`min_instance_count =
  1`) et doté de ressources CPU allouées (`cpu_always_allocated = true`) pour fonctionner de manière fiable.
- **Chemin de santé (Health path).** Les sondes de démarrage et de vivacité ciblent `/` — Healthchecks ne possède pas de point de terminaison de santé dédié ; la page de connexion racine répond toujours sans authentification et renverrait une erreur 500 (pas de rendu) si la connexion à la base de données était rompue.
- **Connexion, pas d'inscription.** Le module définit `REGISTRATION_OPEN=False` par défaut (`registration_open = false`), de sorte que la page de connexion ne propose pas d'inscription ; le seul compte est celui amorcé par `admin-bootstrap`. Définissez `registration_open = true` pour permettre à quiconque accédant au site de créer un compte.
- **Inspecter l'exécution du job :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Healthchecks sont répertoriés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `healthchecks` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Healthchecks` | Nom explicite affiché dans la console. |
| `admin_email` | `admin@example.com` | E-mail/nom d'utilisateur du superutilisateur initial, amorcé une seule fois. |
| `registration_open` | `false` | Indique si toute personne accédant au site peut créer un compte sur la page de connexion (REGISTRATION_OPEN). Désactivé par défaut : seul l'administrateur créé par le module peut se connecter, et d'autres personnes sont invitées à rejoindre un projet depuis l'intérieur de l'application. Définissez sur true pour un service public où des inconnus peuvent s'inscrire ; l'inscription envoie un e-mail, ce qui nécessite également les paramètres de messagerie (EMAIL_HOST et associés). |
| `default_from_email` | `healthchecks@example.org` | Adresse d'expéditeur fictive jusqu'à ce qu'un véritable SMTP soit configuré. |

> Un site initialement installé avant la version 13.8 conserve l'administrateur avec lequel il a été créé. Sauf si vous aviez
> saisi une autre adresse, il s'agit de `admin@techequity.cloud`.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_image_source` | `prebuilt` | L'image officielle ne nécessite aucun build personnalisé. |
| `container_image` | `""` | Laissez vide pour utiliser `healthchecks/healthchecks:<application_version>`. |
| `container_port` | `8000` | Le serveur uWSGI de l'image en amont écoute ici (`docker/uwsgi.ini`). |
| `min_instance_count` | `1` | Maintient la boucle d'alerte toujours active (always-on) au chaud. Définir `0` risque de rater des alertes en période d'inactivité. |
| `max_instance_count` | `1` | Une seule instance suffit ; la boucle d'alerte n'est pas conçue pour une coordination multi-instance. |
| `cpu_always_allocated` | `true` | Requis pour que la boucle d'alerte intégrée s'exécute de manière fiable entre les requêtes. |
| `enable_cloudsql_volume` | `true` | Socket Unix du Cloud SQL Auth Proxy — `DB_HOST` est un paramètre libpq/psycopg distinct, de sorte que le répertoire du socket fonctionne tel quel. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Configurez `EMAIL_HOST`/`EMAIL_PORT`/`EMAIL_HOST_USER` ici pour une livraison réelle des alertes. Ne définissez pas `DB`, `SECRET_KEY` ou `DB_*` — injectés automatiquement. |
| `secret_environment_variables` | `{}` | À utiliser pour `EMAIL_HOST_PASSWORD` ou d'autres identifiants SMTP sensibles. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Valeur par défaut héritée. Healthchecks n'a pas besoin de système de fichiers partagé, définissez-le donc sur `false` lors du déploiement. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Valeur par défaut générique du socle ; non utilisée par l'application elle-même. |

### Groupe 12 — Base de données {#group-12--database}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixé ; MySQL/SQLite ne sont pas câblés via ce module. |
| `application_database_name` | `healthchecks_db` | Immuable après le premier déploiement. |
| `application_database_user` | `healthchecks_user` | Mot de passe généré automatiquement dans Secret Manager. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser les jobs intégrés `db-init` + `admin-bootstrap`. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/` délai de 60s | Aucun point de terminaison de santé dédié n'existe ; `/` correspond à la page de connexion publique. |
| `liveness_probe` | HTTP `/` délai de 30s | Même justification. |

### Groupe 21 — Redis {#group-21--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Non utilisé — Healthchecks ne possède pas d'intégration Redis documentée. |

---

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que cette application conserve dépend d'une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `SECRET_KEY` : une valeur de contrôle des clés d'API des projets, de sorte que les clés créées auparavant cessent de fonctionner sous un autre ; les adresses de ping ne sont pas affectées. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde la mentionne dans son journal. Une restauration ne s'arrête pas pour elle : avec une autre clé, tout le reste est présent, seule cette partie ne l'est pas. Conservez la valeur là où vous gardez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous effectuez la restauration lors de son premier déploiement : `restore_data_keys = { SECRET_KEY = "..." }`. Une clé n'est attribuée que lorsque le secret du site est créé ; sur un site existant, le paramètre ne change rien. Détails : le guide App_CloudRun, section « Clés après une restauration ».

## 5. Sorties {#5-outputs}

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `initialization_jobs` | Noms des jobs d'installation. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (connectez-vous avec admin_email, par défaut admin@example.com). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `DB` (défini auto.) | `"postgres"` | Critique | Si par mégarde non défini, l'application utilise silencieusement une base de données SQLite locale jetable — les vérifications et l'historique des alertes disparaissent à chaque redémarrage, sans aucune erreur. |
| `min_instance_count` / `cpu_always_allocated` | `1` / `true` | Élevé | La réduction à zéro ou le passage à une facturation basée sur les requêtes ralentit la boucle colocalisée `sendalerts` entre les requêtes, de sorte que les contrôles manqués peuvent passer inaperçus en silence. |
| `ADMIN_PASSWORD` (généré auto.) | Récupérer une fois, faire pivoter via l'UI ensuite | Moyen | Le mot de passe amorcé n'est défini que lors du PREMIER run `admin-bootstrap` réussi ; relancer le job ne le met pas à jour. |
| `DEFAULT_FROM_EMAIL` / variables SMTP | Configurer un véritable SMTP après le déploiement | Élevé | Laissé sur la valeur par défaut fictive, `sendalerts` consigne les erreurs de livraison dans les journaux au lieu d'avertir réellement quiconque d'un contrôle manqué. |
| `ALLOWED_HOSTS` (défini auto. sur `"*"`) | Conserver tel quel sauf raison spécifique | Faible | Désactiver entièrement la validation des en-têtes Host de Django est un compromis accepté ici pour maintenir le fonctionnement des sondes de santé de la plateforme ; Healthchecks ne possède pas d'autre modèle de sécurité basé sur l'en-tête Host. |
| `application_database_name` / `application_database_user` | Définir une fois | Critique | Immuable après le premier déploiement ; renommer recrée la base de données/l'utilisateur et détruit toutes les données. |
| `container_image_source` | `prebuilt` | Critique | Passer à `custom` sans Dockerfile dans `Healthchecks_Common/scripts` fait échouer le build — Healthchecks ne comporte aucun script de build personnalisé par conception. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle et concurrence, trafic entrant et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration de l'application spécifique à Healthchecks partagée avec la variante GKE est décrite dans **[Healthchecks_Common](Healthchecks_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Healthchecks sur Cloud Run](../labs/Healthchecks_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Healthchecks sur GKE Autopilot](Healthchecks_GKE.md) — la même application sur Kubernetes, pour lorsque vous avez besoin de l'autre cible de déploiement.
- [Healthchecks Common — Shared Application Configuration](Healthchecks_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Loki on Google Cloud Run](Loki_CloudRun.md), [Grafana on Google Cloud Run](Grafana_CloudRun.md), [GlitchTip on Google Cloud Run](GlitchTip_CloudRun.md), [GoAlert on Google Cloud Run](GoAlert_CloudRun.md) dans la solution **Security Monitoring & Response**.
