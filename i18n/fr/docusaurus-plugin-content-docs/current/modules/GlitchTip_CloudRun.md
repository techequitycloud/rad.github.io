---
title: "GlitchTip sur Google Cloud Run"
description: "Référence de configuration pour déployer GlitchTip sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/GlitchTip_CloudRun.md @ 3ab7d334 sha256:e32c298e9959 -->

# GlitchTip sur Google Cloud Run {#glitchtip-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/GlitchTip_CloudRun.png" alt="GlitchTip on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

GlitchTip est une plateforme open source de suivi des erreurs et de surveillance des
performances (Django/Python) compatible avec Sentry. Vos applications envoient des
exceptions et des traces au point de terminaison d'ingestion au protocole Sentry de
GlitchTip, qui les stocke, les déduplique et émet des alertes. Ce module déploie
GlitchTip sur **Cloud Run v2** par-dessus le socle [App_CloudRun](App_CloudRun.md),
qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par GlitchTip et sur la manière
de les explorer et de les exploiter depuis la console Google Cloud et la ligne de
commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité
de service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence,
CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et
cycle de vie du déploiement —, reportez-vous au [guide du socle App_CloudRun](App_CloudRun.md)
plutôt que de les répéter ici.

---

## Ce que GlitchTip coûte sur RAD et comment cela se compare {#what-glitchtip-costs-on-rad-and-how-that-compares}

**L'exécution de GlitchTip dans votre propre projet Google Cloud coûte environ 180,87 $ US/mois en frais Google Cloud, en plus d'un coût de module RAD unique de 300 crédits** (270 crédits — 10 % de moins — dans un projet géré par RAD). GlitchTip est une plateforme open source de suivi des erreurs et de surveillance des performances d'application compatible Sentry. Si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement et le reprendre plus tard — voir « Mettre en pause gratuitement » ci-dessous.

*GlitchTip est également disponible sur GKE — voir le [guide GKE](GlitchTip_GKE.md) si vous avez besoin d'une orchestration basée sur Kubernetes ; ce guide couvre l'option Cloud Run moins coûteuse.*

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | **300 crédits** (une seule fois) | **270 crédits** (une seule fois, 10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites, puis 2 crédits chacune, et rien pour la suppression ou un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût d'exécution Google Cloud | ~180,87 $ US/mois, facturé à votre propre compte de facturation Google au prix catalogue | ~113 crédits/jour (~11,30 $ US/jour), mesuré à l'heure au prix catalogue plus la marge de RAD |

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | $ US/mois (prix catalogue Google, us-central1) |
|---|---|
| Cloud Run, 2x vCPU / 4 Gio (alwaysOn) | 110,42 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Gio, zonal, 10 Gio SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **180,87 $ US** |

### Comment cela se compare {#how-it-compares}

- Le plan payant le moins cher de **GlitchTip hébergé**, Small, coûte 15 $ US/mois (jusqu'à 100 000 événements/mois) — vérifié sur [https://glitchtip.com/pricing](https://glitchtip.com/pricing). Cela est inférieur à la facture Google Cloud de RAD d'environ 180,87 $ US/mois pour la variante Cloud Run, rien qu'au prix affiché, mais cela plafonne l'utilisation ; l'instance de RAD est illimitée, auto-hébergée, et les données ne quittent jamais votre propre projet.
- Le véritable compromis ici est le plafond par rapport au contrôle, pas le prix : un plan SaaS géré est moins cher à cette échelle, et le coût d'exécution de RAD est ce que coûtent réellement Cloud SQL, le calcul et le réseau au prix catalogue de Google, sans rien de caché dans un prix de siège groupé.
- RAD ne prétend pas être moins cher qu'un VPS nu en termes monétaires — ce n'est généralement pas le cas. L'intérêt de RAD est ce qui est géré pour vous.

### Pause it for free : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si GlitchTip s'exécute dans un **projet géré par RAD**, vous pouvez cesser totalement de payer pour celui-ci sans le détruire. La suppression de ce projet dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — conformément à la suppression logique (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression du module GlitchTip de manière isolée, cela ne détruit pas Cloud SQL, les machines virtuelles ou la ressource de calcul un par un : le projet entier s'arrête simplement, et rien n'est facturé pendant son attente, car la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir pris des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de recours consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans un délai de 30 jours et réalisable uniquement par le propriétaire du projet, demande à Google de rétablir le projet et de rattacher son compte de facturation, puis vous invite à exécuter Update sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été individuellement détruit, cet Update constate que les mêmes ressources sont déjà présentes : il s'agit d'une vérification, et non d'une reconstruction, et un Update ne facture jamais à nouveau les frais de module. Les Updates sont inclus dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit. Les frais de module de 270 crédits ne sont pas facturés à nouveau.

Ce que cela implique : vous devez être propriétaire du projet (et non d'un projet dont RAD gère seulement la facturation), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement — et la restauration est traitée comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil minimal du palier (les 100 crédits du palier sandbox utilisé pour la plupart des études et démos conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Une véritable lacune : les sauvegardes nocturnes sont écrites dans un bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois que vous avez supprimé le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé GlitchTip et souhaitez conserver ce travail, copiez une sauvegarde en dehors du projet (vers Google Drive ou un bucket externe) avant de procéder à la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payer uniquement pendant l'utilisation, l'autre façon : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Si GlitchTip se trouve dans votre propre projet (ou si plus de 30 jours se sont écoulés sur un projet géré par RAD), la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer plus tard lorsque vous en aurez à nouveau besoin.

Un redéploiement coûte à nouveau les frais de module (les builds sont inclus) : 300 crédits (30,00 $ US) dans votre propre projet, ou **270 crédits** sur un projet géré par RAD.

La suppression ne permet d'économiser de l'argent que si GlitchTip reste inutilisé suffisamment longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution : environ **6 jours ou plus** d'inactivité dans votre propre projet (par rapport à sa facture Google Cloud d'environ 180,87 $ US/mois), ou **environ 4 jours ou plus** d'inactivité dans un projet géré par RAD (par rapport à ses environ 113 crédits/jour).

La majeure partie du coût d'exécution de GlitchTip est la base de données et la VM de fichier/cache partagée. Ils ne s'arrêtent que si rien d'autre dans le projet ne les utilise, donc la suppression de cette application alors que quelque chose d'autre partage le projet n'économise que la part de calcul de cette application du total ci-dessus.

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est interrompue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les propres frais de RAD et les estimations de crédits quotidiens ; [documentation de Google sur la suppression/restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration ; [tarification de GlitchTip hébergé](https://glitchtip.com/pricing) pour les chiffres de GlitchTip hébergé.

## 1. Vue d'ensemble {#1-overview}

GlitchTip s'exécute sous forme de conteneur Python sur Cloud Run v2, desservi par **Granian** sur le port
8080. Le rôle de serveur `all_in_one` exécute le serveur web, le worker de tâches et le
planificateur de tâches au sein du même conteneur. Le déploiement relie un ensemble ciblé de services
Google Cloud :

| Capacité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Service Django/Granian, 2 vCPU / 4 GiB par défaut ; `min_instance_count = 1` maintient le worker et beat actifs |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — GlitchTip ne prend pas en charge MySQL ou d'autres moteurs |
| File d'attente et cache | Cloud SQL (PostgreSQL) | `VALKEY_URL = ""` achemine la file d'attente des tâches, le cache et les sessions via Postgres ; Redis est optionnel |
| Stockage d'objets / fichiers | Cloud Storage + NFS | Un bucket de données `storage` ; NFS monté sur `/opt/glitchtip/storage` pour les source maps importées |
| Secrets | Secret Manager | `SECRET_KEY` Django généré automatiquement, mot de passe du superutilisateur initial et mot de passe de la base de données |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est figé par la
  couche applicative partagée ; la sélection de tout autre moteur provoque l'échec du démarrage.
- **L'image est un build personnalisé minimal.** GlitchTip est construit `FROM glitchtip/glitchtip:7.0.3`
  avec un point d'entrée cloud qui compose `DATABASE_URL` à partir des variables `DB_*` injectées
  (le mot de passe de la base de données est un secret d'exécution, impossible à interpoler au moment du plan) et désactive
  Valkey/Redis avant de passer le relais au propre `./bin/start.sh` de l'image.
- **Pas de Redis par défaut.** `VALKEY_URL = ""` signifie que la file d'attente des tâches, le cache et les
  sessions utilisent tous PostgreSQL. C'est le comportement attendu pour une instance unique toujours active ; n'activez Redis
  que lorsque vous devez mettre à l'échelle le parc de workers.
- **`min_instance_count = 1` et `cpu_always_allocated = true`.** Le
  worker de tâches et beat s'exécutant dans le même processus (`SERVER_ROLE = all_in_one`), une mise à l'échelle à zéro ou
  une limitation du processeur entre les requêtes arrêterait le traitement des événements en arrière-plan et le nettoyage
  planifié.
- **`max_instance_count = 1`.** Chaque conteneur exécute le planificateur de tâches de GlitchTip (beat), de sorte que
  s'il y en a plus d'un, chaque tâche périodique s'exécute une fois par conteneur. N'augmentez cette valeur que si vous
  l'acceptez.
- **`SECRET_KEY`** et le mot de passe du superutilisateur sont générés automatiquement et stockés dans
  Secret Manager. `SECRET_KEY` est injecté dans le conteneur ; le mot de passe du superutilisateur est
  utilisé uniquement par le job `glitchtip-migrate`.
- **Le propriétaire initial est initialisé (seed), il ne s'inscrit pas de lui-même.** `glitchtip-migrate` crée le
  superutilisateur `admin@example.com` ; `ENABLE_OPEN_USER_REGISTRATION` a pour
  valeur par défaut `false`.
- **Le trafic entrant public est activé par défaut** (`ingress_settings = "all"`) afin que les SDK d'application et
  les navigateurs puissent joindre l'endpoint d'ingestion et le tableau de bord. L'activation d'IAP bloque
  l'ingestion d'événements non authentifiés.
- **La rétention des événements est de 90 jours** (`GLITCHTIP_MAX_EVENT_LIFE_DAYS = 90`) ; les événements stockés
  au-delà de cette période sont purgés par le worker d'arrière-plan.

> Un site installé pour la première fois avant la version 13.8 conserve l'administrateur avec lequel il a été créé. Sauf si vous aviez
> saisi une autre adresse, il s'agit de `admin@techequity.cloud`.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de
services et de ressources sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service GlitchTip {#a-cloud-run--the-glitchtip-service}

GlitchTip s'exécute en tant que service Cloud Run v2. Chaque déploiement crée une
révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements
sûrs. Comme le worker/beat sont en cours de processus, le service est maintenu actif
(`min_instance_count = 1`, `cpu_always_allocated = true`).

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les
  journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence,
l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

GlitchTip stocke toutes les données applicatives (projets, incidents, événements, utilisateurs et file d'attente de tâches) dans une instance Cloud SQL pour PostgreSQL 15 gérée. Le service se connecte en privé via le **Cloud SQL Auth Proxy** sur un socket Unix ; aucune IP publique n'est exposée. Lors du premier déploiement, les jobs `db-init` et `glitchtip-migrate` créent la base de données et l'utilisateur, exécutent les migrations et créent le superutilisateur.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs, les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs).
Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage et NFS {#c-cloud-storage--nfs}

Un bucket de données **Cloud Storage** dédié (suffixe `storage`) est provisionné automatiquement.
Les source maps importées par GlitchTip sont stockées sur **NFS** monté par défaut à l'emplacement
`/opt/glitchtip/storage` (`enable_nfs = true`).

- **Console :** Cloud Storage → Buckets ; Filestore/Compute Engine pour le serveur NFS.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/          # bucket name is in the Outputs
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse, NFS et CMEK.

### D. Redis / Valkey (optional) {#d-redis--valkey-optional}

GlitchTip utilise PostgreSQL pour sa file d'attente et son cache, et le script de démarrage désactive Redis
(`VALKEY_URL = ""`). `enable_redis = true` ajoute uniquement des variables `REDIS_*` que GlitchTip ne
lit pas. Pour utiliser un serveur Redis, définissez `VALKEY_URL` dans `environment_variables` ; utilisez-en un qu'aucune autre
application ne partage.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  # Confirm the queue backend in the running revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### E. Secret Manager {#e-secret-manager}

Deux secrets sont générés automatiquement : le `SECRET_KEY` Django (signature de session)
et le mot de passe initial du superutilisateur (consommé par le job de migration). Le mot
de passe de la base de données est géré séparément par la fondation.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Réseau et ingress {#f-networking--ingress}

Le service est accessible par son URL `run.app` par défaut, ce qui permet l'accès
public requis pour l'ingestion d'événements SDK. Un équilibreur de charge HTTPS externe
avec un domaine personnalisé, Cloud CDN et Cloud Armor peuvent être superposés ; les
paramètres d'ingress et le contrôle d'égression VPC contrôlent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les journaux de conteneurs sont acheminés vers Cloud Logging ; les métriques Cloud Run et
Cloud SQL sont acheminées vers Cloud Monitoring, avec des tests de disponibilité et des
règles d'alerte facultatifs.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord /
  Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application GlitchTip {#3-glitchtip-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job `db-init` (`postgres:15-alpine`) se connecte
  via le Cloud SQL Auth Proxy, crée de manière idempotente la base de données et
  l'utilisateur de l'application, accorde les privilèges et redéfinit le propriétaire du schéma `public`.
  Il peut être relancé en toute sécurité.
- **Migrations + amorçage du super-utilisateur.** Le job `glitchtip-migrate` s'exécute sur l'image
  GlitchTip construite (`depends_on = ["db-init"]`). Il compose `DATABASE_URL`, exécute
  `./manage.py migrate --noinput`, puis `createsuperuser --noinput` en utilisant
  `SUPERUSER_EMAIL` (`admin@example.com`) et le mot de passe du super-utilisateur stocké dans Secret Manager.
  Un compte en double est ignoré, ce qui rend les réexécutions sûres. Le mot de passe administrateur initial se trouve dans
  Secret Manager (`secret-<prefix>-<app>-superuser-password`).
- **Rôle de serveur `all_in_one`.** `SERVER_ROLE = all_in_one` exécute le serveur web, le
  worker de tâches et beat dans un seul conteneur. Conservez `min_instance_count >= 1` et
  `cpu_always_allocated = true` — un passage à l'échelle à zéro interrompt l'ingestion en arrière-plan et
  la purge quotidienne de rétention des événements.
- **`SECRET_KEY` ne doit pas être permutée à la légère.** Elle signe les sessions/cookies ; la permuter
  déconnecte tout le monde.
- **L'ingestion d'événements nécessite un trafic d'entrée public (ingress).** Les SDK d'application envoient des requêtes POST des événements vers l'endpoint d'ingestion
  (`/api/<project>/store/` et l'endpoint d'enveloppe). Conservez
  `ingress_settings = "all"` ; l'activation d'IAP bloque l'ingestion par les SDK (ne placez IAP que devant
  le tableau de bord si vous séparez les responsabilités).
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/` par défaut. Prévoyez jusqu'à
  plusieurs minutes au premier démarrage (la sonde de démarrage offre un délai initial de 60 secondes
  ainsi qu'une large fenêtre d'échec de 30 tentatives avec une période de 15 s) pendant que les migrations s'exécutent.
- **Inspecter l'exécution du job :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de
déploiement. Seuls les paramètres spécifiques ou notables pour GlitchTip sont listés ;
toute autre entrée est héritée de [App_CloudRun](App_CloudRun.md) avec son comportement
standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement (utilisez `cr` pour exécuter en parallèle de la variante GKE). |
| `support_users` | `[]` | Adresses e-mail autorisées à accéder au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Par défaut | Description |
|---|---|---|
| `application_name` | `glitchtip` | Nom de base des ressources. Ne le modifiez pas après le premier apply. |
| `display_name` | `GlitchTip Error Tracking` | Nom explicite affiché dans l'interface utilisateur de la plateforme. |
| `description` | `GlitchTip - Open-source Sentry-compatible error tracking platform` | Brève description de l'objectif de l'application. |
| `application_version` | `7.0.3` | Tag d'image GlitchTip ; pilote le build `FROM glitchtip/glitchtip:<tag>`. La version 7 nécessite une base de données migrée en version 6.0.9 ou ultérieure ; toutes les versions fournies par ce module sont plus récentes. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | GlitchTip est un build personnalisé léger ; conservez `custom`. |
| `cpu_limit` | `2000m` | CPU par réplica. |
| `memory_limit` | `4Gi` | Mémoire par réplica. |
| `cpu_always_allocated` | `true` | Requis — le worker/beat de tâches intégré au processus doit s'exécuter entre les requêtes. |
| `min_instance_count` | `1` | Maintenez ≥ 1 pour que le worker/beat reste actif. |
| `max_instance_count` | `1` | Limite supérieure de mise à l'échelle automatique. Par défaut 1 : chaque conteneur exécute le planificateur de tâches (beat) de GlitchTip ; plus d'un conteneur exécuterait chaque tâche périodique une fois par conteneur. |
| `container_port` | `8080` | GlitchTip est servi par Granian sur le port 8080. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages NFS et GCS Fuse. |
| `enable_cloudsql_volume` | `true` | Socket Cloud SQL Auth Proxy. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image de base dans Artifact Registry. |

### Groupe 5 — Accès et contrôle d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Requis pour l'ingestion publique d'événements SDK. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via le VPC. |
| `enable_iap` | `false` | Exiger la connexion Google. **Bloque l'ingestion d'événements non authentifiés.** |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. Ne définissez pas `SECRET_KEY`, `DATABASE_URL` ou `VALKEY_URL` ici. |
| `secret_environment_variables` | `{}` | Mappage de la variable d'environnement → nom du secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmentez pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. |

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration Cloud Build / Cloud Deploy standard pour App_CloudRun — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — Scripts SQL personnalisés {#group-9--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`, `custom_sql_scripts_use_root` — exécutez du SQL
à partir d'un bucket GCS après le provisionnement.

### Groupe 10 — Équilibreur de charge, CDN et rétention d'images {#group-10--load-balancer-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner un équilibreur de charge HTTPS global + WAF Cloud Armor. |
| `admin_ip_ranges` | `[]` | Plages CIDR exemptées des règles WAF. |
| `application_domains` | `[]` | Noms de domaine personnalisés pour l'équilibreur de charge HTTPS. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'équilibreur de charge HTTPS. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer des buckets GCS définis dans `storage_buckets`. |
| `storage_buckets` | (bucket de données) | Un bucket de données `storage` est déclaré par `GlitchTip_Common`. |
| `enable_nfs` | `true` | Stockage de pièces jointes NFS monté sur `nfs_mount_path`. |
| `nfs_mount_path` | `/opt/glitchtip/storage` | Chemin de montage à l'intérieur du conteneur. |
| `gcs_volumes` | `[]` | Montages de volume GCS Fuse (nécessite gen2). |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe — GlitchTip nécessite PostgreSQL 15. |
| `db_name` | `glitchtip` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `glitchtip` | Utilisateur de la base de données de l'application. Mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16 à 64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off | Rotation du mot de passe de la base de données. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser les jobs `db-init` + `glitchtip-migrate` intégrés. |
| `cron_jobs` | `[]` | Cloud Scheduler + Cloud Run Jobs facultatifs. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/` délai de 60s, fenêtre d'échec de 30 × 15s | Sonde de démarrage. Prévoyez plusieurs minutes au premier démarrage. |
| `liveness_probe` | HTTP `/` délai de 60s | Sonde de vivacité. |
| `startup_probe_config` / `health_check_config` | HTTP `/`, mêmes délais | Sondes structurées alternatives. |
| `uptime_check_config` | désactivé (`enabled=false`, chemin `/`) | Test de disponibilité Cloud Monitoring. |
| `alert_policies` | `[]` | Règles d'alerte métriques. |

### Groupe 21 — Cache et file d'attente Redis {#group-21--redis-cache--queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Laissez `false` : GlitchTip ne l'utilise pas (voir Redis / Valkey ci-dessus). |
| `redis_host` | `""` | Point de terminaison Redis. Doit être défini explicitement sur Cloud Run. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis optionnel (sensible). |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Obtenues lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région où le service s'exécute. |
| `stage_services` | URLs du service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du balanceur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs d'installation (`db-init`, `glitchtip-migrate`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (connectez-vous avec admin@example.com). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — une réplique de lecture sans sa principale, IAP sans identités autorisées, un runtime `gen1` avec des montages NFS/GCS, un `database_type` qui ne correspond pas à une extension activée, un `redis_port`/`backup_retention_days` hors limites. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `SECRET_KEY` (généré automatiquement) | Ne jamais faire pivoter à la légère | Élevé | Le faire pivoter invalide toutes les sessions et déconnecte tous les utilisateurs. |
| `min_instance_count` | `1` | Élevé | Un scaling à zéro arrête le worker/beat de tâches intégré au processus — les files d'attente d'ingestion d'événements se bloquent et la purge de rétention ne s'exécute jamais. |
| `cpu_always_allocated` | `true` | Élevé | La facturation basée sur les requêtes bride le processeur (vCPU) à ~0 entre les requêtes, privant de ressources le worker/beat. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activer sans fichier de sauvegarde valide fait échouer le job d'importation. |
| `ingress_settings` | `all` | Élevé | Définir sur `internal` bloque l'ingestion d'événements par le SDK externe. |
| `enable_iap` | uniquement pour un déploiement axé sur le tableau de bord | Élevé | IAP bloque toutes les requêtes non authentifiées, y compris les requêtes POST d'événements du SDK. |
| `ENABLE_OPEN_USER_REGISTRATION` (fixe `false`) | n/a | Élevé | Non exposé en tant que variable sur cette variante — `GlitchTip_Common` la définit toujours sur `false`, de sorte que l'inscription reste réservée aux invitations administrateur. |
| `database_type` | `POSTGRES_15` | Élevé | GlitchTip nécessite PostgreSQL ; tout autre moteur provoque un échec au démarrage (corrigé par `GlitchTip_Common`). |
| `memory_limit` | `4Gi` | Moyen | En dessous d'environ 1 GiB, les processus Django + worker + beat risquent une erreur OOM en cas de rafales d'événements. |
| `container_port` | valeur par défaut du module | Moyen | GlitchTip écoute sur `8080` ; remplacer le port sans l'aligner sur la liaison (bind) de Granian rompt les sondes de santé. |
| `GLITCHTIP_MAX_EVENT_LIFE_DAYS` (fixe `90`) | n/a | Faible | Non exposé en tant que variable sur cette variante ; une valeur trop élevée ferait croître la base de données indéfiniment, une valeur trop faible supprimerait des événements dont vous pourriez encore avoir besoin. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la conformité en matière de rétention. |

---

Pour tout ce qui concerne le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle et concurrence, trafic entrant (ingress) et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à GlitchTip partagée avec la variante GKE est décrite dans **[GlitchTip_Common](GlitchTip_Common.md)**.

<!-- related-guides -->

## Guides associées {#related-guides}

- [Lab pratique : GlitchTip sur Cloud Run](../labs/GlitchTip_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [GlitchTip sur GKE Autopilot](GlitchTip_GKE.md) — la même application sur Kubernetes, pour quand vous avez besoin de l'autre cible de déploiement.
- [GlitchTip Common — Configuration d'application partagée](GlitchTip_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Gitea sur Google Cloud Run](Gitea_CloudRun.md), [Woodpecker CI sur GKE Autopilot](Woodpecker_GKE.md), [Hoppscotch sur Google Cloud Run](Hoppscotch_CloudRun.md) dans la solution **Contrôle de source et CI/CD**.
