---
title: "WriteFreely sur Google Cloud Run"
description: "Référence de configuration pour déployer WriteFreely sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/WriteFreely_CloudRun.md @ 2ea88681 sha256:1fda9b928716 -->

# WriteFreely sur Google Cloud Run {#writefreely-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/WriteFreely_CloudRun.png" alt="WriteFreely sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

WriteFreely est une plateforme de blog open source, minimaliste et fédérée, écrite en Go — une alternative légère à Medium pour publier des écrits soignés, sans distraction. Ce module déploie WriteFreely sur **Cloud Run v2**, par-dessus le socle [App_CloudRun](App_CloudRun.md) qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par WriteFreely ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité du service, trafic entrant et répartition de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, référez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte WriteFreely sur RAD et comment cela se compare {#what-writefreely-costs-on-rad-and-how-that-compares}

**Exécuter WriteFreely sur Cloud Run dans votre propre projet Google Cloud coûte environ 70,19 $/mois en frais Google Cloud**, auxquels s'ajoute des frais de module RAD uniques de 110 crédits facturés au moment du déploiement. WriteFreely nécessite une base de données MySQL en arrière-plan, ce qui, avec le service Cloud Run, représente la majeure partie de ces 70,19 $. Dans un projet géré par RAD, les frais de module tombent à 99 crédits (10 % de moins) et le coût d'exécution est facturé à l'heure en crédits plutôt que directement par Google — consultez la section [Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous pour découvrir l'avantage unique d'un projet géré par RAD qu'un VPS auto-hébergé ne peut égaler, ou consultez le [guide GKE](WriteFreely_GKE.md) si vous préférez l'exécuter sur Kubernetes.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (unique) | 110 crédits | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué (jusqu'à 10 builds échoués par jour UTC). Les sessions de lab et les projets clients font exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | 70,19 $/mois, facturé par Google au tarif public | ~61 crédits/jour, facturés au tarif public majoré de la marge de RAD |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | USD/mois (tarif public Google, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 2 Go (scaleToZero) | 13,16 $ |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| **Total** | **70,19 $** |

### Comment cela se compare {#how-it-compares}

- write.as, géré par la même équipe que WriteFreely, est la version hébergée officielle de ce logiciel : sa [page de tarifs](https://write.as/pricing) (consultée le 8 octobre 2026) indique un niveau gratuit (free tier), une offre Pro à 6 $/mois (annuel) ou 9 $/mois (mensuel) pour un maximum de trois blogs avec thèmes personnalisés, et une offre Team à 25 $/mois (annuel) ou 30 $/mois (mensuel) pour des publications partagées et collaboratives.
- L'offre Pro est moins chère que le coût d'exécution de 70,19 $/mois sur votre propre projet avec RAD car il s'agit d'un service mutualisé multi-tenant ; le module RAD offre quant à lui à WriteFreely son propre service Cloud Run et sa propre base de données Cloud SQL dédiés, ce qui importe dès lors que vous souhaitez un contrôle total sur les données, la disponibilité et l'identité de fédération plutôt qu'un hébergeur mutualisé.
- Une alternative sur VPS nu (bare-VPS) fonctionne également : une instance Hetzner ou DigitalOcean 2 vCPU / 4 Go à environ 24 $/mois, ou une instance GCP Compute Engine e2-standard-2 à environ 49 $/mois, suffit pour auto-héberger WriteFreely et MySQL ensemble — moins cher en termes monétaires que RAD, mais sans aucun des avantages de sauvegardes gérées, de correctifs ou de surveillance fournis par RAD.

### Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage phare d'un projet géré par RAD, et cela ne coûte rien pendant la pause.
La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — bénéficiant de la suppression différée (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression d'un module unique, cela ne supprime **pas** Cloud SQL, une quelconque machine virtuelle ou les ressources de calcul une par une : tout le projet s'arrête simplement, et rien n'est facturé pendant son inactivité, puisque la facturation a déjà été dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions d'utilisation de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera utilisable après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de supprimer un projet, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à exécuter une mise à jour (Update) sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été individuellement détruit, cette mise à jour constate que les mêmes ressources sont déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Prérequis : vous devez être propriétaire du projet (et non d'un projet dont RAD gère seulement la facturation), vous devez effectuer la restauration vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement —, et la restauration est traitée comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil minimum du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études et démos). Google indique que la plupart des services fonctionnent de nouveau pleinement dans les 36 heures suivant une restauration.

Une limite concrète : les sauvegardes nocturnes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression différée Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé WriteFreely et que vous souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (vers Google Drive, ou un seau en dehors du projet) avant de procéder à la suppression. Pour une installation par défaut sans élément irremplaçable, cela n'a pas d'importance.

### Ne payer que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois les 30 jours écoulés sur un projet géré par RAD, il n'y a pas de pause gratuite — la suppression supprime définitivement les ressources, et ramener WriteFreely implique de tout redéployer à partir de zéro. Cela coûte 110 crédits (les frais de module ; les builds sont inclus).

La suppression ne permet de faire des économies que si WriteFreely devait autrement rester inutilisé assez longtemps pour amortir ce coût de redéploiement par rapport à son propre coût d'exécution — pour WriteFreely, cela représente environ 5 jours ou plus. La majeure partie de ce coût d'exécution provient généralement de la base de données — elle ne s'arrête que lorsque plus rien dans le projet ne l'utilise, de sorte que supprimer cette application alors qu'une autre partage le projet n'économise que sa propre part de calcul.

Préservez d'abord vos données : les sauvegardes nocturnes vont dans un seau situé au sein du déploiement et sont supprimées avec lui ; copiez donc la dernière sauvegarde à l'extérieur avant de supprimer si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab (pour la formation) : un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur construit un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance l'ensemble des places, soit chaque participant paie pour son propre compte.
Tout est supprimé à la fin de la session et les crédits inutilisés sont restitués au formateur.

Environnements gérés (pour les sociétés de conseil) : un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement ses comptes avec le client. Si le portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** prix publics de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres de RAD et les estimations de crédits journaliers ; [documentation Google sur la suppression et la restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations concernant la pause et la restauration. Prix des formules write.as provenant de [write.as/pricing](https://write.as/pricing), vérifiés le 8 octobre 2026.

## 1. Vue d'ensemble {#1-overview}

WriteFreely s'exécute sous la forme d'un conteneur Go unique sur Cloud Run v2. Le déploiement assemble un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Service Go, 1 vCPU / 2 Go par défaut, mise à l'échelle automatique serverless ; scale-to-zero activé |
| Base de données | Cloud SQL pour MySQL 8.0 | Obligatoire — le module fixe `MYSQL_8_0` ; accessible via **TCP en IP privée** |
| Stockage d'objets | Cloud Storage | Un seau de données `writefreely-uploads` dédié provisionné automatiquement |
| Secrets | Secret Manager | Trois secrets de clés AES-256 générés automatiquement ; le mot de passe généré de l'administrateur ; le mot de passe de la base de données |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **MySQL 8.0 est le moteur figé.** `database_type = MYSQL_8_0` est défini par la couche d'application partagée. En amont, WriteFreely prend également en charge SQLite et PostgreSQL, mais ce module standardise sur Cloud SQL pour MySQL.
- **Cloud SQL est accessible via TCP en IP privée, et non via un socket.** Sur Cloud Run `enable_cloudsql_volume = false` — `DB_HOST` correspond à l'IP privée de Cloud SQL et la configuration `go-sql-driver` de WriteFreely se connecte via du TCP simple (Cloud SQL MySQL accepte le TCP en IP privée non chiffré). Cela diffère de la variante GKE, qui utilise le conteneur secondaire (sidecar) Auth Proxy sur `127.0.0.1`.
- **Les trois clés AES-256 sont générées automatiquement** et stockées dans Secret Manager (`cookies-auth`, `cookies-enc`, `email-key`). Elles ne doivent **jamais** être pivotées après le premier démarrage — les pivoter déconnecte tous les utilisateurs et rend illisible toute donnée d'e-mail précédemment chiffrée.
- **Une image personnalisée est compilée, et non téléchargée pré-compilée.** `container_image_source = custom` : le wrapper léger de génération de configuration (qui rend `config.ini`, initialise les clés et exécute `writefreely db init`) est compilé par Cloud Build et poussé vers Artifact Registry.
- **Le scale-to-zero est activé par défaut** (`min_instance_count = 0`, `max_instance_count = 1`). Les démarrages à froid ajoutent quelques secondes à la première requête après une période d'inactivité ; définissez `min_instance_count = 1` pour maintenir le blog toujours chaud.
- **L'administrateur est créé automatiquement.** Un job crée l'administrateur `admin_username` avec un mot de passe généré stocké dans Secret Manager (sortie `admin_password_secret`) avant que le site ne soit public. L'inscription est fermée et le module refuse le formulaire d'inscription web tant qu'elle l'est (voir §3).
- **WriteFreely est en Go — les paramètres Redis et PHP sont inertes.** Les variables `enable_redis` et `php_*` proviennent du squelette du module et ne sont pas consommées par WriteFreely.

---

## 2. Services Google Cloud et exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont indiqués dans les [sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service WriteFreely {#a-cloud-run--the-writefreely-service}

WriteFreely s'exécute en tant que service Cloud Run v2 qui s'adapte automatiquement à la charge de requêtes entre les nombres d'instances minimal et maximal. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements en toute sécurité.

- **Console :** Cloud Run → sélectionnez le service pour accéder aux révisions, au trafic, aux journaux et aux métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

WriteFreely stocke toutes les données applicatives (blogs, publications, utilisateurs, sessions) dans une instance Cloud SQL pour MySQL 8.0 gérée. Sur Cloud Run, le service se connecte via **TCP en IP privée** (`enable_cloudsql_volume = false`) — aucune IP publique n'est exposée. Lors du premier déploiement, un job d'initialisation (`db-init`) crée la base de données de l'application et l'utilisateur ; le point d'entrée du conteneur exécute ensuite `writefreely db init` pour construire les tables.

- **Console :** SQL → sélectionnez l'instance pour gérer les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage {#c-cloud-storage}

Un seau de données **Cloud Storage** dédié (`writefreely-uploads`) est provisionné automatiquement et le compte de service de la charge de travail se voit accorder l'accès. Des seaux supplémentaires peuvent être déclarés via `storage_buckets`.

- **Console :** Cloud Storage → Buckets (Seaux).
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/        # bucket name is in the Outputs
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK.

### D. Secret Manager {#d-secret-manager}

Trois secrets cryptographiques sont générés automatiquement et stockés dans Secret Manager — les clés AES-256 que WriteFreely utilise pour signer les cookies de session (`cookies-auth`), chiffrer les charges utiles de cookies (`cookies-enc`) et chiffrer les adresses e-mail stockées (`email-key`). Ils sont injectés en tant que `WF_KEY_COOKIES_AUTH`, `WF_KEY_COOKIES_ENC` et `WF_KEY_EMAIL` et écrits dans le répertoire `keys/` du conteneur au démarrage. Un quatrième secret contient le mot de passe généré de l'administrateur (sortie `admin_password_secret`). Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" \
    --filter="name~cookies-auth OR name~cookies-enc OR name~email-key"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation, et [WriteFreely_Common](WriteFreely_Common.md) pour comprendre pourquoi ces clés doivent rester stables.

### E. Réseau et trafic entrant {#e-networking--ingress}

Le service est accessible via son URL `run.app` par défaut (`ingress_settings = "all"`). Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, de Cloud CDN et de Cloud Armor peut être superposé ; les paramètres de trafic entrant (ingress) et la sortie VPC contrôlent la connectivité.

- **Console :** Cloud Run (URL du service) ; Network services (Services réseau) → Load balancing (Équilibrage de charge).
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les journaux des conteneurs sont acheminés vers Cloud Logging ; les métriques de Cloud Run et Cloud SQL vont vers Cloud Monitoring, avec un test de disponibilité (uptime check) optionnel et des politiques d'alerte. Le point d'entrée journalise sa progression (`WriteFreely: rendered config.ini …`, `… seeded stable encryption keys …`, `… starting server …`), ce qui est utile lors du diagnostic du premier démarrage.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards (Tableaux de bord) / Alerting (Alertes).
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application WriteFreely {#3-writefreely-application-behaviour}

- **Configuration de la base de données lors du premier déploiement.** Un job d'initialisation exécute `db-init.sh` en utilisant `mysql:8.0-debian`. Il crée la base de données de l'application et l'utilisateur, accorde les privilèges `ALL
  PRIVILEGES` sur la base de données, vérifie que l'utilisateur de l'application peut se connecter et arrête le conteneur secondaire (sidecar) Cloud SQL Proxy. Le job est idempotent (`CREATE ... IF NOT EXISTS`, `max_retries = 3`) et peut être relancé en toute sécurité.
- **Schéma créé au démarrage.** Le point d'entrée du conteneur rend `config.ini` puis exécute `writefreely db init` à chaque démarrage pour créer les tables (de manière tolérante si elles existent déjà), de sorte que le schéma soit amorcé sans étape de migration séparée.
- **Les trois clés AES-256 sont immuables après le premier démarrage.** Elles sont générées une seule fois et écrites dans Secret Manager. Modifier l'une d'elles déconnecte tous les utilisateurs (les signatures de cookies ne sont plus valides) et rend les adresses e-mail précédemment chiffrées illisibles. Ne procédez à une rotation qu'au cours d'une fenêtre de maintenance planifiée, en ayant conscience que toutes les sessions seront interrompues.
- **L'administrateur est créé pour vous.** Le job `writefreely-first-admin` s'exécute pendant le déploiement, avant que le site ne soit public. Il crée l'administrateur avec le nom d'utilisateur indiqué dans `admin_username` (par défaut `siteadmin`) et un mot de passe généré stocké dans Secret Manager ; la sortie `admin_password_secret` nomme le secret. WriteFreely réserve les noms `admin` et `administrator`, le module les refuse donc. Un site qui possède déjà un dépanneur/administrateur n'est pas modifié. Sur un site installé avant cette modification, le premier compte est l'administrateur, quel que soit son créateur : si ce n'est pas le vôtre, quelqu'un d'autre s'est inscrit sur le site ouvert ; ne conservez pas ce site, installez-en un nouveau et déplacez vos publications. Lisez le mot de passe et connectez-vous sur `/login` :
  ```bash
  gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"
  ```
  Vous pourrez modifier par la suite le mot de passe de l'administrateur dans WriteFreely ; le secret ne correspondra alors plus.
- **Longueur d'une publication : au maximum 65 535 octets**, soit environ 10 000 mots en anglais. La colonne de base de données propre à WriteFreely s'arrête là. Une publication plus longue est rejetée avec un message d'erreur général et n'est pas enregistrée, veillez donc à la diviser. Constaté le 28 décembre 2026 avec un texte de 70 000 caractères.
- **L'inscription est fermée par défaut, et le module l'impose.** Le module rend `open_registration = false`. WriteFreely lui-même (toutes les versions jusqu'à la 0.16.0) accepte toujours le formulaire d'inscription web lorsque l'inscription est fermée. L'image du module place par conséquent nginx devant WriteFreely, et nginx refuse `POST /auth/signup` avec `403` tant que l'inscription est fermée. Pour ouvrir l'inscription, définissez `WF_OPEN_REGISTRATION = "true"` via `environment_variables`.
- **Exactitude de l'URL publique.** `WF_PUBLIC_URL` est défini sur l'URL de service prédite au moment du plan et le point d'entrée utilise par défaut l'élément d'exécution `CLOUDRUN_SERVICE_URL`, de sorte que les liens générés utilisent le véritable hôte `run.app`. Vérifiez l'URL de la révision déployée :
  ```bash
  gcloud run services describe <service-name> \
    --region "$REGION" --project "$PROJECT" --format='value(status.url)'
  ```
- **Chemin de santé.** La sonde de démarrage (startup probe) et la sonde de vivacité (liveness probe) demandent toutes deux **HTTP `GET /`** sur le port 8080 — WriteFreely sert sa page d'accueil avec un code `200` lorsqu'il est sain ; il n'y a pas de point de terminaison `/health` dédié.
- **Inspecter l'exécution du job :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour WriteFreely sont répertoriés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `writefreely` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `WriteFreely` | Nom explicite affiché dans la console. |
| `application_version` | `latest` | Tag d'image `writeas/writefreely` ; `latest` résout l'image de base vers l'argument de build (build ARG) `0.12.0` épinglé. Épinglez une version en production. |
| `admin_username` | `siteadmin` | Nom d'utilisateur de l'administrateur du site. Sur un site qui n'a pas d'administrateur, le module crée celui-ci avec un mot de passe généré (Secret Manager, sortie `admin_password_secret`). Lettres minuscules, chiffres et traits d'union, au moins 3 caractères ; WriteFreely réserve certains noms, notamment `admin` et `administrator`. (par ex. `siteadmin`) |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure (secrets, stockage, IAM) sans le conteneur. |
| `container_image_source` | `custom` | Conserver sur `custom` — le wrapper de génération de configuration doit être compilé. |
| `cpu_limit` | `1000m` | Processeur par instance ; 1 vCPU suffit pour un blog classique. |
| `memory_limit` | `2Gi` | Mémoire par instance. |
| `min_instance_count` | `0` | `0` active le scale-to-zero ; définissez `1` pour éviter les démarrages à froid. |
| `max_instance_count` | `1` | Instance unique par défaut. |
| `container_port` | `8080` | Le serveur web de WriteFreely écoute sur le port 8080. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages NFS et GCS Fuse. |
| `enable_cloudsql_volume` | `false` | **Désactivé** — Cloud Run accède à MySQL via TCP en IP privée, et non via un socket. |

### Groupe 5 — Accès et contrôle du trafic entrant {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Autoriser le trafic Internet public vers le blog. |
| `enable_iap` | `false` | Exiger une connexion Google devant WriteFreely. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires. À utiliser pour `WF_SITE_NAME`, `WF_SITE_DESCRIPTION`, `WF_OPEN_REGISTRATION`. Ne définissez pas `WF_KEY_*` ou `DB_*` ici. |
| `secret_environment_variables` | `{}` | Correspondance variable d'env → nom de secret Secret Manager. |

### Groupe 12 — Base de données en arrière-plan {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | Moteur MySQL fixe. |
| `db_name` | `writefreely` | Nom de la base de données → injecté en tant que `DB_NAME`. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, elle et son utilisateur prennent le nom du déploiement. |
| `db_user` | `writefreely` | Utilisateur de l'application → injecté en tant que `DB_USER`. Mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, elle et son utilisateur prennent le nom du déploiement. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/`, premier contrôle immédiat, puis toutes les 2 secondes, 165 tentatives | Nginx ouvre le port un instant avant que WriteFreely ne puisse répondre, le contrôle demande donc la page d'accueil. |
| `liveness_probe` | HTTP `/`, délai de 30 s | Redémarre le conteneur si la page d'accueil cesse de répondre. La sonde de démarrage couvre déjà les démarrages lents. |

### Groupe 21 — Redis (inerte pour WriteFreely) {#group-21--redis-inert-for-writefreely}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | **Non consommé** — WriteFreely stocke tout son état dans MySQL. Résidu de squelette. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

---

## 5. Sorties {#5-outputs}

Retournées en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | Détails du service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (IP privée) / port. |
| `storage_buckets` | Seaux Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré de l'administrateur. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur du socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — IAP sans identités autorisées, exécution `gen1` avec montages NFS/GCS, `database_type` ne correspondant pas à une extension activée, `backup_retention_days` hors limites. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| Clés AES-256 (`WF_KEY_*`, générées automatiquement) | Ne jamais pivoter après le premier démarrage | Critique | La rotation déconnecte chaque utilisateur et rend les données d'e-mail chiffrées illisibles. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, elle et son utilisateur prennent le nom du déploiement. |
| `database_type` | `MYSQL_8_0` | Critique | Modifier le moteur après le premier déploiement isole (laisse orphelines) les données existantes. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | Activer cette option sans `backup_file` valide fait échouer le job d'importation. **Restauration uniquement dans une base de données vide**, effectuez donc la restauration sur un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans le journal du job nomme l'autorisation ponctuelle qui remplace volontairement les données. |
| `restore_data_keys` | `{}` | correspondance entre le nom de la clé et la valeur | Uniquement lors du premier déploiement d'un site sur lequel vous effectuez une restauration : les clés du site ayant généré la sauvegarde. Voir ci-dessous. |
| `container_image_source` | `custom` | Élevé | Définir `prebuilt` sans une image intégrant le point d'entrée config-gen produit un conteneur incapable de rendre `config.ini` et dont le démarrage échoue. |
| `enable_cloudsql_volume` | `false` | Élevé | Sur Cloud Run, forcer l'utilisation du socket sans la logique de point d'entrée correspondante rompt la connectivité MySQL ; le protocole TCP en IP privée est le chemin testé. |
| `application_version` | Épingler une version | Moyen | `latest` peut modifier l'image de base d'un redéploiement à l'autre ; l'épinglage garantit des builds reproductibles. |
| `ingress_settings` | `all` | Moyen | `internal` rend le blog inaccessible depuis l'Internet public. |
| `enable_iap` | Désactivé pour un blog public | Moyen | L'IAP bloque tous les lecteurs non authentifiés. |
| `min_instance_count` | `1` pour un démarrage continu | Moyen | Le scale-to-zero (`0`) ajoute un délai de démarrage à froid lors de la première requête après une inactivité. |
| `WF_OPEN_REGISTRATION` | Non défini (`false`) sauf si vous souhaitez des inscriptions publiques | Moyen | Avec l'inscription ouverte, n'importe qui disposant de l'URL peut créer un compte et publier. |
| `admin_username` | Pas `admin` ou `administrator` | Moyen | WriteFreely réserve ces noms ; le module les refuse au moment du plan. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la conformité de conservation. |

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` le nomme) — `WF_KEY_EMAIL` : les adresses e-mail des utilisateurs de WriteFreely. Elle ne se trouve pas dans une sauvegarde. Chaque sauvegarde consigne une empreinte de celle-ci, et une restauration dans un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la valeur là où vous gardez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et transmettez-la au site sur lequel vous effectuez la restauration lors de son premier déploiement : `restore_data_keys = { WF_KEY_EMAIL = "..." }`. Une clé n'est créée que lors de la génération du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_CloudRun, section « Clés après une restauration ».

---

Pour tout ce qui concerne le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à WriteFreely partagée avec la variante GKE est décrite dans **[WriteFreely_Common](WriteFreely_Common.md)**.

## Guides associés {#related-guides}

- [Lab pratique : WriteFreely sur Cloud Run](../labs/WriteFreely_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [WriteFreely sur GKE Autopilot](WriteFreely_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [WriteFreely Common — Configuration d'application partagée](WriteFreely_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Ghost sur Google Cloud Run](Ghost_CloudRun.md), [Castopod sur Google Cloud Run](Castopod_CloudRun.md), [PeerTube sur Google Cloud Run](PeerTube_CloudRun.md), [GoToSocial sur Google Cloud Run](GoToSocial_CloudRun.md) dans la solution **Creator & Media Publishing**.
