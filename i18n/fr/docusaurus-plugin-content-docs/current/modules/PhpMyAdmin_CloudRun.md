---
title: "PhpMyAdmin sur Google Cloud Run"
description: "Référence de configuration pour le déploiement de PhpMyAdmin sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/PhpMyAdmin_CloudRun.md @ cd6b5825 sha256:34dbdd45b8c5 -->

# PhpMyAdmin sur Google Cloud Run {#phpmyadmin-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/PhpMyAdmin_CloudRun.png" alt="PhpMyAdmin on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

phpMyAdmin est l'outil web open source (GPLv2) le plus populaire pour administrer des bases de données MySQL et MariaDB via un navigateur — parcourir et modifier des tables, exécuter du code SQL, gérer les utilisateurs et importer/exporter des données. Ce module déploie phpMyAdmin sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par phpMyAdmin et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toute application Cloud Run — identité de service, trafic entrant (ingress) et répartition de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls et cycle de vie du déploiement —, reportez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte PhpMyAdmin sur RAD et comment cela se compare {#what-phpmyadmin-costs-on-rad-and-how-that-compares}

**L'exécution de PhpMyAdmin dans votre propre projet Google Cloud coûte environ 16,78 $ US par mois en infrastructure, plus des frais de module uniques de 40 crédits RAD** (dimensionné à 1 vCPU / 0,5 GiB sur une instance Cloud Run à mise à l'échelle à zéro). RAD facture les frais de module une seule fois, au moment du déploiement — plus jamais lors d'un update — et les builds sont inclus dans le prix ; l'utilisation de Google Cloud proprement dite est facturée sur votre propre compte de facturation au tarif public de Google. Sur un projet **géré par RAD**, les mêmes ressources sont comptabilisées en crédits à l'heure au tarif public majoré de la marge de RAD — environ 16 crédits/jour — et les frais de module sont réduits de 10 %, s'élevant à 36 crédits. Consultez la section « Mettre en pause gratuitement » ci-dessous pour savoir comment un déploiement PhpMyAdmin géré par RAD peut être arrêté, sans coût d'exécution, jusqu'à ce que vous en ayez à nouveau besoin (ou consultez le [guide GKE](PhpMyAdmin_GKE.md) si vous avez besoin de Kubernetes).

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| Élément | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 40 crédits (une seule fois) | 36 crédits (une seule fois) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | ~16,78 $/mois, facturé sur votre propre compte de facturation au tarif public de Google | ~16 crédits/jour, comptabilisés à l'heure au tarif public + marge de RAD |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 0.5 GiB (scaleToZero) | 10.78 |
| Cloud NAT et réseau | 5 |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 |
| **Total** | **16,78 $** |

### Comment cela se compare {#how-it-compares}

- Nous n'avons pas pu vérifier de prix SaaS commercial actuel et directement comparable pour ce projet open-source exact, la comparaison honnête est donc un serveur nu autogéré : Hetzner CPX22 (2 vCPU/4 Go, ~24 $/mois), un Droplet DigitalOcean 2 vCPU/4 Go (~24 $/mois) ou une instance GCP Compute Engine e2-standard-2 (2 vCPU/8 Go, ~49 $/mois). L'empreinte de cette application (1 vCPU ou moins, 1 GiB ou moins) est inférieure à n'importe laquelle de ces catégories, de sorte qu'une machine nue autogéré de taille équivalente coûterait moins cher que les chiffres ci-dessus — mais vous auriez toujours à votre charge chaque correctif, sauvegarde et mise à jour de sécurité.
- RAD ne prétend **pas** battre un VPS nu sur le prix affiché — ce n'est généralement pas le cas. Ce que RAD ajoute pour le même montant ou un montant similaire est une base de données gérée, des identifiants stockés dans Secret Manager, la surveillance et la mise à jour en un clic, dont aucun n'est offert gratuitement par un VPS nu.
- Sur un VPS nu, c'est vous qui appliquez les correctifs de sécurité du système d'exploitation/de la base de données, effectuez et testez les sauvegardes, et renouvelez les certificats ; Cloud SQL géré, Secret Manager et la surveillance de RAD gèrent les trois pour vous.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'option phare sur un projet **géré par RAD**, et elle est gratuite pendant la pause. La suppression
d'un projet géré par RAD commence par délier sa facturation, puis demande à Google de supprimer le projet lui-même —
la suppression logicielle récupérable de 30 jours de Google. Contrairement à la suppression d'un seul module, cela ne démantèle
pas la base de données, une VM ou la ressource de calcul une par une : l'ensemble du projet s'arrête simplement,
et comme la facturation est déjà déliée, rien n'est facturé pendant qu'il attend.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration — dans les 30 jours, et uniquement par le propriétaire du projet — demande à Google de récupérer le
projet et de rattacher son compte de facturation, puis vous demande d'exécuter la mise à jour sur chaque déploiement pour
confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les
mêmes ressources déjà présentes : c'est une vérification, pas une reconstruction, et une mise à jour ne facture jamais
les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit. Ce qu'il faut : vous devez être propriétaire du projet (pas seulement avoir
RAD qui gère sa facturation), vous devez le restaurer vous-même dans les 30 jours — après cela, Google
le supprime définitivement — et la restauration est admise comme la création d'un nouveau projet, donc votre solde de crédits
achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier sandbox que la plupart des utilisations d'étude et de démo conviennent). Google indique que la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.

**Une véritable lacune :** les sauvegardes nocturnes sont écrites dans un compartiment (bucket) à l'intérieur du projet, et ce compartiment conserve les objets supprimés pendant seulement 7 jours (suppression douce Cloud Storage, telle que configurée par le module), ne comptez donc pas sur le compartiment de sauvegarde une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé ce déploiement et souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un compartiment hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'autre levier, pour un **propre projet** (ou un projet géré par RAD dont la fenêtre de restauration de 30 jours est dépassée), consiste à supprimer complètement PhpMyAdmin et à le redéployer ultérieurement. Un redéployement facture à nouveau les frais de module (les builds sont inclus) — **40 crédits** au total pour ce module.

La suppression ne permet de réaliser des économies que si PhpMyAdmin devait autrement rester inutilisé assez longtemps pour amortir ce coût de redéploiement par rapport à son propre coût d'exécution — pour ce module, cela représente environ 8 jours ou plus d'inactivité, sur la base de son coût d'exécution propre de 16,78 $ US/mois mentionné ci-dessus. La majeure partie de ce coût d'exécution provient généralement de la base de données et de toute machine virtuelle de fichiers/cache partagée, et celles-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise ; par conséquent, la suppression de cette seule application ne permet d'économiser que sa propre part de calcul si quelque chose d'autre partage le projet.

**Conservez d'abord les données :** les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par
  carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les propres frais de RAD et les estimations de crédits quotidiens ; [Resource Manager : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration.

## 1. Vue d'ensemble {#1-overview}

phpMyAdmin s'exécute sous la forme d'un conteneur **PHP + Apache sans état (stateless)** sur Cloud Run v2. C'est l'un des déploiements les plus légers de ce dépôt — il ne connecte que les services dont il a réellement besoin :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service PHP/Apache, 1 vCPU / 512 MiB par défaut, mise à l'échelle automatique serverless ; mise à l'échelle à zéro (scale-to-zero) |
| Base de données | **Aucune provisionnée** | phpMyAdmin ne possède pas sa propre base de données ; il se connecte à un serveur MySQL/MariaDB *externe* que vous lui indiquez |
| Stockage d'objets | **Aucun** | Sans état — aucun compartiment GCS n'est créé |
| Cache | Redis (optionnel, désactivé) | Uniquement pour la limitation du taux (rate-limiting) / détection des bots sur les déploiements publics ; non requis |
| Secrets | **Aucun généré** | phpMyAdmin ne détient aucun secret ; les utilisateurs se connectent avec les identifiants propres au serveur MySQL cible |
| Image de conteneur | Artifact Registry | Build personnalisé léger `FROM phpmyadmin/phpmyadmin`, mis en miroir et épinglé par tag |
| Trafic entrant (Ingress) | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Aucune base de données n'est provisionnée pour phpMyAdmin.** `database_type = "NONE"` est défini par la couche d'application partagée. phpMyAdmin est un *client* — il administre un serveur MySQL situé ailleurs (l'IP privée Cloud SQL de la plateforme, une autre instance Cloud SQL ou tout hôte MySQL/MariaDB accessible). Rien ici ne crée ce serveur.
- **La cible MySQL est sélectionnée par des variables d'environnement, et non par du code.** `PMA_ARBITRARY = "1"` (la valeur par défaut) affiche une boîte de saisie de serveur sur la page de connexion afin que les utilisateurs y saisissent n'importe quel hôte. Définissez `pma_host` (et `PMA_ARBITRARY = "0"`) pour épingler un serveur unique.
- **Aucun secret n'est généré.** Il n'y a pas de clé de chiffrement, de secret JWT ou de mot de passe d'application à protéger — et par conséquent rien qui puisse être corrompu lors d'un redéploiement. L'authentification s'effectue auprès des propres comptes de la *base de données cible* (authentification par cookie).
- **La mise à l'échelle à zéro est activée** (`min_instance_count = 0`, imposée par le module). phpMyAdmin est une console d'administration interactive sans tâche de fond, elle ne doit donc rien coûter lorsqu'elle est inactive. Les démarrages à froid (cold starts) ajoutent quelques secondes à la première requête après une période d'inactivité.
- **Facturation basée sur les requêtes** (`cpu_always_allocated = false`). phpMyAdmin n'effectue aucune tâche de fond en cours de traitement, le processeur (CPU) n'est donc facturé que pendant le traitement d'une requête.
- **Trafic entrant public par défaut** (`ingress_settings = "all"`). Étant donné que phpMyAdmin est un outil puissant d'administration de base de données, envisagez sérieusement de le placer derrière **IAP** ou de restreindre le trafic entrant avant de l'exposer sur Internet.
- **NFS et Redis sont désactivés par défaut.** phpMyAdmin ne conserve aucun état ; activez Redis uniquement pour la protection contre les abus sur un déploiement public.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont
rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service phpMyAdmin {#a-cloud-run--the-phpmyadmin-service}

phpMyAdmin s'exécute en tant que service Cloud Run v2 qui s'adapte automatiquement en fonction de la charge des requêtes entre le nombre minimal (0) et maximal d'instances. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des lancements en toute sécurité. Le conteneur écoute sur le **port 80**.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION" \
    --filter="metadata.name~phpmyadmin"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  # Confirm the MySQL-target env vars injected into the running revision:
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. The target MySQL/MariaDB server (external) {#b-the-target-mysqlmariadb-server-external}

phpMyAdmin ne provisionne **pas** de base de données — il se connecte à une base existante. Cette cible est sélectionnée via `pma_host` / `pma_port` (fixe) ou `PMA_ARBITRARY = "1"` (l'utilisateur saisit l'hôte lors de la connexion). Un modèle courant consiste à pointer phpMyAdmin vers l'IP privée Cloud SQL partagée de la plateforme :

- **Console :** SQL → sélectionnez l'instance pour trouver son **IP privée** et son nom de connexion.
- **CLI :**
  ```bash
  # Find a MySQL instance's private IP to use as pma_host:
  gcloud sql instances list --project "$PROJECT" \
    --filter="databaseVersion~MYSQL"
  gcloud sql instances describe <instance-name> --project "$PROJECT" \
    --format='value(ipAddresses[0].ipAddress)'
  ```

Pour que phpMyAdmin puisse joindre un serveur MySQL à IP privée, le service doit disposer d'une sortie VPC vers le VPC partagé (gérée par le socle lorsque `vpc_egress_setting` achemine les plages privées). Les utilisateurs s'authentifient sur la page de connexion de phpMyAdmin avec les comptes MySQL propres à cette base de données.

### C. Cloud Storage {#c-cloud-storage}

**Non utilisé.** phpMyAdmin est sans état et ne déclare aucun bucket GCS. (L'importation/exportation dans l'interface utilisateur de phpMyAdmin transmet les fichiers en flux continu via le navigateur, et non vers GCS.)

### D. Redis (optional abuse protection) {#d-redis-optional-abuse-protection}

Redis est **désactivé par défaut** (`enable_redis = false`). Il n'intervient que si vous activez la limitation de débit (rate-limiting) / la détection des bots de phpMyAdmin sur un déploiement public. Lorsqu'il est laissé désactivé, phpMyAdmin fonctionne pleinement — Redis n'est pas requis pour un fonctionnement normal.

- **CLI (uniquement si activé) :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  ```

### E. Secret Manager {#e-secret-manager}

**Aucun secret n'est généré par ce module.** phpMyAdmin ne détient aucune clé de chiffrement, secret JWT ou mot de passe d'application — la connexion s'effectue avec les identifiants propres au serveur MySQL cible, saisis sur la page de connexion de phpMyAdmin et jamais stockés. Vous pouvez tout de même ajouter vos propres `secret_environment_variables` (par exemple pour injecter un `PMA_PASSWORD`/`PMA_USER` fixe pour une cible d'authentification unique), que le socle monte à partir de Secret Manager.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~phpmyadmin"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails sur l'injection de secrets.

### F. Réseau et ingress {#f-networking--ingress}

Le service est accessible par défaut sur son URL `run.app` (`ingress_settings = "all"`).
Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, de Cloud CDN et de Cloud Armor peut être ajouté en couche ; IAP peut restreindre l'accès à l'aide de la connexion Google — une option fortement recommandée pour un outil d'administration de base de données.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les logs du conteneur Apache/PHP sont acheminés vers Cloud Logging ; les métriques Cloud Run vont vers Cloud Monitoring, avec des tests de disponibilité et des règles d'alerte optionnels.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application PhpMyAdmin {#3-phpmyadmin-application-behaviour}

- **Aucune configuration de base de données au premier déploiement.** Il n'y a pas de job `db-init` ni de schéma à créer — phpMyAdmin ne possède pas sa propre base de données. Le service est opérationnel dès qu'Apache/PHP démarre.
- **Pas de migrations, pas de clés immuables.** phpMyAdmin ne stocke rien entre les redémarrages, il n'y a donc aucun schéma à migrer et aucune clé cryptographique susceptible d'être corrompue lors d'un nouveau déploiement. Redéployer ou changer de version d'image présente peu de risques.
- **Connexion sans état basée sur les cookies.** Les utilisateurs se connectent sur la page phpMyAdmin avec **le nom d'utilisateur et le mot de passe du serveur MySQL cible** ; la session réside dans un cookie à courte durée de vie. phpMyAdmin ne conserve jamais ces identifiants. Il n'y a pas de « compte administrateur » phpMyAdmin à créer après le déploiement.
- **Sélection de la cible MySQL.** Vérifiez les variables d'environnement `PMA_*` injectées sur la révision en cours d'exécution :
  ```bash
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```
  Avec `PMA_ARBITRARY = "1"`, la page de connexion affiche un champ de serveur ; avec un paramètre `pma_host` fixe, les utilisateurs voient uniquement le nom d'utilisateur et le mot de passe pour ce serveur unique.
- **Chemin de santé.** Les sondes de démarrage, de vivacité (liveness) et de disponibilité (readiness) ciblent `/` — Apache y sert la page de connexion avec un code `200` une fois que PHP est démarré. Le premier démarrage est rapide (quelques secondes) ; aucune longue période de migration n'est nécessaire.
- **Posture de sécurité.** phpMyAdmin expose l'administration complète de la base de données à quiconque peut l'atteindre *et* détient des identifiants MySQL valides. Le service étant public par défaut, protégez-le avec IAP ou un équilibreur de charge HTTPS associé à Cloud Armor, et restreignez `PMA_ARBITRARY` à `"0"` avec un paramètre `pma_host` fixe si les utilisateurs ne doivent accéder qu'à un seul serveur.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour phpMyAdmin sont listés ; tous les autres paramètres sont hérités de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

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

### Group 3 — Application Identity & MySQL Target {#group-3--application-identity--mysql-target}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `phpmyadmin` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag de l'image phpMyAdmin ; `latest` se résout vers le tag épinglé `5.2.2`. À épingler explicitement en production. |
| `pma_arbitrary` | `"1"` | `"1"` affiche une boîte de saisie de serveur (les utilisateurs saisissent n'importe quel hôte) ; `"0"` restreint à `pma_host`. |
| `pma_host` | `""` | Hôte MySQL/MariaDB fixe (injecté en tant que `PMA_HOST`). Laisser vide en mode arbitraire ; définir sur une IP privée Cloud SQL pour épingler un serveur. |
| `pma_port` | `"3306"` | Port MySQL cible (injecté en tant que `PMA_PORT`). |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 4 — Image de conteneur et exécution {#group-4--container-image--runtime}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | phpMyAdmin est fourni sous la forme d'un build personnalisé léger (`FROM phpmyadmin/phpmyadmin`) ; conserver `custom`. |
| `container_port` | `80` | Apache écoute sur le port 80. |
| `cpu_limit` | `1000m` | CPU par instance ; phpMyAdmin est léger. |
| `memory_limit` | `512Mi` | Mémoire par instance (le plancher gen2 est de 512 Mio). |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes — pas de travail en arrière-plan à maintenir actif. |
| `min_instance_count` | `0` | Forcé à `0` par le module (mise à l'échelle à zéro). |
| `max_instance_count` | `3` | Plafond de coûts / limite de concurrence. |
| `execution_environment` | `gen2` | gen2 recommandé. |
| `container_protocol` | `http1` | phpMyAdmin dessert HTTP/1.1. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image phpMyAdmin dans Artifact Registry. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 5 — Contrôle d'accès et d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Public par défaut. Envisagez `internal-and-cloud-load-balancing` ou IAP pour un outil d'administration de bases de données. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Requis pour atteindre un serveur MySQL doté d'une adresse IP privée. |
| `enable_iap` | `false` | Exiger la connexion Google — **fortement recommandé** pour phpMyAdmin. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `false` | phpMyAdmin est sans état — aucun bucket n'est créé sauf si vous activez cette option et ajoutez `storage_buckets`. |
| `enable_nfs` | `false` | phpMyAdmin est sans état — NFS n'est pas requis. |
| `gcs_volumes` | `[]` | Non requis pour phpMyAdmin. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixe — phpMyAdmin n'a pas sa propre base de données. Ne définissez pas de moteur. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/` | La page de connexion renvoie `200` une fois que PHP est opérationnel. |
| `liveness_probe` | HTTP `/` | Sonde de vivacité. |
| `uptime_check_config` | _(défini)_ | Test de disponibilité Cloud Monitoring (uniquement lorsque le service est accessible publiquement). |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Limitation de débit / détection des bots optionnelle pour les déploiements publics ; non requis. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | Point de terminaison (endpoint) Redis si activé. |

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
| `storage_buckets` | Compartiments Cloud Storage créés (vides pour phpMyAdmin). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs d'installation (vides pour phpMyAdmin). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation du plan héritée.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — IAP sans identités autorisées, runtime `gen1` avec montages NFS/GCS, `redis_port` hors limites, `min_instance_count` supérieur à `max_instance_count`. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée. La plupart des erreurs ci-dessous sont donc détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `ingress_settings` / `enable_iap` | Restreindre ou protéger avec IAP | Critique | phpMyAdmin permet l'administration complète des bases de données ; le laisser public sans IAP expose chaque serveur MySQL accessible aux attaques par bourrage d'identifiants (credential-stuffing) et par force brute. |
| `pma_host` + `PMA_ARBITRARY = "0"` | Épingler un serveur pour un accès ciblé | Élevé | Avec `PMA_ARBITRARY = "1"`, les utilisateurs peuvent cibler *n'importe quel* hôte MySQL accessible, élargissant ainsi la surface d'impact d'une session compromise. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Élevé | Sans accès VPC aux plages privées, phpMyAdmin ne peut pas joindre un serveur Cloud SQL à IP privée — la page de connexion ne se connecte à rien. |
| `database_type` | `NONE` (fixe) | Moyen | Définir un moteur provisionne une instance Cloud SQL inutilisée et génère des coûts superflus ; la variante GKE bloque cette configuration lors du plan, tandis que Cloud Run gaspille simplement la ressource. |
| `application_version` | Épingler explicitement (ex. `5.2.2`) | Moyen | `latest` se résout aujourd'hui vers le tag épinglé `5.2.2` ; à épingler en production pour qu'un changement de tag en amont ne modifie jamais l'image à votre insu. |
| `memory_limit` | `512Mi` | Faible | En deçà du seuil gen2 de 512 MiB, le plan est rejeté ; phpMyAdmin ne requiert guère plus. |
| `min_instance_count` | `0` (par défaut) | Faible | La mise à l'échelle à zéro ajoute quelques secondes de latence de démarrage à froid sur la première requête après une période d'inactivité — ce qui est acceptable pour un outil interactif. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, trafic entrant et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC et mise en miroir des images —, consultez **[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à phpMyAdmin et partagée avec la variante GKE est décrite dans **[PhpMyAdmin_Common](PhpMyAdmin_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : PhpMyAdmin sur Cloud Run](../labs/PhpMyAdmin_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [PhpMyAdmin sur GKE Autopilot](PhpMyAdmin_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [PhpMyAdmin Common — Configuration d'application partagée](PhpMyAdmin_Common.md) — la configuration partagée par les deux cibles de déploiement.
