---
title: "LangFlow on Google Cloud Run"
description: "Configuration reference for deploying LangFlow on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/LangFlow_CloudRun.md @ cd6b5825 sha256:44d425ba8bf2 -->

# LangFlow sur Google Cloud Run {#langflow-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/LangFlow_CloudRun.png" alt="LangFlow on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

LangFlow est un générateur visuel low-code open-source pour les agents IA et les workflows,
basé sur LangChain — vous assemblez des chaînes de modèles de langage, des pipelines RAG et des agents en
glissant et reliant des composants sur un canevas, puis vous les exposez sous forme d'API. Ce module
déploie LangFlow sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md),
qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par LangFlow et sur la manière de les explorer et de les exploiter
depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à
chaque application Cloud Run — identité de service, trafic entrant et équilibrage de charge, mise à l'échelle
et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls,
sauvegardes et cycle de vie du déploiement —, reportez-vous au
[guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte LangFlow sur RAD, et comment cela se compare {#what-langflow-costs-on-rad-and-how-that-compares}

**LangFlow sur le module Cloud Run de RAD coûte environ 84 $ par mois dans un projet Google Cloud dont vous êtes propriétaire, plus des frais de module uniques de 75 crédits (7,50 $).** LangFlow lui-même est gratuit et open source, il s'agit donc du coût d'infrastructure de votre propre canevas, en plus de ce que facturent séparément les fournisseurs de LLM que vous y connectez. Si vous n'en avez besoin que de temps en temps — prototypage d'un flux, atelier —, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui réduit ces 84 $ à quelques dollars par mois. Voir **Pause it for free**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 75 crédits (7,50 $ US au prix de la recharge) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **84 US$ par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **67 crédits par jour**, environ 2 010 par mois (environ 201 US$ au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 2 Gio (scaleToZero) | 13,16 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5,00 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ US |
| **Total** | **environ 84 $ US** |

### Comment cela se compare {#how-it-compares}

- **DataStax, qui maintient LangFlow, propose un compte cloud hébergé gratuit**, mais ne publie aucun prix mensuel fixe pour celui-ci — il est basé sur l'utilisation et les crédits plutôt que sur un abonnement forfaitaire, nous ne donnons donc pas de chiffre ici.
- **Dimensionné selon les spécifications de LangFlow (1 vCPU / 2 Go) plus son serveur de fichiers partagé, un Droplet Hetzner CPX22 ou DigitalOcean 2 vCPU / 4 Go (environ 24 $ / mois)** pourrait faire tourner LangFlow et Postgres ensemble pour un coût inférieur en espèces — mais vous gérez alors vous-même Postgres, les sauvegardes, les correctifs de sécurité et le stockage de fichiers.
- Dans les deux cas, les appels aux fournisseurs de LLM effectués par LangFlow sont facturés séparément par le modèle que vous connectez, à la fois sur RAD et sur une infrastructure autogérée.
- Consultez le [guide GKE](LangFlow_GKE.md) pour un déploiement qui reste disponible en continu.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si LangFlow s'exécute dans **un projet géré par RAD pour vous**, vous avez une deuxième option qui
va bien au-delà de la mise à l'échelle à zéro : **supprimez l'ensemble du projet et restaurez-le dans les
30 jours pour presque rien.** Cela convient bien mieux à LangFlow dont vous n'avez besoin qu'occasionnellement — un
projet de cours, une démo, une évaluation de courte durée — que de le faire fonctionner
en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis
  demande à Google de supprimer le projet. Google ne supprime pas le projet
  immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà
  dissociée, rien n'est facturé pendant cette attente. Contrairement à la suppression d'un seul module, cela
  ne démonte pas Cloud SQL, une machine virtuelle ou le moteur de calcul propre à LangFlow un par un — le projet entier,
  ainsi que tout ce qu'il contient, s'arrête tout simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google de récupérer le projet et de rattacher son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (pas un projet que vous apportez et dont RAD ne gère que la facturation), et vous le restaurez vous-même dans les 30 jours — après cela, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier sandbox qui convient à la plupart des utilisations d'étude et de démonstration). Google indique que la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.
- **Une réelle lacune : le bucket de sauvegarde ne survit pas.** Les sauvegardes nocturnes de LangFlow sont écrites dans un bucket au sein du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression logique Cloud Storage, telle que configurée par le module) ; ne comptez donc pas dessus une fois que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé LangFlow et que vous souhaitez conserver ce travail, extrayez une sauvegarde (vers Google Drive, ou vers un bucket hors du projet) avant la suppression, de la même manière que pour le workflow de redéploiement ci-dessous. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Cloud Run se met déjà à l'échelle à zéro entre les requêtes. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la fenêtre de 30 jours passée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) : 75 crédits (7,50 $), car RAD
  recrée le projet et les services partagés avant LangFlow. La suppression permet de faire des économies
  uniquement si LangFlow devait par ailleurs rester inutilisé pendant environ trois jours
  ou plus, que ce soit dans votre propre projet (environ 2,79 $ par jour) ou dans
  un projet géré par RAD (67 crédits par jour).
- **Tout supprimer ce que LangFlow utilise.** La majeure partie du coût de fonctionnement provient généralement de la base de données et de la machine virtuelle de fichiers/cache partagée. Celles-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise, donc supprimer LangFlow alors que quelque chose d'autre partage le projet n'économise que la partie calcul propre à LangFlow.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session LangFlow pour une classe. Chaque
  participant obtient LangFlow dans son propre projet Google Cloud pendant 15 minutes à 24
  heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places
  à l'avance, soit chaque participant paie la sienne. Tout est supprimé à la fin de la
  session, et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute LangFlow pour un client
  à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le
  portefeuille est faible, la facturation est suspendue et les données sont conservées, afin que personne ne reçoive de
  frais inattendus. À la fin de l'engagement, le partenaire transfère le projet,
  et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud issus de l'API Cloud Billing Catalog ; frais RAD et estimation journalière de 32 crédits issus de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qui concerne les objets Cloud Storage sans suppression douce (soft delete). Les prix sont susceptibles d'être modifiés ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

LangFlow s'exécute sous la forme d'un conteneur Python unique (FastAPI + React) sur Cloud Run v2. Le déploiement orchestre un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Service Python sur le port **7860**, 1 vCPU / 2 Go par défaut, autoscaling serverless ; mise à l'échelle à zéro (scale-to-zero) prise en charge |
| Base de données | Cloud SQL pour PostgreSQL 15 | Requis — LangFlow persiste tous les flux, composants et identifiants dans Postgres |
| Stockage d'objets | Cloud Storage | Un bucket `data` est provisionné par défaut (`storage_buckets`) mais laissé non monté (`gcs_volumes = []`) — LangFlow conserve tout l'état de l'application dans PostgreSQL |
| Cache et file d'attente | Redis (optionnel) | Non requis par LangFlow ; câblé pour la compatibilité future uniquement |
| Secrets | Secret Manager | `LANGFLOW_SECRET_KEY` et `LANGFLOW_SUPERUSER_PASSWORD` auto-générés ; mot de passe de la base de données |
| Trafic entrant (Ingress) | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est fixé par la couche
  d'application partagée (`database_type = "POSTGRES_15"`) ; la sélection de tout autre moteur
  interrompt le démarrage.
- **`LANGFLOW_SECRET_KEY` est généré automatiquement** et stocké dans Secret Manager.
  Il chiffre toutes les informations d'identification stockées et intégrées dans un flux. Il ne doit jamais être renouvelé
  après le premier démarrage — le renouveler rompt définitivement toutes les informations d'identification stockées, qui
  doivent alors être ressaisies dans chaque flux.
- **Le compte administrateur est provisionné à partir d'un mot de passe généré.**
  `LANGFLOW_AUTO_LOGIN = "false"` active l'authentification ; LangFlow crée l'administrateur initial
  (`admin` par défaut) en utilisant le secret `LANGFLOW_SUPERUSER_PASSWORD`. Récupérez-le
  de Secret Manager pour vous connecter.
- **La mise à l'échelle à zéro (scale-to-zero) est activée par défaut** (`min_instance_count = 0`). Les démarrages à froid (cold starts) ajoutent plusieurs secondes de latence — en plus des migrations Alembic au premier démarrage sur une nouvelle instance. Définissez `min_instance_count = 1` pour maintenir le canevas actif en vue d'une édition interactive.
- **`max_instance_count = 1` par défaut.** LangFlow gère l'état des sessions et des flux en mémoire (in-process) ; n'exécutez qu'une seule instance, sauf si vous avez externalisé l'état et en comprenez les implications.
- **Ingress public par défaut.** `ingress_settings = "all"` expose l'URL `run.app`. L'activation d'IAP place une authentification Google en amont de l'ensemble du service, y compris de son API.
- **NFS gère les imports de fichiers, et le bucket GCS par défaut n'est pas monté.** Les flux, les utilisateurs et les identifiants résident dans PostgreSQL ; NFS est activé par défaut (`enable_nfs = true`, monté sur `/data` en tant que répertoire de configuration de LangFlow, où sont conservés les fichiers importés) et doit le rester, tandis que le bucket `data` provisionné automatiquement n'est pas monté dans le conteneur (`gcs_volumes = []`) — il est présent pour être raccordé uniquement si un composant personnalisé nécessite du stockage d'objets.
- **`LANGFLOW_DATABASE_URL` est composé à l'exécution** par le point d'entrée du conteneur à partir des variables `DB_*` injectées (DSN TCP, `sslmode=require` sur Cloud Run) — vous ne le définissez pas vous-même.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont
rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — Le service LangFlow {#a-cloud-run--the-langflow-service}

LangFlow s'exécute en tant que service Cloud Run v2 qui effectue un autoscaling selon la charge de requêtes entre les nombres d'instances minimal et maximal. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements sécurisés (rollouts).

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION" \
    --filter="metadata.name~langflow"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

LangFlow stocke toutes les données applicatives (flux, composants, identifiants, historique d'exécution, utilisateurs) dans une instance gérée Cloud SQL pour PostgreSQL 15. Le service se connecte de manière privée via l'**IP privée** de l'instance (le point d'entrée compose un DSN TCP avec `sslmode=require`) ; la socket Unix Cloud SQL Auth Proxy est également montrée. Lors du premier déploiement, un job d'initialisation crée la base de données applicative, le rôle et les droits d'accès.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs, les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT" --filter="name~langflow"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Voir [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Redis (optionnel — non utilisé par LangFlow) {#c-redis-optional--not-used-by-langflow}

Redis est **désactivé par défaut** et LangFlow ne le requiert pas ; les entrées `enable_redis`
sont câblées uniquement pour la compatibilité future. Laissez `enable_redis = false` à moins qu'une
fonctionnalité future ne le nécessite.

- **CLI (uniquement si activé) :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### D. Secret Manager {#d-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager : `LANGFLOW_SECRET_KEY` (qui chiffre tous les identifiants stockés) et `LANGFLOW_SUPERUSER_PASSWORD` (le mot de passe initial de connexion administrateur). Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~langflow"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### E. Réseau et ingress {#e-networking--ingress}

Le service est joignable par défaut sur son URL `run.app`. Un équilibreur de charge HTTPS
externe doté d'un domaine personnalisé, de Cloud CDN et de Cloud Armor peut être superposé ; les paramètres de trafic entrant
et le contrôle de la sortie VPC (egress) régissent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les journaux des conteneurs affluent vers Cloud Logging ; les métriques de Cloud Run et Cloud SQL affluent vers Cloud Monitoring, avec des tests de disponibilité (uptime checks) et des règles d'alerte optionnels.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application LangFlow {#3-langflow-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation (`db-init`) exécute le script générique `db-init.sh` du socle en utilisant `postgres:15-alpine`. Il attend que PostgreSQL soit prêt, puis crée de manière idempotente le rôle et la base de données applicative, définit la propriété et octroie les privilèges sur la base de données. Il peut être relancé sans risque.
- **Migrations de schéma au démarrage.** LangFlow exécute ses **migrations Alembic à chaque
  démarrage de conteneur**, de sorte que les tables sont créées et mises à jour par l'application elle-même —
  le job `db-init` ne gère que le rôle/la base de données/les autorisations. Prévoyez un délai supplémentaire au premier démarrage.
- **`LANGFLOW_SECRET_KEY` est immuable après le premier démarrage.** Il est généré une fois et
  écrit dans Secret Manager. Le modifier rompt définitivement toutes les informations d'identification stockées
  intégrées dans un flux ; elles ne peuvent plus être déchiffrées. Ne le faites pivoter que lors d'une fenêtre de
  maintenance planifiée avec un plan pour ressaisir les informations d'identification.
- **Compte administrateur initial.** Avec `LANGFLOW_AUTO_LOGIN = "false"`, LangFlow crée le
  super-utilisateur (`admin` par défaut, défini via `langflow_username`) en utilisant le
  secret `LANGFLOW_SUPERUSER_PASSWORD`. Récupérez le mot de passe et connectez-vous :
  ```bash
  gcloud secrets versions access latest \
    --secret=<langflow-password-secret> --project "$PROJECT"
  ```
- **L'URL de la base de données est composée à l'exécution.** Le point d'entrée construit `LANGFLOW_DATABASE_URL` à partir des variables `DB_*` injectées sur TCP (`DB_IP`, `sslmode=require` sur Cloud Run) — ne la définissez pas manuellement, sauf si vous avez l'intention de surcharger l'intégralité du DSN.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent **`/health`**, l'endpoint de vivacité public de LangFlow qui renvoie `200` une fois le serveur démarré. La sonde de démarrage par défaut autorise un délai initial de 60 secondes ainsi qu'une fenêtre d'échec de 60 × 10 s (600 s) pour couvrir le chargement des composants au premier démarrage et les migrations Alembic.
- **Inspecter l'exécution du job :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour LangFlow sont listés ; tous les autres paramètres d'entrée sont hérités de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `langflow` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `LangFlow` | Nom lisible par l'homme affiché dans la console. |
| `application_version` | `latest` | Tag de version de l'image LangFlow ; épingle l'image de base `1.10.2` lorsque `latest`. Épinglez explicitement en production. |
| `langflow_username` | `admin` | Nom d'utilisateur du super-utilisateur (administrateur) initial ; le mot de passe est auto-généré dans Secret Manager. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | LangFlow est construit à partir de l'image encapsulée via Cloud Build. |
| `cpu_limit` | `1000m` | CPU par instance. |
| `memory_limit` | `2Gi` | Mémoire par instance ; maintenez à ≥ 1 Go pour le runtime Python. |
| `min_instance_count` | `0` | `0` active la mise à l'échelle à zéro (scale-to-zero) ; définissez `1` pour maintenir le canevas actif. |
| `max_instance_count` | `1` | Garder à `1` — LangFlow conserve l'état en cours de traitement. |
| `container_port` | `7860` | LangFlow écoute sur le port 7860. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages NFS/GCS Fuse. |
| `timeout_seconds` | `300` | Durée maximale de la requête (0–3600 secondes). |
| `enable_cloudsql_volume` | `true` | Montage de la socket Cloud SQL Auth Proxy. |
| `enable_image_mirroring` | `true` | Met en miroir l'image du conteneur dans Artifact Registry avant le déploiement. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 5 — Accès et réseau {#group-5--access--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | `all` expose l'URL publique `run.app`. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via VPC. |
| `enable_iap` | `false` | Exiger la connexion Google devant l'ensemble du service. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets fusionnés sur les valeurs par défaut de LangFlow. Ne définissez pas `LANGFLOW_SECRET_KEY`, `LANGFLOW_SUPERUSER_PASSWORD` ou `LANGFLOW_DATABASE_URL` ici. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager (par exemple, clés API de fournisseur LLM). |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 7 — Sauvegarde et maintenance {#group-7--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde Cloud SQL automatisé (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie des données conservées par cette application est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `LANGFLOW_SECRET_KEY` : les identifiants et clés API enregistrés dans LangFlow (variables globales, clés dans les flux). Elle ne figure pas dans une sauvegarde effectuée depuis cette version ; les versions plus anciennes la contiennent, voir ci-dessous. Chaque sauvegarde indique son empreinte, et une restauration sur un site doté d'une autre clé s'interrompt avant d'apporter le moindre changement et indique la marche à suivre. Conservez la valeur là où vous conservez des copies de vos sauvegardes (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous effectuez la restauration lors de son premier déploiement : `restore_data_keys = { LANGFLOW_SECRET_KEY = "..." }`. Une clé n'est créée que lors de la génération du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_CloudRun, section « Keys after a restore ».

**Les sauvegardes plus anciennes contiennent la clé.** LangFlow écrit sa clé en clair dans le fichier `secret_key` parmi ses données, et les sauvegardes effectuées
avant cette version l'ont copiée. La clé se trouve dans une telle archive sous le chemin `nfs_files/secret_key`, à côté de la
base de données : quiconque peut lire l'archive peut ouvrir tous les identifiants enregistrés dans LangFlow. Les sauvegardes effectuées depuis excluent ce fichier,
et le journal du job de sauvegarde le signale ; LangFlow recrée le fichier lors de son prochain démarrage. Pour les plus anciennes :

- Identifiez les archives qui la contiennent : `gcloud storage cat gs://BUCKET/backups/backup-TIME.tar.gz | tar -tz | grep nfs_files/secret_key`
- Restreignez l'accès au bucket de sauvegardes, ainsi qu'à tout emplacement où vous avez copié une archive.
- Effectuez d'abord une nouvelle sauvegarde. Supprimez ensuite les anciennes archives dont vous n'avez plus besoin :
  `gcloud storage rm gs://BUCKET/backups/backup-TIME.tar.gz`. Une archive supprimée peut encore être récupérée pendant un certain temps,
  car le bucket conserve les fichiers supprimés. Le job de sauvegarde supprime également les archives de plus de `backup_retention_days`,
  mais il conserve toujours les trois plus récentes.
- Si une personne qui n'aurait pas dû consulter une archive a pu le faire, modifiez les mots de passe et les jetons des comptes
  enregistrés dans LangFlow. Ne modifiez pas `LANGFLOW_SECRET_KEY` lui-même : ce qui y est enregistré ne pourrait plus être lu.

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard App_CloudRun Cloud Build / Cloud Deploy — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Group 9 — Custom SQL Scripts & Initialization {#group-9--custom-sql-scripts--initialization}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécutez du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_CloudRun](App_CloudRun.md).

### Groupe 10 — Équilibreur de charge, CDN et rétention d'images {#group-10--load-balancer-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner un équilibreur de charge HTTPS global + WAF Cloud Armor. |
| `admin_ip_ranges` | `[]` | Plages CIDR exemptées des règles WAF. |
| `application_domains` | `[]` | Noms de domaine personnalisés pour l'équilibreur de charge HTTPS. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'équilibreur de charge HTTPS. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer des buckets GCS définis dans `storage_buckets`. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Un bucket `data` est déclaré par défaut ; étendez la liste pour les composants personnalisés. |
| `enable_nfs` | `true` | Doit rester `true` sur Cloud Run : le point de montage est le répertoire de configuration de LangFlow, où résident les fichiers importés. Les flux, les utilisateurs et les identifiants se trouvent dans Cloud SQL dans les deux cas. |
| `nfs_mount_path` | `/data` | Chemin de montage à l'intérieur du conteneur (quand NFS est activé). |
| `gcs_volumes` | `[]` | Montages de volume GCS Fuse (nécessite gen2). |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe — LangFlow nécessite PostgreSQL 15. |
| `application_database_name` | `langflowdb` | Nom de la base de données PostgreSQL. Immuable après le premier déploiement. |
| `application_database_user` | `langflowuser` | Utilisateur de la base de données de l'application. Mot de passe généré automatiquement dans Secret Manager. |
| `database_password_length` | `32` | Longueur du mot de passe généré. |
| `enable_postgres_extensions` / `postgres_extensions` | désactivé | Extensions Postgres optionnelles. |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | désactivé | Rotation du mot de passe de la base de données. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[{ name = "db-init", image = "postgres:15-alpine", script_path = "scripts/db-init.sh", execute_on_apply = true }]` | Job intégré qui crée le rôle de l'application, la base de données et les droits lors du premier apply. Les jobs que vous ajoutez s'exécutent en parallèle des jobs intégrés ; un job portant le même nom remplace le job intégré. |
| `cron_jobs` | `[]` | Jobs Cloud Run planifiés (aucun requis par LangFlow). |
| `additional_services` | `[]` | Services sidecar / assistants déployés aux côtés de LangFlow. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/health`, délai de 60 s, fenêtre d'échec de 60 × 10 s | Sonde de démarrage (startup). La généreuse fenêtre de 600 s après le délai de 60 s prend en compte le premier démarrage de LangFlow (chargement de tous les composants + initialisation des projets de démarrage avant la liaison uvicorn — 2 à 4 minutes) ainsi que les migrations Alembic du premier démarrage. |
| `liveness_probe` | HTTP `/health`, délai de 30s | Sonde de vivacité. |
| `startup_probe_config` | HTTP `/health`, activé | Sonde structurée au niveau App_CloudRun (parallèle à `startup_probe`, qui est transmise à LangFlow_Common). |
| `health_check_config` | HTTP `/health`, activé | Sonde de vivacité structurée au niveau App_CloudRun (parallèle à `liveness_probe`). |
| `uptime_check_config` | désactivé | Vérification de disponibilité Cloud Monitoring ; activer pour la surveillance de production. |
| `alert_policies` | `[]` | Politiques d'alerte métrique. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 21 — Cache Redis (optionnel) {#group-21--redis-cache-optional}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Non utilisé par LangFlow ; câblé pour la compatibilité future uniquement. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | Paramètres de connexion Redis (uniquement si activé). |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

---

## 5. Sorties {#5-outputs}

Retourné lors d'un déploiement réussi — le moyen le plus rapide de localiser et
d'explorer les ressources en cours d'exécution.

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
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Seaux Cloud Storage créés (un seau `data` par défaut). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : langflow_username, valeur par défaut admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration via le moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — IAP sans identités autorisées, un runtime `gen1` avec des montages NFS/GCS, un `database_type` qui ne correspond pas à une extension activée, un `redis_port`/`backup_retention_days` hors limites, et plus encore. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou du runtime.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `LANGFLOW_SECRET_KEY` (auto-généré) | Ne jamais faire pivoter après le premier démarrage | Critique | Le faire pivoter rompt définitivement toutes les informations d'identification stockées intégrées dans un flux — elles ne peuvent pas être déchiffrées et doivent être ressaisies. |
| `application_database_name` / `application_database_user` | Définir une seule fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et détruit tous les flux et informations d'identification. |
| `database_type` | `POSTGRES_15` | Critique | LangFlow nécessite PostgreSQL 15 ; tout autre moteur empêche le démarrage. |
| `enable_backup_import` | `false` sauf restauration | Critique | L'activation sans source de sauvegarde valide fait échouer le job d'importation. |
| `LANGFLOW_SUPERUSER_PASSWORD` (auto-généré) | Récupérer depuis Secret Manager | Élevé | C'est la connexion administrateur ; la perdre signifie qu'il n'y a aucun moyen de se connecter tant qu'elle n'est pas réinitialisée. |
| `memory_limit` | `2Gi` | Élevé | Les valeurs inférieures à 1 GiB risquent d'entraîner des arrêts dus au manque de mémoire (OOM kills) pour le runtime Python sous charge. |
| `max_instance_count` | `1` | Élevé | LangFlow conserve l'état des sessions/flux en mémoire (in-process) ; un passage à plus de 1 réplica répartit l'état entre les instances et provoque un comportement incohérent. |
| `enable_iap` | uniquement lorsque l'authentification API n'est pas nécessaire en externe | Élevé | IAP place la connexion Google devant l'ensemble du service, y compris son API programmatique. |
| `container_port` | `7860` | Élevé | LangFlow écoute sur le port 7860 ; un port non concordant fait échouer toutes les sondes de santé. |
| `min_instance_count` | `1` pour un usage interactif | Moyen | La mise à l'échelle à zéro (scale-to-zero) (`0`) ajoute de la latence de démarrage à froid ainsi que le temps de migration du premier démarrage sur une nouvelle instance. |
| `enable_cloudsql_volume` | `true` | Moyen | La désactivation supprime le montage de socket ; le point d'entrée s'appuie alors uniquement sur le chemin TCP en IP privée. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |
| `enable_cloud_armor` | Activer pour la production | Moyen | L'interface utilisateur et l'API sont accessibles publiquement sans protection WAF. |

---

Pour les comportements du socle mentionnés tout au long de ce document — identité de service, mise à l'échelle et concurrence, trafic entrant (ingress) et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et build d'images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration de l'application spécifique à LangFlow partagée avec la variante GKE est décrite dans **[LangFlow_Common](LangFlow_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : LangFlow sur Cloud Run](../labs/LangFlow_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [LangFlow sur GKE Autopilot](LangFlow_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [LangFlow Common — Configuration d'application partagée](LangFlow_Common.md) — la configuration partagée par les deux cibles de déploiement.
