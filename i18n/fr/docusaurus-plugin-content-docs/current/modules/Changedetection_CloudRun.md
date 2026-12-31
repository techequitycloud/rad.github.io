---
title: "Changedetection sur Google Cloud Run"
description: "Référence de configuration pour déployer Changedetection sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Changedetection_CloudRun.md @ 3ab7d334 sha256:7bde54ad0972 -->

# Changedetection sur Google Cloud Run {#changedetection-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Changedetection_CloudRun.png" alt="Changedetection sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

changedetection.io est un service open source auto-hébergé qui surveille les pages web à la recherche de modifications et envoie des notifications lorsqu'elles se produisent. Ce module déploie changedetection.io sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par changedetection.io et sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte changedetection.io sur RAD, et comment cela se compare {#what-changedetectionio-costs-on-rad-and-how-that-compares}

**changedetection.io sur le module Cloud Run de RAD coûte environ 19 US$ par mois dans votre propre projet Google Cloud, sans frais de licence supplémentaires** — changedetection.io est open source. Dans un projet géré par RAD pour vous, le même déploiement est facturé **17 crédits par jour** (environ 510 par mois, soit environ 51 US$ au prix de la recharge). Ou consultez le [guide GKE](Changedetection_GKE.md) pour une capacité toujours active sur les pods. Si vous n'avez besoin de changedetection.io qu'occasionnellement — études, démo, projet de courte durée — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que ce chiffre mensuel devient quelques dollars à la place. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

changedetection.io est open source, il n'y a donc pas de frais de licence. Vous payez pour trois choses :

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4 US$ au prix de la recharge) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés pour le temps de build à la minute | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **19 US$ par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **17 crédits par jour**, environ 510 par mois (environ 51 US$ au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant des frais : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 US$ pour une recharge unique, et moins pour un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, donc une deuxième application n'ajoute pas de deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 1 Gio (chaud) | 13,14 US$ |
| Cloud NAT et réseau | 5 US$ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 US$ |
| **Total** | **environ 19 US$** |

Ces prix sont les mêmes à africa-south1 (Johannesburg).

- **Ce module est maintenu chaud par défaut** (`min_instance_count ≥ 1`), donc le chiffre Cloud Run ci-dessus suppose déjà qu'il ne se met jamais à l'échelle zéro.

### Comment cela se compare, pour la surveillance des pages pour les changements {#how-it-compares-for-monitoring-pages-for-changes}

L'équipe de changedetection.io vend un plan hébergé directement sur changedetection.io : **8,99 US$ par mois**, incluant 5 000 surveillances d'URL, annulable à tout moment. Ce plan unique est le moyen le plus simple de l'utiliser sans rien à exécuter ; le module de RAD exécute le même changedetection.io open source sur une infrastructure que vous pouvez voir, sans plafond de nombre de surveillances autre que ce que la taille de l'instance supporte, pour les frais de module plus l'utilisation de Google Cloud ci-dessus — environ 19 US$ par mois dans votre propre projet, un peu plus que le plan hébergé mais avec les données résidant dans votre propre projet.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si changedetection.io s'exécute dans **un projet géré par RAD pour vous**, la suppression de tout le projet — plutôt que la suppression de ce seul module — dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google le conserve, récupérable, pendant 30 jours, et comme la facturation est déjà dissociée, aucun frais n'est engendré pendant cette attente. Contrairement à la suppression d'un module unique, cela ne détruit pas un à un Cloud SQL, une VM ou la ressource de calcul : tout le projet s'arrête simplement.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **La restauration est une vérification, pas un refactoring.** Dans un délai de 30 jours, le propriétaire du projet peut demander à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère seulement la facturation), le restaurer vous-même dans les 30 jours — après quoi Google le supprime définitivement — et satisfaire de nouveau au seuil d'admission du palier (100 crédits pour le palier sandbox que la plupart des environnements d'étude/démo utilisent conviennent). Google indique que la plupart des services refonctionnent pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que le module la configure), alors n'y comptez pas une fois le projet supprimé — même si le projet lui-même est récupérable pendant 30 jours. Copiez une sauvegarde (vers Google Drive ou un bucket situé en dehors du projet) avant la suppression s'il y a quelque chose d'important à conserver ; pour une installation par défaut sans données irremplaçables, cela n'a pas d'importance.

Source : [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects).

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que la fenêtre de restauration de 30 jours ci-dessus est passée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) : 40 crédits (4,00 US$) au prix de la recharge. La suppression ne permet d'économiser de l'argent que si changedetection.io resterait inutilisé pendant environ **6 jours ou plus** — dans votre propre projet, cela représente environ 0,64 US$ par jour, et dans un projet géré par RAD, c'est 17 crédits par jour.
- Le coût d'exécution de ce module est entièrement le sien — rien dans le tableau ci-dessus n'est partagé avec d'autres applications du projet, donc la suppression de changedetection.io arrête tout.
- **Conservez d'abord les données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, donc copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de pause/restauration et la mise en garde sur le bucket de sauvegarde ; [plan hébergé changedetection.io](https://changedetection.io/) ; les prix changent, vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

changedetection.io s'exécute sous la forme d'un conteneur Python/Flask unique sur Cloud Run v2. Le
déploiement assemble un ensemble délibérément restreint de services Google Cloud — il n'y a
ni base de données ni cache :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Service Python/Flask, 1 vCPU / 1 Go par défaut, écoute sur le port 5000 |
| Base de données | _Aucun_ | `database_type = NONE` — changedetection.io stocke tout l'état sur disque, pas en SQL |
| Magasin de données persistant | Cloud Storage (GCS FUSE) | Un bucket de données monté sur `/datastore` contenant la configuration des surveillances, les instantanés et l'historique |
| Cache & file d'attente | _Aucun_ | Redis n'est pas utilisé ; explicitement désactivé |
| Secrets | Secret Manager | Le premier mot de passe d'un nouveau site ; le jeton d'API REST est créé dans l'interface web |
| Trafic entrant (Ingress) | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Pas de base de données, pas de Redis.** changedetection.io est entièrement autonome. Il n'y a
  aucune instance Cloud SQL, aucun job `db-init` et aucune étape de migration de schéma. Redis est désactivé
  (`enable_redis = false`) et `enable_cloudsql_volume = false`.
- **Tout l'état réside dans un seul bucket GCS.** Le bucket du magasin de données est monté sur `/datastore`
  via GCS FUSE (`enable_gcs_storage_volume = true`, nécessite l'environnement d'exécution
  gen2). La suppression ou la recréation de ce bucket entraîne la perte de chaque surveillance et de son historique.
- **Instance unique par défaut.** `min_instance_count = 1` et `max_instance_count = 1`.
  changedetection.io exécute son planificateur de récupération en interne par rapport à un unique magasin de données
  sur disque ; exécuter plus d'une instance sur le même magasin de données monté via FUSE
  risquerait de provoquer des corruptions dues à des écritures concurrentes. Conservez `max_instance_count = 1`.
- **`min_instance_count = 1` (pas de réduction à zéro).** L'instance unique est maintenue active afin
  que le planificateur de récupération continue d'exécuter les vérifications de surveillance même en l'absence de trafic web entrant.
  Le processeur reste basé sur les requêtes (`cpu_always_allocated = false`), ce qui suffit pour les vérifications
  HTTP simples ; définissez-le sur `true` pour les récupérations par navigateur/Playwright ou les filtres lourds.
- **Trafic entrant public par défaut.** `ingress_settings = "all"` pour que le tableau de bord web soit
  accessible depuis un navigateur. Un nouveau site possède un
  mot de passe généré (sortie `admin_password_secret`) ; IAP peut être ajouté en amont.
- **`BASE_URL` est injecté automatiquement.** L'URL du service Cloud Run prédite est
  injectée sous `BASE_URL` (`service_url_env_var_name = "BASE_URL"`) afin que les liens de notification
  résolvent vers l'adresse réelle du service.
- **Épinglage de version.** Avec `application_version = "latest"`, le build d'image épingle une
  étiquette connue et valide (`0.71.5`) via l'argument de build spécifique à l'application `CHANGEDETECTION_VERSION`.

---


**Un seul conteneur utilise les données à la fois.** Lors d'une mise à jour, Cloud Run démarre la nouvelle version alors
que l'ancienne s'exécute encore, et toutes deux écriraient les mêmes fichiers dans le bucket. Les enregistrements
écrits pendant ce laps de temps ont été perdus lors d'un test. Un petit conteneur supplémentaire (`rad-one-owner`) évite
cela : le nouveau conteneur attend que l'ancien se soit arrêté, de sorte que le site n'est pas accessible pendant une courte
période lors d'une mise à jour (environ 30 à 90 secondes mesurées). Au plus un conteneur s'exécute, également avec un
`max_instance_count` supérieur. La **première** mise à jour d'un site antérieur à cette modification est plus
longue (environ 5 minutes mesurées). Ne définissez pas manuellement la mise à l'échelle à plus d'un conteneur et ne divisez pas
les visiteurs entre deux versions ; consultez le guide App_CloudRun.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont
rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service changedetection.io {#a-cloud-run--the-changedetectionio-service}

changedetection.io s'exécute en tant que service Cloud Run v2 écoutant sur le port 5000. Chaque
déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour
des déploiements sûrs. Comme le planificateur de récupération s'exécute en interne, le service est normalement
épinglé à une seule instance toujours chaude.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et
  les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et
la répartition du trafic.

### B. Base de données — non utilisée {#b-database--not-used}

changedetection.io n'utilise **aucune base de données SQL**. `database_type = NONE` est fixé par
[Changedetection_Common](Changedetection_Common.md) ; aucune instance Cloud SQL n'est créée
et il n'y a pas de job d'initialisation `db-init`. Tout l'état persistant réside dans le bucket de stockage de données GCS décrit ci-dessous.

### C. Cloud Storage — le stockage de données {#c-cloud-storage--the-datastore}

Un seul bucket **Cloud Storage** est provisionné automatiquement et monté à
`/datastore` en tant que volume **GCS FUSE** (`DATASTORE_PATH = /datastore`). Il contient la
configuration de surveillance JSON, les instantanés de page et l'historique des modifications — tout ce que l'application
persiste.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
  gcloud storage ls gs://<data-bucket>/          # bucket name is in the Outputs
  gcloud storage ls gs://<data-bucket>/url-watches.json
  ```

GCS FUSE nécessite l'environnement d'exécution gen2 (par défaut). Voir
[App_CloudRun](App_CloudRun.md) pour les options GCS FUSE et CMEK.

### D. Cache et file d'attente — non utilisés {#d-cache--queue--not-used}

changedetection.io n'utilise pas Redis ni aucune file d'attente externe ; son planificateur de surveillance est
interne. `enable_redis = false` est défini explicitement et aucune entrée Redis n'est câblée.

### E. Secret Manager {#e-secret-manager}

Un secret d'application : le premier mot de passe d'un nouveau site (sortie `admin_password_secret`). Le jeton d'API REST optionnel est généré dans l'interface web (**Settings → API**), et le magasin de données n'utilise aucune clé de chiffrement. Secret Manager reste disponible pour tout `secret_environment_variables` fourni par l'opérateur.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour plus de détails sur l'injection et la rotation.

### F. Réseau et ingress {#f-networking--ingress}

Le service est accessible à son URL `run.app` par défaut (`ingress_settings = "all"`),
ce qui permet un accès public au tableau de bord via un navigateur. Un équilibreur de charge HTTPS externe
avec un domaine personnalisé, Cloud CDN et Cloud Armor peuvent être superposés ; les paramètres d'ingress
et le contrôle d'egress VPC contrôlent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les journaux de conteneurs sont envoyés à Cloud Logging ; les métriques Cloud Run sont envoyées à Cloud Monitoring, avec
des tests de disponibilité et des stratégies d'alerte facultatifs.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application changedetection.io {#3-changedetectionio-application-behaviour}

- **Pas de configuration de base de données au premier déploiement.** Il n'y a pas de base de données ni de job d'initialisation. Au premier démarrage, changedetection.io crée ses fichiers de banque de données (`url-watches.json` et les répertoires d'historique par surveillance) sous `/datastore` s'ils n'existent pas déjà.
- **Pas de migration de schéma.** Les mises à jour du format de la banque de données sont gérées en interne par l'application au démarrage ; il n'y a pas d'étape de migration distincte à exécuter.
- **La banque de données est le seul actif avec état.** Tout ce dont l'application se souvient — surveillances, instantanés, historique des différences, configuration des notifications et mot de passe de l'interface utilisateur — réside dans le bucket GCS de la banque de données. Protégez-le en conséquence ; recréer le bucket efface tout l'état.
- **Mot de passe.** Un nouveau site démarre avec un mot de passe généré. Luvlez-le avec `gcloud secrets versions access latest --secret=<admin_password_secret>` et modifiez-le sous **Settings → General** si vous le souhaitez ; votre propre mot de passe est conservé. Un site installé avant cela conserve ce qu'il avait : s'il n'y avait pas de mot de passe, définissez-en un maintenant, car toute personne disposant de l'adresse peut utiliser le site.
- **Le jeton de l'API REST est créé dans l'interface utilisateur.** Pour utiliser l'API REST, générez un jeton sous **Settings → API** et transmettez-le en tant qu'en-tête `x-api-key`. Il n'est pas injecté via une variable d'environnement.
- **`BASE_URL` pour les liens de notification.** L'URL de service prédite est injectée sous `BASE_URL` afin que les corps des notifications contiennent des liens absolus fonctionnels. Vérifiez qu'elle correspond à l'URL de service réelle après le déploiement :
  ```bash
  gcloud run services describe <service-name> \
    --region "$REGION" --project "$PROJECT" --format='value(status.url)'
  ```
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/` — l'interface Web, qui renvoie HTTP 200 une fois que le serveur Flask est prêt. Le premier démarrage est rapide (pas de migrations) ; la sonde de démarrage par défaut autorise un délai initial de 15 secondes ainsi qu'une fenêtre de 10 essais.
- **Contrainte de mise à l'échelle.** Conservez `max_instance_count = 1`. Plusieurs instances partagent la même banque de données montée via FUSE et entrerait en concurrence lors des écritures ; l'application ne dispose pas de coordination distribuée.
- **Inspecter l'environnement en cours d'exécution :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres
spécifiques ou notables pour changedetection.io sont listés ; toutes les autres entrées sont héritées
de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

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
| `support_users` | `[]` | E-mails autorisés à accéder au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `changedetection` | Nom de base des ressources. Ne le modifiez pas après le premier déploiement. |
| `application_display_name` | `Changedetection.io` | Nom lisible affiché dans la Console. |
| `description` | `changedetection.io — self-hosted website change detection and monitoring/notification service` | Description du service. |
| `application_version` | `latest` | Tag de version de l'image. `latest` épingle le build sur `0.71.5` via `CHANGEDETECTION_VERSION` ; épinglez explicitement pour des déploiements reproductibles. |

Tous les autres inputs suivent le comportement standard de App_CloudRun.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par instance. |
| `memory_limit` | `1Gi` | Mémoire par instance (le plancher gen2 est de 512 Mio). |
| `min_instance_count` | `1` | Maintient une instance chaude afin que le planificateur de récupération continue de fonctionner. |
| `cpu_always_allocated` | `false` | Le CPU basé sur les requêtes est suffisant pour les vérifications légères du planificateur intégré. Définissez `true` lorsque les surveillances utilisent le récupérateur de navigateur/Playwright ou des filtres lourds, qui sont sinon limités entre les requêtes. |
| `max_instance_count` | `1` | **Maintenir à 1** — plusieurs instances entrent en concurrence sur le stockage de données partagé. |
| `container_port` | `5000` | changedetection.io écoute sur le port 5000. |
| `execution_environment` | `gen2` | Requis pour le montage du stockage de données GCS FUSE. |
| `timeout_seconds` | `300` | Durée maximale de la requête (0 à 3600 secondes). |
| `enable_cloudsql_volume` | `false` | Pas de Cloud SQL — le side-car Auth Proxy n'est pas nécessaire. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image changedetection.io dans Artifact Registry. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 5 — Accès et contrôle des entrées {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Accès public par navigateur au tableau de bord. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Router uniquement le trafic RFC 1918 via le VPC. |
| `enable_iap` | `false` | Exiger une connexion Google en amont du tableau de bord (en plus du propre mot de passe de l'application). |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Personnes autorisées à accéder via l'IAP. |

Tous les autres inputs suivent le comportement standard de App_CloudRun.

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires (par exemple `FETCH_WORKERS`, `PLAYWRIGHT_DRIVER_URL`). `DATASTORE_PATH` et `BASE_URL` sont définis automatiquement. |
| `secret_environment_variables` | `{}` | Mappage de var d'env → nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Expression cron pour les sauvegardes automatiques (UTC). En l'absence de base de données, le job `SERVICE-files-export` copie le bucket du magasin de données dans `files/storage/` du bucket de sauvegardes. |
| `backup_retention_days` | `7` | Durée de rétention ; à augmenter pour la production ou pour des raisons de conformité. |

Tous les autres inputs suivent le comportement standard de App_CloudRun.

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard Cloud Build / Cloud Deploy pour App_CloudRun — voir
[App_CloudRun](App_CloudRun.md). Inputs clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et fichiers, et démarre vide : le contenu actuel du site reste en l'état et n'est pas copié.

### Groupe 10 — Équilibreur de charge, CDN et rétention d'images {#group-10--load-balancer-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner un équilibreur de charge HTTPS global + Cloud Armor WAF. |
| `admin_ip_ranges` | `[]` | Plages CIDR exemptées des règles WAF. |
| `application_domains` | `[]` | Noms de domaine personnalisés pour l'équilibreur de charge HTTPS (corrige également `BASE_URL`). |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'équilibreur de charge HTTPS. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer le bucket GCS de stockage de données. |
| `storage_buckets` | `[]` | Buckets GCS supplémentaires au-delà du bucket de stockage de données auto-provisionné. |
| `enable_nfs` | `false` | NFS est désactivé ; le stockage de données utilise GCS FUSE. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur (lorsque NFS est activé). |
| `gcs_volumes` | `[]` | Montages de volumes GCS FUSE supplémentaires (nécessite gen2). |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixé à `NONE` par Changedetection_Common ; changedetection.io n'a pas de base de données SQL. |
| `service_url_env_var_name` | `BASE_URL` | Nom de la variable d'environnement pour l'URL de service injectée. changedetection.io lit `BASE_URL` pour les liens de notification. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Pas de job d'initialisation intégré — changedetection.io ne nécessite aucun amorçage. Fournir uniquement pour le chargement de données personnalisé. |
| `cron_jobs` | `[]` | Jobs planifiés par la plateforme facultatifs (changedetection.io planifie ses propres vérifications de surveillance en interne). |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/` 15s de délai | Sonde de démarrage contre l'interface web. |
| `liveness_probe` | HTTP `/` 30s de délai | Sonde de vivacité contre l'interface web. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Test de disponibilité Cloud Monitoring facultatif. |
| `alert_policies` | `[]` | Stratégies d'alerte métrique. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 23 — VPC Service Controls et journalisation d'audit {#group-23--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

---

## 5. Sorties {#5-outputs}

Renvoyés en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `changedetection_url` | URL du service pour le tableau de bord / l'API REST changedetection.io (port 5000). |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | Détails du service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du balanceur de charge HTTPS externe (lorsqu'il est activé). |
| `storage_buckets` | Buckets Cloud Storage créés (y compris le bucket du magasin de données). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité (uptime checks). |
| `initialization_jobs` | Noms de tous les jobs d'installation (vides par défaut). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe initial d'un nouveau site. Un site installé avant cela, ou dont le propriétaire a défini un autre mot de passe sous Paramètres (Settings), ne l'utilise pas. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — IAP sans identités autorisées, un runtime `gen1` avec des montages GCS FUSE, un `backup_retention_days` hors limites, `min_instance_count > max_instance_count`. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| Bucket GCS du magasin de données | Ne jamais supprimer/recréer | Critique | Le bucket contient toutes les surveillance, instantanés et entrées d'historique — le supprimer entraîne la perte définitive de tout l'état de surveillance. |
| `max_instance_count` | `1` | Critique | Plusieurs instances écrivent simultanément dans le même magasin de données monté via FUSE et corrompent `url-watches.json` ; l'application ne dispose pas de verrouillage distribué. |
| Mot de passe de l'interface Web | Le mot de passe généré ou le vôtre | Élevé | Un nouveau site possède un mot de passe dès le départ. Un site installé avant cette modification peut n'en avoir aucun : n'importe qui disposant de l'adresse peut alors voir et modifier toutes les surveillances. |
| `application_name` | À définir une seule fois | Élevé | Immutable après le premier déploiement ; le renommage recrée le bucket du magasin de données et isole les données existantes. |
| `enable_gcs_storage_volume` / montage du magasin de données | Laisser activé | Élevé | Sans le montage `/datastore`, l'état est écrit sur le disque éphémère du conteneur et perdu à chaque révision/redémarrage. |
| `execution_environment` | `gen2` | Élevé | GCS FUSE nécessite la gen2 ; `gen1` ne peut pas monter le bucket du magasin de données (bloqué au moment du plan). |
| `ingress_settings` | `all` (ou IAP) | Élevé | Tout le monde peut ouvrir la page de connexion. Conservez le mot de passe ou ajoutez IAP ; `internal` bloque entièrement l'accès par navigateur. |
| `service_url_env_var_name` / `BASE_URL` | URL de service réelle | Moyen | Un `BASE_URL` incorrect génère des liens absolus cassés dans les notifications de changement. |
| `min_instance_count` | `1` | Moyen | La mise à l'échelle à zéro (scale-to-zero, `0`) arrête le planificateur de récupération intégré en cas d'inactivité, de sorte que les surveillances ne sont pas vérifiées jusqu'à la prochaine requête entrante. |
| `enable_cloudsql_volume` / `database_type` | `false` / `NONE` | Faible | changedetection.io n'a pas de base de données ; activer la liaison Cloud SQL provisionne une infrastructure inutilisée. |
| `backup_retention_days` | `7` (augmenter pour la prod) | Moyen | Trop court pour la conservation de la sauvegarde du magasin de données requise par la conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à changedetection.io partagée avec la variante GKE est décrite dans **[Changedetection_Common](Changedetection_Common.md)**.

<!-- related-guides -->

## Guides associées {#related-guides}

- [Lab pratique : Changedetection sur Cloud Run](../labs/Changedetection_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Changedetection sur GKE Autopilot](Changedetection_GKE.md) — la même application sur Kubernetes, pour les cas où vous avez besoin de l'autre cible de déploiement.
- [Changedetection Common — Configuration d'application partagée](Changedetection_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Matomo sur Google Cloud Run](Matomo_CloudRun.md), [Umami sur Google Cloud Run](Umami_CloudRun.md), [Shlink sur Google Cloud Run](Shlink_CloudRun.md) dans la solution **Analyse Web axée sur la confidentialité**.
